import assert from "node:assert/strict";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { createBar } from "../../../tools/mockbar/index.mjs";

const APP_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const APP_ID = "io.github.shandrodan.fed-the-dog";

const GREEN = "#3DDC84FF";
const AMBER = "#FFB000FF";
const RED = "#E5484DFF";
const RED_DIM = "#4A1517FF";
const WHITE = "#FFFFFFFF";
const MIN = 60 * 1000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

/** Local time on the test day (2026-12-06), so the HH:MM checks match the bar's clock. */
const at = (h, m = 0) => new Date(2026, 11, 6, h, m, 0).getTime();

/** The log as the app stores it: [minutes since epoch, person index]. */
const logJson = (entries) => JSON.stringify({ v: 1, e: entries.map(([ms, p]) => [Math.floor(ms / MIN), p]) });

function makeNet() {
  const calls = [];
  const net = async (url) => {
    calls.push(url);
    return { status: 404, body: "no network in this app" };
  };
  return { net, calls };
}

async function start(opts = {}) {
  const { net, calls } = makeNet();
  const bar = createBar({
    appDir: APP_DIR,
    build: false, // npm test builds first
    startTime: opts.startTime ?? at(12, 0),
    net,
    localStorage: opts.localStorage ?? {},
    settings: opts.settings,
  });
  await bar.start();
  await bar.flush();
  return { bar, netCalls: calls };
}

const el = (bar, id, display = "front") => bar.elements(display).find((e) => e.id === id);
/** The front value as one string: the big number and its small unit, "45 min ago". */
const valueText = (bar) => {
  const big = el(bar, "value");
  const unit = el(bar, "value-unit");
  return unit ? `${big.text} ${unit.text}` : big.text;
};
const value = (bar) => ({ ...el(bar, "value"), text: valueText(bar) });
const backLines = (bar) =>
  [0, 1, 2, 3].map((i) => el(bar, `b-line-${i}`, "back")?.text.trim()).filter(Boolean);

async function step(bar, fn) {
  await fn();
  await bar.flush();
}

/**
 * Logs a meal through the flow: OK opens "WHO?", OK again offers "FEED", OK logs. Returns after the last
 * press, with the app showing the "FED hh:mm" flash.
 */
async function okFeed(bar, pick) {
  await step(bar, () => bar.press("start")); // idle -> WHO?
  if (pick) await step(bar, () => pick()); // choose someone with the wheel
  await step(bar, () => bar.press("start")); // WHO? -> FEED
  await step(bar, () => bar.press("start")); // FEED -> logged
}

/** The glow line under a control, or undefined when it is not lit. */
const glow = (bar) => el(bar, "glow-0");

test("first run shows the press hint", async () => {
  const { bar } = await start();
  assert.equal(value(bar).text, "PRESS OK");
  assert.equal(value(bar).color, WHITE);
  assert.equal(el(bar, "icon").path, "images/labrador.png");
  assert.deepEqual(backLines(bar), ["No meal yet"]);
});

test("OK opens the flow: WHO? with the wheel glow, nothing logged yet", async () => {
  const { bar } = await start();
  await step(bar, () => bar.press("start"));
  assert.equal(value(bar).text, "WHO?");
  assert.equal(value(bar).color, WHITE);
  assert.ok(glow(bar), "the wheel area is lit");
  assert.equal(glow(bar).x, 56);
  assert.equal(glow(bar).y, 0);
  assert.equal(glow(bar).width, 12);
  assert.equal(glow(bar).height, 1);
  assert.deepEqual(backLines(bar), ["No meal yet"], "nothing is logged by opening the flow");
});

test("the wheel picks a person, and 1.2 s after it stops the screen says FEED", async () => {
  const { bar } = await start();
  await step(bar, () => bar.press("start")); // WHO?
  await step(bar, () => bar.up()); // Someone -> Person 1 (the list wraps)
  assert.equal(value(bar).text, "PERSON 1");
  assert.equal(value(bar).color, WHITE);
  assert.ok(glow(bar), "still choosing: the glow stays");

  await step(bar, () => bar.advance(1100));
  assert.equal(value(bar).text, "PERSON 1", "1.1 s is not long enough: still choosing");

  await step(bar, () => bar.advance(200));
  assert.equal(value(bar).text, "FEED");
  assert.equal(value(bar).color, GREEN);
  assert.ok(glow(bar), "the glow stays until the flow ends");
});

