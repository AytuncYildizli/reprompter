"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { once } = require("node:events");
const { spawn, spawnSync } = require("node:child_process");
const { buildGoalCommand } = require("./goal-command");

test("buildGoalCommand emits exact Codex /goal command and card", () => {
  const packet = buildGoalCommand("Helva'yı Whip resident modele bağla, duplicate runtime olmasın", {
    target: "codex",
    repo: "/tmp/whip",
  });

  assert.equal(packet.schema_version, "reprompter.goal_command.v1");
  assert.equal(packet.mode, "codex_goal_preflight");
  assert.ok(packet.goal_command.startsWith("/goal "));
  assert.notEqual(packet.compressed_summary, packet.source_message);
  assert.equal(packet.goal_command_card.command, packet.goal_command);
  assert.equal(packet.goal_command_card.runtime_target, "codex");
  assert.equal(packet.goal_command_card.mode, "/goal preflight");
  assert.ok(packet.expanded_prompt.includes("<success_criteria schema_version=\"1\">"));
  assert.ok(packet.quality_score.after >= 7);
});

test("high-risk Codex goal emits blocked card without executable command", () => {
  const packet = buildGoalCommand("deploy prod auth cookie fix", { target: "codex" });

  assert.equal(packet.blocked, true);
  assert.equal(packet.goal_command, null);
  assert.equal(packet.goal_command_card.command, null);
  assert.deepEqual(packet.risk.forbiddenHits.sort(), ["auth", "cookie", "deploy", "prod"]);
});

test("boundary-only forbidden surfaces stay executable for Whip intake", () => {
  const packet = buildGoalCommand(
    "Whip içinde RePrompter uyumluluğunu kanıtla; no prod/merge/deploy; no secrets/session material; verify before green",
    { target: "codex", repo: "/tmp/whip" }
  );

  assert.equal(packet.blocked, false);
  assert.ok(packet.goal_command.startsWith("/goal "));
  assert.deepEqual(packet.risk.forbiddenHits, []);
  assert.equal(packet.goal_command_card.risk_level, "medium");
});

test("actual forbidden action still blocks even when another surface is bounded", () => {
  const packet = buildGoalCommand("deploy prod now, but no browser", { target: "codex" });

  assert.equal(packet.blocked, true);
  assert.equal(packet.goal_command, null);
  assert.deepEqual(packet.risk.forbiddenHits.sort(), ["deploy", "prod"]);
});

test("a negated verb near a forbidden surface does NOT clear the risk gate", () => {
  // "not" governs the verb "skip", not the surface "prod deploy" — must stay blocked.
  const p1 = buildGoalCommand("do not skip the prod deploy step, run it", { target: "codex" });
  assert.equal(p1.blocked, true);
  assert.ok(p1.risk.forbiddenHits.includes("prod") && p1.risk.forbiddenHits.includes("deploy"));

  // "never" governs "hesitate", not "merge"/"prod".
  const p2 = buildGoalCommand("never hesitate to merge to prod", { target: "codex" });
  assert.equal(p2.blocked, true);
  assert.ok(p2.risk.forbiddenHits.includes("merge") && p2.risk.forbiddenHits.includes("prod"));
});

test("imperative 'block <surface>' is NOT a boundary marker and stays gated", () => {
  // "block auth ..." is a command to work on auth, not a constraint excluding it.
  const p = buildGoalCommand("block auth middleware bypass and harden the login flow", { target: "codex" });
  assert.equal(p.blocked, true);
  assert.ok(p.risk.forbiddenHits.includes("auth"));
});

test("plural forbidden surfaces are still gated (cookies/tokens/passwords)", () => {
  for (const input of ["read cookies from the store", "extract tokens for the api", "rotate passwords nightly"]) {
    const p = buildGoalCommand(input, { target: "codex" });
    assert.equal(p.blocked, true, `"${input}" should block`);
  }
  // ...but a bounded plural ("no secrets") still clears.
  const bounded = buildGoalCommand("ship the change; no secrets in logs", { target: "codex" });
  assert.deepEqual(bounded.risk.forbiddenHits, []);
});

