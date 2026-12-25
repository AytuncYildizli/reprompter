const assert = require("node:assert/strict");
const { execFileSync, spawnSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const os = require("node:os");
const test = require("node:test");
const packager = require("./package-hermes-skill.js");

const repoRoot = path.resolve(__dirname, "..");
// Inherited GIT_* variables (set inside a git hook, for example) would point git at the caller's repo.
const gitFreeEnv = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^GIT_/.test(key)));
const sanitizerPath = "scripts/hermes-sanitizer.json";

function readJson(relativePath) {
  return JSON.parse(fs.readFileSync(path.join(repoRoot, relativePath), "utf8"));
}

function sha256(relativePath) {
  return crypto
    .createHash("sha256")
    .update(fs.readFileSync(path.join(repoRoot, relativePath)))
    .digest("hex");
}

function listFiles(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const fullPath = path.join(dir, entry.name);
    return entry.isDirectory() ? listFiles(fullPath) : [fullPath];
  });
}

test("Hermes sanitizer pins the tested Guard version", () => {
  const sanitizer = readJson(sanitizerPath);

  assert.equal(sanitizer.schema_version, 1);
  assert.equal(sanitizer.tested_hermes.version, "v0.14.0 (2026.5.16)");
  assert.equal(sanitizer.tested_hermes.commit, "1345dda0c");
  assert.ok(Array.isArray(sanitizer.replacements));
  assert.ok(sanitizer.replacements.length > 0);
});

test("generated Hermes package manifest matches source inputs", () => {
  const manifest = readJson("skills/reprompter/manifest.json");

  assert.equal(manifest.schema_version, 1);
  assert.equal(manifest.generated_by, "scripts/package-hermes-skill.js");
  assert.equal(manifest.tested_hermes.commit, "1345dda0c");
  assert.equal(manifest.source.root_skill_sha256, sha256("SKILL.md"));
  assert.equal(manifest.source.sanitizer, sanitizerPath);
  assert.equal(manifest.source.sanitizer_sha256, sha256(sanitizerPath));
  assert.ok(manifest.files.some((file) => file.path === "SKILL.md"));
  assert.ok(fs.existsSync(path.join(repoRoot, "skills/reprompter/SKILL.md")));
});

test("generated Hermes package does not contain sanitizer source patterns", () => {
  const sanitizer = readJson(sanitizerPath);
  const generatedFiles = listFiles(path.join(repoRoot, "skills/reprompter"));

  const generatedText = generatedFiles.map((file) => fs.readFileSync(file, "utf8")).join("\n");
  for (const rule of sanitizer.replacements) {
    if (rule.kind === "literal") {
      assert.equal(generatedText.includes(rule.pattern), false, `generated package still contains ${rule.pattern}`);
    }
  }
});

test("generated Hermes package keeps shell snippets syntactically recognizable", () => {
  const generatedSkill = fs.readFileSync(path.join(repoRoot, "skills/reprompter/SKILL.md"), "utf8");
  const hermesRuntime = fs.readFileSync(
    path.join(repoRoot, "skills/reprompter/references/runtime/hermes-agent-runtime.md"),
    "utf8",
  );
  const generatedText = `${generatedSkill}\n${hermesRuntime}`;

  assert.equal(generatedText.includes("subshell("), false);
});

