---
name: reprompter
description: |
  Two intents: Improve ("reprompt this") emits a scored spec prompt; Build ("one-shot this") emits a build prompt for a whole app/game/site.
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
- `/goal` is an experimental alpha feature gated by `features.goals = true` in `Codex config file`. The local alpha binary exposes `Usage: /goal <objective>`, `ThreadGoal.objective`, `tokenBudget`, `/goal pause`, `/goal resume`, and `/goal clear`.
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
Install or update Codex CLI using the official package manager instructions.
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
#   Use the official Claude Code installer for your platform.
# or follow the install path you used originally.
```

No config flag is required — `/goal` is enabled by default once Claude Code is at v2.1.139 or later. However, `/goal` depends on Claude Code's hooks layer: if `disableAllHooks` or `allowManagedHooksOnly` is set in `Claude Code settings file`, the command is unavailable on any version. v2.1.139 silently hung in that case; v2.1.140 surfaces a clear error message instead. Upgrading does **not** re-enable `/goal` under hook-blocking settings — permitting hooks is the only way to use `/goal` on Claude Code. Managed environments that block hooks should use Single mode for goal-shaped work.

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

---

## Intent: Improve (Single prompt)

### Shape decision (specifiability router)

Before the template pick, decide the OUTPUT SHAPE from the interview:

**Default is spec-XML.** Only switch to outcome-prose on a STRONG whole-product signal, and when in doubt, stay spec-XML — a scored structured prompt is never the wrong answer for a coding task, and it is what "reprompt this" has always produced.

- **Spec-XML (default)** — any bounded change (bugfix, endpoint, refactor, a feature in named files), anything with an enumerable done-state, and anything ambiguous. Scored on the six dimensions, exactly as always.
- **Outcome-prose (only on a strong signal)** — the ask is to build a WHOLE product or artifact from near-zero (a whole app/game/site/deck), OR it names a real product as the quality bar for a from-scratch build ("build me X like Linear"). Then emit the One-Shot three-paragraph shape (`references/oneshot-template.md`), including its constraints sentence for load-bearing negatives ("never touch auth"). **Announce and offer the exit:** "This looks like a whole-product build — I'll write an autonomous build prompt; say 'spec' for the structured, scored version instead." The user's override always wins. Outcome-prose is not scored on the six dimensions. **This is the same artifact the Build intent produces** — an Improve ask that is really a whole-product build and the Build intent converge on one prose brief, deliberately; there is no separate Improve-only build shape to disambiguate.
- **Design-loop prose (a page judged by how it looks)** — the ask is how a page looks: a redesign, a landing page, the visual layer of a dashboard. Emit `references/design-loop-template.md` instead of spec-XML, because a design pass needs a direction and a critic, not a spec to satisfy. Like outcome-prose, it is not scored on the six dimensions.

**Precedence: the prose shapes are exempt from every spec-XML rule in this file.** One-Shot outcome-prose and the design loop take no base tags, none of the template fields, no `<success_criteria>` block, no score, no evaluator loop, and no `/goal` compression. Wherever another section says "all templates", "every prompt", "always" or "both modes" about structure or scoring, it means every spec-XML prompt.
- **Mixed asks** (a *bounded* change described with a reference, e.g. "add a settings page like Linear's to our app") are spec-XML: the reference informs the requirements, it does not trigger a from-scratch build. When genuinely unsure which one an ask is, ask one discriminator question — "a fresh build, or a change to something that exists?" — and default to spec-XML on a fresh session with no answer.

### Process

1. **Receive raw input**
2. **Input guard** — if input is empty, a single word with no verb, or clearly not a task → ask the user to describe what they want to accomplish
   - Reject examples: "hi", "thanks", "lol", "what's up", "good morning", random emoji-only input
   - Accept examples: "fix login bug", "write API tests", "improve this prompt"
3. **Quick Mode gate** — under 20 words, single action, no complexity indicators → generate immediately. A quick-mode task is bounded by definition, so it is always spec-XML; the shape decision does not run on this path (there is nothing whole-product about a sub-20-word atomic task).
4. **Smart Interview** — use `AskUserQuestion` with clickable options (2-5 questions max, plus the model question when no target model is named) for interactive Single mode. For prompts destined for autonomous execution (the `/goal` lane), skip questions with reasonable defaults and emit an `<assumptions>` block the user can veto before running.
6. **Generate + Score** — **if the shape decision above chose outcome-prose or the design loop, skip this step's scoring**: emit the One-Shot prose brief (`references/oneshot-template.md`) or the design-loop prompt (`references/design-loop-template.md`) and stop. Neither prose shape is scored on the six dimensions. Otherwise (spec-XML) apply the template and show before/after quality metrics. Generated prompts include a `<success_criteria schema_version="1">` block with 3-6 `<criterion>` entries. Each criterion has `id` (kebab-case slug, unique in block), `verification_method` (`rule` | `llm_judge` | `manual`), a one-sentence `<description>`, and — depending on method — an inline `<rule type="regex|predicate">` or `<judge_prompt>` (neither for `manual`). Schema of record: `references/outcome-schema.md`.
7. **Single-pass evaluator** — run self-eval rubric and do one delta rewrite if score < 7

**Why criteria are emitted:** so every prompt carries its own testable assertions.

### Generate after interview

After interview completes, immediately:
1. Select template based on task type
2. Generate the full polished prompt
3. Show quality score (before/after table) for spec-XML. Outcome-prose and design-loop prompts are delivered unscored.
4. Ask if user wants to execute or copy
5. For the target model (named by the user, or chosen in the "Which model will run this?" question), apply `references/runtime/model-profiles.md` to the emitted prompt (no CoT scaffolding, outcome over procedure, delegation as expectation-setting); mention any API setting such as effort outside the copyable prompt. For Opus 5.6, also follow its own subsection there: it says what to leave out of the template and when to add a line.

```
❌ WRONG: Ask interview questions → stop
✅ RIGHT: Ask interview questions → generate prompt → show score → offer to execute
```

### Interview questions

Ask via `AskUserQuestion`. **Max 5 questions total**, plus the model question below when no target model is named.

**Standard questions** (priority order — drop lower ones if task-specific questions are needed):
1. Task type: Build Feature / Fix Bug / Refactor / Write Tests / API Work / UI / Design loop / Security / Docs / Content / Research
2. Motivation: User-facing / Internal tooling / Bug fix / Exploration / Skip *(drop first if space needed)*
3. Output format: XML Tags / Markdown / Plain Text / JSON *(drop first if space needed)*
4. Which model will run this? Only when the user has not named a target model. At most 5 options, the router's pick marked Recommended first, one per model family (the host model is kept even if it shares a family with the recommended pick); the user can type another model. Asked once per session. See "Model routing (interview question)".

**Task-specific questions** (required for compound prompts — replace lower-priority standard questions):
- Extract keywords from prompt → generate relevant follow-up options
- Example: prompt mentions "telegram" → ask about alert type, interactivity, delivery
- **Vague prompt fallback:** if input has no extractable keywords (e.g., "make it better"), ask open-ended: "What are you working on?" and "What's the goal?" before proceeding

### Single mode pattern pack (Microsoft-inspired)

Apply these patterns to spec-XML output, for every spec-XML prompt. The prose shapes (One-Shot outcome-prose and the design loop) skip the spec contract and the evaluator loop.

1. **Intent router** — map task to template with explicit priority rules
2. **Constraint normalizer** — convert vague goals into measurable requirements/limits
3. **Spec contract** — enforce role/context/task/requirements/constraints/output/success structure
4. **Evaluator loop** — score clarity/specificity/structure/constraints/verifiability/decomposition; if score < 7, produce one delta rewrite

This keeps Single mode deterministic and compatible across Claude, OpenClaw, and Codex runtimes.

### Quick mode

#### ⚠️ Force interview signals (check first)

**If ANY of the following signals are present, SKIP Quick Mode and go directly to interview — no exceptions:**

| Signal category | Keywords / patterns |
|----------------|---------------------|
| **Scope keywords** | system, platform, service, pipeline, dashboard, module, suite, management |
| **Ownership / existing state** | our, existing, the current, fresh, updated |
| **Integration verbs** | integrate, merge, connect, combine, sync |
| **Compound tasks** | "and", "plus", "also", "as well as" |
| **State management** | track, sync, manage |
| **Vague modifiers** | better, improved, some, maybe, kind of |
| **Ambiguous pronouns** | "it", "this", "that" without a clear referent in the same sentence |
| **Comprehensiveness** | comprehensive, complete, full, end-to-end, overall |

**Clause detection:** Treat any prompt with two or more independent clauses (comma-separated actions, semicolon-joined tasks, or consecutive imperative verbs) as a compound task — force interview.

**Broad-scope noun enforcement (`count_distinct_systems()`):** Count the number of distinct systems/modules implied by broad-scope nouns (system, module, suite, platform, pipeline, dashboard, management). If count >= 1 AND the prompt does not name a single, specific identifier — force interview.

#### Enable Quick Mode (only when NO force-interview signals are present)

Enable when ALL true:
- < 20 words (excluding code blocks)
- Exactly 1 action verb from: add, fix, remove, rename, move, delete, update, create
- Single target (one specific, named file, component, or identifier — NOT a broad-scope noun such as system, module, suite, or management)
- No conjunctions (and, or, plus, also)
- No vague modifiers (better, improved, some, maybe, kind of)

### Task types & templates

Detect task type from input. Each type has a dedicated template in `references/`:

| Type | Template | Use when |
|------|----------|----------|
| Feature | `feature-template.md` | New functionality (default fallback) |
| Bugfix | `bugfix-template.md` | Debug + fix |
| Refactor | `refactor-template.md` | Structural cleanup |
| Testing | `testing-template.md` | Test writing |
| API | `api-template.md` | Endpoint/API work |
| UI | `ui-template.md` | UI components (built to a spec) |
| Design loop | `design-loop-template.md` | how a page **looks**: direction, screenshot critique, fix loop |
| Security | `security-template.md` | Security audit/hardening |
| Docs | `docs-template.md` | Documentation |
| Content | `content-template.md` | Blog posts, articles, marketing copy |
| Research | `research-template.md` | Analysis/exploration |
| One-Shot | `oneshot-template.md` | One prompt that builds a whole app/game/site - finishes in one session by default |

**Priority** (most specific wins): api > security > design-loop > ui > testing > bugfix > refactor > content > docs > research > feature. Design-loop beats ui because the two answer different questions: reach for `design-loop-template.md` when the ask is about how a whole page **looks** ("redesign our landing page", "this looks like AI slop", "make the marketing site not templated"), and for `ui-template.md` when the ask is a component built to a spec (props, variants, states). A bounded change inside an existing visual direction is still spec-XML, not the design loop.

**How it works:** Read the matching template from `references/{type}-template.md`, then fill it with task-specific context. Templates are NOT loaded into context by default — only read on demand when generating a prompt. If the template file is not found, fall back to the Base XML Structure below.

> To add a new task type: create `references/{type}-template.md` following the XML structure below, then add it to the table above.

### Base XML structure

All templates follow this core section structure (8 required fields). XML is the default emitted format; Markdown headers are equally valid when requested by the user or runtime. Use as fallback if no specific template matches:

```xml
<role>{Expert role matching task type and domain}</role>