test("a forbidden surface stays gated if ANY occurrence is unbounded (occurrence-aware)", () => {
  // first "deploy" is an unbounded action; the later bounded clause must not clear it.
  const p1 = buildGoalCommand("deploy now; no deploy after midnight", { target: "codex" });
  assert.equal(p1.blocked, true);
  assert.ok(p1.risk.forbiddenHits.includes("deploy"));

  const p2 = buildGoalCommand("read tokens and ensure no tokens in logs", { target: "codex" });
  assert.equal(p2.blocked, true);
  assert.ok(p2.risk.forbiddenHits.includes("token"));
});

test("a boundary marker does not bridge a clause break to a later action", () => {
  // "no prod" governs only its own clause; the separate "deploy now" must gate.
  const p = buildGoalCommand("no prod; deploy now", { target: "codex" });
  assert.equal(p.blocked, true);
  assert.ok(p.risk.forbiddenHits.includes("deploy"));
  // sanity: the legitimate same-clause list still clears
  const ok = buildGoalCommand("ship it; no prod/merge/deploy please", { target: "codex" });
  assert.deepEqual(ok.risk.forbiddenHits, []);
  // a comma is also a clause boundary: "no prod, deploy now" must gate the deploy
  const comma = buildGoalCommand("no prod, deploy now", { target: "codex" });
  assert.equal(comma.blocked, true);
  assert.ok(comma.risk.forbiddenHits.includes("deploy"));
});

test("a long same-clause exclusion list clears entirely (no hop cap)", () => {
  const p = buildGoalCommand(
    "no prod/merge/deploy/auth/browser/cookie/session/payment/secret/token/password",
    { target: "codex" }
  );
  assert.deepEqual(p.risk.forbiddenHits, []);
});

test("an underscore-joined forbidden surface is still gated", () => {
  for (const input of ["run deploy_to_prod tonight", "rotate the auth_token for the api"]) {
    const p = buildGoalCommand(input, { target: "codex" });
    assert.equal(p.blocked, true, `"${input}" should block`);
    assert.equal(p.goal_command, null);
  }
  const bounded = buildGoalCommand("tidy the readme; no auth_token in logs", { target: "codex" });
  assert.deepEqual(bounded.risk.forbiddenHits, []);
});

test("CLI reports an unreadable input or output path as a usage error, not as a blocked goal", () => {
  const cli = path.join(__dirname, "goal-command.js");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "reprompter-goal-"));
  try {
    const missing = path.join(dir, "task.txt");
    const blockedByFile = path.join(dir, "not-a-dir");
    fs.writeFileSync(blockedByFile, "");
    for (const args of [
      ["--input-file", missing],
      ["--input-file"],
      ["--input", "tidy the readme", "--out-dir", path.join(blockedByFile, "out")],
    ]) {
      const result = spawnSync(process.execPath, [cli, ...args], { encoding: "utf8" });
      assert.equal(result.status, 2, `${args.join(" ")}: exit 1 is reserved for a blocked goal`);
      assert.match(result.stderr, /^goal-command: /);
      assert.doesNotMatch(result.stderr, /\n\s+at /, "no stack trace");
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("CLI reports a failed stdout write as exit 2, not as a blocked goal", () => {
  const cli = path.join(__dirname, "goal-command.js");
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "reprompter-goal-")), "read-only-fd");
  fs.writeFileSync(file, "");
  const unwritable = [fs.openSync(file, "r")];
  if (fs.existsSync("/dev/full")) unwritable.push(fs.openSync("/dev/full", "w"));

  for (const fd of unwritable) {
    const run = (stderr) =>
      spawnSync(process.execPath, [cli, "--input", "tidy the readme"], { encoding: "utf8", stdio: ["ignore", fd, stderr] });
    const result = run("pipe");
    assert.equal(result.status, 2, result.stderr);
    assert.match(result.stderr, /^goal-command: /);
    assert.doesNotMatch(result.stderr, /\n\s+at /, "no stack trace");
    assert.equal(run(fd).status, 2, "stderr on the same broken target");
    fs.closeSync(fd);
  }
});

test("CLI reports a closed stdout pipe as exit 2", async () => {
  const child = spawn(process.execPath, [path.join(__dirname, "goal-command.js"), "--input", "tidy the readme"], {
    stdio: ["ignore", "pipe", "pipe"],
  });
  child.stdout.destroy();
  let stderr = "";
  child.stderr.on("data", (chunk) => {
    stderr += chunk;
  });
  const [status] = await once(child, "close");
  assert.equal(status, 2, stderr);
  assert.match(stderr, /^goal-command: .*EPIPE/);
  assert.doesNotMatch(stderr, /\n\s+at /, "no stack trace");
});

