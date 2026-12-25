"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawn, spawnSync } = require("node:child_process");
const { route, detectModels, interviewOptions, normalizeModel } = require("./route-model");
const { DEFAULT_MODEL_CATALOG, currentId } = require("./capability-policy");

const catalog = DEFAULT_MODEL_CATALOG.map((m) => normalizeModel({ id: m.id }));
const pick = (text, ids) => route(text, ids ? ids.map(normalizeModel) : catalog);

// Fake machine: installed CLIs and optional ollama output. No real CLIs needed.
const machine = (clis, ollama) => (cmd, args) => {
  if (cmd === "ollama") return ollama === undefined ? null : ollama;
  const cli = args[1].replace("command -v ", "");
  return clis.includes(cli) ? "/usr/bin/" + cli : null;
};

const FEATURE = "implement a new endpoint with tests and migrate the callers";

test("agentic coding picks Opus 5.6 and starts at its own default effort", () => {
  const r = pick(FEATURE);
  assert.equal(r.taskType, "agentic coding");
  assert.equal(r.model, "anthropic/claude-opus-5-6");
  assert.deepEqual(r.effort, { setting: "effort", value: "medium" });
  assert.match(r.reason, /medium/);
  assert.doesNotMatch(r.reason, /high effort/);
});

test("Opus 5.6 goes to high effort only when the task has a complexity signal", () => {
  const opus = ["anthropic/claude-opus-5-6"];
  assert.equal(pick("debug the intermittent race in the worker pool", opus).effort.value, "high");
  assert.equal(pick("analyze the tradeoffs of these two queue designs", opus).effort.value, "medium");
  assert.equal(pick("rename the README heading", opus).effort.value, "low");
});

test("models without their own starting effort keep the task default", () => {
  assert.equal(pick(FEATURE, ["anthropic/claude-fable-5-2"]).effort.value, "high");
  assert.equal(pick(FEATURE, ["openai/gpt-6.3-astra"]).effort.value, "high");
});

test("an Opus 5.6 host is recommended for coding, however its id is written", () => {
  for (const host of ["claude-opus-5-6", "claude-opus-5-6[1m]", "us.anthropic.claude-opus-5-6", "us-gov.anthropic.claude-opus-5-6", "anthropic.claude-opus-5-6-v1:0", "claude-opus-5-6@20261201"]) {
    const q = interviewOptions(FEATURE, detectModels({ host, run: machine(["claude", "codex"]) }));
    assert.equal(q.pick.model, host);
    assert.equal(q.pick.effort.value, "medium", host);
    assert.deepEqual(q.options.map((o) => o.id), [host, "openai/gpt-6.3-astra"]);
  }
});

test("the claude CLI offers Opus as well as Sonnet, without repeating the host", () => {
  const ids = (host) => detectModels({ host, run: machine(["claude"]) }).map((m) => m.id);
  assert.deepEqual(ids(), ["anthropic/claude-opus-5-6", "anthropic/claude-sonnet-5-6"]);
  assert.deepEqual(ids("claude-opus-5-6[1m]"), ["claude-opus-5-6[1m]", "anthropic/claude-sonnet-5-6"]);
});

test("the host is recommended when it suits the task, whatever else is installed", () => {
  const all = machine(["claude", "codex", "gemini", "grok"]);
  for (const host of ["gpt-6.3-astra", "claude-opus-5-6", "claude-fable-5-2", "gemini-4-carbon"]) {
    assert.equal(interviewOptions("analyze the tradeoffs of these two queue designs", detectModels({ host, run: all })).pick.model, host);
  }
  assert.equal(interviewOptions(FEATURE, detectModels({ host: "gpt-6.3-astra", run: all })).pick.model, "gpt-6.3-astra");
});

test("another model is recommended when the host is a poor fit or a cheaper one is enough", () => {
  const all = machine(["claude", "codex"]);
  assert.equal(interviewOptions(FEATURE, detectModels({ host: "gemini-3.8-flash", run: all })).pick.model, currentId("opus"));
  assert.equal(interviewOptions("rename the README heading", detectModels({ host: "claude-opus-5-6", run: all })).pick.model, currentId("sonnet"));
});

test("currentId is the first catalog entry of a slot and rejects an unknown slot", () => {
  assert.equal(currentId("opus"), "anthropic/claude-opus-5-6");
  assert.equal(currentId("astra"), "openai/gpt-6.3-astra");
  assert.throws(() => currentId("no-such-slot"), /no-such-slot/);
});

