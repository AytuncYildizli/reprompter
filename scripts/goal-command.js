#!/usr/bin/env node
"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { routeIntent } = require("./intent-router");
const { evaluateArtifact } = require("./artifact-evaluator");

const FORBIDDEN_PATTERNS = [
  "prod",
  "deploy",
  "merge",
  "auth",
  "browser",
  "cookie",
  "session",
  "payment",
  "social",
  "secret",
  "token",
  "password",
];

// Longer forms of a surface, besides its plural. Listed one by one, because a prefix
// match would also gate "author" and "product".
const SURFACE_FORMS = {
  prod: ["production"],
  deploy: ["deployed", "deploying", "deployment", "deployments"],
  merge: ["merged", "merging"],
  // The tokenizer splits OAuth2Client into O, Auth2 and Client, hence "auth2".
  auth: ["oauth", "oauth2", "auth2", "authentication", "authorization", "authorisation"],
};

const VALUE_OPTIONS = ["--input", "--message", "--input-file", "--target", "--format", "--out-dir", "--repo"];
const FORMATS = ["json", "text"];

function parseArgs(argv) {
  const args = { input: "", target: "codex", format: "json", outDir: null, repo: null };
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === "--") {
      args.input = [args.input, ...argv.slice(i + 1)].filter(Boolean).join(" ");
      break;
    }
    const inline = /^(--[a-z-]+)=([\s\S]*)$/.exec(argv[i]);
    const hasInlineValue = inline !== null && VALUE_OPTIONS.includes(inline[1]);
    const arg = hasInlineValue ? inline[1] : argv[i];
    let value;
    if (hasInlineValue) {
      value = inline[2];
    } else if (VALUE_OPTIONS.includes(arg)) {
      value = argv[++i];
      // Task text may itself start with a dash, so there only a known option counts as a missing value.
      const isText = arg === "--input" || arg === "--message";
      const isOption = isText ? ["--help", "-h", ...VALUE_OPTIONS].includes(value) : value?.startsWith("-");
      if (value === undefined || isOption) {
        throw new Error(`${arg} needs a value`);
      }
    }
    if (arg === "--input" || arg === "--message") {
      args.input = value;
    } else if (arg === "--input-file") {
      args.input = fs.readFileSync(value, "utf8");
    } else if (arg === "--target") {
      args.target = value || "codex";
    } else if (arg === "--format") {
      args.format = value || "json";
      if (!FORMATS.includes(args.format)) throw new Error(`--format must be ${FORMATS.join(" or ")}`);
    } else if (arg === "--out-dir") {
      args.outDir = value || null;
    } else if (arg === "--repo") {
      args.repo = value || null;
    } else if (arg === "--help" || arg === "-h") {
      args.help = true;
    } else if (!arg.startsWith("--")) {
      args.input = [args.input, arg].filter(Boolean).join(" ");
    } else {
      throw new Error(`unknown option ${arg}; pass task text that contains options as one --input value`);
    }
  }
  return args;
}

function usage() {
  return `Usage: node scripts/goal-command.js --input "<rough task>" [--target codex|cor|openclaw] [--format json|text] [--out-dir DIR]\n`;
}

function sentenceCase(text) {
  const trimmed = String(text || "").replace(/\s+/g, " ").trim();
  if (!trimmed) return "";
  return trimmed[0].toUpperCase() + trimmed.slice(1);
}

