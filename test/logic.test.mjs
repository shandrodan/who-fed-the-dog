import assert from "node:assert/strict";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { measureTextWidth } from "../../../tools/mockbar/fonts.mjs";
import {
  dayStart,
  latestMeal,
  nextSlotAfter,
  prune,
  span,
  statusAt,
  todayEntries,
  valueText,
  yesterdayCount,
  drawOutcome,
  INITIAL_DRAW_STATE,
  okStep,
  SETTLE_MS,
  stepPerson,
  turnStep,
  whoText,
} from "../src/logic.ts";

const APP_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const MIN = 60 * 1000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;
const at = (h, m = 0) => new Date(2026, 11, 6, h, m, 0).getTime();
const SLOTS = [450, 1080]; // 07:30 and 18:00

/** The front's value area: 72 px wide, the value starts at x = 12, a 1 px margin on the right. */
const VALUE_MAX_PX = 72 - 12 - 1;

const width = (text) => measureTextWidth(text, "bold", APP_DIR);

test("span is never negative and is hours from 60 minutes on", () => {
  assert.equal(span(-2456), "0M");
  assert.equal(span(-1), "0M");
  assert.equal(span(0), "0M");
  assert.equal(span(59), "59M");
  assert.equal(span(60), "1H");
  assert.equal(span(90), "1H");
  assert.equal(span(47 * 60 + 59), "47H");
  assert.equal(span(48 * 60), "2D");
});

test("every value from -1 day to 8 days fits the front, and never shows a minus sign", () => {
  let widest = 0;
  let widestText = "";
  const check = (text) => {
    assert.ok(!text.includes("-"), `"${text}" has a minus sign`);
    const w = width(text);
    if (w > widest) {
      widest = w;
      widestText = text;
    }
    assert.ok(w <= VALUE_MAX_PX, `"${text}" is ${w} px wide, the front has ${VALUE_MAX_PX}`);
  };
  for (let m = -DAY / MIN; m <= 8 * DAY / MIN; m += 1) {
    check(valueText({ kind: "fed", agoMin: m }));
    check(valueText({ kind: "late", lateMin: Math.max(1, m), dueMs: 0 }));
  }
  for (let m = 1; m <= 30; m++) check(valueText({ kind: "soon", inMin: m }));
  check(valueText({ kind: "first" }));
  console.log(`widest front value: "${widestText}", ${widest} of ${VALUE_MAX_PX} px`);
});

test("a meal in the future does not count, and does not decide the state", () => {
  const now = at(12, 0);
  const future = [[Math.floor((now + 60 * MIN) / MIN), 0]];
  assert.equal(latestMeal(future, now), undefined);
  assert.equal(valueText(statusAt(future, SLOTS, now)), "PRESS OK");

  // A real meal at 11:00 and one logged while the clock was set forward (tomorrow 09:00).
  const mixed = [[Math.floor(at(11) / MIN), 0], [Math.floor((at(9) + DAY) / MIN), 1]];
  assert.equal(valueText(statusAt(mixed, SLOTS, now)), "1H AGO");
});

test("an entry a minute or so ahead (clock jitter) still counts as now", () => {
  const now = at(12, 0);
  const jitter = [[Math.floor((now + 60 * 1000) / MIN), 0]];
  assert.equal(valueText(statusAt(jitter, SLOTS, now)), "0M AGO");
});

test("entries are sorted oldest first, and today's list follows that order", () => {
  const now = at(12, 0);
  const shuffled = [[Math.floor(at(12) / MIN), 0], [Math.floor(at(8) / MIN), 1], [Math.floor(at(11) / MIN), 2]];
  const today = todayEntries(shuffled, now);
  assert.deepEqual(
    today.map((e) => e[0]),
    [Math.floor(at(8) / MIN), Math.floor(at(11) / MIN), Math.floor(at(12) / MIN)],
  );
});

test("yesterday's count and pruning use local days and seven days", () => {
  const now = at(12, 0);
  const entries = [
    [Math.floor((at(9) - DAY) / MIN), 0],
    [Math.floor((at(10) - DAY) / MIN), 0],
    [Math.floor((at(9) - 8 * DAY) / MIN), 0],
    [Math.floor(at(11) / MIN), 0],
  ];
  assert.equal(yesterdayCount(entries, now), 2);
  assert.equal(prune(entries, now).length, 3, "the eight-day-old entry goes");
  assert.equal(dayStart(now), at(0));
});

test("the next meal is the first slot strictly after the given time", () => {
  assert.equal(nextSlotAfter(at(12), SLOTS), at(18));
  assert.equal(nextSlotAfter(at(18), SLOTS), at(7, 30) + DAY);
});

