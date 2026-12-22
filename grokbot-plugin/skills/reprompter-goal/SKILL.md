---
name: reprompter-goal
description: |
  RePrompter Improve output format: compress a finished spec-XML prompt to a `/goal <objective>` command (Codex CLI, Claude Code v2.1.139+, Hermes).
  Use when: "before /goal", "for /goal", "Codex /goal", "Claude Code /goal", "Hermes /goal", or improve a goal prompt.
  Don't use for outcome-prose / One-Shot build briefs (delivered as-is), simple Q&A, or execution-only tasks.
  Outputs: /goal command card (Codex/Claude Code/Hermes).
  Target score: spec >= 7/10.
---

# RePrompter: `/goal` command

> Mode skill of the `reprompter` plugin. Entry/routing: `../reprompter/SKILL.md`. Generate the spec prompt with `../reprompter-improve/SKILL.md`, then apply the format below. Content below is verbatim from root SKILL.md. `scripts/<name>` paths resolve to the bundled `../reprompter/scripts/<name>`.

## Format: `/goal` command (Improve output)

When the user mentions `/goal`, `before /goal`, `for /goal`, "Codex /goal", "Claude Code /goal", "Hermes /goal", or asks to improve a goal prompt, run RePrompter before the goal is submitted.

This lane works on **Codex CLI** (any version exposing the `goals` feature), **Claude Code CLI v2.1.139+** (the release that shipped a native `/goal` slash command on 2026-05-11), and **Hermes Agent** (persistent goals documented in the v0.13.0 / 2026.5.7 release). These runtimes accept the same `/goal <objective>` shape, so the compression flow is identical; only the setup check and a few runtime-specific operational notes differ. If the target runtime is Claude surfaces without `/goal` support, OpenClaw, Grok CLI, Gemini, or another LLM, use Improve (spec-XML) instead; do not emit a `/goal` command for runtimes that have no `/goal` surface.

### Detecting the target runtime

Pick the runtime once, at the start of the lane, and pass it through to the Card:

| User signal | Runtime |
|-------------|---------|
| "Codex /goal", "for Codex /goal", explicit `codex` mention | **Codex CLI** |
| "Claude Code /goal", "/goal in Claude Code", explicit `claude` / `claude-code` mention | **Claude Code CLI (≥ v2.1.139)** |
| "Hermes /goal", "/goal in Hermes", explicit `hermes` / `hermes-agent` mention | **Hermes Agent** |
| Bare "/goal" or "before /goal" with no runtime marker | **ASK** which runtime, with the three options as buttons; default to the user's primary CLI if known from session context |

Process:

1. Treat the input as **Single prompt mode** 
2. Detect the target runtime (table above). Carry the runtime label through the rest of the lane.
3. Render the **Goal Command Card** first, with `Runtime` populated from step 2.
4. Infer the user's real intent from the rough prompt: desired outcome, hidden constraint, success signal, and likely risk.
5. Build the rich expanded prompt first, using the normal RePrompter structure: goal/task, context, assumptions, requirements, constraints, execution notes, and success criteria.
6. Compress that expanded prompt into a dense one-line goal summary. This should feel like a summary of a long XML prompt, not a slightly polished copy of the user's rough sentence. The compression rule is identical across runtimes — both Codex's alpha `/goal` and Claude Code's v2.1.139+ `/goal` consume `<objective>` as a single argument.
7. Generate an exact copy-paste command: `/goal <summary of expanded prompt>`.
8. Do not put the full XML or Markdown document after `/goal`; only the compressed summary belongs in the command.
9. Include the expanded prompt basis after the command so the user can inspect what was compressed or send it as a follow-up normal message after the goal is set.
10. Tell the user to run the exact `/goal <summary of expanded prompt>` command in the runtime chosen at step 2.
11. Do not claim RePrompter can automatically intercept `/goal`; slash commands are user-invoked in both Codex and Claude Code unless the local runtime adds a separate hook.

### Goal Command Card

Both runtimes shape the slash command as `/goal <objective>`. Render this card before the generated command:

| Field | Content |
|-------|---------|
| Goal Command | Exact one-line `/goal <summary of expanded prompt>` command |
| Compressed From | `Expanded RePrompter prompt` |
| Objective | One sentence naming the reprompted intent the runtime should pursue |
| Runtime | `Codex CLI`, `Claude Code CLI (≥ v2.1.139)`, or `Hermes Agent` — whichever was detected in step 2 above |
| Mode | `/goal preflight` |
| Paste Into | Codex TUI prompt, Claude Code TUI prompt, or Hermes TUI prompt, as-is |
| Risk Level | `low` / `medium` / `high`, based on blast radius |
| Missing Inputs | Up to 3 unresolved unknowns; use documented assumptions for reasonable defaults and write `none` when the prompt is ready |
| Verification | 2-4 checks the agent should run while pursuing the goal |
| Quality | Before score → after score, with the weakest remaining dimension |