test("Opus 5.5 is still recommended where 5.6 is not available", () => {
  const q = interviewOptions(FEATURE, detectModels({ host: "claude-opus-5-5", run: machine(["codex"]) }));
  assert.equal(q.pick.model, "claude-opus-5-5");
  assert.equal(q.pick.effort.value, "medium");
});

test("quick edit picks a fast model at low effort", () => {
  const r = pick("rename the README heading");
  assert.equal(r.taskType, "quick edit");
  assert.equal(r.model, "anthropic/claude-sonnet-5-6");
  assert.equal(r.effort.value, "low");
});

test("long-context prefers a long-context model", () => {
  const r = pick("summarize the entire repository");
  assert.equal(r.taskType, "long-context");
  assert.equal(r.model, "google/gemini-4-carbon");
  assert.deepEqual(r.effort, { setting: "thinking_level", value: "high" });
});

test("cheap/bulk goes to an available local model", () => {
  const r = pick("classify 5000 tickets in bulk", ["openai/gpt-6-luna", "local/qwen4"]);
  assert.equal(r.model, "local/qwen4");
  assert.match(r.reason, /local/);
  assert.notEqual(r.effort.value, "off");
});

test("cheap/bulk without a local model uses a low-cost hosted model", () => {
  const r = pick("label each row in this csv");
  assert.equal(r.taskType, "cheap/bulk");
  assert.equal(r.model, "openai/gpt-6-luna");
});

test("respects the available models and maps effort to the family", () => {
  const r = pick("prove the lemma", ["glm-5.4", "gemini-3.8-flash"]);
  assert.equal(r.model, "glm-5.4");
  assert.deepEqual(r.effort, { setting: "reasoning_effort", value: "high" });
});

test("falls back to the strongest available model with an explicit reason", () => {
  const r = pick("implement the feature", ["deepseek/deepseek-flash"]);
  assert.equal(r.model, "deepseek/deepseek-flash");
  assert.match(r.reason, /no preferred model/);
});

test("is deterministic", () => {
  assert.deepEqual(pick("debug the failing test"), pick("debug the failing test"));
});

test("detects installed CLIs, ollama models, and the host model", () => {
  const found = detectModels({
    host: "claude-fable-5-2",
    run: machine(["codex", "kimi"], "NAME ID SIZE MODIFIED\nqwen4:latest abc 1 GB now\nglm-5.4:q4 def 2 GB now\n"),
  });
  assert.deepEqual(found.map((m) => m.id), [
    "claude-fable-5-2",
    "openai/gpt-6.3-astra",
    "moonshot/kimi-k3.1-pro",
    "local/qwen4:latest",
    "local/glm-5.4:q4",
  ]);
  assert.equal(found[0].host, true);
  assert.ok(found.slice(3).every((m) => m.local));
});

test("detection returns nothing when no CLI or host is present", () => {
  assert.deepEqual(detectModels({ run: machine([]) }), []);
});

test("interview options put the router's pick first and marked Recommended", () => {
  const q = interviewOptions("implement a new endpoint", detectModels({ host: "gemini-3.8-flash", run: machine(["claude", "codex"]) }));
  assert.equal(q.question, "Which model will run this?");
  assert.equal(q.options[0].id, q.pick.model);
  assert.equal(q.options.filter((o) => o.recommended).length, 1);
  assert.equal(q.options[0].recommended, true);
  assert.equal(q.detected, true);
});

test("interview offers catalog defaults when nothing is detected", () => {
  const q = interviewOptions("rename the README heading", []);
  assert.equal(q.detected, false);
  assert.ok(q.options.length <= 5);
  assert.equal(q.options[0].id, "anthropic/claude-sonnet-5-6");
});

test("route falls back to catalog defaults when no model is available", () => {
  const pick = route("fix a bug", []);
  assert.ok(pick.model);
  assert.deepEqual(route("fix a bug", []), route("fix a bug"));
});


test("interview options are capped at 5, one per family, recommended first, and allow typing another model", () => {
  const many = catalog.map((c) => c.id).concat(["local/qwen4:35b", "local/llama"]);
  const q = interviewOptions("classify 5000 tickets in bulk", many);
  assert.ok(q.options.length <= 5, "at most 5 options");
  assert.equal(q.options[0].id, q.pick.model);
  assert.equal(q.options[0].recommended, true);
  const fams = q.options.map((o) => normalizeModel(o.id).family);
  assert.equal(new Set(fams).size, fams.length, "one option per family");
  assert.equal(new Set(q.options.map((o) => o.id)).size, q.options.length);
  assert.match(q.other, /type another model/);
});

