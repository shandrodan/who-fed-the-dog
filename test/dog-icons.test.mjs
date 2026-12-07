import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { createBar } from "../../../tools/mockbar/index.mjs";

const APP_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const ICON_DIR = path.join(APP_DIR, "src", "images", "dogs");

/** Every breed the dog_icon setting offers, in the settings file's order. */
const BREEDS = [
  "labrador",
  "golden_retriever",
  "german_shepherd",
  "french_bulldog",
  "bulldog",
  "poodle",
  "beagle",
  "rottweiler",
  "dachshund",
  "corgi",
  "husky",
  "chihuahua",
];

const at = (h, m = 0) => new Date(2026, 11, 6, h, m, 0).getTime();

async function start(settings) {
  const bar = createBar({
    appDir: APP_DIR,
    build: false, // npm test builds first
    startTime: at(12, 0),
    net: async () => ({ status: 404, body: "no network" }),
    settings,
  });
  await bar.start();
  await bar.flush();
  return bar;
}

const iconPath = (bar) => bar.elements("front").find((e) => e.id === "icon")?.path;

test("the settings file offers exactly the 12 breeds, defaulting to the labrador", () => {
  const doc = JSON.parse(fs.readFileSync(path.join(APP_DIR, "src", "appmeta", "settings.json"), "utf8"));
  const field = doc.fields.dog_icon;
  assert.equal(field.type, "enum");
  assert.deepEqual(
    field.options.map((o) => o.value),
    BREEDS,
  );
  for (const option of field.options) assert.ok(option.label, `${option.value} has a label`);
  assert.equal(field.default, "labrador");
});

test("every breed has an 8x8 RGBA PNG", () => {
  for (const breed of BREEDS) {
    const file = path.join(ICON_DIR, `${breed}.png`);
    const png = fs.readFileSync(file);
    assert.equal(png.subarray(1, 4).toString("ascii"), "PNG", `${breed} is a PNG`);
    assert.equal(png.readUInt32BE(16), 8, `${breed} is 8 px wide`);
    assert.equal(png.readUInt32BE(20), 8, `${breed} is 8 px tall`);
    assert.equal(png[24], 8, `${breed} is 8 bits per channel`);
    assert.equal(png[25], 6, `${breed} is truecolour with alpha`);
  }
});

test("the icons folder holds no image the setting cannot pick", () => {
  const files = fs
    .readdirSync(ICON_DIR)
    .filter((n) => n.endsWith(".png"))
    .map((n) => path.basename(n, ".png"))
    .sort();
  assert.deepEqual(files, [...BREEDS].sort());
});

test("the default setting draws the labrador", async () => {
  const bar = await start();
  assert.equal(iconPath(bar), "images/labrador.png");
});

test("each breed setting draws its own icon", async () => {
  for (const breed of BREEDS) {
    const bar = await start({ dog_icon: breed });
    assert.equal(iconPath(bar), `images/${breed}.png`, breed);
    await bar.press("back");
  }
});

test("a different breed setting redraws the icon instead of keeping the first frame", async () => {
  // The app paints once with the defaults before the settings answer arrives; the breed must still change.
  const bar = await start({ dog_icon: "husky" });
  assert.equal(iconPath(bar), "images/husky.png");
  const draws = bar.requests.filter((r) => r.url.endsWith("/api/display/draw"));
  assert.ok(draws.length >= 2, "the settings answer sends a second frame");
});

test("an unknown dog_icon falls back to the labrador", async () => {
  for (const bad of ["corgi_", "Corgi", "", "nope"]) {
    const bar = await start({ dog_icon: bad });
    assert.equal(iconPath(bar), "images/labrador.png", JSON.stringify(bad));
  }
});
