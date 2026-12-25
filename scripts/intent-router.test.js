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

test("One-Shot triggers count only at the start of the message", () => {
  assert.equal(routeIntent("/oneshot a landing page").mode, "oneshot");
  assert.equal(routeIntent("one-shot: a landing page").mode, "oneshot");
  assert.equal(routeIntent("/oneshotfoo").mode, "single");
  for (const phrase of [
    'reprompt this: explain what "one-shot this" means',
    "clean up this prompt: `tek promptla` in the docs",
    "don't polish it, one-shot this landing page",
    'cut the 8" board, one-shot this shelf, 10" wide',
    'use an 8"w top, one-shot this shelf, 10"d base',
    "please one-shot this landing page",
  ]) {
    assert.equal(routeIntent(phrase).mode, "single", phrase);
  }
});

test("routing stays fast on long input", () => {
  const big = " '".padEnd(1) + " '24".repeat(20000);
  const start = Date.now();
  routeIntent(big);
  assert.ok(Date.now() - start < 2000);
});

test("one-shot: needs no space, /oneshot needs whitespace or end", () => {
  assert.equal(routeIntent("one-shot:build a landing page").mode, "oneshot");
  assert.equal(routeIntent("/oneshot").mode, "oneshot");
  assert.equal(routeIntent("/oneshot a landing page").mode, "oneshot");
  assert.equal(routeIntent("/oneshot/config.json needs a comment").mode, "single");
});

test("a trigger phrase must not run into another Latin letter", () => {
  for (const phrase of [
    "one-shot açıkla: ne demek?",
    "one-shot açıkla: ne demek?".normalize("NFD"),
    "one shot ağ kurulumu nedir",
    "vibe code âdeti nedir".normalize("NFD"),
  ]) {
    assert.equal(routeIntent(phrase).mode, "single", phrase);
  }
  for (const phrase of ["one-shot a: çiçek dükkanı sitesi", "one-shot this游戏"]) {
    assert.equal(routeIntent(phrase).mode, "oneshot", phrase);
  }
});

test("a trigger typed with a Turkish capital İ still routes to oneshot", () => {
  for (const phrase of ["Tek Prompt İle bir oyun yap", "TEK PROMPT İLE BİR OYUN YAP"]) {
    assert.equal(routeIntent(phrase).mode, "oneshot", phrase);
  }
});

test("a one-shot trigger accepts the article 'an'", () => {
  for (const phrase of ["one-shot an app for invoicing", "one shot an RPG", "vibe code an arcade game"]) {
    assert.equal(routeIntent(phrase).mode, "oneshot", phrase);
  }
  for (const phrase of ["one-shot analysis of the logs", "vibe code anything"]) {
    assert.equal(routeIntent(phrase).mode, "single", phrase);
  }
});