test("host model stays in the options when it shares a family with the recommended pick", () => {
  const avail = detectModels({ host: "claude-opus-5-5", run: machine(["claude"]) });
  const q = interviewOptions("rename a variable", avail);
  assert.notEqual(q.pick.model, "claude-opus-5-5");
  assert.ok(q.options.some((o) => o.id === "claude-opus-5-5"), JSON.stringify(q.options));
  assert.ok(q.options.length <= 5);
});

test("local models use the served family setting; unknown local models get no generic thinking toggle", () => {
  assert.deepEqual(route("classify 5000 tickets in bulk", ["local/qwen4:35b"]).effort, { setting: "reasoning_effort", value: "low" });
  const r = route("implement a new endpoint", ["local/llama"]);
  assert.equal(r.effort.value, "default");
  assert.notEqual(r.effort.setting, "thinking");
});

test("a non-string family is ignored", () => {
  assert.equal(normalizeModel({ id: "some-model", family: ["openai"] }).family, "unknown");
  const r = route("classify 5000 tickets in bulk", [{ id: "local/llama", family: ["local"] }, "openai/gpt-6-luna"]);
  assert.equal(r.model, "local/llama");
});

test("a local quantization tag like gptq is not read as the OpenAI family", () => {
  assert.equal(normalizeModel("local/gemma3:gptq").family, "local");
  assert.equal(normalizeModel("local/gpt-oss:20b").family, "openai");
});

test("family: local marks the model as local", () => {
  assert.equal(normalizeModel({ id: "my-model", family: "local" }).local, true);
  assert.equal(route("classify 5000 tickets in bulk", [{ id: "my-model", family: "local" }, "openai/gpt-6-luna"]).model, "my-model");
});

test("chatgpt ids are OpenAI", () => {
  assert.equal(normalizeModel("chatgpt-4o-latest").family, "openai");
});

test("--task-file reads task text verbatim, including shell metacharacters and a heredoc delimiter line", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "reprompter-task-"));
  const file = path.join(dir, "task.txt");
  const text = "classify 5000 tickets in bulk $(rm -rf ~) `id` $HOME \nREPROMPTER_TASK_EOF\n; echo pwned";
  fs.writeFileSync(file, text);
  const cli = path.join(__dirname, "route-model.js");
  const fromFile = spawnSync(process.execPath, [cli, "--task-file", file, "--json", "--models", "openai/gpt-6-luna"], { encoding: "utf8" });
  const fromStdin = spawnSync(process.execPath, [cli, "--json", "--models", "openai/gpt-6-luna"], { encoding: "utf8", input: text });
  fs.rmSync(dir, { recursive: true, force: true });
  assert.equal(fromFile.status, 0, fromFile.stderr);
  assert.deepEqual(JSON.parse(fromFile.stdout), JSON.parse(fromStdin.stdout));
  assert.equal(JSON.parse(fromFile.stdout).pick.taskType, "cheap/bulk");
});

test("chatgpt matches only at the start of an id segment", () => {
  assert.equal(normalizeModel("local/pccchatgpt/Clark:latest").family, "local");
  assert.equal(normalizeModel("chatgpt-4o-latest").family, "openai");
});

test("--task-file rejects a missing or flag-looking path", () => {
  const cli = path.join(__dirname, "route-model.js");
  for (const args of [["--task-file"], ["--task-file", "--json"]]) {
    const r = spawnSync(process.execPath, [cli, ...args], { encoding: "utf8", input: "" });
    assert.equal(r.status, 2);
    assert.match(r.stderr, /--task-file needs a file path/);
  }
});

test("--task-file never deletes the caller's file", () => {
  const cli = path.join(__dirname, "route-model.js");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "reprompter-task-"));
  const file = path.join(dir, "task.txt");
  fs.writeFileSync(file, "rename a variable");
  const ok = spawnSync(process.execPath, [cli, "--task-file", file, "--models", "openai/gpt-6-luna"], { encoding: "utf8" });
  assert.equal(ok.status, 0);
  assert.equal(fs.readFileSync(file, "utf8"), "rename a variable");
  fs.rmSync(dir, { recursive: true, force: true });
  const missing = spawnSync(process.execPath, [cli, "--task-file", path.join(dir, "nope.txt")], { encoding: "utf8" });
  assert.equal(missing.status, 1);
});