test("turning the wheel again restarts the 1.2 s wait", async () => {
  const { bar } = await start();
  await step(bar, () => bar.press("start"));
  await step(bar, () => bar.up()); // Person 1
  await step(bar, () => bar.advance(900));
  await step(bar, () => bar.up()); // Person 2, the wait starts over
  assert.equal(value(bar).text, "PERSON 2");
  await step(bar, () => bar.advance(900));
  assert.equal(value(bar).text, "PERSON 2", "the second turn restarted the wait");
  await step(bar, () => bar.advance(400));
  assert.equal(value(bar).text, "FEED");
});

test("FEED logs the meal: bowl and FED time for two seconds, then the fed state", async () => {
  const { bar } = await start();
  await okFeed(bar);
  assert.equal(value(bar).text, "FED 12:00");
  assert.equal(value(bar).color, GREEN);
  assert.match(el(bar, "icon").path, /^images\/bowl_(full|empty)\.png$/);
  assert.equal(glow(bar), undefined, "the glow goes when the meal is logged");

  await step(bar, () => bar.advance(2100));
  assert.equal(value(bar).text, "0 min ago");
  assert.equal(value(bar).color, GREEN);
  assert.equal(el(bar, "icon").path, "images/labrador.png");
  assert.deepEqual(backLines(bar), ["12:00  Someone"]);
});

test("from FEED, another OK logs at once (no confirmation step)", async () => {
  const { bar } = await start();
  await okFeed(bar);
  await step(bar, () => bar.advance(60 * 1000)); // 12:01, within the old 2-minute window
  await okFeed(bar);
  assert.deepEqual(backLines(bar), ["12:00  Someone", "12:01  Someone"]);
});

test("Back cancels the flow: no meal, the idle screen again, and the glow is cleared", async () => {
  const { bar } = await start();
  await step(bar, () => bar.press("start"));
  await step(bar, () => bar.up());
  assert.equal(value(bar).text, "PERSON 1");

  await step(bar, () => bar.press("back"));
  assert.equal(value(bar).text, "PRESS OK", "back on the idle screen");
  assert.equal(glow(bar), undefined, "the strip is cleared");
  assert.deepEqual(backLines(bar), ["No meal yet"], "nothing was logged");

  // A Back from FEED cancels too.
  await step(bar, () => bar.press("start"));
  await step(bar, () => bar.up());
  await step(bar, () => bar.advance(1300));
  assert.equal(value(bar).text, "FEED");
  await step(bar, () => bar.press("back"));
  assert.equal(value(bar).text, "PRESS OK");
  assert.equal(glow(bar), undefined);
  assert.deepEqual(backLines(bar), ["No meal yet"]);
});

