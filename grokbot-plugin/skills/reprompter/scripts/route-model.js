"use strict";

// Lightweight model routing: pick which of the user's models runs a prompt, at what
// effort, with a one-line reason. Deterministic rules table; no network calls.
// Also builds the interview question "Which model will run this?" from models detected
// on the machine (best effort, no network).
// usage: node scripts/route-model.js --type <task type> [--difficulty easy|normal|hard] [--host <model>] [--models a,b] [--json]
// The agent has read the task, so it names the type. Without --type the router guesses the
// type from keywords in the task text (--task-file, argv or stdin), which misreads some wording.

const { spawnSync } = require("node:child_process");
const { DEFAULT_MODEL_CATALOG, idsOf, currentId } = require("./capability-policy");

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
    reason: "agentic coding: a strong tool-using coding model" },
  { type: "reasoning-heavy", re: /\b(prove|proof|analy[sz]e|analysis|trade[- ]?offs?|architecture|design (a|the)|why|root cause|math|theorem|strategy|decide|evaluate)\b/i,
    reason: "reasoning-heavy: a strong reasoning model" },
];
const DEFAULT_TYPE = { type: "general", reason: "general task: a balanced model at its default effort" };

// Preference order per task type, as catalog slots; first model the user has wins.
const PREFERENCE = {
  "cheap/bulk": ["local", "luna", "gemini-flash", "deepseek", "qwen-open", "haiku", "sonnet"],
  "quick edit": ["sonnet", "haiku", "gemini-flash", "luna", "deepseek"],
  "long-context": ["gemini", "kimi", "fable", "opus", "qwen", "astra"],
  "agentic coding": ["opus", "fable", "astra", "grok", "glm", "kimi", "qwen"],
  "reasoning-heavy": ["fable", "astra", "opus", "gemini", "glm", "grok"],
  general: ["sonnet", "astra", "gemini", "opus", "fable"],
};
const preferredIds = (type) => PREFERENCE[type].flatMap((slot) => (slot === "local" ? ["local"] : idsOf(slot)));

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

// CLI on PATH -> the models it can run. opencode is multi-provider, so it is only
// reported as present.
const CLI_MODELS = {
  claude: ["opus", "sonnet"],
  codex: ["astra"],
  gemini: ["gemini"],
  agy: ["gemini"],
  grok: ["grok"],
  kimi: ["kimi"],
};

// Ollama also lists embedding models, which cannot run a prompt.
const EMBEDDING_ONLY = /embed|minilm|(^|\/)bge-/i;

function defaultRun(cmd, args) {
  const r = spawnSync(cmd, args, { encoding: "utf8", timeout: 3000 });
  return r.status === 0 ? r.stdout || "" : null;
}

// Best-effort local detection. run(cmd, args) returns stdout on success, null otherwise.
function detectModels({ host, run = defaultRun } = {}) {
  const found = [];
  const add = (m) => { if (!found.some((f) => f.id === m.id)) found.push(m); };
  if (host) add(normalizeModel({ id: host, host: true }));
  for (const [cli, slots] of Object.entries(CLI_MODELS)) {
    if (run("sh", ["-c", "command -v " + cli]) === null) continue;
    for (const id of slots.map(currentId)) {
      // The host may be the same hosted model under another spelling of its id.
      const model = normalizeModel({ id, via: cli });
      if (!found.some((f) => sameModel(f, model))) add(model);
    }
  }
  if (run("sh", ["-c", "command -v opencode"]) !== null) add(normalizeModel({ id: "opencode", via: "opencode" }));
  const ollama = run("ollama", ["list"]);
  if (ollama) {
    for (const line of ollama.split("\n").slice(1)) {
      const name = line.trim().split(/\s+/)[0];
      if (!name || EMBEDDING_ONLY.test(name)) continue;
      const existing = found.find((f) => f.id === "local/" + name);
      if (existing) existing.via = "ollama";
      else add(normalizeModel({ id: "local/" + name, local: true, via: "ollama" }));
    }
  }
  return found;
}