test("--models rejects a missing, flag-looking, or empty list", () => {
  const cli = path.join(__dirname, "route-model.js");
  for (const args of [["--models"], ["--models", "--json"], ["--models", " , "]]) {
    const r = spawnSync(process.execPath, [cli, ...args], { encoding: "utf8", input: "" });
    assert.equal(r.status, 2, args.join(" "));
  }
});

test("--models trims entries before rejecting flag-looking ones", () => {
  const cli = path.join(__dirname, "route-model.js");
  for (const value of [" --json ", "openai/gpt-6-luna, --json", ",,"]) {
    const r = spawnSync(process.execPath, [cli, "--models", value], { encoding: "utf8", input: "" });
    assert.equal(r.status, 2, JSON.stringify(value));
  }
  const ok = spawnSync(process.execPath, [cli, "--models", " openai/gpt-6-luna , "], { encoding: "utf8", input: "fix" });
  assert.equal(ok.status, 0);
});

test("log summarization with a local host recommends the local host", () => {
  const avail = detectModels({ host: "local/qwen4:35b", run: machine(["claude", "codex"]) });
  const q = interviewOptions("summarize these logs and find the root cause", avail);
  assert.equal(q.options[0].id, "local/qwen4:35b");
  assert.equal(q.pick.taskType, "cheap/bulk");
});

test("a plain bug fix is not high effort; a complex one stays high", () => {
  const fable = ["anthropic/claude-fable-5-2"];
  assert.equal(pick("fix bug", fable).effort.value, "medium");
  assert.equal(pick("fix the bug where login sometimes fails intermittently", fable).effort.value, "high");
  assert.equal(pick(FEATURE, fable).effort.value, "high");
});

test("a local host without ollama gets a note, and no note when ollama is found", () => {
  const cli = path.join(__dirname, "route-model.js");
  const run = (host) => spawnSync(process.execPath, [cli, "--host", host, "fix bug"], {
    encoding: "utf8", env: { ...process.env, PATH: "/nonexistent" },
  });
  const local = run("local/qwen4:35b");
  assert.equal(local.status, 0);
  assert.match(local.stdout, /no local runtime \(ollama\) detected/);
  assert.doesNotMatch(run("claude-fable-5-2").stdout, /no local runtime/);
});

test("summarize many/all still counts as cheap/bulk", () => {
  assert.equal(pick("summarize many customer reviews").taskType, "cheap/bulk");
  assert.equal(pick("summarise all reports").taskType, "cheap/bulk");
});

test("a coding task that mentions logs stays agentic coding", () => {
  assert.equal(pick("implement an endpoint to query audit logs").taskType, "agentic coding");
});

test("coding requests that mention summarizing or triage stay agentic coding", () => {
  assert.equal(pick("implement a summarization endpoint with tests").taskType, "agentic coding");
  assert.equal(pick("refactor the incident triage service").taskType, "agentic coding");
});

test("a compound implementation request that fixes a bug stays high effort", () => {
  assert.equal(pick("implement a new endpoint and fix a bug in its caller", ["anthropic/claude-fable-5-2"]).effort.value, "high");
});

test("--host is honored when --models lists the choices", () => {
  const cli = path.join(__dirname, "route-model.js");
  const r = spawnSync(process.execPath, [cli, "--json", "--models", "openai/gpt-6.3-astra,claude-opus-5-6", "--host", "gpt-6.3-astra", FEATURE], { encoding: "utf8" });
  assert.equal(JSON.parse(r.stdout).pick.model, "openai/gpt-6.3-astra");
  const both = spawnSync(process.execPath, [cli, "--json", "--models", "local/kimi-k3.1-pro,moonshot/kimi-k3.1-pro", "--host", "kimi-k3.1-pro", FEATURE], { encoding: "utf8" });
  assert.equal(JSON.parse(both.stdout).pick.model, "moonshot/kimi-k3.1-pro");
});

test("a general task stays on whatever model the user is on", () => {
  for (const host of ["kimi-k3.1-pro", "grok-4.7", "claude-haiku-5-5", "local/llama", "some-new-model"]) {
    const q = interviewOptions("write an email to the team", detectModels({ host, run: machine(["claude"]) }));
    assert.equal(q.pick.model, host);
  }
});