test("the whole feeding flow end to end: idle, WHO?, name, FEED, logged, cancel", async () => {
  const { bar } = await start({ startTime: at(12, 0), localStorage: { log: logJson([[at(11, 0), 0]]) } });
  const idleTexts = ["WHO?", "FEED"];
  const idleAgain = () => {
    assert.ok(!idleTexts.includes(value(bar).text), `the flow text "${value(bar).text}" is gone`);
    assert.equal(glow(bar), undefined, "the strip is out");
  };
  assert.ok(value(bar).text.length > 0, "1. idle: the app shows a value");

  // 1. Start opens "WHO?" and lights the glow under the wheel at x 56, y 0, 12x1.
  await step(bar, () => bar.press("start"));
  assert.equal(value(bar).text, "WHO?");
  const strip = glow(bar);
  assert.ok(strip, "the glow is lit");
  assert.deepEqual([strip.x, strip.y, strip.width, strip.height], [56, 0, 12, 1]);

  // 2. The wheel changes the name through settings.names.
  await step(bar, () => bar.up());
  assert.equal(value(bar).text, "PERSON 1");
  await step(bar, () => bar.down());
  assert.equal(value(bar).text, "SOMEONE", "down steps back to the last name");

  // 3. 1.2 s after the last turn, the screen says FEED.
  await step(bar, () => bar.advance(1100));
  assert.equal(value(bar).text, "SOMEONE", "still choosing at 1.1 s");
  await step(bar, () => bar.advance(200));
  assert.equal(value(bar).text, "FEED");

  // 4. OK on FEED logs one meal for that person and returns to idle.
  await step(bar, () => bar.press("start"));
  assert.match(value(bar).text, /^FED 12:00$/);
  assert.equal(glow(bar), undefined, "the strip goes out");
  await step(bar, () => bar.advance(2100));
  idleAgain();
  assert.deepEqual(backLines(bar), ["11:00  Person 1", "12:00  Someone"], "one meal, for Someone");

  // 5. Back from WHO? and from FEED cancels without logging.
  await step(bar, () => bar.press("start"));
  assert.equal(value(bar).text, "WHO?");
  await step(bar, () => bar.press("back"));
  idleAgain();

  await step(bar, () => bar.press("start"));
  await step(bar, () => bar.up()); // a turn, then the 1.2 s wait
  await step(bar, () => bar.advance(1300));
  assert.equal(value(bar).text, "FEED");
  await step(bar, () => bar.press("back"));
  idleAgain();
  assert.equal(backLines(bar).length, 2, "no meal was logged by either Back");
});

test("the wheel does nothing on the idle screen", async () => {
  const { bar } = await start();
  await step(bar, () => bar.up());
  assert.equal(value(bar).text, "PRESS OK");
  assert.equal(glow(bar), undefined, "the glow is only for the flow");
});

test("pressing the wheel at idle does nothing", async () => {
  const { bar } = await start();
  const before = value(bar).text;
  await step(bar, () => bar.press("ok"));
  assert.equal(value(bar).text, before, "the value is unchanged");
  assert.equal(glow(bar), undefined, "the glow stays out");
});

test("the spark moves along the wheel as it turns", async () => {
  const { bar } = await start();
  await step(bar, () => bar.press("start"));
  assert.equal(el(bar, "glow-spark").x, 60);
  await step(bar, () => bar.up());
  assert.equal(el(bar, "glow-spark").x, 62);
});

test("a turn after FEED goes back to choosing, and 1.2 s of stillness offers FEED again", async () => {
  const { bar } = await start();
  await step(bar, () => bar.press("start"));
  await step(bar, () => bar.up()); // Person 1
  await step(bar, () => bar.advance(1300));
  assert.equal(value(bar).text, "FEED");

  await step(bar, () => bar.up()); // Person 2: back to choosing, nothing logged
  assert.equal(value(bar).text, "PERSON 2");
  assert.equal(value(bar).color, WHITE);
  assert.ok(glow(bar), "still in the flow: the strip stays lit");
  assert.deepEqual(backLines(bar), ["No meal yet"]);

  await step(bar, () => bar.advance(1300));
  assert.equal(value(bar).text, "FEED");
  await step(bar, () => bar.press("start"));
  assert.deepEqual(backLines(bar), ["12:00  Person 2"], "the name chosen last is the one logged");
});

test("Back from FEED cancels: no meal, no glow", async () => {
  const { bar } = await start();
  await step(bar, () => bar.press("start"));
  await step(bar, () => bar.up());
  await step(bar, () => bar.advance(1300));
  assert.equal(value(bar).text, "FEED");

  await step(bar, () => bar.press("back"));
  assert.equal(value(bar).text, "PRESS OK", "back on the idle screen");
  assert.equal(glow(bar), undefined, "the strip is cleared");
  assert.deepEqual(backLines(bar), ["No meal yet"]);
});

test("the settle timer does not outlive the flow after quitting", async () => {
  const { bar } = await start();
  await step(bar, () => bar.press("start"));
  await step(bar, () => bar.up()); // arms the 1.2 s settle timer
  await step(bar, () => bar.press("back")); // cancel, then quit
  await step(bar, () => bar.press("back"));
  await step(bar, () => bar.advance(2000));
  assert.deepEqual(bar.alive(), { listeners: 0, timers: 0, pendingFetches: 0 });
});

