"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");
const { spawnSync } = require("node:child_process");
const { isPluginScriptFile } = require("./package-plugin");
const { readLocalVersion } = require("./version-check");

const repoRoot = path.resolve(__dirname, "..");
const pluginRoot = path.join(repoRoot, "plugin");

function readJson(relativePath) {
  return JSON.parse(fs.readFileSync(path.join(repoRoot, relativePath), "utf8"));
}

function listFiles(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const fullPath = path.join(dir, entry.name);
    return entry.isDirectory() ? listFiles(fullPath) : [fullPath];
  });
}

test("plugin manifest matches package metadata and marketplace version", () => {
  const packageJson = readJson("package.json");
  const pluginJson = readJson("plugin/.claude-plugin/plugin.json");
  const marketplace = readJson(".claude-plugin/marketplace.json");

  assert.equal(pluginJson.name, "reprompter");
  assert.equal(pluginJson.description, packageJson.description);
  assert.equal(pluginJson.version, packageJson.version);
  assert.deepEqual(pluginJson.author, { name: "AytuncYildizli" });
  assert.equal(marketplace.name, "reprompter");
  assert.equal(marketplace.plugins[0].name, "reprompter");
  assert.equal(marketplace.plugins[0].source, "./plugin");
  assert.equal(marketplace.plugins[0].description, pluginJson.description);
  assert.equal(marketplace.plugins[0].version, pluginJson.version);
});

test("every adapter manifest and SKILL.md carries the package.json version", () => {
  const { version } = readJson("package.json");

  for (const manifest of ["package-lock.json", "grokbot-plugin/plugin.json", "grokbot-plugin/.cursor-plugin/plugin.json"]) {
    const json = readJson(manifest);
    assert.equal(json.name, "reprompter", manifest);
    assert.equal(json.version, version, manifest);
  }
  for (const skill of ["SKILL.md", "skills/reprompter/SKILL.md", "grokbot-plugin/skills/reprompter/SKILL.md"]) {
    assert.equal(readLocalVersion(path.join(repoRoot, skill)), version, skill);
  }
});

// Inherited GIT_* variables (set inside a git hook, for example) would point these commands at the caller's repo.
const gitFreeEnv = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^GIT_/.test(key)));

function git(repo, ...args) {
  const result = spawnSync("git", args, { cwd: repo, encoding: "utf8", env: gitFreeEnv });
  assert.equal(result.status, 0, result.stderr);
}

function makeSkillRepo() {
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), "rpt-pkg-skill-"));
  const script = path.join(repo, "scripts", "package-skill.sh");
  fs.mkdirSync(path.join(repo, "scripts"));
  fs.copyFileSync(path.join(__dirname, "package-skill.sh"), script);
  fs.writeFileSync(path.join(repo, "SKILL.md"), "---\nname: reprompter\n---\n");
  git(repo, "init", "-q");
  git(repo, "add", "SKILL.md", "scripts/package-skill.sh");
  return { repo, script };
}

const missingZipTool = ["zip", "unzip"].find((tool) => spawnSync(tool, ["-v"]).error);

test("package-skill.sh packs tracked files only", { skip: missingZipTool && `${missingZipTool} is not on PATH` }, () => {
  const { repo, script } = makeSkillRepo();
  fs.mkdirSync(path.join(repo, "node_modules"));
  fs.writeFileSync(path.join(repo, ".env"), "TOKEN=placeholder\n");
  fs.writeFileSync(path.join(repo, "node_modules", "dep.js"), "");

  const run = spawnSync("bash", [script], { encoding: "utf8", env: gitFreeEnv });
  assert.equal(run.status, 0, run.stderr);
  const listing = spawnSync("unzip", ["-Z1", path.join(repo, "reprompter-skill.zip")], { encoding: "utf8" });
  assert.equal(listing.status, 0, listing.stderr);
  assert.deepEqual(listing.stdout.trim().split("\n"), ["SKILL.md"]);
});

test("package-skill.sh leaves out the packages generated for other runtimes", { skip: missingZipTool && `${missingZipTool} is not on PATH` }, () => {
  const { repo, script } = makeSkillRepo();
  const tracked = [
    ".claude-plugin/marketplace.json",
    "grokbot-plugin/skills/reprompter-goal/SKILL.md",
    "plugin/skills/reprompter/SKILL.md",
    "references/skills/notes.md",
    "skills/reprompter/SKILL.md",
  ];
  for (const file of tracked) {
    fs.mkdirSync(path.dirname(path.join(repo, file)), { recursive: true });
    fs.writeFileSync(path.join(repo, file), "");
  }
  git(repo, "add", ...tracked);

  const run = spawnSync("bash", [script], { encoding: "utf8", env: gitFreeEnv });
  assert.equal(run.status, 0, run.stderr);
  const listing = spawnSync("unzip", ["-Z1", path.join(repo, "reprompter-skill.zip")], { encoding: "utf8" });
  assert.deepEqual(listing.stdout.trim().split("\n").sort(), ["SKILL.md", "references/skills/notes.md"]);
});

