"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { evaluateArtifact } = require("./artifact-evaluator");

const GOOD_ARTIFACT = `
## Findings
- High: Token leak risk at src/auth.ts:42

## Decisions
- Prioritize rotating stale credentials and add guardrails.

## Risks
- Regression risk around middleware ordering in src/server.ts:15.

## Next Actions
- Patch auth middleware and add tests in test/auth.test.ts:21.
`;

test("passes high-quality artifact with all required sections", () => {
  const result = evaluateArtifact(GOOD_ARTIFACT, {
    threshold: 8,
    requiredSections: ["findings", "decisions", "risks", "next actions"],
    requiresLineRefs: true,
  });

  assert.equal(result.pass, true);
  assert.ok(result.overallScore >= 8);
  assert.equal(result.stats.missingSections.length, 0);
});

test("fails artifact when required sections are missing", () => {
  const result = evaluateArtifact("## Findings\n- Only findings", {
    requiredSections: ["findings", "decisions"],
    requiresLineRefs: false,
    threshold: 7,
  });

  assert.equal(result.pass, false);
  assert.ok(result.gaps.some((gap) => gap.includes("Missing sections")));
});

test("fails artifact without line refs when required", () => {
  const result = evaluateArtifact(
    "## Findings\n- Risk found\n## Decisions\n- Do X\n## Risks\n- R1\n## Next Actions\n- A1",
    {
      requiredSections: ["findings", "decisions", "risks", "next actions"],
      requiresLineRefs: true,
      threshold: 6,
    }
  );

  assert.equal(result.pass, false);
  assert.ok(result.gaps.some((gap) => gap.includes("file:line")));
});

test("a section name with regex metacharacters is matched literally instead of throwing", () => {
  const spec = { requiredSections: ["c++ (notes"], requiresLineRefs: false, threshold: 0 };

  assert.deepEqual(evaluateArtifact("plain text", spec).stats.missingSections, ["c++ (notes"]);
  assert.deepEqual(evaluateArtifact("<c++_(notes>\nbody", spec).stats.missingSections, []);
});

test("flags forbidden pattern boundary violations", () => {
  const result = evaluateArtifact(GOOD_ARTIFACT + "\nDo not edit config, but edited .env anyway", {
    forbiddenPatterns: ["edited \\.env"],
    requiresLineRefs: true,
    threshold: 6,
  });

  assert.equal(result.pass, false);
  assert.ok(result.stats.forbiddenHits.length > 0);
});

test("times, ratios and web addresses are not file:line references", () => {
  const refs = (text) => evaluateArtifact(text).stats.lineRefCount;
  for (const text of ["Deployed at 10:30", "contrast is 4.5:1", "a 16:9 image", "open http://localhost:3000", "listens on localhost:3000", "https://example.com:8443/a", "ping 127.0.0.1:8080",
    "2026-12-25T10:30:00Z", "at UTC+05:30", "contrast=4.5:1", "HOST=localhost:3000", "postgres://u:p@localhost:5432/db"]) {
    assert.equal(refs(text), 0, text);
  }
  for (const text of ["src/auth.ts:42", "`src/auth.ts:42:7`", "Makefile:3", "(lib/2024/a.py:9)", "see C/x.c:1, then stop",
    "|https://x.dev/pr/1|src/a.ts:42|", '{"url":"https://x.dev","ref":"src/a.ts:42"}', "[PR](https://x.dev/1),src/a.ts:42",
    "app/[id]/page.tsx:42", "журнал2:14"]) {
    assert.equal(refs(text), 1, text);
  }
});

test("a file:line reference glued to a web address still counts", () => {
  const refs = (text) => evaluateArtifact(text).stats.lineRefCount;
  for (const text of ["https://github.com/o/r/blob/main/src/a.ts:42", "https://x.dev:8443/src/a.ts:42", "src/a.ts:42→https://x.dev:8443/pr/1", "src/a.ts:42=https://x.dev/pr/1", "file:///src/a.ts:42"]) {
    assert.equal(refs(text), 1, text);
  }
  for (const text of ["https://x.dev:8443/pr/1", "https://x.dev/t/10:30", "https://x.dev/log?at=10:30", "redis://cache:6379/0"]) {
    assert.equal(refs(text), 0, text);
  }
});

test("a bracketed IPv6 web address is not a file:line reference", () => {
  const refs = (text) => evaluateArtifact(text).stats.lineRefCount;
  for (const text of ["https://[fd00:1234::1]:8443/", "http://[::1]:3000", "see https://[2001:db8::8a2e:370:7334]/status, then stop", "ws://user@[fe80::1%25en0]:9000/socket"]) {
    assert.equal(refs(text), 0, text);
  }
  for (const text of ["https://[fd00:1234::1]:8443/src/a.ts:42", "[docs](https://[::1]:3000/a) src/a.ts:42", "see https://x.dev[a.c:42]"]) {
    assert.equal(refs(text), 1, text);
  }
});

test("a file in a folder counts even when its name reads like a time or a host", () => {
  const refs = (text) => evaluateArtifact(text).stats.lineRefCount;
  for (const text of ["path/to/utc:10", "src/pm:9", "bin/localhost:3", "see docs/am:3, then stop", "--base=lib/tz:5", "path/to/time:10"]) {
    assert.equal(refs(text), 1, text);
  }
  for (const text of ["utc:10", "localhost:3000", "git@localhost:22", "HOST=localhost:3000", "logs/2026-12-25T10:30", "https://x.dev/t/10:30"]) {
    assert.equal(refs(text), 0, text);
  }
});

test("time ranges and timezone offsets are not file:line references", () => {
  const refs = (text) => evaluateArtifact(text).stats.lineRefCount;
  for (const text of ["10:30-11:00", "10:30–11:00", "9-17:30", "9:00am-17:00", "+03:00", "2026-12-25T10:30:00+03:00", "2026-12-25T10:30:00-05:00", "10:30UTC+05:30", "UTC−05:30",
    "2026-12-25T10:00/2026-12-25T11:00", "2026-12-25T10:00-2026-12-25T11:00", "logs/2026-12-25T10:30"]) {
    assert.equal(refs(text), 0, text);
  }
  assert.equal(refs("src/2026-12-25-report.md:7 at 10:30-11:00"), 1);
});

test("scheme-relative web addresses are not file:line references", () => {
  const refs = (text) => evaluateArtifact(text).stats.lineRefCount;
  for (const text of ["//example.org:8443/status", "see //cdn.example.org:443/a", "//[fd00:1234::1]:8443/status"]) {
    assert.equal(refs(text), 0, text);
  }
  assert.equal(refs("//cdn.example.org:443/src/a.ts:42"), 1);
  assert.equal(refs("src/a.ts:42 and //cdn.example.org:443/a"), 1);
});

test("a non-BMP letter before a numeric suffix still counts as a file:line reference", () => {
  const refs = (text) => evaluateArtifact(text).stats.lineRefCount;
  assert.equal(refs("𠮷2:14"), 1);
  assert.equal(refs("журнал2:14"), 1);
});
