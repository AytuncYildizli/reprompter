# Success Criteria Schema (v1)

This document defines `success_criteria`: a list of named assertions embedded *inside* the
generated prompt as an XML block. It tells the model (and any later verifier)
what "good output" looks like. Verifier implementations
are out of scope — this spec only fixes the *shape* of the data.

---

## 1. `success_criteria` — XML block embedded in the generated prompt

The reprompter skill appends a `<success_criteria>` block to every Mode 1
prompt it generates, using the same XML idiom already established in
`SKILL.md`. Each child `<criterion>` is one named assertion.

### Element shape

```xml
<success_criteria schema_version="1">
  <criterion id="<short-slug>" verification_method="rule|llm_judge|manual">
    <description>One-sentence check, present tense.</description>
    <!-- Exactly one of the following, depending on verification_method: -->
    <rule type="regex|predicate"><![CDATA[ ... ]]></rule>
    <judge_prompt><![CDATA[ ... ]]></judge_prompt>
    <!-- (none) for verification_method="manual" -->
  </criterion>
  ...
</success_criteria>
```

### Field contract

| Field                 | Required | Notes                                                                 |
| --------------------- | -------- | --------------------------------------------------------------------- |
| `schema_version`      | yes      | Integer attribute on the root. Currently `1`.                         |
| `id`                  | yes      | Short kebab-case slug, unique within the block. Stable across runs.   |
| `verification_method` | yes      | Enum: `rule`, `llm_judge`, `manual`.                                  |
| `description`         | yes      | One sentence. The model reads this to self-check before responding.   |
| `rule`                | cond.    | Required iff `verification_method="rule"`. `type` is `regex` or `predicate`. |
| `judge_prompt`        | cond.    | Required iff `verification_method="llm_judge"`. Inline judge instructions. |

For `verification_method="manual"` neither `rule` nor `judge_prompt` is set —
a human inspects the output and records the result.

`rule` payload conventions:
- `type="regex"` — body is a single regex, anchored as written. Match against
  full `output_text`. Pass = at least one match.
- `type="predicate"` — body is a short DSL string (e.g. `len(output_text) < 4000`).
  v1 readers may treat this opaquely; the v2 verifier will define grammar.

---

## 3. Versioning & forward compatibility

- `schema_version` starts at `1`.
- **Writers** must always set `schema_version`. When adding fields, keep older
  fields populated and only *add* — never repurpose a key.
- **Readers** must tolerate unknown fields (ignore them) and missing optional
  fields (treat as absent, not as an error). A reader written against v1 must
  still parse a v2 record's known v1 fields.
- A breaking change requires bumping `schema_version` and shipping a migration
  note in this file.

---

## 4. Worked example — Mode 1 "Fix Bug" prompt

### 4a. Generated prompt with embedded `success_criteria`

```
<role>
Senior TypeScript engineer fixing a regression in a Next.js API route.
</role>

<task>
The /api/checkout route returns 500 when `cart.items` is empty. Patch
src/app/api/checkout/route.ts so it returns a 400 with body
{"error": "cart_empty"} instead. Do not change behaviour for non-empty carts.
</task>

<success_criteria schema_version="1">
  <criterion id="returns_400_on_empty" verification_method="rule">
    <description>Patch contains a 400 status response for the empty-cart branch.</description>
    <rule type="regex"><![CDATA[status:\s*400]]></rule>
  </criterion>
  <criterion id="error_code_present" verification_method="rule">
    <description>Response body uses the agreed cart_empty error code.</description>
    <rule type="regex"><![CDATA["error"\s*:\s*"cart_empty"]]></rule>
  </criterion>
  <criterion id="non_empty_branch_untouched" verification_method="llm_judge">
    <description>The non-empty cart code path is unchanged in behaviour.</description>
    <judge_prompt><![CDATA[Read the diff. Does the non-empty cart branch produce the same response as before? Answer pass or fail with one sentence.]]></judge_prompt>
  </criterion>
  <criterion id="compiles" verification_method="manual">
    <description>tsc --noEmit succeeds on the patched file.</description>
  </criterion>
</success_criteria>
```
