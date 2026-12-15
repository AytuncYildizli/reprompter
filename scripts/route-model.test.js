"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { route, detectModels, interviewOptions, normalizeModel } = require("./route-model");
const { DEFAULT_MODEL_CATALOG } = require("./capability-policy");

const catalog = DEFAULT_MODEL_CATALOG.map((m) => normalizeModel({ id: m.id }));
const pick = (text, ids) => route(text, ids ? ids.map(normalizeModel) : catalog);

// Fake machine: installed CLIs and optional ollama output. No real CLIs needed.
const machine = (clis, ollama) => (cmd, args) => {
  if (cmd === "ollama") return ollama === undefined ? null : ollama;
  const cli = args[1].replace("command -v ", "");
  return clis.includes(cli) ? "/usr/bin/" + cli : null;
};

test("agentic coding picks the strongest coding model at high effort", () => {
  const r = pick("implement a new endpoint with tests and migrate the callers");
  assert.equal(r.taskType, "agentic coding");
  assert.equal(r.model, "anthropic/claude-fable-5-2");
  assert.deepEqual(r.effort, { setting: "effort", value: "high" });
});

test("quick edit picks a fast model at low effort", () => {
  const r = pick("rename the README heading");
  assert.equal(r.taskType, "quick edit");
  assert.equal(r.model, "anthropic/claude-sonnet-5-5");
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
  assert.equal(q.options[0].id, "anthropic/claude-sonnet-5-5");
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
  assert.equal(pick("fix bug").effort.value, "medium");
  assert.equal(pick("fix the bug where login sometimes fails intermittently").effort.value, "high");
  assert.equal(pick("implement a new endpoint with tests and migrate the callers").effort.value, "high");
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
  assert.equal(pick("implement a new endpoint and fix a bug in its caller").effort.value, "high");
});
