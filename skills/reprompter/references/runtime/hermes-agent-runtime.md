# Hermes Agent Runtime Contract

Canonical reference for running RePrompter on Nous Research Hermes Agent. Used by the `/goal` preflight lane.

**Target:** Hermes Agent v0.13.0 / 2026.5.7 or later for `/goal` and Kanban-era behavior.

---

## `/goal` preflight with RePrompter

Hermes Agent exposes a persistent `/goal <objective>` command. Use RePrompter as the intent preflight step before setting that goal.

1. Ask RePrompter to improve the rough goal.
2. RePrompter infers the user's intent and builds the expanded prompt first.
3. RePrompter compresses that expanded prompt into a dense one-line `/goal <summary of expanded prompt>` command.
4. Review the Goal Command Card for the exact command, risk, missing inputs, verification, and expanded prompt basis.
5. Run the generated command in Hermes.
6. Optionally send the expanded prompt basis as the next normal message after the goal is set.

Example:

```text
reprompt this for Hermes /goal: ship a safe checkout migration with tests and rollback
```

Then in Hermes:

```text
/goal Ship a safe checkout migration by mapping current checkout flows, identifying rollback boundaries, preserving payment/session/order behavior, implementing the smallest compatible changes, adding regression coverage for critical checkout paths, and proving rollback plus compatibility through unit, integration, and checkout smoke checks.
```

Required Goal Command Card shape:

| Field | Content |
|---|---|
| Goal Command | Exact one-line `/goal <summary of expanded prompt>` command |
| Compressed From | `Expanded RePrompter prompt` |
| Objective | One sentence naming the reprompted intent Hermes should pursue |
| Runtime | `Hermes Agent` |
| Mode | `/goal preflight` |
| Paste Into | Hermes TUI prompt, as-is |
| Risk Level | `low` / `medium` / `high` |
| Missing Inputs | Up to 3 unresolved unknowns; use documented assumptions for reasonable defaults and write `none` when ready |
| Verification | 2-4 checks the later goal should run |
| Quality | Before score -> after score, with the weakest remaining dimension |

Operational notes:

- `/goal <text>` sets a standing objective across turns.
- Hermes checks progress after each turn and may continue until the objective is complete, paused/cleared, or the budget is exhausted.
- Useful controls: `/goal status`, `/goal pause`, `/goal resume`, and `/goal clear`.
- Goal state survives `/resume`.
- User messages preempt the continuation loop.
- Default continuation budget is documented as 20 turns (`goals.max_turns`).
- RePrompter does not intercept slash commands; the user still pastes/runs the generated `/goal` command.

Optional tuning:

```toml
[goals]
max_turns = 20
```

---

## Sources

All accessed 2026-05-15:

- https://github.com/NousResearch/hermes-agent
- https://github.com/NousResearch/hermes-agent/releases/tag/v2026.5.7
- https://github.com/NousResearch/hermes-agent/blob/main/website/docs/user-guide/features/goals.md
- https://github.com/NousResearch/hermes-agent/blob/main/website/docs/user-guide/features/skills.md
- https://github.com/NousResearch/hermes-agent/blob/main/website/docs/reference/cli-commands.md
- https://github.com/NousResearch/hermes-agent/blob/main/website/docs/reference/slash-commands.md