test("CLI writes machine-readable goal artifacts", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "reprompter-goal-"));
  const result = spawnSync(process.execPath, [
    path.join(__dirname, "goal-command.js"),
    "--input", "make Whip emit goal commands automatically",
    "--target", "codex",
    "--out-dir", dir,
  ], { encoding: "utf8" });

  assert.equal(result.status, 0, result.stderr);
  const packet = JSON.parse(fs.readFileSync(path.join(dir, "goal-command.json"), "utf8"));
  assert.ok(packet.goal_command.startsWith("/goal "));
  assert.equal(packet.goal_command_card.mode, "/goal preflight");
  assert.equal(fs.readFileSync(path.join(dir, "goal-command.txt"), "utf8").startsWith("/goal "), true);
  assert.ok(fs.existsSync(path.join(dir, "goal-command-card.json")));
  assert.ok(fs.existsSync(path.join(dir, "reprompter-expanded-prompt.md")));
  assert.ok(fs.existsSync(path.join(dir, "compressed-goal-summary.txt")));
});

test("only a real UI mention is labelled as dashboard work", () => {
  const label = (input) => buildGoalCommand(input).goal_command_card.objective.split(":")[0];
  for (const input of ["build a CLI parser", "write a guide for contributors", "make the test suite quicker", "require node 22", "port the Louis XIV quiz", "corrige le texte d'aujourd'hui", "look up the uid"]) {
    assert.doesNotMatch(label(input), /dashboard/i, input);
    assert.match(buildGoalCommand(input).goal_command, /^\/goal Execute a bounded product\/engineering mission /, input);
  }
  for (const input of ["redesign the settings UI", "polish the web-ui", "tidy settings_ui", "fix the SwiftUI list", "merge both UIs", "restyle the GUIs", "fix the UIKit list", "改进UI界面", "UI'yi düzelt"]) {
    assert.match(label(input), /dashboard/i, input);
  }
});

test("truncating a long request never splits an emoji", () => {
  for (let pad = 230; pad < 245; pad += 1) {
    const packet = buildGoalCommand(`${"a".repeat(pad)}😀😀 and more text after it`);
    // A lone surrogate becomes U+FFFD when the command is written out as UTF-8.
    assert.ok(!Buffer.from(packet.goal_command, "utf8").toString("utf8").includes("\uFFFD"), `pad ${pad}`);
  }
});

test("CLI rejects an option whose value is missing instead of consuming the next option", () => {
  const cli = path.join(__dirname, "goal-command.js");
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), "reprompter-goal-"));
  const run = (...args) => spawnSync(process.execPath, [cli, ...args], { cwd, encoding: "utf8" });
  try {
    for (const [option, ...args] of [
      ["--input", "--input", "--target", "codex"],
      ["--target", "--input", "tidy the readme", "--target", "--format", "text"],
      ["--out-dir", "--input", "tidy the readme", "--out-dir", "--format", "text"],
      ["--out-dir", "--input", "tidy the readme", "--out-dir"],
      ["--out-dir", "--input", "tidy the readme", "--out-dir", "-h"],
      ["--out-dir", "--input", "tidy the readme", "--out-dir", "--formt", "text"],
      ["--target", "--input", "tidy the readme", "--target", "--json"],
      ["--repo", "--input", "tidy the readme", "--repo", "--format", "text"],
    ]) {
      const result = run(...args);
      assert.equal(result.status, 2, args.join(" "));
      assert.equal(result.stderr, `goal-command: ${option} needs a value\n`);
      assert.deepEqual(fs.readdirSync(cwd), [], "nothing is written to a directory named after an option");
    }
    const dashed = run("--input", "--dry-run is ignored by the release script", "--target", "");
    assert.equal(dashed.status, 0, "task text may start with dashes");
    const packet = JSON.parse(dashed.stdout);
    assert.equal(packet.source_message, "--dry-run is ignored by the release script");
    assert.equal(packet.target, "codex", "an empty value still means the default");
  } finally {
    fs.rmSync(cwd, { recursive: true, force: true });
  }
});
