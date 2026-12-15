"use strict";

// Lightweight model routing: pick which of the user's models runs a prompt, at what
// effort, with a one-line reason. Deterministic rules table; no network calls.
// usage: node scripts/route-model.js "<task text>" [--models a,b] [--config path] [--json]

const fs = require("node:fs");
const path = require("node:path");
const { DEFAULT_MODEL_CATALOG } = require("./capability-policy");

// Effort names are per family; "default" means leave the model's own default.
const FAMILIES = {
  anthropic: { setting: "effort", levels: ["low", "medium", "high", "xhigh", "max"] },
  openai: { setting: "reasoning.effort", levels: ["low", "medium", "high", "xhigh", "max"] },
  google: { setting: "thinking_level", levels: ["low", "medium", "high"] },
  xai: { setting: "reasoning_effort", levels: ["low", "medium", "high", "xhigh"] },
  qwen: { setting: "reasoning_effort", levels: ["off", "low", "high", "xhigh"] },
  deepseek: { setting: "reasoning_effort", levels: ["low", "high", "max"] },
  moonshot: { setting: "thinking", levels: ["off", "on"] },
  zhipu: { setting: "reasoning_effort", levels: ["low", "high", "max"] },
  local: { setting: "thinking", levels: ["off", "on"] },
};

// First matching rule wins; order matters.
const TASK_TYPES = [
  { type: "cheap/bulk", re: /\b(bulk|batch|classif(y|ication)|label(l?ing)?|extract (fields|entities)|translat(e|ion)|summari[sz]e (many|all|each)|for each (row|item|record)|csv|thousands? of)\b/i,
    reason: "cheap/bulk: a local or low-cost model at low effort is enough" },
  { type: "quick edit", re: /\b(rename|typo|reword|one[- ]liner|small (fix|change|edit)|quick (fix|edit)|tweak|fix (the )?(lint|formatting)|bump)\b/i,
    reason: "quick edit: a fast model at low effort; deep reasoning adds latency, not quality" },
  { type: "long-context", re: /\b(whole (repo|repository|codebase|book|document|report)|entire (repo|repository|codebase|document|report)|large (codebase|document|dataset)|long[- ]context|hundreds of (files|pages)|across all files|audit the (repo|codebase))\b/i,
    reason: "long-context: prefer a model with strong long-context recall" },
  { type: "agentic coding", re: /\b(implement|build|refactor|migrat(e|ion)|debug|fix (the |a )?bug|add (a |the )?(feature|endpoint|test)|write (a |the )?(script|function|component|api)|coding agent|multi[- ]file)\b/i,
    reason: "agentic coding: strongest tool-using coding model at high effort" },
  { type: "reasoning-heavy", re: /\b(prove|proof|analy[sz]e|analysis|trade[- ]?offs?|architecture|design (a|the)|why|root cause|math|theorem|strategy|decide|evaluate)\b/i,
    reason: "reasoning-heavy: strongest reasoning model at high effort" },
];
const DEFAULT_TYPE = { type: "general", reason: "general task: a balanced model at its default effort" };

// Preference order per task type; first model the user has wins.
const PREFERENCE = {
  "cheap/bulk": ["local", "openai/gpt-6-luna", "google/gemini-3.8-flash", "deepseek/deepseek-flash", "qwen/qwen4-35b-a3b", "anthropic/claude-sonnet-5-5"],
  "quick edit": ["anthropic/claude-sonnet-5-5", "google/gemini-3.8-flash", "openai/gpt-6-luna", "deepseek/deepseek-flash"],
  "long-context": ["google/gemini-4-carbon", "moonshot/kimi-k3.1-pro", "anthropic/claude-fable-5-2", "qwen/qwen4-max", "openai/gpt-6.3-astra"],
  "agentic coding": ["anthropic/claude-fable-5-2", "anthropic/claude-opus-5-5", "openai/gpt-6.3-astra", "xai/grok-4.7", "zhipu/glm-5.4", "moonshot/kimi-k3.1-pro", "qwen/qwen4-max"],
  "reasoning-heavy": ["anthropic/claude-fable-5-2", "openai/gpt-6.3-astra", "anthropic/claude-opus-5-5", "google/gemini-4-carbon", "zhipu/glm-5.4", "xai/grok-4.7"],
  general: ["anthropic/claude-sonnet-5-5", "openai/gpt-6.3-astra", "google/gemini-4-carbon", "anthropic/claude-fable-5-2"],
};

const EFFORT = {
  "cheap/bulk": "low",
  "quick edit": "low",
  "long-context": "high",
  "agentic coding": "high",
  "reasoning-heavy": "high",
  general: "default",
};

