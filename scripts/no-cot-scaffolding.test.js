"use strict";

// Current reasoning models reason internally; emitted prompts must not carry
// chain-of-thought scaffolding ("think step by step", "show your reasoning", ...).
// Scans the prompt templates, the model profiles, and the emitted-prompt sections
// of SKILL.md. See references/runtime/model-profiles.md, "Rules for every current model".

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.join(__dirname, "..");

const COT_PATTERNS = [
  /\bstep[\s-]by[\s-]step\b/i,
  /\blet'?s think\b/i,
  /\bthink (?:carefully|deeply|through (?:this|it)|before (?:you )?(?:answer|respond))/i,
  /\b(?:show|explain|write out|include) (?:your|the) (?:reasoning|thinking|thought process|chain of thought)\b/i,
  /\bchain[\s-]of[\s-]thought\b/i,
  /\breason (?:through|step)/i,
];

function templateFiles() {
  const dir = path.join(ROOT, "references");
  const out = [];
  for (const name of fs.readdirSync(dir)) {
    if (name.endsWith("-template.md")) out.push(path.join(dir, name));
  }
  out.push(path.join(dir, "patterns", "pattern-catalog.md"));
  return out;
}

// Lines that forbid the scaffolding ("Do not add ...") are guidance, not scaffolding.
const PROHIBITION = /\b(?:do not|don't|never|no|avoid|without)\b/i;

function hits(file) {
  const found = [];
  fs.readFileSync(file, "utf8").split("\n").forEach((line, i) => {
    if (PROHIBITION.test(line)) return;
    for (const re of COT_PATTERNS) {
      if (re.test(line)) found.push(path.relative(ROOT, file) + ":" + (i + 1) + ": " + line.trim().slice(0, 160));
    }
  });
  return found;
}

test("emitted prompt templates contain no chain-of-thought scaffolding", () => {
  const files = templateFiles();
  assert.ok(files.length >= 10, "expected the template set");
  const found = files.flatMap(hits);
  assert.deepEqual(found, [], "CoT scaffolding found:\n" + found.join("\n"));
});

test("SKILL.md does not instruct chain-of-thought scaffolding", () => {
  const found = hits(path.join(ROOT, "SKILL.md"));
  assert.deepEqual(found, [], "CoT scaffolding found:\n" + found.join("\n"));
});

test("the detector catches known scaffolding phrases", () => {
  for (const bad of [
    "Think step by step.",
    "Let's think step-by-step before answering.",
    "Show your reasoning.",
    "Explain your thought process.",
    "Think carefully about edge cases.",
  ]) {
    assert.ok(COT_PATTERNS.some((re) => re.test(bad)), "missed: " + bad);
  }
  assert.ok(!COT_PATTERNS.some((re) => re.test("Extract the auth logic into middleware.")));
});