test("package-skill.sh refuses to pack through a symlink", () => {
  const outside = fs.mkdtempSync(path.join(os.tmpdir(), "rpt-pkg-outside-"));
  fs.writeFileSync(path.join(outside, "notes.md"), "private\n");

  const linkedFile = makeSkillRepo();
  fs.symlinkSync(path.join(outside, "notes.md"), path.join(linkedFile.repo, "notes.md"));
  git(linkedFile.repo, "add", "notes.md");

  const linkedDir = makeSkillRepo();
  const references = path.join(linkedDir.repo, "references");
  fs.mkdirSync(references);
  fs.writeFileSync(path.join(references, "notes.md"), "public\n");
  git(linkedDir.repo, "add", "references/notes.md");
  fs.rmSync(references, { recursive: true });
  fs.symlinkSync(outside, references);

  for (const [{ repo, script }, link] of [[linkedFile, "notes.md"], [linkedDir, "references"]]) {
    const run = spawnSync("bash", [script], { encoding: "utf8", env: gitFreeEnv });
    assert.equal(run.status, 1, run.stderr);
    assert.equal(run.stderr, `ERROR: refusing to package symlink: ${link}\n`);
    assert.equal(fs.existsSync(path.join(repo, "reprompter-skill.zip")), false);
  }
});

test("the zip test is skipped, not failed, when zip is not installed", () => {
  const env = { ...process.env, PATH: fs.mkdtempSync(path.join(os.tmpdir(), "rpt-empty-path-")) };
  delete env.NODE_TEST_CONTEXT;
  delete env.NODE_OPTIONS;
  const run = spawnSync(
    process.execPath,
    ["--test-reporter=tap", "--test-name-pattern=packs tracked files only", __filename],
    { encoding: "utf8", env }
  );
  assert.equal(run.status, 0, run.stdout + run.stderr);
  assert.match(run.stdout, /packs tracked files only # SKIP zip is not on PATH/);
});

test("plugin registers no hooks", () => {
  const hooksJson = readJson("plugin/hooks/hooks.json");
  assert.deepEqual(hooksJson, { hooks: {} });
});

test("plugin skill is byte-identical to root SKILL.md", () => {
  const rootSkill = fs.readFileSync(path.join(repoRoot, "SKILL.md"));
  const pluginSkill = fs.readFileSync(path.join(pluginRoot, "skills/reprompter/SKILL.md"));

  assert.deepEqual(pluginSkill, rootSkill);
});

test("skill discovery stays explicit while preserving supported Reprompter entry points", () => {
  const skillPaths = [
    "SKILL.md",
    "plugin/skills/reprompter/SKILL.md",
    "skills/reprompter/SKILL.md",
  ];

  for (const skillPath of skillPaths) {
    const skill = fs.readFileSync(path.join(repoRoot, skillPath), "utf8");

    assert.match(skill, /Use when:.*"reprompt"/);
    assert.match(skill, /Use when:.*"before \/goal"/);
    assert.match(skill, /Use when:.*"one-shot this"/);
    for (const phrase of ["one-shot a X", "tek promptla", "reprompt"]) {
      assert.ok(skill.split("\n").some((line) => line.includes("Use when:") && line.includes(`"${phrase}"`)), `description names "${phrase}"`);
    }
    assert.doesNotMatch(skill, /multi-agent tasks, audits/);
    assert.doesNotMatch(skill, /Auto-detection: if task mentions 2\+ systems, "audit", or "parallel"/);
    assert.match(skill, /Quoted keywords and ordinary audit, review, research, multi-agent, or parallel implementation requests do not select it./);
  }
});

test("explicit /reprompter skill remains packaged", () => {
  const pluginJson = readJson("plugin/.claude-plugin/plugin.json");
  const skillPath = path.join(pluginRoot, "skills/reprompter/SKILL.md");

  assert.equal(pluginJson.name, "reprompter");
  assert.ok(fs.existsSync(skillPath));
  assert.match(fs.readFileSync(skillPath, "utf8"), /^name:\s*reprompter$/m);
});

test("plugin package includes references and routing runtime dependencies", () => {
  assert.ok(fs.existsSync(path.join(pluginRoot, "skills/reprompter/references/runtime/codex-runtime.md")));
  assert.ok(fs.existsSync(path.join(pluginRoot, "skills/reprompter/scripts/route-model.js")));
});

test("plugin package excludes tests and packaging scripts", () => {
  const files = listFiles(pluginRoot).map((file) => path.relative(pluginRoot, file));

  assert.equal(files.some((file) => /\.test\.js$/.test(file)), false, "plugin contains test files");
  assert.equal(files.some((file) => /(^|\/)package-.*\.(?:sh|js)$/.test(file)), false, "plugin contains package scripts");
  assert.equal(files.some((file) => /(^|\/)check-.*\.sh$/.test(file)), false, "plugin contains check scripts");
});

test("plugin scripts exactly match the generator filter and exclude benchmark runners", () => {
  const rootScriptsDir = path.join(repoRoot, "scripts");
  const pluginScriptsDir = path.join(pluginRoot, "skills/reprompter/scripts");
  const expected = fs
    .readdirSync(rootScriptsDir, { withFileTypes: true })
    .filter((entry) => entry.isFile() && isPluginScriptFile(path.join("scripts", entry.name), entry))
    .map((entry) => entry.name)
    .sort();
  const actual = fs
    .readdirSync(pluginScriptsDir, { withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => entry.name)
    .sort();

  assert.deepEqual(actual, expected);
  assert.equal(actual.filter((file) => /^run-.*-benchmark\.js$/.test(file)).length, 0);
});

test("generated plugin manifest directory contains only plugin.json", () => {
  const entries = fs.readdirSync(path.join(pluginRoot, ".claude-plugin")).sort();
  assert.deepEqual(entries, ["plugin.json"]);
});
