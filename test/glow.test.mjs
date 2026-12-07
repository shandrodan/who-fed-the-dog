import assert from "node:assert/strict";
import test from "node:test";
import { glowRects } from "../src/glow.ts";

test("no glow at idle", () => {
  assert.deepEqual(glowRects("none", 0, 0), []);
});

test("the wheel glow: 13 rects, a yellow line and its shadow, and the spark", () => {
  const rects = glowRects("wheel", 0, 2);
  assert.equal(rects.length, 13);
  const ids = rects.map((r) => r.id);
  assert.deepEqual(ids.slice(0, 4), ["glow-0", "glow-0l", "glow-0r", "glow-1"]);
  assert.equal(ids[ids.length - 1], "glow-spark");

  const byId = (id) => rects.find((r) => r.id === id);
  assert.equal(byId("glow-0").color, "#FFD24AFF");
  assert.equal(byId("glow-1").color, "#66541EFF");
  assert.deepEqual([byId("glow-3").x, byId("glow-3").width], [58, 8]);
  assert.equal(byId("glow-spark").x, 60);
});

test("the breath dims the whole glow", () => {
  const rects = glowRects("wheel", 4, 0);
  assert.equal(rects.find((r) => r.id === "glow-0").color, "#806925FF");
});

test("the Start glow: a green line under the button, no spark", () => {
  const rects = glowRects("start", 0, 0);
  assert.equal(rects.length, 12);
  const core = rects.find((r) => r.id === "glow-0");
  assert.equal(core.x, 17);
  assert.equal(core.width, 38);
  assert.equal(core.color, "#3DDC84FF");
});

test("every glow rect stays on the 72x16 front", () => {
  for (const kind of ["wheel", "start"]) {
    for (const r of glowRects(kind, 0, 0)) {
      assert.ok(r.x >= 0 && r.x + r.width <= 72, `${kind} ${r.id} fits across`);
      assert.ok(r.y >= 0 && r.y <= 3, `${kind} ${r.id} is in the top rows`);
    }
  }
});