test("fed, due soon, overdue and late states follow the meal times", async () => {
  // Default meals: 07:30 and 18:00. Fed at 12:00, the next meal is 18:00.
  const { bar } = await start();
  await okFeed(bar);
  await step(bar, () => bar.advance(3 * HOUR)); // 15:00
  assert.equal(value(bar).text, "3 h ago");
  assert.equal(value(bar).color, GREEN);

  await step(bar, () => bar.advance(2 * HOUR + 40 * MIN)); // 17:40, dinner in 20 min
  assert.equal(value(bar).text, "20 min left");
  assert.equal(value(bar).color, AMBER);

  await step(bar, () => bar.advance(21 * MIN)); // 18:01, one minute late
  assert.equal(value(bar).text, "1 min late");
  assert.ok([RED, RED_DIM].includes(value(bar).color), "overdue is red, pulsing");

  await step(bar, () => bar.advance(59 * MIN)); // 19:00
  assert.equal(value(bar).text, "1 h late");
});

test("due soon starts 30 minutes before the meal, not earlier", async () => {
  const { bar } = await start({ startTime: at(16, 0) });
  await okFeed(bar); // fed 16:00, next meal 18:00
  await step(bar, () => bar.advance(89 * MIN)); // 17:29: 31 min to go
  assert.equal(value(bar).color, GREEN);
  await step(bar, () => bar.advance(2 * MIN)); // 17:31: 29 min to go
  assert.equal(value(bar).text, "29 min left");
  assert.equal(value(bar).color, AMBER);
});

test("a meal logged just before a meal time covers it", async () => {
  // Fed 17:50 for the 18:00 meal: the next one due is 07:30 tomorrow, not 18:00.
  const { bar } = await start({ startTime: at(17, 50) });
  await okFeed(bar);
  await step(bar, () => bar.advance(15 * MIN)); // 18:05
  assert.equal(value(bar).color, GREEN);
  assert.equal(value(bar).text, "15 min ago");
});

test("Start held undoes the last meal, and says so when there is none", async () => {
  const { bar } = await start();
  await step(bar, () => bar.press("start", { hold: 800 }));
  assert.equal(value(bar).text, "NOTHING");

  await step(bar, () => bar.advance(2100));
  await okFeed(bar);
  await step(bar, () => bar.advance(2100));
  await step(bar, () => bar.press("start", { hold: 800 }));
  assert.equal(value(bar).text, "UNDONE");
  assert.deepEqual(backLines(bar), ["No meal yet"]);
});

test("back shows yesterday's count and the four latest meals of today", async () => {
  const yesterday = at(9, 0) - 24 * HOUR;
  const { bar } = await start({
    settings: {
      people: { person_1: "Ada", person_2: "Ben", person_3: "Cy", person_4: "Dee" },
    },
    localStorage: { log: logJson([[yesterday, 0], [yesterday + HOUR, 1], [at(7, 30), 0], [at(8, 0), 1], [at(9, 0), 2], [at(10, 0), 3], [at(11, 0), 4]]) },
  });
  assert.equal(el(bar, "b-foot", "back").text, "YESTERDAY 2");
  assert.deepEqual(backLines(bar), ["08:00  Ben", "09:00  Cy", "10:00  Dee", "11:00  Someone"]);
});

test("no network calls, and Back leaves nothing running", async () => {
  const { bar, netCalls } = await start();
  await okFeed(bar);
  await step(bar, () => bar.advance(3 * HOUR));
  assert.equal(netCalls.length, 0, "the app makes no network calls");
  assert.ok(bar.requests.every((r) => r.url.startsWith("http://localhost/")), "only the device API is used");
  assert.equal(bar.alive().listeners, 1);

  await step(bar, () => bar.press("back"));
  await step(bar, () => bar.advance(1000));
  assert.deepEqual(bar.alive(), { listeners: 0, timers: 0, pendingFetches: 0 });
});

test("meals per day: one meal means the next due is tomorrow morning", async () => {
  const { bar } = await start({ settings: { meals_per_day: 1 } });
  await okFeed(bar); // 12:00, the only meal is 07:30
  await step(bar, () => bar.advance(6 * HOUR + 1 * MIN)); // 18:01
  assert.equal(value(bar).color, GREEN, "not overdue: nothing is due until tomorrow");
  assert.equal(value(bar).text, "6 h ago");
});

