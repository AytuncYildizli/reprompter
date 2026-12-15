# SPLIT-MAP: root `SKILL.md` (v14.0.3) → `grokbot-plugin/`

Each row maps a root `SKILL.md` heading to where its text lives. Paths are relative to `grokbot-plugin/skills/`. Mode skills copy their root sections verbatim; the only edits are the plugin-local frontmatter, the title, and a pointer line naming the sibling skills.

Check with `bash grokbot-plugin/verify-split.sh`: every non-blank root line appears in some file under `skills/`, no line deleted from root since `SPLIT-BASE` survives, and relative paths and bundled scripts resolve. To sync: fix MISSING/STALE lines, run `bash grokbot-plugin/sync-copies.sh --apply`, set `SPLIT-BASE` with `git hash-object -w SKILL.md > grokbot-plugin/SPLIT-BASE`, and rerun the check.

v14.0.0 removed the Repromptverse team, Reverse, Workflow script and headless-relay modes, so the `reprompter-team` and `reprompter-reverse` skills are gone and `reprompter-goal-workflow` became `reprompter-goal`.

| Root heading | Location |
|---|---|
| YAML frontmatter | `reprompter/SKILL.md`, verbatim copy in `reprompter/references/original-frontmatter.md` |
| `# RePrompter`, tagline, `## Two intents`, `## Don't use when` | `reprompter/SKILL.md` |
| Entry-only additions: `## Routing`, `## Shared references` | `reprompter/SKILL.md` |
| `## Format: /goal command (Improve output)` and subsections | `reprompter-goal/SKILL.md` |
| `## Intent: Improve (Single prompt)` and subsections | `reprompter-improve/SKILL.md`; its templates, `outcome-schema.md`, `patterns/`, `runtime/` in `reprompter-improve/references/` |
| `## Intent: Build (One-Shot)` | `reprompter-oneshot/SKILL.md`; `oneshot-template.md`, `design-loop-template.md`, `ui-template.md` in `reprompter-oneshot/references/` |
| `## Quality scoring` and subsections | `reprompter-improve/SKILL.md` |
| `## Tips`, `## Test scenarios` | `reprompter-improve/SKILL.md`, copy in `reprompter/references/proven-results-and-tips.md` |
| `## Appendix: Extended XML tags` | `reprompter-improve/SKILL.md`, copy in `reprompter-improve/references/extended-xml-tags.md` |
| `## Install notes` | `reprompter-improve/SKILL.md` |