// Options for the interview question: recommended first, then the rest.
function interviewOptions(text, available, given) {
  const models = available && available.length ? available.map(normalizeModel) : CATALOG_DEFAULTS();
  const host0 = models.find((m) => m.host);
  const pick = route(text, models, host0 && host0.id, given);
  // At most 5 options: the recommended pick first, then the strongest other models,
  // one per family. The user can always type a model that is not listed.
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
  const coding = TASK_TYPES.find((t) => t.type === "agentic coding");
  // "fix the intermittent login failure" is coding although it never says "bug".
  const hardFix = /\bfix\b/i.test(text) && HARD_BUG.test(text) && !/\b(wording|tone|grammar|spelling|phrasing)\b/i.test(text);
  const isCoding = hardFix || coding.re.test(text);
  const hit = TASK_TYPES.find((t) => {
    if (t === coding) return isCoding;
    // A coding request that merely mentions summarizing or triage is still coding.
    if (t.type === "cheap/bulk" && isCoding) return false;
    // A "quick fix" for a bug is not a quick edit.
    if (t.type === "quick edit" && (hardFix || /\bfix\b.*\bbugs?\b/i.test(text))) return false;
    return t.re.test(text);
  });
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

// The same Claude model has several spellings: "us-gov.anthropic.claude-x-v1:0" (Amazon
// Bedrock), "claude-x@20261201" (Vertex AI), "claude-x[1m]" (Claude Code).
function bare(id) {
  const name = id.split("/").pop().toLowerCase();
  if (!/^(?:[a-z-]+\.)*claude-/.test(name)) return name;
  return name.replace(/^.*\bclaude-/, "claude-").replace(/(?:[-@]\d{8})?(?:-v\d+(?::\d+)?)?(?:\[1m\])?$/, "");
}

function matches(model, pref) {
  if (pref === "local") return model.local || model.family === "local";
  return bare(model.id) === bare(pref);
}

// Like matches(), but a local copy is not the hosted model of the same name, and local
// models are told apart by their full id.
const sameModel = (a, b) => a.local === b.local && (a.local ? a.id === b.id : bare(a.id) === bare(b.id));

function findHost(models, id) {
  const host = normalizeModel(id);
  return models.find((m) => m.id === id) || models.find((m) => sameModel(m, host));
}

const catalogEntry = (model) => DEFAULT_MODEL_CATALOG.find((c) => matches(model, c.id)) || { reasoning: 0 };
const score = (model) => catalogEntry(model).reasoning;

// A plain bug fix without a complexity signal does not need high effort.
const COMPLEX = /\b(intermittent(ly)?|races?|deadlock(s|ed)?|flak(y|iness)|memory leaks?|vulnerabilit(y|ies)|sometimes|across|architecture|security|performance|production|bazen)\b|multi[- ]file/i;
// Stricter than COMPLEX, because it decides that a request is coding at all: "intermittent"
// and "flaky" need a failure word nearby, and "race" alone may be a 5K race.
const HARD_BUG = new RegExp([
  /\b(race conditions?|data races?|deadlock(s|ed)?|memory leaks?|security (hole|bug|issue|flaw)s?|vulnerabilit(y|ies))\b/,
  /\b(intermittent(ly)?|flaky)\b.*\b(fail\w*|errors?|crash\w*|tests?|timeouts?|builds?)\b/,
  /\b(fail\w*|errors?|crash\w*|timeouts?)\b.*\bintermittent(ly)?\b/,
].map((re) => re.source).join("|"), "i");
const isSimpleFix = (text) => /\b(fix|düzelt)\b/i.test(text) && /\bbugs?\b/i.test(text) && !COMPLEX.test(text)
  && !/\b(implement|build|refactor|migrat(e|ion)|add|write|and)\b/i.test(text);

const DIFFICULTIES = ["easy", "normal", "hard"];

// The agent's own reading of the task wins; keywords are the fallback.
function assess(text, given = {}) {
  if (given.type) {
    const task = [...TASK_TYPES, DEFAULT_TYPE].find((t) => t.type === given.type);
    return { task, difficulty: given.difficulty || "normal" };
  }
  const task = classifyTask(text);
  const guess = COMPLEX.test(text) ? "hard" : task.type === "agentic coding" && isSimpleFix(text) ? "easy" : "normal";
  return { task, difficulty: given.difficulty || guess };
}

function route(text, models, host, given) {
  if (!models || !models.length) models = CATALOG_DEFAULTS();
  models = models.map(normalizeModel);
  const { task, difficulty } = assess((text || "").replace(/\s+/g, " "), given);
  const listedHost = host && findHost(models, host);
  const hostModel = listedHost || (host && normalizeModel(host));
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
  const prefs = preferredIds(task.type);
  // A free local model first where the list allows one, then a suitable host, then the list.
  let chosen = (prefs.includes("local") && models.find((m) => matches(m, "local")))
    || (listedHost && (task === DEFAULT_TYPE || prefs.some((pref) => matches(listedHost, pref))) && listedHost);
  for (const pref of prefs) {
    if (chosen) break;
    chosen = models.find((m) => matches(m, pref));
  }
  // Nothing from the preference list: fall back to the strongest available by catalog
  // reasoning score, then to the first declared model.
  let reason = task.reason;
  if (!chosen) {
    chosen = [...models].sort((a, b) => score(b) - score(a))[0];
    reason = task.type + ": no preferred model is available; using the strongest available model";
  }
  if (task.type === "cheap/bulk" && (chosen.local || chosen.family === "local")) {
    reason = "cheap/bulk: runs on your local model, so no API cost";
  }
  let wanted = EFFORT[task.type];
  const { startEffort } = catalogEntry(chosen);
  if (wanted === "high" && difficulty === "easy") {
    wanted = "medium";
    reason += "; an easy one, so high effort is not needed";
  } else if (wanted === "high" && difficulty === "normal" && startEffort) {
    wanted = startEffort;
    reason += `; start at ${startEffort} effort, this model's default, and raise it only if the result falls short`;
  }
  const effort = effortFor(chosen, wanted);
  if (effort.value === "high") reason += "; high effort suits this task";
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

const VALUE_OPTIONS = ["--models", "--host", "--type", "--difficulty", "--task-file"];

function parseArgs(rawArgv) {
  const argv = [...rawArgv];
  const opts = { text: [] };
  // --task-file <path>: read the task from a file instead of argv or stdin.
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--") {
      opts.text.push(...argv.slice(i + 1));
      break;
    }
    const inline = /^(--[a-z-]+)=([\s\S]*)$/.exec(argv[i]);
    if (inline && VALUE_OPTIONS.includes(inline[1])) argv.splice(i, 1, inline[1], inline[2]);
    if (argv[i] === "--models") {
      const entries = (argv[i + 1] || "").split(",").map((s) => s.trim());
      if (!entries.some(Boolean) || entries.some((s) => s.startsWith("--"))) {
        console.error("--models needs a comma-separated list");
        process.exit(2);
      }
      i++;
      opts.models = entries.filter(Boolean);
    }
    else if (argv[i] === "--host") {
      const value = argv[++i];
      const trimmed = value === undefined ? "" : value.trim();
      if (value === undefined || trimmed.startsWith("-")) {
        console.error("--host needs a model id");
        process.exit(2);
      }
      opts.host = trimmed;
    }
    else if (argv[i] === "--json") opts.json = true;
    else if (argv[i] === "--type" || argv[i] === "--difficulty") {
      const flag = argv[i];
      const valid = flag === "--type" ? [...TASK_TYPES, DEFAULT_TYPE].map((t) => t.type) : DIFFICULTIES;
      const value = argv[++i];
      if (!valid.includes(value)) {
        console.error(`${flag} must be one of: ${valid.join(", ")}`);
        process.exit(2);
      }
      opts[flag.slice(2)] = value;
    }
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

function listedModels(ids, hostId) {
  const models = ids.map(normalizeModel);
  const host = hostId && findHost(models, hostId);
  if (host) host.host = true;
  return models;
}

if (require.main === module) {
  const opts = parseArgs(process.argv.slice(2));
  const run = (text) => {
    const available = opts.models && opts.models.length
      ? listedModels(opts.models, opts.host)
      : detectModels({ host: opts.host });
    const q = interviewOptions(text, available, { type: opts.type, difficulty: opts.difficulty });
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
  if (opts.type) run("");
  else if (opts.taskFile) {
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
