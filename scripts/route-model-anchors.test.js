const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { route, normalizeModel } = require("./route-model");
const { DEFAULT_MODEL_CATALOG } = require("./capability-policy");

const doc = fs.readFileSync(path.join(__dirname, "../references/runtime/model-profiles.md"), "utf8");
const ids = new Set([...doc.matchAll(/<a id="([^"]+)"><\/a>/g)].map((m) => m[1]));
const slug = (h) => h.toLowerCase().replace(/[^\p{L}\p{N} _-]/gu, "").replace(/ /g, "-");
for (const m of doc.matchAll(/^#{1,6} (.+)$/gm)) ids.add(slug(m[1]));

test("every emitted model-profile anchor exists in model-profiles.md", () => {
  const models = DEFAULT_MODEL_CATALOG.map((c) => c.id).concat(["local/llama", "local/qwen4:35b", "some-unknown-model", "constructor/custom-model", "__proto__/x", "toString"]);
  for (const id of models) {
    const { profile } = route("implement a new endpoint", [normalizeModel(id)]);
    const [file, anchor] = profile.split("#");
    assert.equal(file, "references/runtime/model-profiles.md");
    assert.ok(anchor && ids.has(anchor), `${id}: anchor #${anchor} not found (${profile})`);
  }
});

test("a caller-supplied unknown or prototype family does not crash routing", () => {
  for (const family of ["constructor", "__proto__", "toString", "made-up"]) {
    const r = route("fix a bug", [{ id: "some-model", family }]);
    assert.ok(r.profile.endsWith("#rules-for-every-current-model"), family);
  }
});
