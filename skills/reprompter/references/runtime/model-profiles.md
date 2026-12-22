# Model Profiles (current as of 15 Dec 2026; Anthropic checked 22 Dec 2026)

Use this file when the target model is known: the user named it ("for GPT-6.3", "this goes to Qwen4 locally", "target: Grok") or picked it in the "Which model will run this?" question, or no question is asked (Quick Mode, `/goal`) and the prompt will run on the host model. With no known target, emit the normal template unchanged.

Two kinds of guidance live here:

- **Prompt text** changes what you write into the emitted prompt.
- **API settings** (effort, thinking level, structured output, caching) are not prompt text. When relevant, mention the recommended setting to the user in one line *outside* the copyable prompt. Never paste API parameters into the prompt body.

## Rules for every current model

1. **No chain-of-thought scaffolding.** Current models reason internally. Do not add "think step by step", "show your reasoning", "let's think step by step", or a fixed reasoning plan. State the goal, the constraints, and how the result is checked. (RePrompter already does this: see "Reasoning-friendly prompting" in SKILL.md.) The one exception is a number-only answer on Opus 5.6, described below.
2. **Outcome over procedure.** Describe what done looks like and the load-bearing constraints; leave the method to the model unless the method itself is a requirement.
3. **Structured output goes through the API when the caller owns the request.** Name the shape in `<output_format>`; embed a full schema in the prompt only as a fallback. Never use an assistant prefill.
4. **Plain emphasis.** Use capitals (`MUST`, `CRITICAL`) only for safety or contract boundaries; aggressive emphasis makes current models over-comply or over-trigger tools.
5. **Delegation is expectation-setting, not a standing order.** Say when a helper is worth starting and what it costs; do not tell the model to always fan out or delegate.
6. **Cache-friendly layout for reusable prompts.** Put the stable part first (role, standing rules, reference material, examples) and the part that changes per request (the task input) last. Keep the stable prefix byte-identical between runs; a timestamp or request id near the top defeats prefix caching.

<a id="anthropic"></a>

## Anthropic — Claude Fable 5.2, Opus 5.6, Sonnet 5.6, Haiku 5.5

