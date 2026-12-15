"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { routeIntent } = require("./intent-router");

test("routes one-shot triggers to oneshot mode", () => {
  for (const phrase of [
    "one-shot this: a roguelike in the browser",
    "one shot this landing page",
    "one-shot a survival game",
    "one-shot prompt for a note taking app",
    "tek prompt ile bir oyun yap",
    "tek promptla bir site yap",
    "tek seferde bir oyun yap",
    "vibe a game like Hades",
    "vibe code a synth in the browser",
    "build me a whole app for invoicing",
  ]) {
    const result = routeIntent(phrase);
    assert.equal(result.mode, "oneshot", `"${phrase}" should route to oneshot`);
    assert.equal(result.profile, "oneshot");
    assert.equal(result.reason, "oneshot-lane-trigger");
  }
});

test("one-shot triggers are narrow: ordinary requests stay single", () => {
  for (const phrase of [
    "build me a login form",
    "add a caching layer to the api",
    "create a dashboard for the billing data",
    "reprompt this: audit the backend and frontend in parallel",
    "tek prompt ver login formu icin",
    "bu is icin tek prompt yeter mi",
    "build me a wholesale pricing tool",
    "build me a wholehearted refactor plan",
  ]) {
    assert.equal(routeIntent(phrase).mode, "single", `"${phrase}" must stay single`);
  }
});

test("keeps /goal preflight prompts in single mode", () => {
  assert.equal(routeIntent("before /goal: ship a safe checkout migration").mode, "single");
});

test("empty input is single mode", () => {
  assert.equal(routeIntent("").reason, "empty-input");
});

test("forceSingle keeps a One-Shot phrase in single mode", () => {
  assert.equal(routeIntent("one-shot this checkout fix", { forceSingle: true }).mode, "single");
  assert.equal(routeIntent("one-shot this checkout fix").mode, "oneshot");
});

test("a One-Shot phrase inside quotes does not switch lanes", () => {
  assert.equal(routeIntent('reprompt this: explain what "one-shot this" means').mode, "single");
  assert.equal(routeIntent("clean up this prompt: `tek promptla` in the docs").mode, "single");
  assert.equal(routeIntent("one-shot this: a landing page").mode, "oneshot");
  assert.equal(routeIntent("reprompt this: explain what 'one-shot this' means").mode, "single");
  assert.equal(routeIntent("don't polish it, one-shot this landing page").mode, "oneshot");
});

test("apostrophes inside single quotes and inch marks do not break quote handling", () => {
  assert.equal(routeIntent("reprompt this: explain what 'one-shot this when you're ready' means").mode, "single");
  assert.equal(routeIntent('cut the 8" board, one-shot this shelf, 10" wide').mode, "oneshot");
});

test("a quoted phrase ending in a number, or containing 'em, stays quoted", () => {
  assert.equal(routeIntent('reprompt this: explain what "one-shot this 2" means').mode, "single");
  assert.equal(routeIntent("reprompt this: explain 'give 'em one-shot this' here").mode, "single");
});

test("an opening quote right after a digit is not an inch mark", () => {
  assert.equal(routeIntent('reprompt this: explain the shell argument 2"one-shot this"').mode, "single");
});

test("quote stripping stays fast on many unmatched apostrophes", () => {
  const big = " '".padEnd(1) + " '24".repeat(20000);
  const start = Date.now();
  routeIntent(big);
  assert.ok(Date.now() - start < 2000, "took " + (Date.now() - start) + "ms");
});

test("inch marks followed by punctuation do not open a quote", () => {
  assert.equal(routeIntent('reprompt this: explain an 8"-wide board labeled "one-shot this"').mode, "single");
  assert.equal(routeIntent('use an 8"-wide top, one-shot this shelf, 10" wide').mode, "oneshot");
});
