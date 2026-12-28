#!/usr/bin/env node
// Tell a reprompter user when their installed copy is behind the latest release.
//
// reprompter is distributed copy-based (curl|tar, cp -R, `hermes skills install`)
// with no package manager tracking the installed version, so this is a PULL check:
// it reads the LOCAL version from the loaded SKILL.md frontmatter and asks GitHub
// for the LATEST published release, then compares.
//
// Design rules:
//   - FAIL-SOFT: any failure (offline, rate-limited, parse error, missing file)
//     resolves to "no notice" and exit 0. A version check must never block work
//     or add latency to a normal reprompter invocation.
//   - CACHED: the latest-release lookup is cached ~24h under XDG_CACHE_HOME so the
//     network is hit at most once per day per machine.
//   - INJECTABLE: now / local / fetchLatest / cacheFile are all overridable so the
//     tests never touch the network or the real cache.
//
// CLI:  node scripts/version-check.js [--json] [--no-cache]
// Env:  REPROMPTER_REPO            override owner/repo (default AytuncYildizli/reprompter)
//       REPROMPTER_VERSION_LATEST  short-circuit the network lookup with a fixed
//                                  version (manual override; also used by tests)

"use strict";

const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const https = require("node:https");

const DEFAULT_REPO = "AytuncYildizli/reprompter";

// REPROMPTER_REPO is interpolated into a request path AND into a copy-pasteable
// shell command, so constrain it to a strict owner/repo shape. Anything else
// (shell metacharacters, path-escaping, junk) falls back to the default — this
// is the security boundary for the printed upgrade command and the API URL.
function sanitizeRepo(value) {
  return typeof value === "string" && /^[A-Za-z0-9._-]+\/[A-Za-z0-9._-]+$/.test(value)
    ? value
    : DEFAULT_REPO;
}

const REPO = sanitizeRepo(process.env.REPROMPTER_REPO);
const SKILL_ROOT = path.join(__dirname, "..");
const SKILL_MD = path.join(SKILL_ROOT, "SKILL.md");
const CACHE_TTL_MS = 24 * 60 * 60 * 1000; // 24h for a successful lookup
const NEG_CACHE_TTL_MS = 60 * 60 * 1000; // 1h for a failed lookup (throttle retries without suppressing for a full day)
const NET_TIMEOUT_MS = 3000;

// Plugin manifests, checked in order at each level walking up from the skill
// dir. `claude` installs update through `/plugin marketplace update`; `bundle`
// installs (Cursor / agent-plugins manifest, e.g. the grokbot-plugin split) are
// copied as a whole plugin dir, so they must be upgraded as a whole dir too.
const PLUGIN_MANIFESTS = [
  { kind: "claude", file: path.join(".claude-plugin", "plugin.json") },
  { kind: "bundle", file: path.join(".cursor-plugin", "plugin.json") },
  { kind: "bundle", file: "plugin.json" },
];
const PLUGIN_ROOT_MAX_DEPTH = 2; // skills/reprompter -> skills -> plugin root

// Returns { kind, root } for the nearest reprompter plugin manifest above the
// skill dir, or null for a raw skill install.
function findPluginInstall(skillRoot = SKILL_ROOT) {
  let dir = path.resolve(skillRoot);
  for (let depth = 1; depth <= PLUGIN_ROOT_MAX_DEPTH; depth += 1) {
    dir = path.dirname(dir);
    for (const { kind, file } of PLUGIN_MANIFESTS) {
      try {
        const manifest = JSON.parse(fs.readFileSync(path.join(dir, file), "utf8"));
        if (manifest && manifest.name === "reprompter") return { kind, root: dir };
      } catch {
        /* missing / unreadable manifest -> try the next one */
      }
    }
  }
  return null;
}

function isPluginInstall(skillRoot = SKILL_ROOT) {
  return findPluginInstall(skillRoot) !== null;
}

// POSIX single-quote escape: wrap in '...' and turn embedded ' into '\''.
// Single quotes neutralize $(), backticks, $VAR — so a copy-pasteable path
// can't trigger shell expansion no matter what it contains.
function shSingleQuote(value) {
  return `'${String(value).replace(/'/g, "'\\''")}'`;
}

