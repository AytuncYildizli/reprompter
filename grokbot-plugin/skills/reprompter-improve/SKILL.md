---
name: reprompter-improve
description: |
  RePrompter Improve intent: turn a rough prompt into a scored, structured spec prompt (or an outcome-prose build brief when the ask is a whole product).
  Use when: "reprompt", "reprompt this", "clean up this prompt", "improve this prompt", "make my prompt better", "fix my prompt", "before /goal", or when the reprompter entry skill routes an Improve ask here.
  Don't use for simple Q&A, casual chat, or execution-only tasks.
  Outputs: XML/Markdown prompt with <success_criteria schema_version="1"> + before/after quality score table. Target score: >= 7/10.
---

# RePrompter: Improve (Single prompt)

> Mode skill of the `reprompter` plugin. Entry/routing: `../reprompter/SKILL.md`. The `/goal` output format: `../reprompter-goal/SKILL.md`. Whole-product builds: `../reprompter-oneshot/SKILL.md`. `scripts/<name>` paths resolve to the bundled `../reprompter/scripts/<name>`.
> Every template named below lives in `references/` next to this file. Content below is verbatim from root SKILL.md. The Appendix at the end lists the extended XML tags.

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

## Install notes

- Copy-based installs: `~/.claude/skills/reprompter/`, `~/.codex/skills/reprompter/`, `~/.grok/skills/reprompter/`, or `~/.hermes/skills/reprompter/`. Claude Code can also install the plugin (`/plugin marketplace add AytuncYildizli/reprompter`).
- Once per session, a copy-based install may run `node scripts/version-check.js` from the skill directory. It prints only when a newer release exists, fails soft when offline, and is disabled with `REPROMPTER_VERSION_CHECK=0`. Plugin installs skip it.
