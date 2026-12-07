import assert from "node:assert/strict";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { measureTextWidth } from "../../../tools/mockbar/fonts.mjs";
import {
  DEFAULT_PEOPLE,
  PEOPLE_MAX,
  NAME_MAX_CHARS,
  NAME_MAX_PX,
  charPx,
  fitName,
  lastIndex,
  namePx,
  parsePeople,
} from "../src/people.ts";

const APP_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

test("the width table matches the bold font's real metrics for every printable ASCII character", () => {
  for (let code = 32; code <= 126; code++) {
    const ch = String.fromCharCode(code);
    assert.equal(charPx(code), measureTextWidth(ch, "bold", APP_DIR), `char ${JSON.stringify(ch)}`);
  }
});

test("name width is the font's width of the upper-case name", () => {
  for (const name of ["Mum", "Person 1", "Mary Jane", "ADA"]) {
    assert.equal(namePx(name), measureTextWidth(name.toUpperCase(), "bold", APP_DIR), name);
  }
});

test("no name is set: the defaults are Person 1 and Person 2", () => {
  assert.deepEqual(parsePeople(undefined), DEFAULT_PEOPLE);
  assert.deepEqual(parsePeople({}), DEFAULT_PEOPLE);
  assert.deepEqual(parsePeople(null), DEFAULT_PEOPLE);
  assert.deepEqual(parsePeople({ person_1: "  ", person_2: "" }), DEFAULT_PEOPLE);
  assert.deepEqual(DEFAULT_PEOPLE, ["Person 1", "Person 2"]);
});

test("filled fields become the list in order; empty ones are skipped", () => {
  assert.deepEqual(parsePeople({ person_1: "Mum", person_2: "Dad" }), ["Mum", "Dad"]);
  assert.deepEqual(parsePeople({ person_1: "Ada", person_3: "Ben", person_2: "" }), ["Ada", "Ben"]);
  assert.deepEqual(parsePeople({ person_1: "Ada", person_2: "Ben", person_3: "Cy", person_4: "Dee" }), [
    "Ada",
    "Ben",
    "Cy",
    "Dee",
  ]);
});

test("a single name is a one-person list, not a fallback", () => {
  assert.deepEqual(parsePeople({ person_1: "Percy" }), ["Percy"]);
});

test("all eight fields are read, and nothing beyond them", () => {
  const full = {};
  for (let i = 1; i <= PEOPLE_MAX; i++) full[`person_${i}`] = `P${i}`;
  full.person_9 = "Nine";
  assert.deepEqual(parsePeople(full), ["P1", "P2", "P3", "P4", "P5", "P6", "P7", "P8"]);
});

test("names are trimmed, non-ASCII is dropped and repeated spaces collapse", () => {
  assert.equal(fitName("  Mum  "), "Mum");
  assert.equal(fitName("Ada\tLee"), "Ada Lee");
  assert.equal(fitName("Zoë"), "Zo"); // no glyphs for ë: it becomes a space and is trimmed
  assert.equal(fitName("   "), "");
});

test("a name that is too wide is cut to fit the front, longest first", () => {
  assert.ok(namePx("Christopher".slice(0, NAME_MAX_CHARS)) > NAME_MAX_PX, "the test input is too long");
  const fitted = fitName("Christopher");
  assert.ok(namePx(fitted) <= NAME_MAX_PX, `"${fitted}" must fit`);
  assert.ok(fitted.length > 0);
  // Every word-shaped name up to NAME_MAX_CHARS fits once cut.
  for (const name of ["Wolfgang", "Alexander", "Grandma", "Mary-Jane", "Woodrow", "Bartholomew"]) {
    const cut = fitName(name);
    assert.ok(cut.length <= NAME_MAX_CHARS, `${name} -> ${cut}`);
    assert.ok(namePx(cut) <= NAME_MAX_PX, `${name} -> ${cut} is ${namePx(cut)} px`);
  }
});

test("words are dropped before letters: Grandma Ann becomes Grandma", () => {
  assert.equal(fitName("Ada Lee"), "Ada Lee");
  assert.equal(fitName("Grandma Ann"), "Grandma");
  // A hyphenated name is one word, so it loses letters rather than a whole part.
  assert.equal(fitName("Mary-Jane Smith"), "Mary-Jan");
});

test("a duplicate name is kept once, so the wheel has no twin entries", () => {
  assert.deepEqual(parsePeople({ person_1: "Mum", person_2: "mum", person_3: "Dad" }), ["Mum", "Dad"]);
});

test("the last index is where Someone sits, even with one person", () => {
  assert.equal(lastIndex(["Mum", "Someone"]), 1);
  assert.equal(lastIndex(["Someone"]), 0);
  assert.equal(lastIndex([]), 0);
});