function familyOf(id, local) {
  if (local || /^local\//.test(id)) return "local";
  const provider = id.includes("/") ? id.split("/")[0] : "";
  if (FAMILIES[provider]) return provider;
  const s = id.toLowerCase();
  if (/claude/.test(s)) return "anthropic";
  if (/gpt|^o\d/.test(s)) return "openai";
  if (/gemini/.test(s)) return "google";
  if (/grok/.test(s)) return "xai";
  if (/qwen/.test(s)) return "qwen";
  if (/deepseek/.test(s)) return "deepseek";
  if (/kimi/.test(s)) return "moonshot";
  if (/glm/.test(s)) return "zhipu";
  return "local";
}

function normalizeModel(entry) {
  const m = typeof entry === "string" ? { id: entry } : { ...entry };
  m.local = Boolean(m.local) || /^local\//.test(m.id);
  m.family = m.family || familyOf(m.id, m.local);
  return m;
}

function loadModels({ models, configPath } = {}) {
  if (models && models.length) return models.map(normalizeModel);
  const file = configPath || path.resolve(process.cwd(), "reprompter.models.json");
  if (fs.existsSync(file)) {
    const parsed = JSON.parse(fs.readFileSync(file, "utf8"));
    const list = Array.isArray(parsed) ? parsed : parsed.models;
    if (!Array.isArray(list) || list.length === 0) throw new Error(file + ": expected a non-empty \"models\" list");
    return list.map(normalizeModel);
  }
  return DEFAULT_MODEL_CATALOG.map((m) => normalizeModel({ id: m.id }));
}

function classifyTask(text) {
  return TASK_TYPES.find((t) => t.re.test(text)) || DEFAULT_TYPE;
}

function effortFor(model, wanted) {
  const fam = FAMILIES[model.family] || FAMILIES.local;
  if (wanted === "default") return { setting: fam.setting, value: "default" };
  if (fam.levels.includes(wanted)) return { setting: fam.setting, value: wanted };
  // Map onto the closest level the family offers.
  const order = ["off", "low", "medium", "high", "xhigh", "max"];
  const idx = order.indexOf(wanted);
  const candidates = fam.levels.filter((l) => l !== "off");
  const best = candidates.reduce((a, b) =>
    Math.abs(order.indexOf(b) - idx) < Math.abs(order.indexOf(a) - idx) ? b : a);
  return { setting: fam.setting, value: best };
}

function matches(model, pref) {
  if (pref === "local") return model.local || model.family === "local";
  const bare = (s) => s.split("/").pop().toLowerCase();
  return model.id === pref || bare(model.id) === bare(pref);
}

function route(text, models) {
  const task = classifyTask(text || "");
  const prefs = PREFERENCE[task.type];
  let chosen = null;
  for (const pref of prefs) {
    chosen = models.find((m) => matches(m, pref));
    if (chosen) break;
  }
  // Nothing from the preference list: fall back to the strongest available by catalog
  // reasoning score, then to the first declared model.
  let reason = task.reason;
  if (!chosen) {
    const score = (m) => (DEFAULT_MODEL_CATALOG.find((c) => matches(m, c.id)) || { metrics: { reasoning: 0 } }).metrics.reasoning;
    chosen = [...models].sort((a, b) => score(b) - score(a))[0];
    reason = task.type + ": no preferred model is available; using the strongest declared model";
  }
  if (task.type === "cheap/bulk" && (chosen.local || chosen.family === "local")) {
    reason = "cheap/bulk: runs on your local model, so no API cost";
  }
  const effort = effortFor(chosen, EFFORT[task.type]);
  return {
    taskType: task.type,
    model: chosen.id,
    family: chosen.family,
    effort,
    reason,
    profile: "references/runtime/model-profiles.md#" + chosen.family,
  };
}

function parseArgs(argv) {
  const opts = { text: [] };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--models") opts.models = argv[++i].split(",").map((s) => s.trim()).filter(Boolean);
    else if (argv[i] === "--config") opts.configPath = argv[++i];
    else if (argv[i] === "--json") opts.json = true;
    else opts.text.push(argv[i]);
  }
  return opts;
}

module.exports = { route, classifyTask, loadModels, normalizeModel, effortFor };

if (require.main === module) {
  const opts = parseArgs(process.argv.slice(2));
  const run = (text) => {
    const r = route(text, loadModels(opts));
    if (opts.json) return console.log(JSON.stringify(r, null, 2));
    const e = r.effort.value === "default" ? r.effort.setting + "=default" : r.effort.setting + "=" + r.effort.value;
    console.log("Run on: " + r.model + " (" + e + ")");
    console.log("Why: " + r.reason);
    console.log("Profile: " + r.profile);
  };
  if (opts.text.length) run(opts.text.join(" "));
  else {
    let stdin = "";
    process.stdin.on("data", (c) => (stdin += c)).on("end", () => run(stdin));
  }
}
