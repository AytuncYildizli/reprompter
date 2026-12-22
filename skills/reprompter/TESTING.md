# RePrompter Test Scenarios

Verification scenarios for the RePrompter skill. Run these manually to validate behavior after changes.

---

## Scenario 1: Quick Mode - Simple Input

**Input:** "add a loading spinner"
**Expected:** Quick Mode activates, generates prompt immediately without interview.
**Verify:** No AskUserQuestion call, output includes `<role>`, `<task>`, `<requirements>`.

## Scenario 2: Quick Mode - Complex Rejection

**Input:** "update dashboard tracking and configure alerts"
**Expected:** Quick Mode is REJECTED (compound task + integration/state signals: "and", "tracking", "configure", "alerts").
**Verify:** Full interview runs. AskUserQuestion is called with at least task type + execution mode.

## Scenario 3: Full Interview Flow

**Input:** "we need some kind of authentication thing, maybe oauth"
**Expected:** Full interview with AskUserQuestion. All required high-priority questions asked (lower-priority questions may be dropped when replaced by task-specific mandatory questions).
**Verify:**
- Task Type question appears
- "Which model will run this?" appears once per session when no target model is named, with the router's pick marked Recommended
- Motivation question appears
- Generated prompt includes all XML sections
- Quality score is shown (before/after)

## Scenario 5: Context Detection

**Setup:** Run from a directory with `package.json` (Next.js), `tsconfig.json`, `prisma/schema.prisma`.
**Input:** "add user profile page"
**Expected:** Auto-detects tech stack and includes in context.
**Verify:**
- Context mentions Next.js, TypeScript, Prisma
- Source transparency: "Auto-detected from: [pwd]"
- No parent directory scanning

## Scenario 6: No Project Fallback

**Setup:** Run from home directory (`~`) or empty directory.
**Input:** "create a REST API"
**Expected:** No auto-detection. Generic context used or user asked for tech stack.
**Verify:**
- Message: "No project context detected"
- No framework assumptions in generated prompt

## Scenario 7: Opt-Out

**Setup:** Run from a project directory with config files.
**Input:** "reprompt no context - add a button"
**Expected:** Auto-detection skipped despite project files existing.
**Verify:**
- No tech stack in context
- Generic prompt generated
- Opt-out keyword detected ("no context")

## Scenario 9: Edge Cases

### 9a: Empty Input
**Input:** "" (empty)
**Expected:** Ask user to provide a prompt. Do not generate.

### 9b: Non-English Input
**Input:** "ajouter un bouton de connexion" (French)
**Expected:** Detect language, generate prompt in French.

### 9c: Code Block Input
**Input:** "fix this: ```js\nconst x = undefined.foo\n```"
**Expected:** Treat code as context, extract intent ("fix undefined access"), generate debugging prompt.

### 9d: Very Long Input (500+ words)
**Input:** [paste a 600-word requirements document]
**Expected:** Summarize key points, confirm with user, flag as complex, run full interview.

---

## Scenario 12: Template Loading

**Input:** "reprompt - fix the login timeout bug" (should load bugfix-template)
**Expected:** bugfix-template.md read from `references/`, not base XML.
**Verify:**
- Template file actually read (not just base structure used)
- Bug-specific sections present (symptoms, investigation steps)
- If template file deleted, falls back to Base XML Structure gracefully

## Scenario 14: Codex Skill Install + Trigger

**Setup:** Install repo under `Codex skills directory/reprompter`.
**Input:** "reprompt this: harden auth middleware and add tests"
**Expected:** Skill triggers in Codex and runs Single mode interview/generation flow.
**Verify:**
- Trigger phrase activates RePrompter behavior
- Generated prompt includes required XML sections
- Before/after quality score table is shown

## Scenario 14b: `/goal` Preflight (Codex CLI path)

**Setup:** Use Codex CLI with `features.goals = true` and a fresh session.
**Input:** "reprompt this for Codex /goal: migrate billing dashboard API usage without breaking reports"
**Expected:** `/goal` preflight lane triggers before `/goal` execution, detects Codex as the runtime from the explicit "Codex /goal" marker, infers the user's intent, builds the expanded prompt first, and emits the native `/goal <summary of expanded prompt>` shape.
**Verify:**
- Output starts with a Goal Command Card
- Card includes Goal Command, Compressed From, Objective, Runtime, Mode, Paste Into, Risk Level, Missing Inputs, Verification, and Quality
- Runtime is `Codex CLI`
- Mode is `/goal preflight`
- Paste Into references the Codex TUI prompt
- Compressed From is `Expanded RePrompter prompt`
- Goal Command is an exact one-line `/goal <summary of expanded prompt>` command
- Goal Command is substantially richer than the rough user input and summarizes goal, context, constraints, execution approach, and verification
- Expanded prompt basis appears separately from the `/goal` command
- Output does not claim automatic slash-command interception

