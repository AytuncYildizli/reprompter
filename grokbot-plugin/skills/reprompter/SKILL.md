---
name: reprompter
description: |
  Two intents: Improve ("reprompt this") emits a scored spec prompt; Build ("one-shot this") emits a build prompt for a whole app/game/site. Entry point that routes to the reprompter-* mode skills.
  Use when: explicit "reprompt" or "clean up this prompt", "before /goal", "one-shot this", "one-shot a X", "one-shot an X", or "tek promptla". Quoted keywords and ordinary audit, review, research, multi-agent, or parallel implementation requests do not select it.
  Don't use for simple Q&A, casual chat, or execution-only tasks.
  Outputs: structured XML/Markdown prompt + before/after score; /goal command card (Codex/Claude Code/Hermes); a one-prompt build brief for One-Shot.
  Target score: spec >= 7/10.
compatibility: |
  Single mode works on Claude surfaces, OpenClaw, Codex, Grok CLI, and Hermes Agent.
  `/goal` preflight mode works on Codex CLI (any version exposing the `goals` feature), Claude Code CLI v2.1.139+, and Hermes Agent; all three runtimes accept the same `/goal <objective>` shape. Disabled on Claude surfaces without `/goal` support, OpenClaw, and Grok CLI.
metadata:
  author: AytuncYildizli
  version: 14.1.0
---

# RePrompter v14.1.0

> **Your prompt sucks. Let's fix that.** Two intents: improve my prompt, or build this whole thing. Improve turns a rough prompt into a scored structured prompt (or a `/goal` command); Build writes one prompt that builds a whole app, game, or site. If you have more than one model, the interview asks which one will run the prompt.

---

## Two intents

Users learn two sentences. Everything else is machinery underneath them.

| Intent | Trigger | What happens |
|--------|---------|-------------|
| **Improve** — "make my prompt better" | "reprompt this", "clean up this prompt" | Interview → the specifiability router picks the shape: **spec-XML** when the done-state is enumerable up front (bugfix with a repro, endpoint with a contract, bounded feature), **outcome-prose** in the One-Shot shape when done can only be judged against a quality bar (whole product, "like X"), or in the **design-loop** shape when the ask is how a page looks → score (spec-XML only) → output-format step |
| **Build** — "build this whole thing" | "one-shot this", "one-shot a X", "tek promptla", "tek seferde", "vibe a game", "build me a whole app/game/site" | Plain-language interview (max 4) → one done-list build prompt (default; finishes in one session, maximal/loop opt-in) |

**Output formats (Improve):** these apply to **spec-XML results only**; an outcome-prose build brief or a design-loop prompt is delivered as-is. paste (default) · compress to a `/goal <objective>` command (Codex CLI, Claude Code v2.1.139+, Hermes). The `/goal` section below defines that format; its trigger ("before /goal") jumps straight to Improve with that format.

**Specifiability rule (Improve):** the prose shapes (outcome-prose and the design loop) are exempt from every spec-XML rule in this file; see the precedence rule under Shape decision. When the router picks outcome-prose, announce it in one line — "This looks like a whole-product ask — generating an autonomous build prompt; say 'spec' for the structured version." — and switch shapes if the user objects. Outcome-prose always keeps a constraints sentence (the home for "never touch auth"); it is not scored on the six dimensions.

## Don't use when

- User wants a simple direct answer (no prompt generation needed)
- User wants casual chat/conversation
- Task is immediate execution-only with no reprompting step
- User wants an ordinary audit, review, research task, or parallel implementation without prompt improvement or an explicit Reprompter request
- Reprompter-like words appear only in quoted logs, examples, file contents, or discussion
- Scope does not involve prompt design, structure, or orchestration

> Clarification: RePrompter **does** support code-related tasks (feature, bugfix, API, refactor) by generating better prompts. It does **not** directly apply code changes in Single mode. Direct code execution belongs to the coding agent.

---

## Routing

"Below" above means the mode skills. Load exactly one, then follow it:

| Trigger | Load |
|---|---|
| reprompt / improve a prompt (interview, scoring, templates) | `../reprompter-improve/SKILL.md` |
| one-shot / Build triggers only when the message starts with the trigger phrase, `/oneshot`, or `one-shot:`; or Improve's router picks outcome-prose | `../reprompter-oneshot/SKILL.md` |
| `/goal`, `before /goal`, `for /goal`, "Codex /goal", "Claude Code /goal", "Hermes /goal", improve a goal prompt | `../reprompter-goal/SKILL.md`, after `reprompter-improve` |

## Shared references

- `references/proven-results-and-tips.md`: tips, test scenarios.
- `references/original-frontmatter.md`: original frontmatter.
- `../reprompter-improve/references/runtime/model-profiles.md`: per-family model guidance.

