"use strict";

// Lightweight model routing: pick which of the user's models runs a prompt, at what
// effort, with a one-line reason. Deterministic rules table; no network calls.
// Also builds the interview question "Which model will run this?" from models detected
// on the machine (best effort, no network).
// usage: node scripts/route-model.js --task-file <path> | node scripts/route-model.js [--host <model>] [--models a,b] [--json]
// Task text is read from stdin (e.g. a quoted heredoc); argv text still works.

const { spawnSync } = require("node:child_process");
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
  // local models with no recognizable family: no generic thinking toggle, use the model default.
};

// First matching rule wins; order matters.
const TASK_TYPES = [
  { type: "long-context", re: /\b(whole (repo|repository|codebase|book|document|report)|entire (repo|repository|codebase|document|report)|large (codebase|document|dataset)|long[- ]context|hundreds of (files|pages)|across all files|audit the (repo|codebase))\b/i,
    reason: "long-context: prefer a model with strong long-context recall" },
  { type: "cheap/bulk", re: /\b(bulk|batch|classif(y|ication)|label(l?ing)?|extract (fields|entities)|translat(e|ion)|summari[sz]\w*|triage|for each (row|item|record)|csv|thousands? of)\b/i,
    reason: "cheap/bulk: a local or low-cost model at low effort is enough" },
  { type: "quick edit", re: /\b(rename|typo|reword|one[- ]liner|small (fix|change|edit)|quick (fix|edit)|tweak|fix (the )?(lint|formatting)|bump)\b/i,
    reason: "quick edit: a fast model at low effort; deep reasoning adds latency, not quality" },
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
  const localId = local || /^local\//.test(id);
  if (localId) id = id.replace(/^local\//, "");
  const provider = id.includes("/") ? id.split("/")[0] : "";
  if (Object.hasOwn(FAMILIES, provider)) return provider;
  const s = id.toLowerCase();
  if (/claude/.test(s)) return "anthropic";
  if (/(^|\/)chatgpt|(^|[^a-z])gpt(?!q)|^o\d/.test(s)) return "openai";
  if (/gemini/.test(s)) return "google";
  if (/grok/.test(s)) return "xai";
  if (/qwen/.test(s)) return "qwen";
  if (/deepseek/.test(s)) return "deepseek";
  if (/kimi/.test(s)) return "moonshot";
  if (/glm/.test(s)) return "zhipu";
  return localId ? "local" : "unknown";
}

function normalizeModel(entry) {
  const m = typeof entry === "string" ? { id: entry } : { ...entry };
  m.local = Boolean(m.local) || /^local\//.test(m.id) || m.family === "local";
  m.family = typeof m.family === "string" && Object.hasOwn(FAMILIES, m.family) ? m.family : familyOf(m.id, m.local);
  return m;
}

const MAX_INTERVIEW_OPTIONS = 5;
// Anchor ids placed above the family headings in references/runtime/model-profiles.md.
const PROFILE_ANCHORS = {
  anthropic: "anthropic", openai: "openai", google: "google", xai: "xai", qwen: "qwen",
  deepseek: "deepseek", moonshot: "kimi", zhipu: "glm", local: "local",
};
const CATALOG_DEFAULTS = () => DEFAULT_MODEL_CATALOG.map((m) => normalizeModel({ id: m.id }));

// CLI on PATH -> the model family it usually runs. opencode is multi-provider, so it is
// only reported as present.
const CLI_MODELS = {
  claude: "anthropic/claude-sonnet-5-5",
  codex: "openai/gpt-6.3-astra",
  gemini: "google/gemini-4-carbon",
  agy: "google/gemini-4-carbon",
  grok: "xai/grok-4.7",
  kimi: "moonshot/kimi-k3.1-pro",
};

function defaultRun(cmd, args) {
  const r = spawnSync(cmd, args, { encoding: "utf8", timeout: 3000 });
  return r.status === 0 ? r.stdout || "" : null;
}

// Best-effort local detection. run(cmd, args) returns stdout on success, null otherwise.
function detectModels({ host, run = defaultRun } = {}) {
  const found = [];
  const add = (m) => { if (!found.some((f) => f.id === m.id)) found.push(m); };
  if (host) add(normalizeModel({ id: host, host: true }));
  for (const [cli, id] of Object.entries(CLI_MODELS)) {
    if (run("sh", ["-c", "command -v " + cli]) !== null) add(normalizeModel({ id, via: cli }));
  }
  if (run("sh", ["-c", "command -v opencode"]) !== null) add(normalizeModel({ id: "opencode", via: "opencode" }));
  const ollama = run("ollama", ["list"]);
  if (ollama) {
    for (const line of ollama.split("\n").slice(1)) {
      const name = line.trim().split(/\s+/)[0];
      if (!name) continue;
      const existing = found.find((f) => f.id === "local/" + name);
      if (existing) existing.via = "ollama";
      else add(normalizeModel({ id: "local/" + name, local: true, via: "ollama" }));
    }
  }
  return found;
}

// Options for the interview question: recommended first, then the rest.
function interviewOptions(text, available) {
  const models = available && available.length ? available.map(normalizeModel) : CATALOG_DEFAULTS();
  const host0 = models.find((m) => m.host);
  const pick = route(text, models, host0 && host0.id);
  // At most 5 options: the recommended pick first, then the strongest other models,
  // one per family. The user can always type a model that is not listed.
  const score = (m) => (DEFAULT_MODEL_CATALOG.find((c) => matches(m, c.id)) || { reasoning: 0 }).reasoning;
  const chosen = models.find((m) => m.id === pick.model) || models[0];
  // Keep the host model even when it shares a family with the pick.
  const host = models.find((m) => m.host && m.id !== chosen.id);
  const families = new Set(host ? [chosen.family, host.family] : [chosen.family]);
  const rest = host ? [host] : [];
  for (const m of [...models].sort((a, b) => score(b) - score(a))) {
    if (rest.length >= MAX_INTERVIEW_OPTIONS - 1) break;
    if (m.id === chosen.id || (host && m.id === host.id) || families.has(m.family)) continue;
    families.add(m.family);
    rest.push(m);
  }
  const options = [{ id: chosen.id, recommended: true }, ...rest.map((m) => ({ id: m.id, recommended: false }))];
  return {
    question: "Which model will run this?",
    options,
    other: "Or type another model.",
    pick,
    detected: Boolean(available && available.length),
  };
}

function classifyTask(text) {
  const coding = TASK_TYPES.find((t) => t.type === "agentic coding").re;
  // A coding request that merely mentions summarizing or triage is still coding.
  const hit = TASK_TYPES.find((t) => t.re.test(text) && !(t.type === "cheap/bulk" && coding.test(text)));
  return hit || DEFAULT_TYPE;
}

function effortFor(model, wanted) {
  const fam = FAMILIES[model.family];
  if (!fam) return { setting: "effort", value: "default" };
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

// A plain bug fix without a complexity signal does not need high effort.
const COMPLEX = /\b(intermittent|race|deadlock|flaky|sometimes|across|architecture|security|performance|memory leak|production|bazen)\b|multi[- ]file/i;
const isSimpleFix = (text) => /\b(fix|düzelt)\b/i.test(text) && /\bbugs?\b/i.test(text) && !COMPLEX.test(text)
  && !/\b(implement|build|refactor|migrat(e|ion)|add|write|and)\b/i.test(text);

function route(text, models, host) {
  if (!models || !models.length) models = CATALOG_DEFAULTS();
  models = models.map(normalizeModel);
  text = text || "";
  const task = classifyTask(text);
  const hostModel = host && normalizeModel({ id: host });
  if (hostModel && hostModel.local && task.type === "cheap/bulk") {
    return {
      taskType: task.type,
      model: hostModel.id,
      family: hostModel.family,
      effort: effortFor(hostModel, EFFORT[task.type]),
      reason: "cheap/bulk: runs on your local host model, so no API cost",
      profile: "references/runtime/model-profiles.md#" + (Object.hasOwn(PROFILE_ANCHORS, hostModel.family) ? PROFILE_ANCHORS[hostModel.family] : "rules-for-every-current-model"),
    };
  }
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
    const score = (m) => (DEFAULT_MODEL_CATALOG.find((c) => matches(m, c.id)) || { reasoning: 0 }).reasoning;
    chosen = [...models].sort((a, b) => score(b) - score(a))[0];
    reason = task.type + ": no preferred model is available; using the strongest available model";
  }
  if (task.type === "cheap/bulk" && (chosen.local || chosen.family === "local")) {
    reason = "cheap/bulk: runs on your local model, so no API cost";
  }
  const simpleFix = task.type === "agentic coding" && isSimpleFix(text);
  if (simpleFix) reason = "agentic coding: a plain bug fix, so medium effort is enough";
  const effort = effortFor(chosen, simpleFix ? "medium" : EFFORT[task.type]);
  return {
    taskType: task.type,
    model: chosen.id,
    family: chosen.family,
    effort,
    reason,
    profile: "references/runtime/model-profiles.md#" + (Object.hasOwn(PROFILE_ANCHORS, chosen.family) ? PROFILE_ANCHORS[chosen.family] : "rules-for-every-current-model"),
  };
}

module.exports = { route, classifyTask, detectModels, interviewOptions, normalizeModel, effortFor };

function parseArgs(argv) {
  const opts = { text: [] };
  // --task-file <path>: read the task from a file instead of argv or stdin.
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--models") {
      const entries = (argv[i + 1] || "").split(",").map((s) => s.trim());
      if (!entries.some(Boolean) || entries.some((s) => s.startsWith("--"))) {
        console.error("--models needs a comma-separated list");
        process.exit(2);
      }
      i++;
      opts.models = entries.filter(Boolean);
    }
    else if (argv[i] === "--host") opts.host = argv[++i];
    else if (argv[i] === "--json") opts.json = true;
    else if (argv[i] === "--task-file") {
      const value = argv[i + 1];
      if (!value || value.startsWith("--")) {
        console.error("--task-file needs a file path");
        process.exit(2);
      }
      opts.taskFile = argv[++i];
    }
    else opts.text.push(argv[i]);
  }
  return opts;
}