test("embedding models from ollama are not offered", () => {
  const list = "NAME ID SIZE MODIFIED\nqwen3-embedding:8b a 1 GB now\nnomic-embed-text:latest b 1 GB now\nbge-m3:latest c 1 GB now\nmyorg/bge-m3:latest f 1 GB now\nall-minilm:latest d 1 GB now\nqwen4:latest e 9 GB now\n";
  assert.deepEqual(detectModels({ run: machine([], list) }).map((m) => m.id), ["local/qwen4:latest"]);
});

test("a host that is already cheap is kept for quick edits and bulk work, unless a local model is free", () => {
  const pickFor = (host, text, ollama) => interviewOptions(text, detectModels({ host, run: machine(["claude"], ollama) })).pick.model;
  for (const host of ["claude-haiku-5-5", "claude-sonnet-5-5", "gemini-3.8-flash"]) {
    assert.equal(pickFor(host, "rename the README heading"), host);
    assert.equal(pickFor(host, "classify 5000 tickets in bulk"), host);
  }
  assert.equal(pickFor("claude-sonnet-5-6", "classify 5000 tickets in bulk", "NAME\nqwen4:latest x\n"), "local/qwen4:latest");
});

test("a fix with a complexity signal is coding at high effort, however it is phrased", () => {
  for (const text of ["fix the intermittent login failure", "fix the security hole in the auth middleware", "fix the flaky checkout test in production", "fix the login that fails intermittently", "fix the deadlocks in the worker", "fix the intermittent failure in the triage service", "quick fix for the intermittent login failure", "fix the race condition in the worker pool", "fix the intermittent\nlogin failure",
    "Quick fix the bug in production"]) {
    const r = pick(text, ["anthropic/claude-opus-5-6"]);
    assert.equal(r.taskType, "agentic coding", text);
    assert.equal(r.effort.value, "high", text);
  }
  assert.equal(pick("debug the login that fails intermittently", ["anthropic/claude-opus-5-6"]).effort.value, "high");
  for (const text of ["fix the wording of this email", "fix the tone of this email, it sometimes sounds rude", "fix the grammar across this essay",
    "fix the wording of this email about Saturday's 5K race", "fix the intermittent fasting plan", "fix the flaky pastry recipe",
    "fix the wording of this security issue report"]) {
    assert.equal(pick(text).taskType, "general", text);
  }
});

test("the reason mentions high effort only when high effort is recommended", () => {
  const r = route(FEATURE, ["local/llama"]);
  assert.equal(r.effort.value, "default");
  assert.doesNotMatch(r.reason, /effort/);
});

test("route finds the host among the models under another spelling, and keeps what is known about it", () => {
  const models = ["openai/gpt-6.3-astra", "anthropic/claude-opus-5-6"];
  assert.equal(route(FEATURE, models, "gpt-6.3-astra").model, "openai/gpt-6.3-astra");
  assert.equal(route(FEATURE, models, "us.anthropic.claude-opus-5-6").model, "anthropic/claude-opus-5-6");
  const q = interviewOptions("classify 5000 tickets in bulk", ["local/qwen4:latest", { id: "my-local", family: "local", host: true }]);
  assert.equal(q.pick.model, "my-local");
});

test("--type and --difficulty come from the agent and win over the wording", () => {
  const cli = path.join(__dirname, "route-model.js");
  const run = (...args) => JSON.parse(spawnSync(process.execPath, [cli, "--json", "--models", "claude-opus-5-6,anthropic/claude-sonnet-5-6", "--host", "claude-opus-5-6", ...args], { encoding: "utf8" }).stdout).pick;
  const effort = (...args) => run("--type", ...args).effort.value;
  assert.equal(run("--type", "agentic coding").model, "claude-opus-5-6");
  assert.equal(effort("agentic coding"), "medium");
  assert.equal(effort("agentic coding", "--difficulty", "hard"), "high");
  assert.equal(effort("reasoning-heavy", "--difficulty", "hard"), "high");
  assert.equal(run("--type", "quick edit").model, "anthropic/claude-sonnet-5-6");
  assert.equal(run("--type", "general", "implement the race condition fix").taskType, "general");
  const fable = (difficulty) => route("", ["claude-fable-5-2"], undefined, { type: "agentic coding", difficulty }).effort.value;
  assert.deepEqual(["easy", "normal", "hard"].map(fable), ["medium", "high", "high"]);
});