- Effort is the main control: `low`, `medium`, `high`, `xhigh`, `max`. Start at `high` on Fable 5.2 and at `medium` on Opus 5.6, Sonnet 5.6 and Haiku 5.5, then test the levels on either side. The same level is a different amount of thinking on each model, so do not carry a setting over from an older one.
- Fable 5.2, Opus 5.6 and Sonnet 5.6 always think. Do not add "think carefully" style lines, or lines that tell the model to think less; change the effort level instead.
- For long agentic tasks on Fable 5.2 at lower effort, a short "finish the whole task, do not stop while work is still owed" line helps; at `high` and above it is usually unnecessary.
- Review lines written for earlier models: standing "delegate" instructions and a token budget shown to the model raised cost or caused side effects on Fable 5.2. Do not put a remaining-token budget into the prompt.
- Subagents: state when delegation is worth it instead of instructing it. Fable 5.2 delegates readily when prompts invite it.
- XML tags to separate instructions, context, examples, and inputs are still recommended.
- Claude Mythos 5.2 has the same specs as Fable 5.2 but is limited to organizations verified through Anthropic's programs; treat "Mythos" targets like Fable 5.2.
- Opus 5.5 is still served. Use the Opus 5.6 rules below for it, without the "Add only when" lines.
- Guides: [Prompting best practices](https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/claude-prompting-best-practices), [Prompting Claude Opus 5.6](https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/prompting-claude-opus-5-6), [Prompting Claude Fable 5.2](https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/prompting-claude-fable-5-2), [Models overview](https://platform.claude.com/docs/en/about-claude/models/overview), [Prompt caching](https://platform.claude.com/docs/en/build-with-claude/prompt-caching).

### Opus 5.6

Opus 5.6 needs less scaffolding than the templates carry, so start by leaving things out.

**Leave out of the emitted prompt:**

- **Self-checks that name no check**, such as "double-check your work" or "verify before responding". It already checks its own work, and these lines add turns and cost. Keep a check that names a command, a criterion or a done-list, including the One-Shot checker.
- **Blanket style rules**, such as "be concise" or "drop grammar for brevity". It already writes concisely and follows such a rule literally, which makes the text hard to read. Give a length or style rule only for the deliverable it is about.
- **A quota for reading**, such as "at least 5 sources" or "read everything". It can already read more than a task needs. In the research template, replace "Minimum sources" with what counts as enough evidence for each question, unless the user asked for a number or for full coverage.
- **A request to write out its reasoning.** The API can refuse it. Ask for a short reason next to each conclusion instead.

**Add only when the case applies:**

| Case | Add to the prompt |
|---|---|
| A strict word or character limit (an SMS, a meta description) | "The limit is {N} and it is strict. Aim for about 70% of it, because replies come out longer than you estimate." For a form or application answer, or an edit of the user's own text, write instead: "Stay just under the limit of {N}." |
| The answer is only a number, and it takes a calculation | "Before you give a number, work the calculation out step by step, in your thinking or with a tool, even when the user asks for the number only." This is the one exception to rule 1. |
| The document is the full record (a legal review, an audit) | "Do not set yourself a word, page or item target. Keep each point tight, but never shorten the work by leaving points out: the reader uses it as the full record and will not re-read the sources, so anything omitted is lost to them. Keep any summary short and let the body run as long as the material needs." Expect output 25-35% longer. |
| A component or graphic that should look polished, not only work | "Make visuals look better." Expect 15-40% more output. The One-Shot and design-loop bodies already set a quality bar, so do not add it there. |
| A plan or estimate for people | Say that people will do the work. Otherwise it estimates its own time. |
| Research through the API with search or document tools, where cost matters | Put first: "Keep each tool output small. Use narrow search terms and print only the few lines or the one section you need. Widen only if the first look misses. The reader sees only your final answer, not your research, so anything you found and left out is lost to them." Not for coding; quality can drop slightly. |

Anthropic's guide has more lines, for apps that call the API and see a specific problem: progress updates, needless check-ins, slow commands. Claude Code does not need them, so do not add them to a prompt for Claude Code.

**Tell the user, outside the prompt**, only what applies to how they run it:

- Claude Code: needs v2.1.354 or later. Set the level with `/effort`.
- API, agentic coding: set `max_tokens` to 128,000 and stream, because thinking counts toward the limit.
- API, structured output: check `stop_reason` before parsing; `schema_enforcement_failed` and `refusal` arrive as normal responses.
- Opus 5.6 needs 30-day data retention. Under zero data retention, use Opus 5.5.

<a id="openai"></a>

## OpenAI — GPT-6.3 Astra, GPT-6.2 Sol, GPT-6.1 Terra, GPT-6 Luna

- Reasoning effort: `low`, `medium`, `high`, `xhigh`, `max` (Terra and Luna also accept `none`). GPT-6.3 Astra adds a persistent reasoning mode for very long tasks.
- Start from the existing prompt and remove broad instructions about formatting, coding style, and frontend design one at a time; keep only the conventions the application relies on.
- Give the model room for independent judgment: it may push back on a user suggestion that conflicts with the evidence.
- For unsupervised tasks, define how to verify the result, and tell the model to finish the rest of the task and report what it could not complete when one part is blocked.
- GPT-6.3 Astra does not support Pro mode or Ultrafast mode.
- Guides: [Using GPT-6.3](https://developers.openai.com/api/docs/guides/latest-model), [Models](https://developers.openai.com/api/docs/models), [Keep the prefix unchanged (caching)](https://developers.openai.com/api/docs/guides/keep-prefix-unchanged).

<a id="google"></a>

## Google — Gemini 4 Carbon, Neon, Hydrogen; Gemini 3.8 Flash

- `gemini-4-argon` is deprecated as of 15 Dec 2026 and routes to `gemini-4-carbon`. Use Carbon for the strongest reasoning, Neon for faster responses, Hydrogen for fast everyday coding.
- Thinking is on by default; control depth with `thinking_level` (`low`, `medium`, `high`; Neon and Hydrogen also `xhigh`).
- Start with general, outcome-first instructions; add explicit steps only if the first attempt misses. Few-shot examples help with format.
- Guides: [Models](https://ai.google.dev/gemini-api/docs/models), [Gemini thinking](https://ai.google.dev/gemini-api/docs/thinking), [Prompt design strategies](https://ai.google.dev/gemini-api/docs/prompting-strategies), [Thinking prompting guide](https://docs.cloud.google.com/gemini/platform/models/capabilities/thinking/prompting-guide).

<a id="xai"></a>

## xAI — Grok 4.7

- `reasoning_effort`: `low`, `medium`, `high` (default), `xhigh`. Reasoning cannot be turned off on 4.7 (`none` returns an error; only 4.3 accepted it).
- Supports function calling and structured outputs. Context window 500k tokens.
- Guides: [Grok 4.7](https://docs.grok.com/developers/models/grok-4.7), [Reasoning](https://docs.grok.com/developers/model-capabilities/text/reasoning), [Models](https://docs.grok.com/developers/models).

<a id="qwen"></a>

## Qwen — Qwen4-Max (hosted), Qwen4-35B-A3B (open weight, runs locally)

- Hybrid thinking, on by default. Toggle with `enable_thinking`; set depth with `reasoning_effort` or a `thinking_budget`. Qwen4-35B-A3B exposes effort levels `xhigh`, `high` (default), `low`, `off`.
- Explicit prefix caching: keep shared system prompts, tool definitions, and reference documents at the start and unchanged.
- Local runtimes for Qwen4-35B-A3B: Ollama (`ollama run qwen4`), llama.cpp, vLLM, SGLang, MLX.
- Guides: [Qwen4-Max](https://docs.qwencloud.com/developer-guides/getting-started/latest-model), [Thinking](https://docs.qwencloud.com/developer-guides/text-generation/thinking), [Qwen4 release post](https://huggingface.co/blog/qwen4), [Ollama qwen4](https://ollama.com/library/qwen4).

<a id="deepseek"></a>

## DeepSeek — DeepSeek-V4.1-Flash (API name `deepseek-flash`), DeepSeek-V4-Pro

- Thinking is on by default. OpenAI-format calls use `{"thinking": {"type": "enabled/disabled"}}` plus `reasoning_effort` `low`, `high`, `max`; the Responses API uses `reasoning.effort` (`none` disables thinking).
- In thinking mode `temperature`, `presence_penalty`, and `frequency_penalty` have no effect.
- With tool calls, pass prior `reasoning_content` back on later turns.
- Guides: [Thinking Mode](https://api-docs.deepseek.com/guides/thinking_mode/), [Models & Pricing](https://api-docs.deepseek.com/quick_start/pricing).

<a id="kimi"></a>

## Kimi — Kimi K3.1 Pro

- `kimi-k3.1-pro`: hybrid thinking, on by default, 1M context.
- Kimi's prompt guide favors clear instructions, a role, delimiters (XML tags, headings, triple quotes) between input parts, examples, and explicit output length. Its "define the steps" advice is about task decomposition, not asking the model to reveal its reasoning; prefer outcome and checks for reasoning work.
- Guides: [Model list](https://platform.kimi.ai/docs/models), [Best practices for prompts](https://platform.kimi.ai/docs/guide/prompt-best-practice).

<a id="glm"></a>

## GLM — GLM-5.4

- `glm-5.4`: deep thinking is forced on (`thinking: {type: "enabled"}`; disabling returns an error). Depth is `reasoning_effort` `low`, `high`, or `max` (default).
- Guides: [GLM-5.4](https://docs.z.ai/guides/llm/glm-5.4), [Migrate to GLM-5.4](https://docs.z.ai/guides/overview/migrate-to-glm-new).

<a id="local"></a>

## Local OpenAI-compatible servers

Ollama (`http://localhost:11434/v1`), LM Studio (`:1234/v1`), llama.cpp, MLX LM (`:8080/v1`), vLLM (`:8000/v1`), and SGLang all accept the OpenAI chat-completions shape. Apply the profile of the model family being served. Small local models follow instructions less reliably: keep the prompt short, use explicit output format, and prefer one task per prompt. For log or analysis tasks, ask it to group and count repeated errors, and to end with an "Open questions / unverified" section listing what the input does not show.
