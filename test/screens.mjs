import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createBar } from "../../../tools/mockbar/index.mjs";

const APP_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT_DIR = path.join(APP_DIR, "screenshots", "mock");
fs.mkdirSync(OUT_DIR, { recursive: true });

const MIN = 60 * 1000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;
const at = (h, m = 0) => new Date(2026, 11, 6, h, m, 0).getTime();
const logJson = (entries) => JSON.stringify({ v: 1, e: entries.map(([ms, p]) => [Math.floor(ms / MIN), p]) });

const net = async () => ({ status: 404, body: "no network" });

async function open({ now, log = [], settings } = {}) {
  const bar = createBar({
    appDir: APP_DIR,
    build: false,
    startTime: now,
    net,
    localStorage: log.length ? { log: logJson(log) } : {},
    settings,
  });
  await bar.start();
  await bar.flush();
  return bar;
}

function save(bar, name) {
  bar.screenshot("front", path.join(OUT_DIR, `${name}-front.png`), { scale: 8 });
  bar.screenshot("back", path.join(OUT_DIR, `${name}-back.png`), { scale: 4 });
  console.log(`wrote ${name}`);
}

const TODAY_LOG = [[at(7, 30), 0], [at(8, 0), 1], [at(9, 0), 2], [at(10, 0), 3], [at(11, 0), 4]];
const YESTERDAY = [[at(12, 0) - DAY, 0], [at(18, 0) - DAY, 1]];

// 01. First run: nothing logged yet.
{
  const bar = await open({ now: at(12, 0) });
  save(bar, "01-first-run");
}

// 02. Fed, resting: 3 h since the 12:00 meal, 15:00 now.
{
  const bar = await open({ now: at(15, 0), log: [[at(12, 0), 0]] });
  save(bar, "02-fed-3h");
}

// 03. Due soon: 20 min to the 18:00 meal.
{
  const bar = await open({ now: at(17, 40), log: [[at(12, 0), 1]] });
  save(bar, "03-due-soon-20m");
}

// 04. Overdue: an hour late, pulsing red.
{
  const bar = await open({ now: at(19, 0), log: [[at(12, 0), 2]] });
  save(bar, "04-overdue-1h");
}

// 05. Overdue, days (extreme): the last meal was two days back.
{
  const bar = await open({ now: at(12, 0), log: [[at(12, 0) - 2 * DAY, 3]] });
  save(bar, "05-overdue-2d");
}

/** Logs a meal through the flow: OK opens "WHO?", OK offers "FEED", OK logs. */
async function feedThroughFlow(bar, pick) {
  await bar.press("ok"); // idle -> WHO?
  if (pick) await pick();
  await bar.press("ok"); // WHO? -> FEED
  await bar.press("ok"); // FEED -> logged
  await bar.flush();
}

// 06. Just pressed: the bowl frame and FED time for two seconds.
{
  const bar = await open({ now: at(12, 0) });
  await feedThroughFlow(bar);
  save(bar, "06-just-fed");
}

// 07. The flow, opened: "WHO?" with the strip lit under the wheel.
{
  const bar = await open({ now: at(12, 0) });
  await bar.press("ok");
  await bar.flush();
  save(bar, "07-who");
}

// 08. The flow, wheel turned: the chosen name (Person 1, after Someone).
{
  const bar = await open({ now: at(12, 0) });
  await bar.press("ok");
  await bar.up();
  await bar.flush();
  save(bar, "08-who-person-1");
}

// 08b. The flow, wheel still for 1.2 s: "FEED" in green.
{
  const bar = await open({ now: at(12, 0) });
  await bar.press("ok");
  await bar.up();
  await bar.advance(1300);
  await bar.flush();
  save(bar, "08b-feed");
}

// 09. Undone: Start held removes the last meal.
{
  const bar = await open({ now: at(12, 0), log: [[at(11, 0), 1]] });
  await bar.press("start", { hold: 800 });
  await bar.flush();
  save(bar, "09-undone");
}

// 10. Back: a full day, four meals shown, yesterday's count at the bottom.
{
  const bar = await open({ now: at(12, 0), log: [...YESTERDAY, ...TODAY_LOG] });
  save(bar, "10-back-full-day");
}

// 11. Back: nothing yet today.
{
  const bar = await open({ now: at(12, 0), log: YESTERDAY });
  save(bar, "11-back-empty-day");
}

// 12. Longest names: eight people fields, four meals, a long pet name is trimmed by the app.
{
  const bar = await open({
    now: at(12, 0),
    log: [[at(7, 30), 0], [at(8, 0), 1], [at(9, 0), 2], [at(11, 0), 3]],
    settings: {
      people: {
        person_1: "Grandma",
        person_2: "Person 1",
        person_3: "Person 2",
        person_4: "Person 3",
      },
      pet_name: "Biscuit the Dog",
    },
  });
  save(bar, "12-back-long-names");
}

// 13. Reminder on, overdue, back screen with the same meal.
{
  const bar = await open({ now: at(19, 0), log: [[at(12, 0), 0]], settings: { reminder: true } });
  save(bar, "13-overdue-reminder");
}