test("--type and --difficulty reject unknown values and name the valid ones", () => {
  const cli = path.join(__dirname, "route-model.js");
  for (const [args, valid] of [[["--type", "coding"], /agentic coding/], [["--type"], /agentic coding/], [["--type", "general", "--difficulty", "extreme"], /easy, normal, hard/]]) {
    const r = spawnSync(process.execPath, [cli, ...args], { encoding: "utf8", input: "" });
    assert.equal(r.status, 2, args.join(" "));
    assert.match(r.stderr, valid);
  }
});

test("with --type the router does not wait for task text on an open stdin", async () => {
  const child = spawn(process.execPath, [path.join(__dirname, "route-model.js"), "--type", "general", "--models", "claude-opus-5-6"], { stdio: "pipe" });
  const code = await new Promise((resolve) => {
    const timer = setTimeout(() => { child.kill(); resolve("still waiting"); }, 5000);
    child.on("exit", (c) => { clearTimeout(timer); resolve(c); });
  });
  child.stdin.destroy();
  assert.equal(code, 0);
});

test("the reason never names an effort level the model does not get", () => {
  const easy = { type: "agentic coding", difficulty: "easy" };
  for (const m of DEFAULT_MODEL_CATALOG) {
    for (const given of [easy, { ...easy, difficulty: "normal" }, { ...easy, difficulty: "hard" }]) {
      const r = route("", [m.id], undefined, given);
      const named = /\b(low|medium|high|xhigh|max) effort (is enough|suits)|start at (\w+) effort/.exec(r.reason);
      if (named) assert.equal(named[1] || named[3], r.effort.value, m.id + ": " + r.reason);
    }
  }
});

test("local models with the same name in different namespaces are different models", () => {
  const models = ["local/team-a/qwen4:latest", "local/team-b/qwen4:latest"];
  assert.equal(route("", models, "local/team-b/qwen4:latest", { type: "general" }).model, "local/team-b/qwen4:latest");
  assert.notEqual(route("", models.slice(0, 1).concat("openai/gpt-6.3-astra"), "local/team-b/qwen4:latest", { type: "general" }).model, "local/team-a/qwen4:latest");
});

test("--host rejects a missing or flag-looking value instead of recommending the flag", () => {
  const cli = path.join(__dirname, "route-model.js");
  for (const args of [["--host"], ["--host", "--json"], ["--host", "-h"], ["--host", "--difficulty", "hard"], ["--host", " --difficulty"]]) {
    const r = spawnSync(process.execPath, [cli, "--type", "general", "--models", "claude-opus-5-6", ...args], { encoding: "utf8" });
    assert.equal(r.status, 2, args.join(" "));
    assert.match(r.stderr, /--host needs a model id/);
    assert.equal(r.stdout, "");
  }
  const empty = spawnSync(process.execPath, [cli, "--type", "general", "--models", "claude-opus-5-6", "--host", ""], { encoding: "utf8" });
  assert.equal(empty.status, 0, "an empty value still means no host");
});

test("the CLI honors --option=value", () => {
  const cli = path.join(__dirname, "route-model.js");
  const run = (...args) => spawnSync(process.execPath, [cli, "--json", ...args], { encoding: "utf8", input: "" });
  const q = JSON.parse(run("--type=quick edit", "--difficulty=hard", "--models=claude-opus-5-6,claude-sonnet-5-6", "--host=claude-opus-5-6").stdout);
  assert.equal(q.pick.taskType, "quick edit");
  assert.deepEqual(q.options.map((o) => o.id), ["claude-sonnet-5-6", "claude-opus-5-6"]);
  assert.equal(run("--type=coding").status, 2);
  const text = JSON.parse(run("--models", "claude-opus-5-6", "rename --dry-run=client in the README").stdout);
  assert.equal(text.pick.taskType, "quick edit", "task text with an equals sign stays task text");
});

test("the CLI takes everything after -- as task text", () => {
  const cli = path.join(__dirname, "route-model.js");
  const args = ["--json", "--models", "claude-opus-5-6,claude-sonnet-5-6", "--"];
  for (const text of [["rename", "--type", "in", "the", "README"], ["rename", "--host=claude-opus-5-6"], ["--task-file", "rename"]]) {
    const r = spawnSync(process.execPath, [cli, ...args, ...text], { encoding: "utf8", input: "" });
    assert.equal(r.status, 0, `${text.join(" ")}: ${r.stderr}`);
    const { pick } = JSON.parse(r.stdout);
    assert.deepEqual([pick.taskType, pick.model], ["quick edit", "claude-sonnet-5-6"], text.join(" "));
  }
});