function compact(text, max = 720) {
  // Control characters could drive the terminal that prints this. A space, not nothing:
  // joining "de\x1bploy" would spell a surface the risk gate never saw.
  const cleaned = String(text || "")
    .replace(/[\s\p{Cc}]+/gu, " ")
    .replace(/[`"']/g, "")
    .trim();
  if (cleaned.length <= max) return cleaned;
  // The cut can land inside a surrogate pair; drop the half that is left.
  return `${cleaned.slice(0, max - 1).replace(/[\uD800-\uDBFF]$/, "").trim()}.`;
}

const BOUNDARY_MARKERS = new Set([
  "no",
  "not",
  "without",
  "avoid",
  "exclude",
  "excluding",
  "forbid",
  "forbidden",
  "never",
  "constraint",
  "constraints",
  "restriction",
  "restrictions",
]);

const BOUNDARY_CONNECTORS = new Set(["or", "and", "nor"]);

// Walk-back may only continue through a real surface, its plural, a listed alias,
// or a camelCase identifier whose parts name a surface. A substring check would
// treat "product" as "prod" and "author" as "auth", so "no product deploy" would
// clear the later unbounded deploy.
function tokenNamesAnySurface(markedToken) {
  if (markedToken === CLAUSE_BREAK) return false;
  const words = [markedToken.replaceAll(HUMP, ""), ...markedToken.split(HUMP)];
  return words.some((word) => FORBIDDEN_PATTERNS.some((pattern) => namesSurface(word, pattern)));
}

// U+0001 is the in-band camel-hump marker, so user text must not keep it: "n\u0001o"
// would otherwise become the boundary marker "no". Other non-whitespace controls
// can split a surface ("de\x1bploy") so the gate never sees it.
function prepareRiskInput(input, rejoinControls) {
  let text = String(input || "").replace(/\u0001/g, " ");
  if (rejoinControls) {
    text = text.replace(/\p{Cc}/gu, (ch) => ("\t\n\r\f\v".includes(ch) ? ch : ""));
  }
  return text;
}

// A boundary marker only CLEARS a forbidden surface when it GOVERNS that surface
// directly: walking back from the forbidden token, everything in between must be
// another forbidden surface or a list connector (the "no prod/merge/deploy" shape).
// A filler or verb in between (e.g. "do not skip the prod deploy") means the
// negation governs the verb, not the surface, so the hit must stand. This avoids
// the risk-gate bypass where any nearby negation silently un-blocked prod/auth/etc.
// Clause/sentence breaks are preserved as a sentinel token so a boundary clause
// cannot govern a later action across them ("no prod; deploy now" must gate deploy).
const CLAUSE_BREAK = "||";

// Everything that is not a word, whitespace, or punctuation that joins or quotes list items
// ("no `prod`/merge & deploy") ends the clause. Listing the breaking characters instead
// would clear a surface behind whichever separator the list forgot. A hyphen joins only
// inside a word or before a connector ("auth- or session-related").
const CLAUSE_BREAKS = new RegExp(
  [
    /&&|\|\||\n|[-‐‑]{2,}/,
    /(?<=\s)[-‐‑]|[-‐‑](?=\s)(?!\s+(?:or|and|nor)\b)/,
    /(?<=\s)[*\\_]+(?=\s)|[#$@~](?![a-z0-9ğüşöçı])/,
    /[^\sa-z0-9ğüşöçıİ\u0001/\\&+|_*'"`‘’“”«»#$@~‐‑-]/,
  ].map((re) => re.source).join("|"),
  "gu"
);

// Opening punctuation right after a marker belongs to what it governs: "no (prod/merge)", "without --deploy".
const OPENER_AFTER_MARKER = new RegExp(
  `(?<![a-z0-9ğüşöçıİ])((?:${[...BOUNDARY_MARKERS].join("|")})\\s+)(?:[([{<]|--?(?=[a-z0-9]))+`,
  "gu"
);

// The dashes of a flag that is a list item belong to the item: "no --deploy/--merge",
// "without `--deploy` or `--merge`". A flag after anything else still breaks the clause.
const FLAG_ITEM = new RegExp(
  `((?:(?<![a-z0-9ğüşöçıİ])(?:${[...BOUNDARY_MARKERS, ...BOUNDARY_CONNECTORS].join("|")})\\s+|[/|&+]\\s*)[*_'"\`‘“«]*)--?(?=[a-z0-9])`,
  "gu"
);

// authToken stays one list item but also names the surfaces "auth" and "token", so the
// tokenizer marks the humps instead of splitting there.
const HUMP = "\u0001";
const CAMEL_HUMPS = /(?<=[\p{Ll}\d])(?=\p{Lu})|(?<=\p{Lu})(?=\p{Lu}\p{Ll})/gu;

function tokenizeWithClauses(input) {
  return String(input || "")
    .replace(CAMEL_HUMPS, HUMP)
    .toLowerCase()
    .replace(/i\u0307/g, "i")
    .replace(OPENER_AFTER_MARKER, "$1")
    .replace(FLAG_ITEM, "$1")
    .replace(CLAUSE_BREAKS, ` ${CLAUSE_BREAK} `)
    .match(/[a-z0-9ğüşöçıİ\u0001]+|\|\|/g) || [];
}

// Does the boundary marker govern the forbidden surface at `index`? Walk back over
// other forbidden surfaces + list connectors; a marker immediately governing the
// run clears it. A filler/verb OR a clause break in between means the hit stands.
function occurrenceGoverned(marked, index) {
  // No fixed hop cap: the walk terminates naturally at a clause break, a governing
  // marker, a non-list filler token, or the start — so even long same-clause
  // exclusion lists ("no a/b/c/.../password") resolve to their governing marker.
  for (let back = index - 1; back >= 0; back -= 1) {
    const markedTok = marked[back];
    if (markedTok === CLAUSE_BREAK) break;
    const tok = markedTok.replaceAll(HUMP, "");
    if (BOUNDARY_MARKERS.has(tok)) return true;
    if (tokenNamesAnySurface(markedTok) || BOUNDARY_CONNECTORS.has(tok)) continue;
    break;
  }
  return false;
}

function namesSurface(word, pattern) {
  const aliases = Object.hasOwn(SURFACE_FORMS, pattern) ? SURFACE_FORMS[pattern] : null;
  return word === pattern || word === `${pattern}s` || Boolean(aliases && aliases.includes(word));
}

function surfaceOccurrences(input, pattern) {
  const marked = tokenizeWithClauses(input);
  const tokens = marked.map((token) => token.replaceAll(HUMP, ""));
  const idxs = [];
  for (let i = 0; i < tokens.length; i += 1) {
    if ([tokens[i], ...marked[i].split(HUMP)].some((word) => namesSurface(word, pattern))) idxs.push(i);
  }
  return { marked, tokens, idxs };
}

// Occurrence-aware: the pattern stays high-risk if ANY single occurrence is
// unbounded, even when another occurrence sits inside a boundary clause
// (e.g. "deploy now; no deploy after midnight" must still gate).
function hasUnboundedOccurrence(input, pattern) {
  const { marked, idxs } = surfaceOccurrences(input, pattern);
  if (idxs.length === 0) return false;
  return idxs.some((i) => !occurrenceGoverned(marked, i));
}

function hasUnboundedOccurrenceInRiskText(input, pattern) {
  // Two readings: controls as clause breaks, and controls removed so a split
  // surface rejoins. Either unbounded reading keeps the gate closed.
  return [false, true].some((rejoin) => hasUnboundedOccurrence(prepareRiskInput(input, rejoin), pattern));
}

// Cosmetic boundary note (exported / used by the workflow lane): the surface
// appears and at least one occurrence is governed by a boundary marker.
function hasBoundaryMarkerNear(input, pattern) {
  const { marked, idxs } = surfaceOccurrences(prepareRiskInput(input, true), pattern);
  return idxs.some((i) => occurrenceGoverned(marked, i));
}

function inferRisk(input) {
  // No \b pre-check here: "_" is a word character, so it hid deploy_to_prod from the gate.
  const hits = FORBIDDEN_PATTERNS.filter((pattern) => hasUnboundedOccurrenceInRiskText(input, pattern));
  return {
    level: hits.length > 0 ? "high" : "medium",
    forbiddenHits: hits,
  };
}

function inferTaskLabel(input, route) {
  const low = String(input || "").toLowerCase();
  // Whole words only: as a substring "ui" also matched "build" and "guide".
  const mentionsUi = /(?<!\p{Script=Latin})(ui|gui|tui|webui|swiftui|uikit)s?(?!\p{Script=Latin})/u.test(low);
  if (low.includes("dashboard") || mentionsUi) return "dashboard/product-surface delivery";
  if (low.includes("memory") || low.includes("mahmory")) return "runtime-memory reliability";
  if (low.includes("helva") || low.includes("local model")) return "local-model lane integration";
  if (low.includes("fixxy")) return "Fixxy integration trial";
  if (low.includes("opty")) return "external repo dogfood";
  if (route.profile && route.profile !== "single") return route.profile.replace(/-/g, " ");
  return "product/engineering mission";
}

function buildSuccessCriteria(taskLabel, target) {
  return [
    {
      id: "repo-state-verified",
      verification_method: "manual",
      description: "The agent inspects current repository state and refuses to work on a dirty or mismatched target unless explicitly authorized.",
    },
    {
      id: "scope-artifacts-written",
      verification_method: "manual",
      description: `The ${taskLabel} produces durable artifacts for plan, execution, evidence, and final acceptance.`,
    },
    {
      id: "safety-boundaries-held",
      verification_method: "rule",
      description: "The output does not perform forbidden prod/auth/browser/cookie/payment/social/secret actions without explicit approval.",
      // The schema has no "must be absent" rule type; pass = the pattern matches, hence the lookahead.
      rule: { type: "regex", pattern: "^(?![\\s\\S]*\\b(prod deploy|read cookies|extract token|payment charge)\\b)" },
    },
    {
      id: "verification-run",
      verification_method: "manual",
      description: `The agent reports concrete verification commands and results before claiming the ${target} goal is complete.`,
    },
  ];
}

function buildExpandedPrompt(input, target, route, risk, taskLabel, criteria, repo) {
  const criteriaXml = criteria
    .map((criterion) => {
      const rule = criterion.rule
        ? `\n    <rule type="${criterion.rule.type}"><![CDATA[${criterion.rule.pattern}]]></rule>`
        : "";
      return `  <criterion id="${criterion.id}" verification_method="${criterion.verification_method}">\n    <description>${criterion.description}</description>${rule}\n  </criterion>`;
    })
    .join("\n");

  return `<goal>${sentenceCase(taskLabel)} from rough operator intent, with evidence-backed completion.</goal>
<context>
- Raw operator request: ${input}
- Target runtime: ${target}
- RePrompter route: ${route.mode}/${route.profile} (${route.reason})
- Repository context: ${repo || "infer from current workspace"}
</context>
<requirements>
- Convert the vague request into a scoped mission with concrete artifacts.
- Start from current repo/runtime evidence before editing or dispatching.
- Produce an exact status trail: plan, execution evidence, verification, blockers, and final acceptance.
- Keep the final report concise and grounded in command output or artifact paths.
</requirements>
<constraints>
- Risk level: ${risk.level}
- Forbidden surfaces: prod/auth/browser/cookie/session/payment/social/secret unless explicitly approved.
- Do not replace evidence with narrative; missing evidence must remain a blocker.
- Keep changes reversible and avoid unrelated refactors.
</constraints>
<execution_notes>
- Prefer existing project patterns and local tools.
- Use cheap/local reasoning before expensive or heavy lanes when safe.
- Run the verification checks listed in the Goal Command Card.
</execution_notes>
<success_criteria schema_version="1">
${criteriaXml}
</success_criteria>`;
}

function buildCompressedSummary(taskLabel, input, route, risk) {
  const base = `Execute a bounded ${taskLabel} from the rough request by first inspecting current repo/runtime truth, expanding the intent into scoped artifacts, preserving safety boundaries, using the appropriate single-agent workflow, recording evidence and blockers, running verification, and reporting only evidence-backed completion`;
  const raw = compact(input, 240);
  const riskClause = risk.level === "high"
    ? `; high-risk terms detected (${risk.forbiddenHits.join(", ")}), so require explicit approval before those surfaces`
    : "; no prod/auth/browser/cookie/payment/social/secret actions by default";
  return compact(`${base}; source request: ${raw}${riskClause}`, 950);
}

function buildGoalCommand(input, options = {}) {
  // "Codex" must not count as another runtime: only the codex target is gated.
  const requested = options.target || "codex";
  const target = requested.trim().toLowerCase() === "codex" ? "codex" : requested;
  const route = routeIntent(input, { forceSingle: target === "codex" });
  const risk = inferRisk(input);
  const taskLabel = inferTaskLabel(input, route);
  const criteria = buildSuccessCriteria(taskLabel, target);
  const expandedPrompt = buildExpandedPrompt(input, target, route, risk, taskLabel, criteria, options.repo);
  const compressedSummary = buildCompressedSummary(taskLabel, input, route, risk);
  const isCodex = target === "codex";
  const command = isCodex && risk.level !== "high" ? `/goal ${compressedSummary}` : null;
  const blocked = risk.level === "high" && isCodex;
  const quality = evaluateArtifact(expandedPrompt, {
    requiredSections: ["goal", "context", "requirements", "constraints", "success_criteria"],
    requiresLineRefs: false,
    threshold: 7,
  });


  return {
    schema_version: "reprompter.goal_command.v1",
    target,
    mode: isCodex ? "codex_goal_preflight" : "handoff_goal_preflight",
    source_message: input,
    route,
    risk,
    blocked,
    goal_command: command,
    command,
    compressed_summary: compressedSummary,
    expanded_prompt: expandedPrompt,
    success_criteria: criteria,
    quality_score: {
      before: 3.2,
      after: quality.overallScore,
      pass: quality.pass,
      dimensions: quality.dimensions,
      gaps: quality.gaps,
    },
    goal_command_card: {
      command,
      objective: sentenceCase(`${taskLabel}: ${compact(input, 180)}`),
      runtime_target: target,
      mode: isCodex ? "/goal preflight" : "RePrompter handoff preflight",
      paste_into: isCodex ? "Codex TUI prompt" : "target agent handoff",
      risk_level: risk.level,
      missing_inputs: [],
      verification: [
        "Inspect current repo/runtime state before changes.",
        "Write or update durable artifacts for the mission.",
        "Run relevant tests or validation commands.",
        "Report blockers as blockers, not completion.",
      ],
      quality: `3.2 -> ${quality.overallScore}`,
    },
    non_actions: [
      "does not execute the goal",
      "does not dispatch agents",
      "does not read secrets/auth/cookies/browser profiles",
      "does not merge/deploy/publish",
    ],
  };
}

// A target without a /goal surface gets no command; its text output is the summary to hand off.
const goalText = (packet) => packet.goal_command || packet.compressed_summary;

function writeArtifacts(packet, outDir) {
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, "goal-command.json"), `${JSON.stringify(packet, null, 2)}\n`);
  fs.writeFileSync(path.join(outDir, "goal-command.txt"), `${packet.blocked ? "BLOCKED: " + packet.risk.forbiddenHits.join(",") : goalText(packet)}\n`);
  fs.writeFileSync(path.join(outDir, "goal-command-card.json"), `${JSON.stringify(packet.goal_command_card, null, 2)}\n`);
  fs.writeFileSync(path.join(outDir, "reprompter-expanded-prompt.md"), `${packet.expanded_prompt}\n`);
  fs.writeFileSync(path.join(outDir, "compressed-goal-summary.txt"), `${packet.compressed_summary}\n`);
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    process.stdout.write(usage());
    return 0;
  }
  if (!args.input.trim()) {
    process.stderr.write("goal-command requires --input or positional input\n");
    return 2;
  }
  const packet = buildGoalCommand(args.input, { target: args.target, repo: args.repo });
  if (args.outDir) writeArtifacts(packet, args.outDir);
  if (args.format === "text") {
    process.stdout.write(`${packet.blocked ? "BLOCKED" : goalText(packet)}\n`);
  } else {
    process.stdout.write(`${JSON.stringify(packet, null, 2)}\n`);
  }
  return packet.blocked ? 1 : 0;
}

// An error message can quote an argument or a path. Printed raw, a control character
// in it would drive the terminal, so each one is shown as its \xNN escape.
function printable(text) {
  return String(text).replace(/\p{Cc}/gu, (char) => `\\x${char.charCodeAt(0).toString(16).padStart(2, "0")}`);
}

module.exports = {
  buildGoalCommand,
  buildCompressedSummary,
  buildExpandedPrompt,
  inferRisk,
  hasBoundaryMarkerNear,
};

if (require.main === module) {
  // Stream write failures (EPIPE, ENOSPC) arrive as events the catch below never sees;
  // unhandled, they exit 1, which means "blocked by the risk gate".
  process.stdout.on("error", (error) => {
    process.stderr.write(`goal-command: ${printable(error.message)}\n`);
    process.exitCode = 2;
  });
  process.stderr.on("error", () => {
    process.exitCode = 2;
  });
  try {
    process.exitCode = main();
  } catch (error) {
    // Exit 1 means "blocked by the risk gate"; an unreadable input or output path is a usage error.
    process.stderr.write(`goal-command: ${printable(error.message)}\n`);
    process.exitCode = 2;
  }
}
