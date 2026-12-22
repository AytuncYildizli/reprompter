#!/usr/bin/env node
"use strict";

// The only place model ids live. route-model.js refers to slots, so a new release is one
// line: add it above the older entry of its slot. The first entry of a slot is the current
// model; later ones are still served, for people who run them or cannot use the current one.
// `reasoning` (0-10) only breaks ties when no preferred model is available.
// `startEffort` is set where the vendor says to start below the router's high-effort
// default; effort names do not mean the same amount of thinking on every model.
const DEFAULT_MODEL_CATALOG = [
  { slot: "fable", id: "anthropic/claude-fable-5-2", reasoning: 10 },
  { slot: "opus", id: "anthropic/claude-opus-5-6", reasoning: 10, startEffort: "medium" },
  // Organizations without 30-day data retention cannot use Opus 5.6.
  { slot: "opus", id: "anthropic/claude-opus-5-5", reasoning: 10, startEffort: "medium" },
  { slot: "sonnet", id: "anthropic/claude-sonnet-5-6", reasoning: 8, startEffort: "medium" },
  { slot: "sonnet", id: "anthropic/claude-sonnet-5-5", reasoning: 8 },
  { slot: "haiku", id: "anthropic/claude-haiku-5-5", reasoning: 6, startEffort: "medium" },
  { slot: "astra", id: "openai/gpt-6.3-astra", reasoning: 9 },
  { slot: "luna", id: "openai/gpt-6-luna", reasoning: 7 },
  { slot: "gemini", id: "google/gemini-4-carbon", reasoning: 9 },
  { slot: "gemini-flash", id: "google/gemini-3.8-flash", reasoning: 7 },
  { slot: "grok", id: "xai/grok-4.7", reasoning: 9 },
  { slot: "qwen", id: "qwen/qwen4-max", reasoning: 9 },
  { slot: "qwen-open", id: "qwen/qwen4-35b-a3b", reasoning: 7 },
  { slot: "deepseek", id: "deepseek/deepseek-flash", reasoning: 8 },
  { slot: "kimi", id: "moonshot/kimi-k3.1-pro", reasoning: 9 },
  { slot: "glm", id: "zhipu/glm-5.4", reasoning: 9 },
];

function idsOf(slot) {
  const ids = DEFAULT_MODEL_CATALOG.filter((m) => m.slot === slot).map((m) => m.id);
  if (!ids.length) throw new Error("no catalog entry for model slot: " + slot);
  return ids;
}

const currentId = (slot) => idsOf(slot)[0];

module.exports = { DEFAULT_MODEL_CATALOG, idsOf, currentId };