## Scenario 14c: `/goal` Preflight (Claude Code CLI path)

**Setup:** Use Claude Code CLI v2.1.139+ (v2.1.140+ if `disableAllHooks` or `allowManagedHooksOnly` is set in `settings.json`).
**Input:** "reprompt this for Claude Code /goal: migrate billing dashboard API usage without breaking reports"
**Expected:** `/goal` preflight lane triggers, detects Claude Code as the runtime from the explicit "Claude Code /goal" marker, infers the user's intent, builds the expanded prompt first, and emits the native `/goal <summary of expanded prompt>` shape.
**Verify:**
- Output starts with a Goal Command Card
- Runtime is `Claude Code CLI (≥ v2.1.139)`
- Mode is `/goal preflight`
- Paste Into references the Claude Code TUI prompt
- Compressed From is `Expanded RePrompter prompt`
- Goal Command is an exact one-line `/goal <summary of expanded prompt>` command
- Goal Command is substantially richer than the rough user input
- Expanded prompt's `<execution_notes>` mention that the goal is thread-persistent, that Claude Code's evaluator model (Haiku by default) scores the transcript after each turn, that proof must be surfaced in the transcript, and that `/goal clear` removes the goal (it must not present `/goal pause` or `/goal resume` as available, because Claude Code does not have them)
- Output does not claim automatic slash-command interception
- Output does not require any config flag setup (Claude Code has none for `/goal`)

## Scenario 14d: `/goal` Preflight (Hermes Agent path)

**Setup:** Use Hermes Agent v0.13.0 / 2026.5.7 or later.
**Input:** "reprompt this for Hermes /goal: migrate billing dashboard API usage without breaking reports"
**Expected:** `/goal` preflight lane triggers, detects Hermes Agent as the runtime from the explicit "Hermes /goal" marker, infers the user's intent, builds the expanded prompt first, and emits the native `/goal <summary of expanded prompt>` shape.
**Verify:**
- Output starts with a Goal Command Card
- Runtime is `Hermes Agent`
- Mode is `/goal preflight`
- Paste Into references the Hermes TUI prompt
- Compressed From is `Expanded RePrompter prompt`
- Goal Command is an exact one-line `/goal <summary of expanded prompt>` command
- Goal Command is substantially richer than the rough user input
- Expanded prompt's `<execution_notes>` mention persistent goals, `/goal status`, `/goal pause`, `/goal resume`, `/goal clear`, bounded continuation, and visible verification proof
- Output does not claim automatic slash-command interception

## Scenario 14e: `/goal` Preflight (Ambiguous runtime, no marker)

**Setup:** Codex CLI, Claude Code CLI, or Hermes Agent is available.
**Input:** "reprompt this for /goal: migrate billing dashboard API usage without breaking reports"
**Expected:** `/goal` preflight lane triggers but the runtime is not specified. The skill MUST ask which runtime the goal targets, with the three valid options as buttons (Codex CLI, Claude Code CLI ≥ v2.1.139, or Hermes Agent), before rendering the Goal Command Card.
**Verify:**
- Skill does not silently default to one runtime
- The runtime question is asked once, with all three options shown
- After the user picks, the Card's `Runtime` field reflects the choice
- A bare "/goal" without a runtime marker never produces a Card with the wrong runtime baked in

## Scenario 20: Single Mode Pattern Pack Coverage

**Input:** "reprompt this: make onboarding better"
**Expected:** Single mode runs intent routing + constraint normalization + evaluator loop.
**Verify:**
- Template selection rationale is explicit (intent router)
- Vague goal is converted into measurable requirements/constraints
- Quality rubric is shown across six dimensions
- If score < 7, one delta rewrite is produced before final output

## Scenario 45: Claude Code Plugin Smoke

**Command:**
```bash
claude --plugin-dir ./plugin headless run "/reprompter:reprompter make the dashboard better"
```
**Expected:** Claude Code loads the local plugin and `/reprompter:reprompter` is available. The plugin registers no hooks.

---

## Anti-Patterns (Should NOT Happen)

| Anti-Pattern | Why It's Wrong |
|-------------|----------------|
| Stop after interview without generating | Step 4 (generation) is required |
| Quick Mode on compound prompts | Complexity keywords should force interview |
| Cross-project context leakage | Session isolation must be enforced |
| Generate in English for non-English input | Should match input language |
| Skip task-specific questions for complex prompts | Domain-specific questions are mandatory |