// The first semver-looking triple in a string, digits exactly as written, or null.
// Tolerates a leading "v" and surrounding text.
function extractVersion(str) {
  const m = typeof str === "string" ? str.match(/\d+\.\d+\.\d+/) : null;
  return m ? m[0] : null;
}

// Same triple as [maj, min, pat] numbers, for comparison only: joining them back
// into a string turns a huge component into "1e+21".
function parseVersion(str) {
  const version = extractVersion(str);
  return version ? version.split(".").map(Number) : null;
}

// -1 if a < b, 0 if equal, 1 if a > b. null if either side is unparseable
// (so callers can treat "unknown" as "do not warn").
function compareVersions(a, b) {
  const pa = parseVersion(a);
  const pb = parseVersion(b);
  if (!pa || !pb) return null;
  for (let i = 0; i < 3; i += 1) {
    if (pa[i] < pb[i]) return -1;
    if (pa[i] > pb[i]) return 1;
  }
  return 0;
}

// Read the version the running skill actually loaded: the metadata.version line
// in SKILL.md frontmatter (canonical for every runtime).
function readLocalVersion(skillPath = SKILL_MD) {
  try {
    const text = fs.readFileSync(skillPath, "utf8");
    const m = text.match(/^\s*version:\s*["']?(\d+\.\d+\.\d+)["']?\s*$/m);
    return m ? m[1] : null;
  } catch {
    return null;
  }
}

function cachePath() {
  const base = process.env.XDG_CACHE_HOME || path.join(os.homedir(), ".cache");
  return path.join(base, "reprompter", "version-check.json");
}

// Returns the fresh cache entry as { latest } (latest may be null for a
// negatively-cached failed lookup), or null when there's no usable entry.
// A null `latest` that is still fresh means "we recently failed — don't retry
// the network yet", which is how offline/restricted sessions avoid repeating
// the timeout. Positive and negative entries use different TTLs.
function readCache(now, file) {
  try {
    // cachePath() resolves inside the try: os.homedir() throws for a user with no home directory.
    const c = JSON.parse(fs.readFileSync(file || cachePath(), "utf8"));
    // Cache must be repo-scoped: a fork / REPROMPTER_REPO override must not
    // reuse another repo's latest. Pre-repo cache entries (no `repo`) are
    // honored only for the default repo for backward compatibility.
    const repoMatches = c && (c.repo === REPO || (c.repo == null && REPO === DEFAULT_REPO));
    if (!repoMatches || typeof c.checkedAt !== "number") return null;
    const age = now - c.checkedAt;
    // A checkedAt in the future (clock moved back, bad write) would stay fresh forever.
    if (age < 0) return null;
    if (parseVersion(c.latest)) {
      if (age < CACHE_TTL_MS) return { latest: c.latest };
    } else if (c.latest === null && age < NEG_CACHE_TTL_MS) {
      return { latest: null }; // fresh negative entry -> skip the network
    }
  } catch {
    /* missing / corrupt cache -> treat as no cache */
  }
  return null;
}

function writeCache(latest, now, file) {
  try {
    const target = file || cachePath();
    fs.mkdirSync(path.dirname(target), { recursive: true });
    // Normalize to null so a failed lookup is recorded as a negative entry.
    fs.writeFileSync(target, JSON.stringify({ checkedAt: now, latest: latest ?? null, repo: REPO }), "utf8");
  } catch {
    /* cache is best-effort; never fail the check on a write error */
  }
}

// REPROMPTER_VERSION_LATEST as x.y.z, or null when it is unset or not a version.
function versionOverride() {
  return extractVersion(process.env.REPROMPTER_VERSION_LATEST);
}

// Resolve the latest published release version (string, no leading "v") or null.
// Honors REPROMPTER_VERSION_LATEST as a manual/offline override before any network.
function fetchLatestFromGitHub() {
  const override = versionOverride();
  if (override) return Promise.resolve(override);
  return new Promise((resolve) => {
    // Wall-clock deadline. req.setTimeout() only counts idle time on a connected
    // socket, so a hung DNS lookup or a dropped connect would outlive it.
    const finish = (value) => {
      clearTimeout(deadline);
      resolve(value);
    };
    const req = https.request(
      {
        hostname: "api.github.com",
        path: `/repos/${REPO}/releases/latest`,
        method: "GET",
        headers: {
          "User-Agent": "reprompter-version-check",
          Accept: "application/vnd.github+json",
        },
      },
      (res) => {
        if (res.statusCode !== 200) {
          // Draining instead would let a stalled error body hold the process open.
          req.destroy();
          return finish(null);
        }
        let body = "";
        res.setEncoding("utf8");
        res.on("data", (d) => {
          body += d;
        });
        res.on("end", () => {
          try {
            const tag = JSON.parse(body).tag_name;
            finish(parseVersion(tag) ? tag.replace(/^v/, "") : null);
          } catch {
            finish(null);
          }
        });
        // A connection dropped mid-body never reaches "end".
        res.on("error", () => finish(null));
      }
    );
    const deadline = setTimeout(() => {
      req.destroy();
      finish(null);
    }, NET_TIMEOUT_MS);
    req.on("error", () => finish(null));
    req.end();
  });
}

// Installs made before the --exclude below still hold the bundle, which no upgrade refreshes.
// In a git checkout the folder is tracked source, not a leftover.
function leftoverBundleCommand(installDir = SKILL_ROOT) {
  const leftover = path.join(installDir, "grokbot-plugin");
  if (/[\x00-\x1f\x7f-\x9f]/.test(leftover)) return null;
  try {
    if (!fs.statSync(leftover).isDirectory()) return null;
  } catch {
    return null;
  }
  if (fs.existsSync(path.join(installDir, ".git"))) return null;
  return `rm -rf ${shSingleQuote(leftover)}`;
}

function leftoverBundleLines(installDir) {
  const command = leftoverBundleCommand(installDir);
  return command ? [`  Also delete the old bundle copy, which Codex lists as extra skills: ${command}`] : [];
}

// An upgraded install is no longer behind, but the upgrade does not remove the folder.
function leftoverNotice(installDir) {
  const command = leftoverBundleCommand(installDir);
  return command ? `⚠ reprompter: delete the old bundle copy, which Codex lists as extra skills: ${command}` : null;
}

// Build the upgrade notice. `installDir` is where this skill copy actually
// lives (derived from __dirname), so the re-fetch command targets the right
// folder regardless of runtime — Claude Code, Codex, OpenClaw, Grok CLI, or a
// project-local `skills/reprompter/`. Hermes installs ship no `scripts/`, so
// this script never runs there; the `hermes skills install` line is the note
// for that one case.
function formatNotice(local, latest, installDir = SKILL_ROOT, pluginRoot = null) {
  if (pluginRoot) {
    // Bundle plugin: the skills share scripts/ and references/ across dirs, so
    // re-fetching the monolithic root repo into one skill dir would break the
    // split. Replace the whole plugin dir from the same subdir upstream.
    // The archive member is the upstream dir name; the local dir may have been renamed on install.
    const sub = "grokbot-plugin";
    const member = `${REPO.split("/")[1]}-main/${sub}`;
    return [
      `⚠ reprompter ${local} is behind the latest release ${latest}.`,
      `  Upgrade this plugin in place (re-fetch the whole ${sub}/ dir, not just one skill):`,
      `    curl -sL https://github.com/${REPO}/archive/main.tar.gz \\`,
      `      | tar xz --strip-components=2 -C ${shSingleQuote(pluginRoot)} ${shSingleQuote(member)}`,
      `  Then start a NEW session — the skill is cached per session, so an in-place update won't apply until you do.`,
      `  Release notes: https://github.com/${REPO}/releases/latest`,
    ].join("\n");
  }
  return [
    `⚠ reprompter ${local} is behind the latest release ${latest}.`,
    `  Upgrade in place (re-fetch into this install):`,
    `    curl -sL https://github.com/${REPO}/archive/main.tar.gz \\`,
    // Codex loads every SKILL.md below its skills folder, so the split bundle must stay out.
    `      | tar xz --strip-components=1 --exclude='*/grokbot-plugin' -C ${shSingleQuote(installDir)}`,
    ...leftoverBundleLines(installDir),
    `  (Hermes installs: hermes skills install ${REPO}/skills/reprompter)`,
    `  Then start a NEW session — the skill is cached per session, so an in-place update won't apply until you do.`,
    `  Release notes: https://github.com/${REPO}/releases/latest`,
    `Claude Code users: RePrompter is now installable as a plugin (auto-updates): /plugin marketplace add ${REPO}, then /plugin install reprompter@reprompter - and remove this copy afterwards so it does not shadow the plugin skill.`,
  ].join("\n");
}

// Orchestrator. Returns { local, latest, behind, fromCache, notice }.
// Never throws.
async function checkVersion(opts = {}) {
  const now = typeof opts.now === "number" ? opts.now : Date.now();
  const local = opts.local != null ? opts.local : readLocalVersion(opts.skillPath);
  const fetchLatest = opts.fetchLatest || fetchLatestFromGitHub;
  // A cached release must not shadow a REPROMPTER_VERSION_LATEST override, and the
  // override must not be stored as if GitHub had published it.
  const overridden = !opts.fetchLatest && versionOverride() !== null;
  const useCache = opts.useCache !== false && !overridden;

  const cached = useCache ? readCache(now, opts.cacheFile) : null;
  const fromCache = cached !== null;
  let latest = cached ? cached.latest : null;
  if (!cached) {
    // fetchLatest can reject synchronously (e.g. an invalid request path);
    // keep the "never throws" contract by swallowing it into a null latest.
    try {
      latest = await fetchLatest();
    } catch {
      latest = null;
    }
    // Write even on failure: a negative entry throttles repeat network hits
    // (and the full ~3s timeout) for offline/restricted sessions.
    if (useCache) writeCache(latest, now, opts.cacheFile);
  }
  // Only the matched x.y.z goes into the notice: a release tag or a cache entry
  // is outside text, and the notice is printed into the session.
  latest = extractVersion(latest);

  const behind = compareVersions(local, latest) === -1;
  return {
    local: local || null,
    latest: latest || null,
    behind,
    fromCache,
    notice: behind ? formatNotice(local, latest, opts.installDir, opts.pluginRoot) : leftoverNotice(opts.installDir),
  };
}

async function main() {
  const argv = process.argv.slice(2);
  // Honor the documented opt-out on every direct invocation (e.g. the README's
  // SessionStart hook), not just the skill-preflight path.
  if (process.env.REPROMPTER_VERSION_CHECK === "0") return 0;
  // Claude Code plugins update through `/plugin marketplace update`; the
  // copy-based curl|tar upgrade notice would be wrong from inside a plugin.
  // Bundle plugins (Cursor / agent-plugins manifest) still get a notice, but
  // one that re-fetches the whole plugin dir.
  const plugin = findPluginInstall();
  if (plugin && plugin.kind === "claude") return 0;

  const json = argv.includes("--json");
  const result = await checkVersion({
    useCache: !argv.includes("--no-cache"),
    pluginRoot: plugin ? plugin.root : null,
  });

  if (json) {
    // --json is the explicit status mode: always emit the full result.
    process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
  } else if (result.notice) {
    process.stdout.write(`${result.notice}\n`);
  }
  // Default (non-json) path prints ONLY when behind or when an old bundle copy
  // should be deleted. Up-to-date and can't-determine otherwise stay silent, so
  // a session hook adds no noise.
  return 0; // a version check never fails a gate
}

module.exports = {
  parseVersion,
  compareVersions,
  readLocalVersion,
  formatNotice,
  checkVersion,
  isPluginInstall,
  findPluginInstall,
};

if (require.main === module) {
  // An unhandled EPIPE would exit 1 with a stack trace.
  process.stdout.on("error", () => {});
  main().then((code) => {
    process.exitCode = code;
  });
}
