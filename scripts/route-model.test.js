"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");
const { route, loadModels, normalizeModel } = require("./route-model");

const catalog = loadModels({ configPath: path.join(os.tmpdir(), "reprompter-no-such-config.json") });
const pick = (text, ids) => route(text, ids ? ids.map(normalizeModel) : catalog);

test("defaults to the catalog when no config exists", () => {
  assert.ok(catalog.length >= 13);
  assert.ok(catalog.some((m) => m.id === "anthropic/claude-fable-5-2"));
});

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

test("cheap/bulk goes to a declared local model", () => {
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

test("respects the user's declared models and maps effort to the family", () => {
  const r = pick("prove the lemma", ["glm-5.4", "gemini-3.8-flash"]);
  assert.equal(r.model, "glm-5.4");
  assert.deepEqual(r.effort, { setting: "reasoning_effort", value: "high" });
});

test("falls back to the strongest declared model with an explicit reason", () => {
  const r = pick("implement the feature", ["deepseek/deepseek-flash"]);
  assert.equal(r.model, "deepseek/deepseek-flash");
  assert.match(r.reason, /no preferred model/);
});

test("reads reprompter.models.json shapes", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "reprompter-route-"));
  const file = path.join(dir, "reprompter.models.json");
  fs.writeFileSync(file, JSON.stringify({ models: [{ id: "qwen4", local: true }, "gpt-6.3-astra"] }));
  const models = loadModels({ configPath: file });
  assert.deepEqual(models.map((m) => m.family), ["local", "openai"]);
});

test("is deterministic", () => {
  const a = pick("debug the failing test");
  const b = pick("debug the failing test");
  assert.deepEqual(a, b);
});
