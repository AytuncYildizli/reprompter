# Original root SKILL.md frontmatter

> Verbatim from root SKILL.md frontmatter. The Grok Bot plugin splits the skill into `reprompter` plus mode skills; this keeps the original description, compatibility notes, and metadata.

```yaml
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
```