test("a changed meal time is used, and the people list can change", async () => {
  const { bar } = await start({
    settings: {
      meal_times: { meal_2: "19:00" },
      people: { person_1: "Ada", person_2: "Ben", person_3: "Cy", person_4: "Dee" },
    },
  });
  await okFeed(bar, () => bar.up()); // someone -> Ada
  assert.deepEqual(backLines(bar), ["12:00  Ada"]);
  await step(bar, () => bar.advance(6 * HOUR + 30 * MIN)); // 18:30: the 19:00 meal is 30 min away
  assert.equal(value(bar).text, "30 min left");
});

test("reminder: overdue blinks the LEDs and plays a sound, once per meal", async () => {
  const { bar } = await start({ settings: { reminder: true } });
  await okFeed(bar); // 12:00
  await step(bar, () => bar.advance(6 * HOUR + 2 * MIN)); // 18:02, overdue
  assert.ok(bar.audio.some((a) => a.action === "play" && a.stock_path === "shared/sounds/calendar_reminder_ends.snd"));
  assert.ok(bar.leds.some((l) => l.color === "#FF0000FF"), "the LEDs blink red");
  const plays = bar.audio.filter((a) => a.action === "play").length;
  await step(bar, () => bar.advance(10 * MIN));
  assert.equal(bar.audio.filter((a) => a.action === "play").length, plays, "no repeat for the same meal");
});

test("reminder off: overdue plays nothing", async () => {
  const { bar } = await start();
  await okFeed(bar);
  await step(bar, () => bar.advance(7 * HOUR));
  assert.equal(bar.audio.length, 0);
});

test("the log keeps seven days: an old meal is dropped while the bar runs", async () => {
  const { bar } = await start({ localStorage: { log: logJson([[at(12, 0) - 6.9 * 24 * HOUR, 0]]) } });
  assert.match(value(bar).text, /late$/, "a week-old meal still counts");
  await step(bar, () => bar.advance(0.2 * 24 * HOUR));
  assert.equal(value(bar).text, "PRESS OK", "dropped once it is older than seven days");
});

test("the log keeps seven days: an entry from eight days ago is not loaded", async () => {
  const { bar } = await start({ localStorage: { log: logJson([[at(12, 0) - 8 * 24 * HOUR, 0]]) } });
  assert.equal(value(bar).text, "PRESS OK");
});

test("a corrupt saved log falls back to an empty one", async () => {
  const { bar } = await start({ localStorage: { log: "{not json" } });
  assert.equal(value(bar).text, "PRESS OK");
});

test("a meal logged in the future (clock set forward) is ignored; the bar shows the newest real meal", async () => {
  const { bar } = await start({ localStorage: { log: logJson([[at(9, 0) + DAY, 0]]) } });
  assert.equal(value(bar).text, "PRESS OK");
  assert.ok(!value(bar).text.includes("-"));

  const both = await start({ localStorage: { log: logJson([[at(11, 0), 0], [at(9, 0) + DAY, 1]]) } });
  assert.equal(value(both.bar).text, "1 h ago");
});

test("the back log is sorted oldest first, even when the saved log is out of order", async () => {
  const { bar } = await start({
    settings: { people: { person_1: "Ada", person_2: "Ben", person_3: "Cy" } },
    localStorage: { log: logJson([[at(12, 0), 0], [at(8, 0), 1], [at(11, 0), 2]]) },
  });
  assert.deepEqual(backLines(bar), ["08:00  Ben", "11:00  Cy", "12:00  Ada"]);
});

test("the overdue chime is not repeated after a relaunch for the same meal", async () => {
  const dueMin = Math.floor(at(18, 0) / MIN);
  const { bar } = await start({
    startTime: at(19, 0),
    settings: { reminder: true },
    localStorage: { log: logJson([[at(12, 0), 0]]), chimed: String(dueMin) },
  });
  assert.equal(bar.audio.filter((a) => a.action === "play").length, 0, "already chimed for this meal");
});