if (require.main === module) {
  const opts = parseArgs(process.argv.slice(2));
  const run = (text) => {
    const available = opts.models && opts.models.length
      ? opts.models.map(normalizeModel)
      : detectModels({ host: opts.host });
    const q = interviewOptions(text, available);
    if (opts.json) return console.log(JSON.stringify(q, null, 2));
    const p = q.pick;
    const e = p.effort.value === "default" ? p.effort.setting + "=default" : p.effort.setting + "=" + p.effort.value;
    console.log(q.question + (q.detected ? "" : " (nothing detected; catalog defaults)"));
    for (const o of q.options) console.log("- " + o.id + (o.recommended ? " (Recommended, " + e + ")" : ""));
    console.log(q.other);
    console.log("Why: " + p.reason);
    console.log("Profile: " + p.profile);
    const hostLocal = opts.host && normalizeModel({ id: opts.host }).local;
    if (hostLocal && !available.some((m) => m.via === "ollama")) {
      console.log("Note: no local runtime (ollama) detected; the local host model is listed but was not verified.");
    }
  };
  if (opts.taskFile) {
    // Read-only: the caller owns the file and cleans it up.
    let text;
    try {
      text = require("fs").readFileSync(opts.taskFile, "utf8");
    } catch (err) {
      console.error("cannot read --task-file: " + err.message);
      process.exitCode = 1;
      return;
    }
    run(text);
  }
  else if (opts.text.length) run(opts.text.join(" "));
  else {
    let stdin = "";
    process.stdin.on("data", (c) => (stdin += c)).on("end", () => run(stdin));
  }
}
