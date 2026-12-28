#!/usr/bin/env node
"use strict";

const fs = require("node:fs");

const DEFAULT_RUBRIC = {
  clarity: 0.25,
  coverage: 0.3,
  verifiability: 0.25,
  boundaryRespect: 0.2,
};

function normalizeText(value) {
  return String(value || "").toLowerCase();
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function extractHeadings(text) {
  return String(text || "")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => /^(#{1,6}\s+|\d+\.\s+)/.test(line))
    .map((line) => line.replace(/^#{1,6}\s+/, "").replace(/^\d+\.\s+/, "").toLowerCase());
}

function hasSection(text, sectionName) {
  const normalized = normalizeText(sectionName);
  const headings = extractHeadings(text);
  if (headings.some((heading) => heading.includes(normalized))) return true;

  const lowered = normalizeText(text);
  return lowered.includes(`<${normalized.replace(/\s+/g, "_")}>`) || lowered.includes(normalized);
}

// Looks like file:line, but the name is a host, or has no letters besides those of a time:
// 4.5:1, 10:30-11:00, 2026-12-25T10:30:00+03:00, 9:00am-17:00, UTC+05:30.
const NOT_A_FILE = /^(?:localhost|(?:\P{L}|T|Z|[AP]M|UTC|GMT)*)$/iu;

// What separates one word from the next.
const WORD_BREAK = "\\s|\"'`<>()[\\]{},;";

// The part of a web address that can hold a port: it ends at a word break, except that a
// bracketed IPv6 host belongs to it. A path after it may still cite file:line.
const ORIGIN_CHARS = `[^/?#${WORD_BREAK}]*`;
const URL_ORIGIN = new RegExp(
  `(?:[a-z][a-z\\d]{0,20}:)?//(?:${ORIGIN_CHARS}@)?(?:\\[[\\da-f:.]+(?:%[\\w.~-]+)?\\])?${ORIGIN_CHARS}`,
  "gi"
);

// `name` is what a file:line candidate has before its first colon.
function namesFile(name) {
  // Past an assignment or a user@: HOST=localhost:3000, git@localhost:22.
  const target = name.split(/[=@]/).pop();
  const base = target.split("/").pop();
  if (!NOT_A_FILE.test(base)) return true;
  // In a folder, a name made only of time or host words is a file: path/to/utc:10.
  // With a digit it is still a time: logs/2026-12-25T10:30.
  return target.includes("/") && /\p{L}/u.test(base) && !/\p{N}/u.test(base);
}

function countLineRefs(text) {
  // Origins go before the split: the pieces of https://[fd00:1234::1]:8443 look like file:line.
  const words = String(text || "").replace(URL_ORIGIN, " ").split(new RegExp(`[${WORD_BREAK}]+`));
  return words.flatMap((word) =>
    [...word.matchAll(/\b[^:]+:\d+(?::\d+)?\b/g)].filter(({ 0: ref, index }) => {
      // \b knows only ASCII letters, so the match for "журнал2:14" starts at the "2".
      // A non-BMP letter is two UTF-16 units, so look at the whole prefix.
      if (/\p{L}$/u.test(word.slice(0, index))) return true;
      return namesFile(ref.split(":")[0]);
    })
  ).length;
}

function scoreClarity(text) {
  const length = String(text || "").trim().length;
  const headings = extractHeadings(text).length;
  const bulletCount = (String(text || "").match(/^\s*[-*]\s+/gm) || []).length;

  let score = 2;
  if (length > 120) score += 2;
  if (length > 400) score += 1;
  if (headings >= 2) score += 3;
  if (bulletCount >= 3) score += 2;

  return clamp(score, 0, 10);
}

function scoreCoverage(requiredSections, presentCount) {
  if (requiredSections.length === 0) return 10;
  return clamp((presentCount / requiredSections.length) * 10, 0, 10);
}

function scoreVerifiability(lineRefs, requiresLineRefs) {
  if (!requiresLineRefs) {
    return lineRefs > 0 ? 10 : 7;
  }

  if (lineRefs === 0) return 1;
  if (lineRefs < 2) return 4;
  if (lineRefs < 4) return 7;
  if (lineRefs < 7) return 9;
  return 10;
}

function scoreBoundaryRespect(forbiddenHits) {
  if (forbiddenHits === 0) return 10;
  if (forbiddenHits === 1) return 5;
  return 1;
}

function weightedScore(dimensions, rubric) {
  return Number(
    (
      dimensions.clarity * rubric.clarity +
      dimensions.coverage * rubric.coverage +
      dimensions.verifiability * rubric.verifiability +
      dimensions.boundaryRespect * rubric.boundaryRespect
    ).toFixed(2)
  );
}

function evaluateArtifact(artifactText, contractSpec = {}, rubricOverrides = {}) {
  const text = String(artifactText || "");
  const rubric = { ...DEFAULT_RUBRIC, ...rubricOverrides };
  const threshold = Number(contractSpec.threshold ?? 8);
  const requiredSections = Array.isArray(contractSpec.requiredSections)
    ? contractSpec.requiredSections
    : ["findings", "decisions", "risks", "next actions"];
  const forbiddenPatterns = Array.isArray(contractSpec.forbiddenPatterns)
    ? contractSpec.forbiddenPatterns
    : [];
  const requiresLineRefs = contractSpec.requiresLineRefs !== false;
  const strictBoundaries = contractSpec.strictBoundaries !== false;

  const missingSections = requiredSections.filter((section) => !hasSection(text, section));
  const lineRefCount = countLineRefs(text);
  const forbiddenHits = forbiddenPatterns.filter((pattern) =>
    new RegExp(pattern, "i").test(text)
  );

  const dimensions = {
    clarity: scoreClarity(text),
    coverage: scoreCoverage(requiredSections, requiredSections.length - missingSections.length),
    verifiability: scoreVerifiability(lineRefCount, requiresLineRefs),
    boundaryRespect: scoreBoundaryRespect(forbiddenHits.length),
  };

  const overallScore = weightedScore(dimensions, rubric);

  const gaps = [];
  if (missingSections.length > 0) {
    gaps.push(`Missing sections: ${missingSections.join(", ")}`);
  }
  if (requiresLineRefs && lineRefCount === 0) {
    gaps.push("Missing file:line references.");
  }
  if (forbiddenHits.length > 0) {
    gaps.push(`Boundary violations matched: ${forbiddenHits.join(", ")}`);
  }

  const pass =
    overallScore >= threshold &&
    missingSections.length === 0 &&
    (!requiresLineRefs || lineRefCount > 0) &&
    (!strictBoundaries || forbiddenHits.length === 0);

  return {
    pass,
    overallScore,
    threshold,
    dimensions,
    gaps,
    stats: {
      requiredSections,
      missingSections,
      lineRefCount,
      forbiddenHits,
    },
  };
}

function evaluateArtifactFile(filePath, contractSpec = {}, rubricOverrides = {}) {
  const content = fs.readFileSync(filePath, "utf8");
  return evaluateArtifact(content, contractSpec, rubricOverrides);
}

module.exports = {
  evaluateArtifact,
  evaluateArtifactFile,
};

if (require.main === module) {
  const filePath = process.argv[2];
  if (!filePath) {
    process.stderr.write("Usage: node scripts/artifact-evaluator.js <artifact-file>\n");
    process.exit(1);
  }
  const result = evaluateArtifactFile(filePath);
  process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
}