Then output:

```text
/goal {dense single-line summary of the expanded prompt}
```

Then show the expanded prompt basis:

```xml
<goal>{specific outcome}</goal>
<context>
- {known repo/runtime/user context}
</context>
<assumptions>
- {reasonable default applied because this autonomous goal should not block on a low-value question}
</assumptions>
<requirements>
- {measurable requirement}
</requirements>
<constraints>
- {boundary or non-goal}
</constraints>
<execution_notes>
- Start with discovery before edits.
- Keep changes scoped and reversible.
- Run the verification checks listed in the Goal Command Card.
</execution_notes>
<success_criteria schema_version="1">
  <criterion id="{kebab-case-id}" verification_method="manual">
    <description>{testable pass condition}</description>
  </criterion>
</success_criteria>
```

### Runtime-specific operational notes

The compression flow is shared, but the two `/goal` surfaces have small behavioral differences worth surfacing in the expanded prompt's `<execution_notes>` block:

**Claude Code CLI (≥ v2.1.139)**:
- `/goal` sets a **thread-level persistent objective** that survives `/resume`, terminal close, and context compaction. Only one goal per session — setting a new `/goal` replaces the previous one.
- After each turn, Claude Code's small fast model checks the completion condition against the transcript. If not met, the runtime triggers another turn without user input. The model is Claude Code's choice, not RePrompter's: it is Haiku by default, and the user can change it with `ANTHROPIC_DEFAULT_HAIKU_MODEL` (this also changes the `haiku` alias and background tasks such as session titles).
- The evaluator only judges what Claude **surfaces in the transcript**, so the expanded prompt should require the agent to print artifact paths, file contents, or test results — proof must be visible.
- Controls: `/goal` alone shows the status, and `/goal clear` removes the goal. There is no pause command: `/goal pause` would be read as a new goal. After closing the session, `claude --resume` brings an active goal back.
- Optional budget constraints (token or wall-clock) prevent runaway costs.
- **`/goal` requires hooks.** When `disableAllHooks` or `allowManagedHooksOnly` is set in `settings.json`, `/goal` is unavailable. v2.1.139 silently hung in this case; v2.1.140 changed the failure mode to a clear error message but did **not** make `/goal` work under those settings. If you operate in a managed environment that blocks hooks, the `/goal` preflight lane cannot run on Claude Code until hooks are permitted — use Single mode in that case.

**Codex CLI**:
- `/goal` is an experimental alpha feature gated by `features.goals = true` in `~/.codex/config.toml`. The local alpha binary exposes `Usage: /goal <objective>`, `ThreadGoal.objective`, `tokenBudget`, `/goal pause`, `/goal resume`, and `/goal clear`.
- Codex's `/goal` is invoked the same way (`/goal <objective>`), but config-gated — a fresh session is required after enabling.

**Hermes Agent**:
- `/goal` sets a persistent objective that continues across turns until the runtime's goal judge considers it complete, the user pauses/clears it, or the configured turn budget is reached.
- Goal state survives `/resume`, and user messages preempt the continuation loop.
- Useful controls: `/goal status`, `/goal pause`, `/goal resume`, and `/goal clear`.
- Default continuation budget is bounded (`goals.max_turns`, documented default 20), so the expanded prompt should make success criteria and verification visible.
- Hermes supports `/goal` in both CLI and messaging-command surfaces; RePrompter still only emits the copy-paste command and does not intercept slash commands.

The Card's `Risk Level` and `Verification` fields apply equally to all supported `/goal` runtimes.

### Setup check

Pick the block matching the detected runtime.

**Codex CLI**:

```bash
npm install -g @openai/codex@latest
codex features list | grep '^goals'
```

If the feature exists but is disabled, configure:

```toml
[features]
goals = true
```

Then start a fresh Codex session so the slash-command surface reloads.

**Claude Code CLI**:

```bash
claude --version
# Expect "2.1.139" or later. If older, upgrade:
#   curl -sL https://claude.ai/install.sh | bash
# or follow the install path you used originally.
```

No config flag is required — `/goal` is enabled by default once Claude Code is at v2.1.139 or later. However, `/goal` depends on Claude Code's hooks layer: if `disableAllHooks` or `allowManagedHooksOnly` is set in `~/.claude/settings.json`, the command is unavailable on any version. v2.1.139 silently hung in that case; v2.1.140 surfaces a clear error message instead. Upgrading does **not** re-enable `/goal` under hook-blocking settings — permitting hooks is the only way to use `/goal` on Claude Code. Managed environments that block hooks should use Single mode for goal-shaped work.

**Hermes Agent**:

```bash
hermes --version
# Expect a release with persistent goals support (v0.13.0 / 2026.5.7 or later).
```

No feature flag is required for normal `/goal` use. Optional tuning lives in Hermes config:

```toml
[goals]
max_turns = 20
```