<context>
- Working environment, frameworks, tools
- Available resources, current state
</context>

<task>{Clear, unambiguous single-sentence task}</task>

<motivation>{Why this matters — priority, impact}</motivation>

<requirements>
- {Specific, measurable requirement 1}
- {At least 3-5 requirements}
</requirements>

<constraints>
- {Load-bearing boundary or limit}
- {What to do instead of an unsafe or out-of-scope action}
</constraints>

<output_format>{Expected format, structure, length. If the target runtime supports structured-output APIs, name the shape here and enforce it through the API; embed full schemas only as fallback.}</output_format>

<success_criteria schema_version="1">
  <criterion id="no-regression" verification_method="rule">
    <description>Output does not reintroduce the original error signature.</description>
    <rule type="regex"><![CDATA[^(?!.*TypeError: cannot read property 'id' of undefined).*$]]></rule>
  </criterion>
  <criterion id="guards-null-user" verification_method="llm_judge">
    <description>Fix guards against the null-user edge case from the bug report.</description>
    <judge_prompt><![CDATA[Does the diff check that `user` is non-null before reading `user.id`? Reply pass or fail.]]></judge_prompt>
  </criterion>
  <criterion id="regression-test-added" verification_method="manual">
    <description>At least one regression test covers the previously failing scenario.</description>
  </criterion>
