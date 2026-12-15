#!/usr/bin/env node
"use strict";

// Current-model catalog used by route-model.js. `reasoning` (0-10) only breaks ties
// when none of the router's preferred models is available.
const DEFAULT_MODEL_CATALOG = [
  { id: "anthropic/claude-fable-5-2", reasoning: 10 },
  { id: "anthropic/claude-opus-5-5", reasoning: 10 },
  { id: "anthropic/claude-sonnet-5-5", reasoning: 8 },
  { id: "openai/gpt-6.3-astra", reasoning: 9 },
  { id: "openai/gpt-6-luna", reasoning: 7 },
  { id: "google/gemini-4-carbon", reasoning: 9 },
  { id: "google/gemini-3.8-flash", reasoning: 7 },
  { id: "xai/grok-4.7", reasoning: 9 },
  { id: "qwen/qwen4-max", reasoning: 9 },
  { id: "qwen/qwen4-35b-a3b", reasoning: 7 },
  { id: "deepseek/deepseek-flash", reasoning: 8 },
  { id: "moonshot/kimi-k3.1-pro", reasoning: 9 },
  { id: "zhipu/glm-5.4", reasoning: 9 },
];

module.exports = { DEFAULT_MODEL_CATALOG };
