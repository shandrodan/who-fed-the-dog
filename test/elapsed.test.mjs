import assert from "node:assert/strict";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { measureTextWidth } from "../../../tools/mockbar/fonts.mjs";
import {
  agoParts,
  BIG_FONT,
  BIG_Y,
  bigWidth,
  countFor,
  lateParts,
  leftParts,
  partsText,
  partsWidth,
  SMALL_FONT,
  smallWidth,
  spanParts,
  UNIT_GAP,
  UNIT_Y,
  unitFor,
  unitX,
  VALUE_MAX_PX,
  VALUE_X,
} from "../src/elapsed.ts";

const APP_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const MIN = 60 * 1000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

const realBig = (text) => measureTextWidth(text, BIG_FONT, APP_DIR);
const realSmall = (text) => measureTextWidth(text, SMALL_FONT, APP_DIR);

test("the width tables match the real font metrics", () => {
  // Every character the app can draw in the small font, and every digit in the big one.
  const small = " abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789:?!";
  for (const ch of small) {
    assert.equal(smallWidth(ch), realSmall(ch), `small "${ch}"`);
  }
  for (const digit of "0123456789") {
    assert.equal(bigWidth(digit), realBig(digit), `big "${digit}"`);
  }
});

test("the whole value width matches the sum of the real metrics", () => {
  for (const parts of [agoParts(0), agoParts(45), agoParts(3 * 60), agoParts(2 * 1440), lateParts(59)]) {
    const expected = realBig(parts.big) + UNIT_GAP + realSmall(parts.unit);
    assert.equal(partsWidth(parts), expected, partsText(parts));
  }
});

test("minutes read min, not m; hours and days keep one letter", () => {
  assert.equal(unitFor(0), "min");
  assert.equal(unitFor(45), "min");
  assert.equal(unitFor(59), "min");
  assert.equal(unitFor(60), "h");
  assert.equal(unitFor(47 * 60 + 59), "h");
  assert.equal(unitFor(48 * 60), "d");
});

test("the number counts minutes, then hours, then days", () => {
  assert.equal(countFor(-2456), "0");
  assert.equal(countFor(0), "0");
  assert.equal(countFor(1), "1");
  assert.equal(countFor(45), "45");
  assert.equal(countFor(59), "59");
  assert.equal(countFor(60), "1");
  assert.equal(countFor(90), "1");
  assert.equal(countFor(47 * 60 + 59), "47");
  assert.equal(countFor(48 * 60), "2");
  assert.equal(countFor(8 * 1440), "8");
});

test("the four requested readings", () => {
  assert.equal(partsText(agoParts(1)), "1 min ago");
  assert.equal(partsText(agoParts(45)), "45 min ago");
  assert.equal(partsText(agoParts(3 * 60)), "3 h ago");
  assert.equal(partsText(agoParts(2 * 1440)), "2 d ago");
});

test("the four cases fit between x 11 and x 71", () => {
  for (const parts of [agoParts(1), agoParts(45), agoParts(3 * 60), agoParts(2 * 1440)]) {
    assert.ok(VALUE_X >= 11, "the value starts right of the icon");
    assert.ok(unitX(parts) + smallWidth(parts.unit) <= 71, `${partsText(parts)} ends past x 71`);
  }
});

test("99+ days and beyond are clamped to three digits and still fit", () => {
  const long = agoParts(99 * 1440);
  assert.equal(partsText(long), "99 d ago");
  assert.ok(unitX(long) + smallWidth(long.unit) <= 71);
  const max = agoParts(1200 * 1440);
  assert.equal(partsText(max), "999 d ago");
  assert.ok(unitX(max) + smallWidth(max.unit) <= 71, "the clamp keeps the widest value on the screen");
});

test("every value from -1 day to 8 days fits beside the icon", () => {
  let widest = { parts: agoParts(0), width: 0 };
  const check = (parts) => {
    const w = partsWidth(parts);
    assert.ok(!parts.big.includes("-"), `"${partsText(parts)}" has a minus sign`);
    if (w > widest.width) widest = { parts, width: w };
    assert.ok(
      w <= VALUE_MAX_PX,
      `"${partsText(parts)}" is ${w} px wide, the front has ${VALUE_MAX_PX} beside the icon`,
    );
  };
  for (let m = -DAY / MIN; m <= 8 * DAY / MIN; m += 1) {
    check(agoParts(m));
    check(lateParts(Math.max(1, m)));
  }
  for (let m = 1; m <= 30; m++) check(leftParts(m));
  console.log(`widest idle value: "${partsText(widest.parts)}", ${widest.width} of ${VALUE_MAX_PX} px`);
});

test("the unit starts right after the number and stays on the screen", () => {
  for (const parts of [agoParts(1), agoParts(45), agoParts(3 * 60), agoParts(2 * 1440)]) {
    const x = unitX(parts);
    assert.equal(x, VALUE_X + realBig(parts.big) + UNIT_GAP);
    assert.ok(x + realSmall(parts.unit) <= 72 - 1, `${partsText(parts)} runs off the front`);
  }
});

test("the unit is bottom-aligned with the number", () => {
  // Cap boxes: the big font's caps start 2 px down the line and are 10 px tall, the small font's 5 px.
  assert.equal(BIG_Y + 2 + 10, UNIT_Y + 2 + 5);
});

test("a huge count is clamped instead of running off the screen", () => {
  assert.equal(countFor(999 * 1440), "999");
  assert.equal(countFor(100000 * 1440), "999");
  assert.ok(partsWidth(spanParts(100000 * 1440, "ago")) <= VALUE_MAX_PX);
});
