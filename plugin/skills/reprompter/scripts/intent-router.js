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
  "one shot a",
  "one-shot prompt",
  "tek promptla",
  "tek prompt ile",
  "tek seferde",
  "vibe a game",
  "vibe code a",
  "build me a whole app",
  "build me a whole game",
  "build me a whole site",
];

function normalize(input) {
  return String(input || "").toLowerCase().replace(/\s+/g, " ").trim();
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function hasPhrase(text, phrase) {
  return new RegExp("(^|[^a-z0-9])" + escapeRegExp(phrase) + "(?=$|[^a-z0-9])").test(text);
}

// Drop quoted spans so a trigger quoted as content does not count. A double quote
// right after a digit is an inch mark (8"), and an apostrophe between letters
// (you're) is not a closing single quote.
function stripQuoted(text) {
  const word = (c) => c !== undefined && /[a-z0-9]/.test(c);
  const digit = (c) => c !== undefined && /\d/.test(c);
  const pairs = { '"': '"', "`": "`", "\u201c": "\u201d", "\u2018": "\u2019", "'": "'" };
  let out = "";
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    const close = pairs[c];
    const skip = !close || (c === '"' && digit(text[i - 1])) || (c === "'" && word(text[i - 1]));
    if (skip) { out += c; continue; }
    let j = i + 1;
    for (; j < text.length; j++) {
      if (text[j] !== close) continue;
      if (c === '"' && digit(text[j - 1])) continue;
      if (c === "'" && word(text[j - 1]) && word(text[j + 1])) continue;
      break;
    }
    if (j >= text.length) { out += c; continue; }
    out += " ";
    i = j;
  }
  return out;
}

function routeIntent(input, options = {}) {
  const text = normalize(input);
  if (text && options.forceSingle === true) {
    return { mode: "single", profile: "single", hits: [], reason: "forced-single-mode" };
  }
  if (!text) {
    return { mode: "single", profile: "single", hits: [], reason: "empty-input" };
  }
  // A trigger quoted as content does not switch lanes.
  const unquoted = stripQuoted(text);
  const hit = ONESHOT_LANE_TRIGGERS.find((trigger) => hasPhrase(unquoted, trigger));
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