</success_criteria>
```

(The Base XML `<success_criteria>` example above matches the v1 schema in `references/outcome-schema.md`; real generated prompts should adapt the `id`s, descriptions, and rules to the task at hand.)

### Project context detection

Auto-detect tech stack from current working directory ONLY:
- Scan `package.json`, `tsconfig.json`, `prisma/schema.prisma`, etc.
- Session-scoped — different directory = fresh context
- Opt out with "no context", "generic", or "manual context"
- Never scan parent directories or carry context between sessions

## Intent: Build (One-Shot)

For "one-shot this", "one-shot a X", "tek promptla", "tek seferde", "vibe a game", "build me a whole app/game/site" — the user wants **the whole thing built**, not a prompt they will hand to themselves. It emits one build prompt. The One-Shot lane applies only when the message starts with one of these trigger phrases (the list is illustrative; the intent router also accepts aliases such as `one shot this`, `one-shot prompt`, `tek prompt ile`, `vibe code a`), with `/oneshot` (followed by whitespace or the end of the message), or with `one-shot:`; a trigger phrase that appears later in the message (quoted, explained, or mid-sentence) stays in Improve.

Full template, interview, bracket-filling rules, and worked example: `references/oneshot-template.md`. Read it when this intent triggers.

The shape in brief — three prose paragraphs, no XML. This describes **default mode**; maximal mode replaces paragraph 3's checklist with the unreachable reference as its only bar and has no done-list at all:

1. **What good looks like** — a real named reference (never "AAA"/"polished", which let the model pick its own generous bar), one phrase of what quality means here, two seed work areas, then "anything you could think of" so the model enumerates the rest itself.
2. **Who does the work** — get one end-to-end slice running first, then expand; work independent areas in parallel where that helps, starting a helper only for an area that can proceed on its own and no more helpers than there are such areas, integrating as you go. A **separate** helper checks each piece and is told to be a harsh critic, not an encouraging one, and it writes and calibrates its own checks. Never let a builder grade its own work - self-graded work always passes. On a runtime with no helper mechanism, swap both helper sentences for an explicit hostile self-review pass and say it is weaker; never leave a prompt demanding a separate checker where none can exist.
3. **When it is done** (default mode) — a 5-12 item done-list, each item checkable by looking at the built thing, each closable as "not possible in {stack}, because X" only when genuinely impossible, or recorded unverified when a named measurement condition cannot be reproduced. The checker confirms items on the real running artifact, never on the builder's summary, and a final smoothing pass reconciles the separately built pieces before stopping. Plus the stack, which is the only technical instruction and shapes the result more than it looks like it will.

### When the thing is a page rather than a program

If the ask is that something **look designed rather than generated** — a landing page, a marketing site, a redesign, the visual layer of a dashboard — read `references/design-loop-template.md` and emit its loop instead of the checklist body. It is the same Build intent with a different critic: the bar is pixels, not tests.

Two rules from that template carry regardless of which body you emit, because a design pass fails on them first:

- **Look for material that already exists before proposing a direction.** Brand boards, mockups, illustrations, copy decks, prior versions in git history, the product's own names for things. In the run the template is written from, a whole cycle was spent inventing a direction while a board, a copy deck and an original mascot sat unused in a directory the owner named when asked; the version that worked was ported, not designed. Port the look, but check every claim in found copy against what the code does — in that same run the deck described a product the code did not implement, and the page shipped claims the repo contradicts.
- **Never spend a free choice on an adjective.** "Premium", "editorial", "high-end" and "museum quality" each point at one specific look regardless of subject, so they produce the templated result they were meant to avoid. Direction comes from the subject's own world - its materials, its jargon, its jokes.

Note that `references/ui-template.md` is a different job: that one builds a component to a spec (props, variants, accessibility). This one decides how the thing looks.

One-Shot output is **not scored** on the six dimensions - it is a prose build brief, not a structured prompt. Its bar in default mode is the checklist: 5-12 items, every one checkable by looking at the built thing. Maximal mode has no checklist by design.

Hard rules for this lane:

- **Never add `ultracode` or "/loop until perfect" on your own initiative.** Those are burn switches: an unbounded run against an unreachable bar never decides it is finished, so it runs for hours until someone stops it, and depending on the plan it can consume session or weekly caps. Default mode finishes inside one normal session. When the user does opt into maximal, the loop keywords are allowed as the runtime line only, and that line must repeat the prose's own stopping criterion with the same filled-in reference — never a different bar ("until it's perfect"), a checklist, or a deadline, each of which is a second stopping test that outlives the first.
- **Maximal mode is opt-in**, chosen by the user in the interview, and when chosen you state the limit cost in one plain sentence before the prompt.
- **Name the conditions for any measured item, and only conditions the checker can set itself.** "60fps" is not checkable; "60fps at 1600x900 with pixel ratio emulated to 2 and 40 enemies" is. Unstated conditions get filled in with whatever is easiest — one run reported every budget met at pixel ratio 1 and froze on the owner's pixel-ratio-2 screen. Owner-hardware conditions the checker cannot control make an item uncheckable again. This applies in both modes and to items the building agent adds itself, and when the real conditions cannot be reproduced the item is recorded unverified, never passed under easier ones.
- **Calibrate any scripted or measured check before trusting it**, against something known-good and something known-bad — in both modes. When a builder claims done but the artifact still looks wrong, suspect the check first: measuring the wrong property, a global average hiding one bad element, a pass that is necessary but not sufficient, or an instrument heavy enough to distort what it measures.
- **Maximal mode needs a babysitter.** In the one long run on record it stalled at the end of each turn with its own next prompt unsent, waiting for a keypress; context filled before quota did on that plan, though a smaller plan will hit quota first. Plateaus sometimes break after a reframing, so decide whether to continue on a measured gate rather than elapsed hope, and keep the best *verified* state — the one that passes your final check set, not an older high score under weaker checks.
- **Checklist items are uncapped; polish is not.** A checklist item is worked until it passes. Anything beyond the checklist goes back at most twice, then keep the best attempt and note it. An uncapped "send everything back until it's good" is an unbounded loop even without loop keywords. This is the default-mode contract; maximal deliberately has no polish cap, which is exactly why it is opt-in and costed up front.
- **In default mode the done-list ends the run, not the reference.** "Don't stop until it's as good as {reference}" is unreachable by construction. The reference sets direction; the list sets done. Maximal mode has no done-list and the unreachable reference is deliberately its only bar — that is the mode's mechanism, not an oversight, and it is why maximal must never also carry a checklist.
- **Do not impose a no-libraries or no-downloaded-assets rule** unless the user asks for one. From-scratch is an option, never a default.
- **Plain language in the interview.** Never say "exemplar", "orchestrator", or "termination condition" to the user.
- **Runtime-agnostic.** The prompt body is portable prose. Append at most one runtime line, and only in maximal mode.

---

## Quality scoring

**Always show before/after metrics for spec-XML prompts.** One-Shot outcome-prose and design-loop prompts are not scored.

| Dimension | Weight | Criteria |
|-----------|--------|----------|
| Clarity | 20% | Task unambiguous? |
| Specificity | 20% | Requirements concrete? |
| Structure | 15% | Proper sections, logical flow? |
| Constraints | 15% | Load-bearing boundaries at the right altitude? |
| Verifiability | 15% | Success measurable? |
| Decomposition | 15% | Work split cleanly? (Score 10 if task is correctly atomic) |

```markdown
| Dimension | Before | After | Change |
|-----------|--------|-------|--------|
| Clarity | 3/10 | 9/10 | +200% |
| Specificity | 2/10 | 8/10 | +300% |
| Structure | 1/10 | 10/10 | +900% |
| Constraints | 0/10 | 7/10 | new |
| Verifiability | 2/10 | 8/10 | +300% |
| Decomposition | 0/10 | 8/10 | new |
| **Overall** | **1.45/10** | **8.35/10** | **+476%** |
```

> **Bias note:** Scores are self-assessed. Treat as directional indicators, not absolutes.

### Target model profiles

When the user names the model or family that will run the prompt, or picks it in the interview question (Anthropic, OpenAI, Google, xAI, Qwen, DeepSeek, Kimi, GLM, or a local model), or when no question is asked (Quick Mode, `/goal`) and the prompt will run on the host model, read `references/runtime/model-profiles.md` and shape the emitted prompt for that family. Effort and thinking settings are API parameters: suggest them to the user outside the copyable prompt, never inside it. With no known target, emit the normal template unchanged.

### Model routing (interview question)

If the user already named the model or family that will run the prompt, skip this question and use that model. Otherwise, during the Smart Interview, ask one more question: **"Which model will run this?"**
- **Options:** the host model plus models detected on the machine. Where `scripts/` helpers are installed, run `node scripts/route-model.js --type "<task type>" --difficulty <easy|normal|hard> --host "<host model id>"`. You have read the task, so you choose the type: `agentic coding`, `long-context`, `quick edit`, `reasoning-heavy`, `cheap/bulk` or `general`. Use `hard` for work such as an intermittent failure, a race condition, a security problem or a change across many files, and `easy` for a plain bug fix. Pass the exact id of the model you are running on (for example the one in your system prompt), not a display name. The script does not need the task text: it checks `command -v` for `claude`, `codex`, `gemini`, `agy`, `grok`, `kimi`, `opencode` and runs `ollama list` if Ollama is installed (no network). Without helpers, check the same commands yourself, and skip embedding models in `ollama list` (names with `embed`, `minilm` or `bge-`), which cannot write text. If nothing is detected, offer the current models from `references/runtime/model-profiles.md`.
- **At most 5 options, recommended first:** the router's pick for the task type (agentic coding, long-context, quick edit, reasoning-heavy, cheap/bulk, which prefers a local model). It recommends the host model whenever that suits the task, and another model only when the host is a poor fit or a cheaper one is enough (quick edit, cheap/bulk). The pick is marked "(Recommended)" with its effort and a one-line reason. The other options are the strongest remaining detected or catalog models, one per model family, except that the host model is kept even when it shares a family with the recommended pick. The user can pick any option or type another model.
- **Remember the answer for the rest of the session** and do not ask again; do not write it to a file.
- Shape the emitted prompt with the chosen model's profile from `references/runtime/model-profiles.md`, and keep effort settings outside the copyable prompt.
- **Quick Mode** (no interview) and autonomous lanes do not ask; use the host model and its profile, unless the user named a target or the prompt will run in another tool.

### Emphasis calibration

Generated prompts use plain imperative phrasing. Reserve capitalized emphasis (`MUST`, `NEVER`, `CRITICAL`) for safety-critical or protocol-critical boundaries such as privacy guarantees, destructive-action gates, runtime call contracts, and schema/version invariants. Current Anthropic/OpenAI guidance notes that aggressive emphasis can cause frontier models to over-comply, loop on tools, or overweight a local instruction beyond its intended importance.

### Context altitude and budget

Context is a finite resource that degrades as it grows. Generated prompts should curate the minimal sufficient context at the right altitude: include facts that change the decision, prefer references or paths over pasted long material, and keep token budgets visible. Do not write a remaining-token budget into the prompt itself; on Claude Fable 5.2 a budget shown to the model changed how much it spent. More context is not automatically better when it buries the objective, constraints, or verification criteria.

- **Reasoning-friendly prompting:** describe WHAT done looks like (task, requirements, constraints, success criteria), not a prescribed procedure for HOW.
- **Output format control:** never force a format with a partial assistant turn (prefill); current Claude models reject it. Put the schema or the columns in the prompt, or use the API's structured output.
- **Uncertainty:** tell the model to make the choice a careful colleague would make, state it as an assumption in its final report, and keep going; ask only when different readings lead to materially different work.

---

## Tips

- **More context = fewer questions** — mention tech stack, files
- **"expand"** — if Quick Mode gave too simple a result, re-run with full interview
- **"quick"** — skip interview for simple tasks
- **"no context"** — skip auto-detection
- Context is per-project — switching directories = fresh detection

---

## Test scenarios

See TESTING.md for the verification scenarios + anti-pattern examples.

---

## Appendix: Extended XML tags

Templates may add domain-specific tags beyond the 8 required base tags. Always include all base tags first.

| Extended Tag | Used In | Purpose |
|-------------|---------|---------|
| `<symptoms>` | bugfix | What the user sees, error messages |
| `<investigation_steps>` | bugfix | Systematic debugging steps |
| `<endpoints>` | api | Endpoint specifications |
| `<component_spec>` | ui | Component props, states, layout |
| `<research_questions>` | research | Specific questions to answer |
| `<methodology>` | research | Research approach and methods |
| `<reasoning>` | research | Evidence standards; not a place to write out reasoning |
| `<current_state>` | refactor | Before state of the code |
| `<target_state>` | refactor | Desired after state |
| `<coverage_requirements>` | testing | What needs test coverage |
| `<threat_model>` | security | Threat landscape and vectors |
| `<structure>` | docs | Document organization |
| `<reference>` | docs | Source material to reference |
| `<assumptions>` | goal | Documented defaults used instead of blocking autonomous execution on low-value questions |

---

## Install notes

- Copy-based installs: `Claude Code skills directory/reprompter/`, `Codex skills directory/reprompter/`, `Grok skills directory/reprompter/`, or `Hermes skills directory/reprompter/`. Claude Code can also install the plugin (`/plugin marketplace add AytuncYildizli/reprompter`).
- On Hermes this version self-check does not run — the install package ships no `scripts/` helpers. To update, run `hermes skills install AytuncYildizli/reprompter/skills/reprompter` and start a new session.