test("the feeding flow: idle, then who, then feed, and only the last OK logs", () => {
  const idle = okStep("idle");
  assert.deepEqual(idle, { next: "choose", log: false }, "OK on the idle screen opens the flow, no meal");
  assert.deepEqual(okStep("choose"), { next: "ready", log: false }, "OK on WHO? offers FEED, no meal");
  assert.deepEqual(okStep("ready"), { next: "idle", log: true }, "OK on FEED logs and returns to idle");
});

test("the wheel only chooses inside the flow, and a turn re-arms the settle wait", () => {
  assert.equal(turnStep("idle"), "idle", "turning the wheel on the idle screen starts nothing");
  assert.equal(turnStep("choose"), "choose", "a turn while choosing stays in choose");
  assert.equal(turnStep("ready"), "choose", "a turn after FEED goes back to choosing");
  assert.equal(SETTLE_MS, 1200, "the wheel must be still for 1.2 s before FEED");
});

test("the wheel steps through the people and wraps in both directions", () => {
  const count = 5; // Mum, Dad, Kid 1, Kid 2, Someone
  assert.equal(stepPerson(4, 1, count), 0, "Someone -> Mum");
  assert.equal(stepPerson(0, -1, count), 4, "Mum -> Someone");
  assert.equal(stepPerson(2, 1, count), 3);
  assert.equal(stepPerson(2, -3, count), 4);
  assert.equal(stepPerson(0, 0, count), 0);
  assert.equal(stepPerson(0, 1, 0), 0, "an empty list cannot step");
});

test("WHO? is the prompt until the wheel is turned, then the name", () => {
  assert.equal(whoText(false, "Mum"), "WHO?");
  assert.equal(whoText(true, "Mum"), "MUM");
  assert.equal(whoText(true, "Kid 1"), "KID 1");
});

test("each front value of the flow fits the front", () => {
  for (const text of ["WHO?", "FEED", ...["Mum", "Dad", "Kid 1", "Kid 2", "Someone", "Person 1"].map((n) => n.toUpperCase())]) {
    const w = width(text);
    assert.ok(w <= VALUE_MAX_PX, `"${text}" is ${w} px wide, the front has ${VALUE_MAX_PX}`);
  }
});

/** Runs a list of draw answers and collects the log lines and the resend decisions. */
function runDraws(events) {
  let state = INITIAL_DRAW_STATE;
  const logs = [];
  const resends = [];
  for (const ev of events) {
    const out = drawOutcome(state, ev);
    state = out.state;
    if (out.log) logs.push(out.log);
    resends.push(out.resend);
  }
  return { state, logs, resends };
}

test("a busy screen (409) for a long time is one log line, not an error per frame", () => {
  const events = Array.from({ length: 200 }, () => ({ type: "status", code: 409, text: "low priority" }));
  const { state, logs, resends } = runDraws(events);
  assert.equal(logs.length, 1);
  assert.equal(logs[0].level, "log");
  assert.equal(state.busy, true);
  assert.ok(resends.every((r) => r === true), "every refused frame is sent again in full later");
});

test("when the screen frees up, one line says so and the frame is drawn again", () => {
  const busy = Array.from({ length: 5 }, () => ({ type: "status", code: 409, text: "" }));
  const { state, logs, resends } = runDraws([...busy, { type: "ok" }, { type: "ok" }, { type: "ok" }]);
  assert.equal(logs.length, 2, "one line when busy starts, one when it ends");
  assert.equal(logs[1].text, "screen free again: drawing resumes");
  assert.equal(state.busy, false);
  assert.deepEqual(resends.slice(-3), [false, false, false]);
});

test("other refusals are logged once per status code, with the code and the text", () => {
  const events = [
    { type: "status", code: 400, text: "this application_name is currently not displaying anything" },
    { type: "status", code: 400, text: "again" },
    { type: "status", code: 400, text: "again" },
    { type: "status", code: 500, text: "boom" },
  ];
  const { logs } = runDraws(events);
  assert.equal(logs.length, 2);
  assert.equal(logs[0].level, "error");
  assert.match(logs[0].text, /400 this application_name/);
  assert.match(logs[1].text, /500 boom/);
});

test("network errors are logged once, however many frames fail", () => {
  const events = Array.from({ length: 50 }, () => ({ type: "error", message: "socket error" }));
  const { logs, resends } = runDraws(events);
  assert.equal(logs.length, 1);
  assert.ok(resends.every((r) => r === true));
});