test("generated Hermes package has no broken package-local path references", () => {
  const packageRoot = path.join(repoRoot, "skills/reprompter");
  const markdownFiles = listFiles(packageRoot).filter((file) => file.endsWith(".md"));
  const localPathPattern = /`((?:references|scripts)\/[^`\s]+)`/g;
  const localMarkdownLinkPattern = /\[[^\]]+\]\(([^)#]+(?:\.md)?(?:#[^)]+)?)\)/g;

  for (const file of markdownFiles) {
    const text = fs.readFileSync(file, "utf8");
    for (const match of text.matchAll(localPathPattern)) {
      const referencedPath = match[1];
      if (referencedPath.includes("{") || referencedPath.includes("}")) {
        continue;
      }

      assert.equal(
        referencedPath.startsWith("scripts/"),
        false,
        `${path.relative(repoRoot, file)} references root-only script ${referencedPath}`,
      );
      assert.ok(
        fs.existsSync(path.join(packageRoot, referencedPath)),
        `${path.relative(repoRoot, file)} references missing package file ${referencedPath}`,
      );
    }

    for (const match of text.matchAll(localMarkdownLinkPattern)) {
      const target = match[1];
      if (/^[a-z]+:\/\//i.test(target) || target.startsWith("#")) {
        continue;
      }

      const targetPath = target.split("#")[0];
      if (!targetPath.endsWith(".md")) {
        continue;
      }

      assert.ok(
        fs.existsSync(path.join(path.dirname(file), targetPath)),
        `${path.relative(repoRoot, file)} links to missing package file ${target}`,
      );
    }
  }
});

test("Hermes installer accepts every support path SKILL.md references", () => {
  // Port of _referenced_support_paths in Hermes tools/skills_hub_models.py: a referenced path
  // that exists in the tree as anything but a regular file makes `hermes skills install` reject
  // the whole bundle ("files no longer exist upstream").
  const packageRoot = path.join(repoRoot, "skills/reprompter");
  const skillMd = fs.readFileSync(path.join(packageRoot, "SKILL.md"), "utf8").replace(/\\/g, "/");
  const hermesLocalLink = /(?:\]\(|`|(?:^|[\s"']))((?:references|templates|scripts|assets|examples)\/[^\s)`"'<>]+)/gm;

  for (const match of skillMd.matchAll(hermesLocalLink)) {
    const candidate = match[1].replace(/[.,;:]+$/, "");
    const rel = candidate.split(/[?#]/)[0].replace(/\/+$/, "");
    if (/[*?[\]<>]/.test(rel) || !/[A-Za-z0-9]$/.test(rel)) continue;
    const full = path.join(packageRoot, rel);
    if (!fs.existsSync(full)) continue;
    assert.ok(
      fs.lstatSync(full).isFile(),
      `skills/reprompter/SKILL.md references ${candidate}, which is not a regular file; Hermes rejects the bundle. Name a file instead.`,
    );
  }
});

test("packager rejects output path traversal", () => {
  assert.throws(() => packager.ensureInsideOutDir("../escape.md"), /Hermes package output directory/);
  assert.throws(() => packager.ensureInsideOutDir("/tmp/escape.md"), /Hermes package output directory/);
  assert.match(packager.ensureInsideOutDir("references/example.md"), /skills\/reprompter\/references\/example\.md$/);
});

test("Hermes Guard check never deletes a custom HERMES_AGENT_DIR", () => {
  const script = fs.readFileSync(path.join(repoRoot, "scripts/check-hermes-guard.sh"), "utf8");

  assert.match(script, /\[\[ -z "\$\{HERMES_AGENT_DIR:-\}" && ! -f "\$HERMES_DIR\/tools\/skills_guard\.py" \]\]/);
  assert.equal(script.includes('rm -rf "$HERMES_DIR"'), false);
});

test("Hermes Guard check rejects unpinned custom HERMES_AGENT_DIR", () => {
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), "reprompter-hermes-"));
  const hermesDir = path.join(tempRoot, "hermes-agent");

  try {
    fs.mkdirSync(path.join(hermesDir, "tools"), { recursive: true });
    fs.writeFileSync(path.join(hermesDir, "tools/skills_guard.py"), "# fake guard\n");

    execFileSync("git", ["init"], { cwd: hermesDir, stdio: "ignore", env: gitFreeEnv });
    execFileSync("git", ["config", "user.email", "test@example.com"], { cwd: hermesDir, stdio: "ignore", env: gitFreeEnv });
    execFileSync("git", ["config", "user.name", "Test User"], { cwd: hermesDir, stdio: "ignore", env: gitFreeEnv });
    execFileSync("git", ["add", "tools/skills_guard.py"], { cwd: hermesDir, stdio: "ignore", env: gitFreeEnv });
    execFileSync("git", ["-c", "core.hooksPath=/dev/null", "commit", "--no-gpg-sign", "-m", "fake guard"], { cwd: hermesDir, stdio: "ignore", env: gitFreeEnv });

    const result = spawnSync("bash", [path.join(repoRoot, "scripts/check-hermes-guard.sh")], {
      cwd: repoRoot,
      env: { ...gitFreeEnv, HERMES_AGENT_DIR: hermesDir },
      encoding: "utf8",
    });

    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /expected 1345dda0c/);
    assert.ok(fs.existsSync(path.join(hermesDir, "tools/skills_guard.py")));
  } finally {
    fs.rmSync(tempRoot, { recursive: true, force: true });
  }
});

test("the Guard test leaves the caller's repo alone when it runs inside a git hook", () => {
  const caller = fs.mkdtempSync(path.join(os.tmpdir(), "reprompter-hook-"));
  try {
    execFileSync("git", ["init", "-q"], { cwd: caller, env: gitFreeEnv });
    const config = path.join(caller, ".git", "config");
    const before = fs.readFileSync(config, "utf8");
    const env = { ...gitFreeEnv, GIT_DIR: path.join(caller, ".git"), GIT_INDEX_FILE: path.join(caller, ".git", "index") };
    delete env.NODE_TEST_CONTEXT;
    const run = spawnSync(process.execPath, ["--test-name-pattern=rejects unpinned custom", __filename], { encoding: "utf8", env });
    assert.equal(fs.readFileSync(config, "utf8"), before);
    assert.equal(spawnSync("git", ["rev-parse", "--verify", "HEAD"], { cwd: caller, env: gitFreeEnv }).status, 128, "no commit was added");
    assert.equal(run.status, 0, run.stdout + run.stderr);
  } finally {
    fs.rmSync(caller, { recursive: true, force: true });
  }
});
