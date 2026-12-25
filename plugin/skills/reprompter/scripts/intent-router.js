#!/usr/bin/env node
"use strict";

// Routes a request to the Build (One-Shot) intent or to Improve (single prompt).

// One-Shot lane: explicit phrases only. Deliberately narrow: broad phrasing
// like "build me X" is ordinary Improve traffic and must not route here, because
// this lane emits a long autonomous build prompt. Each entry is matched as a
// whole phrase followed by a word boundary, so "build me a wholesale tool" does
// NOT route here. Turkish "tek prompt" alone is ordinary traffic
// ("tek prompt ver" = "give me a single prompt"), so only the build-intent
// forms are triggers.
const ONESHOT_LANE_TRIGGERS = [
  "one-shot this",
  "one shot this",
  "one-shot a",
  "one-shot an",
  "one shot a",
  "one shot an",
  "one-shot prompt",
  "tek promptla",
  "tek prompt ile",
  "tek seferde",
  "vibe a game",
  "vibe code a",
  "vibe code an",
  "build me a whole app",
  "build me a whole game",
  "build me a whole site",
];

function normalize(input) {
  // "İ" lowercases to "i" plus a combining dot, which would hide "Tek Prompt İle".
  return String(input || "").toLowerCase().replace(/i\u0307/g, "i").replace(/\s+/g, " ").trim();
}

// One-Shot only when the message starts with a trigger phrase, "/oneshot", or
// "one-shot:". A trigger anywhere else (quoted, explained, mid-sentence) stays
// in single mode. No quote scanning.
function startsWithTrigger(text) {
  // "one-shot:" is delimited by its colon; "/oneshot" must end or be followed by whitespace.
  if (text.startsWith("one-shot:")) return "one-shot:";
  if (text === "/oneshot" || text.startsWith("/oneshot ")) return "/oneshot";
  return ONESHOT_LANE_TRIGGERS.find((trigger) =>
    text.startsWith(trigger) && !/^[\p{Script=Latin}\p{M}\p{N}]/u.test(text.slice(trigger.length)));
}

function routeIntent(input, options = {}) {
  const text = normalize(input);
  if (text && options.forceSingle === true) {
    return { mode: "single", profile: "single", hits: [], reason: "forced-single-mode" };
  }
  if (!text) {
    return { mode: "single", profile: "single", hits: [], reason: "empty-input" };
  }
  const hit = startsWithTrigger(text);
  if (hit) {
    return { mode: "oneshot", profile: "oneshot", hits: [hit], reason: "oneshot-lane-trigger" };
  }
  return { mode: "single", profile: "single", hits: [], reason: "single-mode-intent" };
}

module.exports = { ONESHOT_LANE_TRIGGERS, routeIntent };

if (require.main === module) {
  const prompt = process.argv.slice(2).join(" ");
  process.stdout.write(`${JSON.stringify(routeIntent(prompt), null, 2)}\n`);
}
