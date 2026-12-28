<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/logo-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="assets/logo.svg">
  <img alt="RePrompter" src="assets/logo.svg" width="440">
</picture>

<br/>

**Your prompt sucks. Let's fix that.**

[![Version](https://img.shields.io/badge/version-14.1.0-0969da)](https://github.com/aytuncyildizli/reprompter/releases)
[![License](https://img.shields.io/github/license/aytuncyildizli/reprompter?color=2da44e)](LICENSE)
[![Tests](https://img.shields.io/badge/tests-186%20passing-2da44e)](#testing)
[![Stars](https://img.shields.io/github/stars/aytuncyildizli/reprompter?style=flat&color=f0883e)](https://github.com/aytuncyildizli/reprompter/stargazers)

> **v14.0.0:** Repromptverse teams, the Workflow `.workflow.js` mode, Reverse extraction, headless-relay delivery, and the flywheel/telemetry machinery are removed; they remain in git history. What stays: Improve (interview → structured prompt → quality score), One-Shot, `/goal` cards, target model profiles, and interview-based model routing.

RePrompter is a prompt engineering skill for AI coding agents. It takes rough, low-quality prompts and transforms them into structured, high-scoring prompts that produce dramatically better results. Templates are aligned with 2026 vendor guidance: clear sectioning, calibrated emphasis, outcome-first instructions, load-bearing constraints, structured-output routing, context budgeting, and tool-description quality. Works with Claude Code, OpenClaw, Codex, Grok CLI, Hermes Agent, or any LLM that accepts structured prompts.

<br/>
<p align="center">
  <img src="assets/demo.gif" alt="RePrompter demo — rough prompt to structured output in 15 seconds" width="720">
</p>

---

## Current models (Dec 2026)

When you name the model that will run the prompt, RePrompter shapes it with that family's official guidance: `references/runtime/model-profiles.md`. Effort and thinking are API settings, so they are suggested outside the prompt, never written into it.

If you don't name a model, the interview asks **"Which model will run this?"** once per session. The options are the host model plus models found on your machine (installed CLIs such as `claude`, `codex`, `gemini`, `grok`, and models from `ollama list`), with the router's pick for the task type marked Recommended. No config file is needed.

| Family | Current models (API id) | Effort / thinking control | Guide |
|---|---|---|---|
| Anthropic | Claude Opus 5.6 (`claude-opus-5-6`), Fable 5.2 (`claude-fable-5-2`), Sonnet 5.6, Haiku 5.5 | `effort` low to max; start at `medium` on Opus 5.6, Sonnet 5.6 and Haiku 5.5, `high` on Fable 5.2 | [Prompting Claude Opus 5.6](https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/prompting-claude-opus-5-6), [best practices](https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/claude-prompting-best-practices) |
| OpenAI | GPT-6.3 Astra (`gpt-6.3-astra`), GPT-6.2 Sol, GPT-6 Luna | reasoning effort low to max | [Using GPT-6.3](https://developers.openai.com/api/docs/guides/latest-model) |
| Google | Gemini 4 Carbon (`gemini-4-carbon`), Neon, Hydrogen; Gemini 3.8 Flash | `thinking_level` | [Gemini thinking](https://ai.google.dev/gemini-api/docs/thinking) |
| xAI | Grok 4.7 (`grok-4.7`) | `reasoning_effort` low, medium, high, xhigh | [Grok 4.7](https://docs.grok.com/developers/models/grok-4.7) |
| Qwen | Qwen4-Max (`qwen4-max`), Qwen4-35B-A3B open weight (`qwen4` on Ollama) | `enable_thinking`, `reasoning_effort` | [Thinking](https://docs.qwencloud.com/developer-guides/text-generation/thinking) |
| DeepSeek | DeepSeek-V4.1-Flash (`deepseek-flash`), DeepSeek-V4-Pro | `thinking` toggle, `reasoning_effort` low, high, max | [Thinking Mode](https://api-docs.deepseek.com/guides/thinking_mode/) |
| Kimi | Kimi K3.1 Pro (`kimi-k3.1-pro`) | hybrid thinking, on by default | [Prompt best practices](https://platform.kimi.ai/docs/guide/prompt-best-practice) |
| GLM | GLM-5.4 (`glm-5.4`) | thinking forced on, `reasoning_effort` low, high, max | [GLM-5.4](https://docs.z.ai/guides/llm/glm-5.4) |

Gemini 4 Argon was deprecated on 15 Dec 2026 and routes to Gemini 4 Carbon. Claude Mythos 5.2 matches Fable 5.2 but is limited to verified organizations.

---

## Two intents

| You say | You get |
|---------|---------|
| **"reprompt this: ..."** — make my prompt better | Interview → the right shape for the job: a structured, scored spec prompt for bounded work, or an autonomous build prompt for whole-product asks (announced, overridable) |
| **"one-shot this: ..."** — build this whole thing | Plain-language interview (max 4 questions) → a prose build prompt that finishes in one session |

**Where the result goes.** Improve outputs can be pasted (default) or, for spec-XML results only, compressed to a `/goal` command (Codex, Claude Code, Hermes). Outcome-prose build briefs and design-loop prompts are delivered as-is.

---

## Improve: a rough prompt becomes a good one

```
Input:  "uhh build a crypto dashboard, maybe coingecko data, add caching, test it too"
Score:  1.6/10
```

```xml
Output: Structured XML prompt with role, context, task, requirements,
        constraints, output format, and success criteria
Score:  9.0/10  (+462%)
```

<details>
<summary>See the full generated prompt</summary>

```xml
<role>
Senior full-stack engineer specializing in real-time dashboard systems,
REST API integration, and cache-aware data pipelines.
</role>

<context>
- Frontend + backend + tests required (cross-layer scope)
- Data source: CoinGecko API (free tier, 30 calls/min rate limit)
- Existing API behavior must be preserved
</context>

<task>
Deliver a real-time crypto dashboard backed by a cache-aware CoinGecko proxy API,
with unit tests for both API and UI, without breaking existing API contracts.
</task>

<requirements>
- Build dashboard UI with loading, error, empty, and stale-data states
- Implement backend CoinGecko proxy with JSON schema validation + configurable cache TTL
- Preserve backward compatibility for all existing API consumers
- Add deterministic unit tests for frontend rendering states and backend edge cases
- Cache must serve stale data on upstream failure (stale-while-revalidate pattern)
</requirements>

<constraints>
- No direct client-side calls to CoinGecko (all traffic through proxy)
- No breaking changes to existing API response fields or status codes
- Mock all external network boundaries in tests
- Rate limit CoinGecko calls to stay within free tier (30/min)
</constraints>

<output_format>
- Backend: /api/prices endpoint returning { prices: [...], cached: bool, updatedAt: ISO }
- Frontend: React component with 5s auto-refresh interval
- Tests: Vitest suite with >=80% branch coverage
</output_format>

<success_criteria>
- Dashboard auto-updates every 5s and shows "stale" indicator when cache is old
- Proxy returns normalized data within 200ms (cache hit) / 2s (cache miss)
- Existing API integration tests still pass with zero modifications
</success_criteria>
```
</details>

| Dimension | Before | After | Change |
|-----------|-------:|------:|-------:|
| Clarity | 3 | 9 | +200% |
| Specificity | 2 | 9 | +350% |
| Structure | 1 | 10 | +900% |
| Constraints | 0 | 8 | new |
| Verifiability | 1 | 9 | +800% |
| Decomposition | 2 | 9 | +350% |
| **Overall** | **1.6** | **9.0** | **+462%** |

> Scores are self-assessed. Treat as directional indicators, not absolutes.

---

## Build: a rough idea becomes a working thing

```
You say:  one-shot this: a first-person shooter like the recent Call of Duty games, in the browser
```

RePrompter asks a few plain questions, then emits one prose build prompt you paste into any coding agent. It names a real reference, staffs the work with a **separate harsh critic** that judges the running artifact (never the builder's summary), and ends on a checkable bar. The image below is one real frame from a single maximal-mode dogfood run — a browser FPS in a self-contained HTML file, textures/models/audio generated in code — captured by the run's own screenshot harness at 1600x900 with device pixel ratio **1** — the image is 1600x900, which is what a 1600x900 viewport produces only at pixel ratio 1. That is the condition behind the `269 FPS` in the corner, and it is the whole point of this release: at the owner's real pixel ratio of 2 the same build did not hold that number. The run itself is not in this repository, so the frame and its stated conditions are what is auditable here; the rest is the maintainer's report. One run's result under stated conditions, not a guarantee for every run:

<p align="center">
  <img src="assets/oneshot-demo.png" alt="One-Shot build result — a browser first-person shooter: industrial warehouse, red-dot rifle viewmodel, enemies, full HUD" width="820">
</p>

Two dogfood runs, same lane:

| Mode | Prompt | Result |
|------|--------|--------|
| Default (one session) | Vampire-Survivors-style browser roguelite | a naive "build me X" prompt produced only scaffolding — a module contract, a build system, a test harness, **no game**; the One-Shot prompt produced a complete playable game (146 kills, level 7, ~70fps with 200+ enemies in an automated soak test driven by the build's own bot — viewport and pixel ratio were not recorded at the time, so by this release's own rule read that frame rate as unverified) |
| Maximal (opt-in) | the CoD-style FPS above | one run: 7 sub-agents in isolated repo copies judged each round against 10 real Call-of-Duty stills; ~11.8k lines / 34 modules. Rough edges remain (see below) |

> Lands at a strong working prototype — expect to keep iterating after it stops. It does **not** produce a shipped AAA title; the FPS above still has rough edges (muzzle-flash bloom, one stray additive box), and the honest close says so up front.

**Credit where the shape came from:** the one-prompt build pattern is [@mattshumer_](https://x.com/mattshumer_)'s — a CoD-like browser FPS from 152 dictated words — reproduced and dissected by [@ziwenxu_](https://x.com/ziwenxu_) as the "Gauntlet Loop" (name a real bar, separate builder from critic, loop on real output). RePrompter's One-Shot template is that shape made fillable, plus the checklist stop so a run ends on its own instead of at your rate limit.

---

## Install

### Claude Code

Recommended: install the Claude Code plugin. One install registers the RePrompter skill namespace; future updates use Claude Code's native plugin update flow.

```text
/plugin marketplace add AytuncYildizli/reprompter
/plugin install reprompter@reprompter
```

If you previously installed `~/.claude/skills/reprompter`, remove that personal copy before using the plugin. Personal skills shadow/duplicate plugin skills, so leaving it in place can make Claude Code load the old copy instead of `/reprompter:reprompter`.

Fallback for copy-based or non-plugin setups:

```bash
mkdir -p skills/reprompter
curl -sL https://github.com/aytuncyildizli/reprompter/archive/main.tar.gz | \
  tar xz --strip-components=1 --exclude='*/grokbot-plugin' -C skills/reprompter
```

Source archives are runtime-only (`.gitattributes` `export-ignore`): they contain `SKILL.md`, `references/`, and `scripts/` but not dev/dist trees like `skills/` (the Hermes-only install package — see [Install paths](#openclaw--codex--grok-cli--hermes-agent)), `plugin/`, `.claude-plugin/`, `benchmarks/`, `assets/`, or `docs/`. Plugin installs use git clone through Claude Code's marketplace flow, so export-ignoring the plugin tree does not affect plugin installs. The archive also carries `grokbot-plugin/`, which that bundle's own upgrade command needs; the `--exclude` above leaves it out, because Codex loads every `SKILL.md` below its skills folder and would list RePrompter five times. Installed an older full copy? It's safe to delete those directories and `grokbot-plugin/` from it — upgrades won't bring them back.

For the `/goal` output format on Claude Code, pin the CLI to **v2.1.139 or later**. `/goal` depends on the hooks layer — if `disableAllHooks` or `allowManagedHooksOnly` is set in `settings.json` the command is unavailable on any version (v2.1.140 only made the failure visible). Managed environments that block hooks should stick to Single mode for goal-shaped work.

```bash
claude --version
# Expect 2.1.139 or later. Upgrade if older.
```

### Staying current (version self-check)

Copy-based RePrompter installs can tell you when they are behind the latest release. Claude Code plugin installs stay silent here because native plugin update detection owns freshness. On the first invocation in a copy-based session, RePrompter runs a **fail-soft** check (`scripts/version-check.js`) that compares your local `SKILL.md` version against the latest GitHub release and prints a notice **only if you're behind** or if an older install left a `grokbot-plugin/` folder to delete (silent otherwise). The result is cached ~24h (keyed by repo), so repeat runs add no latency; the first uncached check waits up to ~3s for GitHub, then fails soft and silent if it can't reach it (a failed lookup is cached ~1h so offline sessions don't repeat the timeout). Disable it entirely with `REPROMPTER_VERSION_CHECK=0`.

The notice's upgrade command is **path-aware**: it re-fetches into the exact directory this skill is installed in, so it works the same whether you run Claude Code (`~/.claude/skills/reprompter`), Codex (`~/.codex/skills/reprompter`), OpenClaw, Grok CLI, or a project-local `skills/reprompter/`. (Hermes installs ship no `scripts/`, so the check doesn't run there — use `hermes skills install` to update.)

Run it manually any time:

```bash
cd skills/reprompter                   # run from the skill's install dir (where scripts/ lives)
node scripts/version-check.js          # prints a notice only if behind or if an old grokbot-plugin/ is left; silent otherwise
node scripts/version-check.js --json   # explicit status: {local, latest, behind, notice}
```

To get nudged at session start (Claude Code, opt-in), add a `SessionStart` hook in `~/.claude/settings.json`:

```json
{
  "hooks": {
    "SessionStart": [
      { "hooks": [ { "type": "command", "command": "node /absolute/path/to/skills/reprompter/scripts/version-check.js" } ] }
    ]
  }
}
```

Because a skill is cached per session, after updating you must start a **new** session for the new version to load.

### OpenClaw / Codex / Grok CLI / Hermes Agent

Root `SKILL.md` is canonical for Claude Code, Codex, OpenClaw, Grok, and direct GitHub browsing. `skills/reprompter/` is the Hermes-only installable package, generated from root and sanitized for Hermes Skills Guard.

Run copy-based installs from the parent directory that contains a cloned or downloaded `reprompter/` folder:

```bash
mkdir -p /path/to/workspace/skills
cp -R reprompter /path/to/workspace/skills/
```

A git clone also holds the packages for the other runtimes (`plugin/`, `skills/`, `grokbot-plugin/`), and Codex would list each one as another RePrompter skill. For Codex, use the tarball command above with `~/.codex/skills/reprompter` as the target, or delete those three folders from the copy.

For Hermes Agent v0.14+, prefer the generated install package so Skills Guard scans only the runtime skill artifact:

```bash
hermes skills install AytuncYildizli/reprompter/skills/reprompter
```

Avoid using the two-part Hermes identifier as the primary install command because it can resolve stale marketplace content:

```bash
hermes skills install AytuncYildizli/reprompter
```

Hermes Agent's default manual skill location is `~/.hermes/skills/reprompter/`. The `skills/` package is excluded from GitHub source archives, so a manual copy needs a **git clone** (or any `hermes skills install` form above), not a tarball/ZIP download:

```bash
git clone https://github.com/AytuncYildizli/reprompter.git
mkdir -p ~/.hermes/skills
cp -R reprompter/skills/reprompter ~/.hermes/skills/
```

For Codex, install or update the CLI and confirm the goals feature is available:

```bash
npm install -g @openai/codex@latest
codex --version
codex features list | grep '^goals'
```

If `goals` is present but disabled, set `features.goals = true` in `~/.codex/config.toml` and start a fresh Codex session before using `/goal`.

### Any LLM

Use `SKILL.md` as the behavior spec. Templates are in `references/`.

---

## Quick Start

**Improve a prompt** — the everyday case. RePrompter picks the shape for the job: a structured, scored spec prompt for bounded work, or an autonomous build prompt for whole-product asks (announced, and you can say "spec" to override).

```
reprompt this: build a REST API with auth and rate limiting
```

**Build a whole thing** — one prompt that makes the app, game, or site. Finishes in one session.

```
one-shot this: a focus timer app like a clean pomodoro tool
```

RePrompter interviews you when interactive clarification is useful, generates the prompt, and (for spec prompts) shows a before/after quality score.

<details>
<summary><strong>Format an Improve result can take</strong> — /goal command</summary>

### `/goal` command format

Use RePrompter before `/goal` whenever the goal is bigger than a single direct instruction. The lane works on **Codex CLI** (any version exposing the `goals` feature), **Claude Code CLI v2.1.139+** (native `/goal` slash command shipped on 2026-05-11), and **Hermes Agent** (persistent goals in the v0.13.0 / 2026.5.7 release). These runtimes shape the command as `/goal <objective>`, so RePrompter first builds the full expanded prompt, then compresses it into a dense copy-pasteable `/goal <summary of expanded prompt>` command. The command should read like a summary of the old long XML prompt, not a tiny rewrite of the rough input.

```
reprompt this for /goal: migrate our billing dashboard to the new API without breaking existing reports
```

Add an explicit runtime marker when you have one — "Codex /goal", "Claude Code /goal", or "Hermes /goal" — otherwise RePrompter will ask. RePrompter then shows a Goal Command Card:

| Field | Example (Claude Code) |
|-------|---------|
| Goal Command | `/goal Migrate billing dashboard API usage to the new API by first mapping current data/report consumers, preserving schemas, filters, exports, scheduled outputs, and historical totals, implementing the smallest compatible adapter changes, adding parity fixtures, and proving compatibility with unit, integration, dashboard smoke, and report export checks.` |
| Compressed From | Expanded RePrompter prompt |
| Objective | Migrate billing dashboard API usage without breaking reports |
| Runtime | Claude Code CLI (≥ v2.1.139) |
| Mode | `/goal preflight` |
| Paste Into | Claude Code TUI prompt, as-is |
| Risk Level | medium |
| Missing Inputs | API contract diff, report smoke path |
| Verification | `npm run check`, dashboard smoke, report export check |
| Quality | 3/10 → 8/10 |

For Codex or Hermes, the Card differs only in the `Runtime` (`Codex CLI` or `Hermes Agent`) and `Paste Into` rows.

Then run the generated command in your chosen runtime:

```
/goal Migrate billing dashboard API usage to the new API by first mapping current data/report consumers, preserving schemas, filters, exports, scheduled outputs, and historical totals, implementing the smallest compatible adapter changes, adding parity fixtures, and proving compatibility with unit, integration, dashboard smoke, and report export checks.
```

On Claude Code (v2.1.139+) the goal is **thread-persistent** — it survives `/resume`, terminal close, and context compaction — and Claude Code's small fast model (Haiku by default; change it with `ANTHROPIC_DEFAULT_HAIKU_MODEL`) checks the completion condition against the transcript after each turn. Use `/goal` to see the status and `/goal clear` to stop; Claude Code has no pause command. On Codex (alpha) the same `/goal <objective>` shape applies once `features.goals = true` in `~/.codex/config.toml` and a fresh session is started. On Hermes Agent, `/goal` is also persistent and supports `/goal status`, `/goal pause`, `/goal resume`, and `/goal clear`; Hermes defaults to a bounded continuation loop and survives `/resume`.

For automation surfaces such as Whip, the same contract is available as a local
runtime command:

```bash
node scripts/goal-command.js \
  --input "migrate our billing dashboard to the new API without breaking reports" \
  --target codex \
  --out-dir /tmp/reprompter-goal
```

It writes `goal-command.json`, `goal-command.txt`,
`goal-command-card.json`, `reprompter-expanded-prompt.md`, and
`compressed-goal-summary.txt`. The command is artifact generation only; it does
not execute `/goal`, dispatch agents, read secrets, or touch production. The same `/goal <objective>` output also pastes directly into Claude Code v2.1.139+ and Hermes Agent — dedicated `--target claude-code` / `--target hermes` switches are planned for a follow-up release; until then the existing `--target codex` artifact text is shape-compatible with both `/goal` surfaces.

</details>

---

## How It Works

### Improve

```
Rough prompt → Input guard → Interview (2-5 questions) → Specifiability router
→ spec-XML (enumerable done-state)  OR  outcome-prose (quality-bar ask, announced)
→ Quality scoring (spec only) → Delta rewrite if < 7/10 → optional output format
```

12 validated templates cover feature, bugfix, refactor, testing, API, UI, design loop, security, docs, content, research, and One-Shot patterns. The router picks spec-XML for bounded work and the One-Shot prose shape for whole-product asks.

### Build

```
Idea → plain-language interview (max 4) → done-list brief → one prompt
```

The prose brief names a real reference, staffs parallel work with a separate harsh critic that judges the running artifact, and ends on a checkable done-list.

---

## Key Features

**Interview → structured prompt → quality score** - The core Improve flow asks a few targeted questions, fills the matching template, and shows a before/after score on six dimensions, with one delta rewrite if the score is below 7/10.

**Target model profiles** - When you name the model that will run the prompt, or pick one in the "Which model will run this?" interview question, the prompt is shaped with that family's official guidance (`references/runtime/model-profiles.md`).

**Model routing** - The interview question offers the host model plus models detected on the machine, with the router's pick for the task type marked Recommended, plus an effort setting and a one-line reason. The model you are already on is recommended whenever it suits the task.

**2026 Template Alignment** - Templates keep validated structure, roles, success criteria, and delta retries while updating contested guidance: XML is the default but not mandatory, schemas route to structured-output APIs when available.

## Privacy

RePrompter never transmits or collects anything from anyone. It writes prompt text to disk only when you run `scripts/goal-command.js` with `--out-dir`.

The single network call in the entire product is the version self-check (`scripts/version-check.js`) querying the GitHub releases API for the latest RePrompter release. It sends no user data and can be disabled with `REPROMPTER_VERSION_CHECK=0`.

## Testing

```bash
npm run check    # 186 tests
npm run test:goal-command  # individual suite example
```

| Suite | Tests |
|-------|------:|
| no-cot-scaffolding | 3 |
| intent-router | 11 |
| capability-policy (model catalog) | 1 |
| route-model | 58 |
| artifact-evaluator | 12 |
| goal-command | 34 |
| version-check | 37 |
| hermes-package | 10 |
| plugin-package | 20 |
| **Total** | **186** |
---

## Compatibility

| Capability | Claude Code | Codex | OpenClaw | Grok CLI | Hermes Agent | Any LLM |
|-----------|:-:|:-:|:-:|:-:|:-:|:-:|
| Single mode | yes | yes | yes | yes | yes | yes |
| `/goal` preflight | yes¹ | yes | - | - | yes² | - |

¹ Claude Code `/goal` requires CLI v2.1.139+ (shipped 2026-05-11) and depends on the hooks layer. Under `disableAllHooks` or `allowManagedHooksOnly` in `settings.json`, `/goal` is unavailable on any version — v2.1.140 only upgraded the failure mode from a silent hang to a clear error message. No config flag needed beyond the version pin in environments that permit hooks; managed environments that block hooks must use Single mode for goal-shaped work.

² Hermes Agent `/goal` is documented in the v0.13.0 / 2026.5.7 release. It uses the same `/goal <objective>` command shape, with `/goal status`, `/goal pause`, `/goal resume`, and `/goal clear` available in the runtime.

---

## Architecture

```
SKILL.md                        # Behavior spec (the product)
references/                     # 12 templates (XML + markdown)
  feature-template.md
  bugfix-template.md
  oneshot-template.md
  ...
  runtime/model-profiles.md     # Per-family prompting guidance
scripts/
  intent-router.js              # Improve vs Build (One-Shot) routing
  goal-command.js               # /goal command card
  artifact-evaluator.js         # Prompt quality scoring
  route-model.js                # Interview model routing + local detection
  capability-policy.js          # Current-model catalog for routing
  version-check.js              # Version self-check
```

---

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). PRs welcome.

## License

[MIT](LICENSE)
