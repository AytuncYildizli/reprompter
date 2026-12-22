"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { DEFAULT_MODEL_CATALOG } = require("./capability-policy");

test("default catalog names current Dec 2026 model ids and no retired ones", () => {
  const ids = DEFAULT_MODEL_CATALOG.map((m) => m.id);
  for (const id of [
    "anthropic/claude-fable-5-2",
    "anthropic/claude-opus-5-6",
    "anthropic/claude-sonnet-5-6",
    "openai/gpt-6.3-astra",
    "google/gemini-4-carbon",
    "xai/grok-4.7",
    "qwen/qwen4-max",
    "qwen/qwen4-35b-a3b",
    "deepseek/deepseek-flash",
    "moonshot/kimi-k3.1-pro",
    "zhipu/glm-5.4",
  ]) {
    assert.ok(ids.includes(id), id + " missing from catalog");
  }
  // gpt-6-astra is superseded by gpt-6.3-astra; gemini-4-argon is deprecated (2026-12-15).
  for (const id of ["openai/gpt-6-astra", "google/gemini-4-argon"]) {
    assert.ok(!ids.includes(id), id + " is retired but still in catalog");
  }
  assert.equal(new Set(ids).size, ids.length, "duplicate catalog ids");
});
