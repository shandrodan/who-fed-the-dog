import { device } from "@shared/device";
import type { DisplayDrawParams } from "@busy-app/busy-lib";
import manifest from "./appmeta/manifest.json";
import {
  BACK_LINES,
  type DrawEvent,
  type DrawState,
  drawOutcome,
  type Entry,
  type FlowMode,
  hm,
  INITIAL_DRAW_STATE,
  okStep,
  prune,
  SETTLE_MS,
  sortEntries,
  statusAt,
  stepPerson,
  todayEntries,
  type Status,
  turnStep,
  whoText,
  yesterdayCount,
} from "./logic";
import {
  agoParts,
  BIG_Y,
  lateParts,
  leftParts,
  LINE_Y,
  type ValueParts,
  UNIT_Y,
  unitX,
  VALUE_X,
} from "./elapsed";
import { DEFAULT_PEOPLE, lastIndex, parsePeople } from "./people";
import { GLOW_STEP_MS, type GlowKind, glowRects, SPARK_START, SPARK_STEPS } from "./glow";

type Elements = DisplayDrawParams["elements"];

/** The name the app draws under; the device clears elements by this id. */
const APP = manifest.id;

/** Must equal "version" in src/appmeta/settings.json. */
const SETTINGS_VERSION = 2;

const STORE_KEY = "log";
const CHIME_KEY = "chimed";
const LOG_VERSION = 1;

/** Redraw check. Frames are sent only when what they show changes. */
const TICK_MS = 500;

/** How long "FED hh:mm" (with the bowl) and the short notices stay up. */
const FLASH_MS = 2000;
const NOTICE_MS = 2000;

const WHITE = "#FFFFFFFF";
const GREY = "#888888FF";
const GREEN = "#3DDC84FF";
const AMBER = "#FFB000FF";
const RED = "#E5484DFF";
const RED_DIM = "#8C2226FF";
const LED_RED = "#FF0000FF";

/** Stock sound played once per overdue meal (reminder setting). The names the firmware accepts: shared/sounds/*.snd. */
const REMINDER_SOUND = "shared/sounds/calendar_reminder_ends.snd";
/** The chime is about 1.5 s long; a stop after that gets a 410 from the device. */
const SOUND_MS = 1600;

/** Meal times in minutes after midnight, used when a setting is missing: 07:30, 18:00, 12:30, 21:00. */
const DEFAULT_MEAL_MIN = [450, 1080, 750, 1260];

const SOMEONE = "Someone";
/** The default selection: the last name in the wheel, where "Someone" sits. */
const SOMEONE_INDEX = DEFAULT_PEOPLE.length;

/** The 12 breed icons in src/images/dogs/ (the values of the dog_icon setting). */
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
] as const;
type Breed = (typeof BREEDS)[number];
const DEFAULT_BREED: Breed = "labrador";

interface Settings {
  /** Meal times in minutes after midnight, sorted, one per meal per day. */
  slots: number[];
  petName: string;
  /** The people from the settings' name fields, then "Someone" last. */
  names: string[];
  reminder: boolean;
  /** Which breed icon the front shows. */
  dogIcon: Breed;
  /** Device path of that breed's icon. The build flattens src/images/dogs/ into images/. */
  dogIconPath: string;
}

const DEFAULTS: Settings = {
  slots: [DEFAULT_MEAL_MIN[0], DEFAULT_MEAL_MIN[1]],
  petName: "DOG",
  names: [...DEFAULT_PEOPLE, SOMEONE],
  reminder: false,
  dogIcon: DEFAULT_BREED,
  dogIconPath: `images/${DEFAULT_BREED}.png`,
};

interface Notice {
  text: string;
  color: string;
  until: number;
}

interface Frame {
  icon: "dog" | "bowl_full" | "bowl_empty";
  /** The front value: a big number and a small unit on the idle screen, one line otherwise. */
  value: ValueParts;
  /** "hero": the number is big and the unit small; "line": one small line, the other states. */
  valueStyle: "hero" | "line";
  color: string;
  /** Which glow is lit: under the wheel while choosing, under Start on "FEED", none otherwise. */
  glow: GlowKind;
  /** The breathing phase, 0-7. */
  glowPhase: number;
  /** The spark's position along the wheel strip. */
  spark: number;
  title: string;
  lines: string[];
  footer: string;
}

let settings: Settings = DEFAULTS;
/** Sorted oldest first. */
let entries: Entry[] = [];
let selected = SOMEONE_INDEX;
/** The wheel has been turned since the choosing screen opened (a name, not "WHO?", is shown). */
let spun = false;
let mode: FlowMode = "idle";
let wheelTimer: ReturnType<typeof setTimeout> | undefined;
/** The glow strip is on the screen: it has to be cleared with a request of its own. */
let glowIds: string[] = [];
/** The big/small unit is on the screen: it has to be cleared when the value goes back to one line. */
let unitShown = false;
let flashUntil = 0;
let flashTime = "";
let notice: Notice | undefined;
/** The overdue meal (in minutes since epoch of its due time) the chime was played for. Kept across launches. */
let chimedFor = 0;
let soundUntil = 0;
let stopped = false;
let timer: ReturnType<typeof setInterval> | undefined;
let lastTick = 0;

/** The breathing glow: a timer that runs only while the flow is open. */
let glowPhase = 0;
let spark = SPARK_START;
let glowTimer: ReturnType<typeof setInterval> | undefined;

// One frame in flight at a time; a newer one is sent as soon as the last one returns.
let drawing = false;
let again = false;
let lastKey = "";
let pendingLed: string | undefined;
let drawState: DrawState = INITIAL_DRAW_STATE;

const report = (err: unknown) =>
  console.error(`${APP}: ${err instanceof Error ? err.message : String(err)}`);

// ---------- Storage ----------

function loadEntries(): Entry[] {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (!raw) return [];
    const data = JSON.parse(raw) as { v?: unknown; e?: unknown };
    if (data.v !== LOG_VERSION || !Array.isArray(data.e)) return [];
    const valid = (data.e as unknown[]).filter(
      (x): x is Entry => Array.isArray(x) && x.length === 2 && typeof x[0] === "number" && typeof x[1] === "number",
    );
    return sortEntries(valid);
  } catch (err) {
    report(err);
    return [];
  }
}

function saveEntries(): void {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify({ v: LOG_VERSION, e: entries }));
  } catch (err) {
    report(err);
  }
}

function loadChimed(): number {
  try {
    const n = Number(localStorage.getItem(CHIME_KEY));
    return Number.isFinite(n) ? n : 0;
  } catch (err) {
    report(err);
    return 0;
  }
}

function saveChimed(min: number): void {
  try {
    localStorage.setItem(CHIME_KEY, String(min));
  } catch (err) {
    report(err);
  }
}

function nameOf(index: number): string {
  return settings.names[index] ?? "?";
}

// ---------- Actions ----------

function logMeal(now: number): void {
  entries = sortEntries([...entries, [Math.floor(now / 60000), selected]]);
  entries = prune(entries, now);
  saveEntries();
  flashUntil = now + FLASH_MS;
  flashTime = hm(now);
}

/** Start: open "WHO?", then "FEED", then log. The flow itself lives in logic.ts (okStep). */
function pressOk(now: number): void {
  const step = okStep(mode);
  if (step.log) logMeal(now);
  const prev = mode;
  mode = step.next;
  if (mode === "idle") {
    stopGlow();
  } else if (prev === "idle") {
    spark = SPARK_START;
    startGlow();
  }
  clearWheelTimer();
  spun = false;
}

/** The wheel picks a name inside the flow; 1.2 s without a turn offers "FEED". */
function turn(delta: number): void {
  const next = turnStep(mode);
  if (next === "idle") return;
  mode = next;
  selected = stepPerson(selected, delta, settings.names.length);
  spark = stepPerson(spark, delta, SPARK_STEPS);
  spun = true;
  askFeedLater();
}

/** The glow breathes while the flow is open: one step every GLOW_STEP_MS. */
function startGlow(): void {
  if (glowTimer !== undefined) return;
  glowTimer = setInterval(() => {
    glowPhase = (glowPhase + 1) % 8;
    paint();
  }, GLOW_STEP_MS);
}

function stopGlow(): void {
  if (glowTimer !== undefined) {
    clearInterval(glowTimer);
    glowTimer = undefined;
  }
  glowPhase = 0;
}

function clearWheelTimer(): void {
  if (wheelTimer !== undefined) {
    clearTimeout(wheelTimer);
    wheelTimer = undefined;
  }
}

/** "FEED": the wheel has stopped, so Start confirms the name on screen. */
function askFeed(): void {
  if (mode === "idle") return;
  clearWheelTimer();
  mode = "ready";
}

function askFeedLater(): void {
  clearWheelTimer();
  wheelTimer = setTimeout(() => {
    wheelTimer = undefined;
    askFeed();
    paint();
  }, SETTLE_MS);
}

/** Back cancels the flow: no meal, back to the idle screen. */
function cancelChoose(): void {
  clearWheelTimer();
  stopGlow();
  mode = "idle";
  spun = false;
}

/** Start held: remove the most recent entry. */
function undo(now: number): void {
  cancelChoose();
  flashUntil = 0;
  if (entries.length === 0) {
    notice = { text: "NOTHING", color: WHITE, until: now + NOTICE_MS };
    return;
  }
  entries = entries.slice(0, -1);
  saveEntries();
  notice = { text: "UNDONE", color: WHITE, until: now + NOTICE_MS };
}

// ---------- Screen ----------

/** What the screen shows at this moment. Pure given the state and the clock. */
function frameAt(now: number): Frame {
  const today = todayEntries(entries, now).slice(-BACK_LINES);
  const base = {
    glow: "none" as GlowKind,
    glowPhase: 0,
    spark: 0,
    title: `${settings.petName}  TODAY`,
    lines: today.length ? today.map((e) => `${hm(e[0] * 60000)}  ${nameOf(e[1])}`) : ["No meal yet"],
    footer: `YESTERDAY ${yesterdayCount(entries, now)}`,
  };

  if (mode === "ready") {
    return { ...base, icon: "dog", value: lineValue("FEED"), valueStyle: "line", color: GREEN, glow: "start", glowPhase, spark: 0 };
  }
  if (mode === "choose") {
    return { ...base, icon: "dog", value: lineValue(whoText(spun, nameOf(selected))), valueStyle: "line", color: WHITE, glow: "wheel", glowPhase, spark };
  }
  if (flashUntil > now) {
    const icon = Math.floor(now / 500) % 2 === 0 ? "bowl_full" : "bowl_empty";
    return { ...base, icon, value: lineValue(`FED ${flashTime}`), valueStyle: "line", color: GREEN };
  }
  if (notice && notice.until > now) {
    return { ...base, icon: "dog", value: lineValue(notice.text), valueStyle: "line", color: notice.color };
  }

  const st: Status = statusAt(entries, settings.slots, now);
  switch (st.kind) {
    case "first":
      return { ...base, icon: "dog", value: lineValue("PRESS OK"), valueStyle: "line", color: WHITE };
    case "fed":
      return { ...base, icon: "dog", value: agoParts(st.agoMin), valueStyle: "hero", color: GREEN };
    case "soon":
      return { ...base, icon: "dog", value: leftParts(st.inMin), valueStyle: "hero", color: AMBER };
    case "late": {
      // Gentle pulse: the value swaps between red and a dim red once a second.
      const color = Math.floor(now / 1000) % 2 === 0 ? RED : RED_DIM;
      return { ...base, icon: "dog", value: lateParts(st.lateMin), valueStyle: "hero", color };
    }
  }
}

/** A value that is one small line, with no big number: "PRESS OK", "MUM", "FED 12:00". */
function lineValue(text: string): ValueParts {
  return { big: text, unit: "" };
}

/**
 * The front value. The number is big (extra_large) with its unit small (small) and bottom-aligned to it,
 * so the number reads at a glance. The other states are one small line, in the same small size.
 */
function valueElements(f: Frame): Elements {
  if (f.valueStyle === "hero") {
    return [
      { id: "value", type: "text", text: f.value.big, font: "extra_large", color: f.color, x: VALUE_X, y: BIG_Y, align: "top_left", z_index: 1 },
      { id: "value-unit", type: "text", text: f.value.unit, font: "small", color: f.color, x: unitX(f.value), y: UNIT_Y, align: "top_left", z_index: 1 },
    ];
  }
  // One small line, vertically centred: the small caps cover rows 6-10 of 16.
  return [{ id: "value", type: "text", text: f.value.big, font: "small", color: f.color, x: VALUE_X, y: LINE_Y, align: "top_left", z_index: 1 }];
}

/** Front value and icon, and the back lines. Stable ids, so a draw replaces the last one. */
function elementsFor(f: Frame): Elements {
  const els: Elements = [
    { id: "icon", type: "image", path: f.icon === "dog" ? settings.dogIconPath : `images/${f.icon}.png`, x: 1, y: 4, align: "top_left", z_index: 1 },
    ...valueElements(f),
    { id: "b-title", type: "text", display: "back", text: f.title, font: "small", color: GREY, x: 6, y: 2, align: "top_left" },
  ];
  for (const r of glowRects(f.glow, f.glowPhase, f.spark)) {
    els.push({
      id: r.id,
      type: "rectangle",
      x: r.x,
      y: r.y,
      width: r.width,
      height: r.height,
      fill: "solid",
      fill_colors: [r.color],
      border_width: 0,
      z_index: r.id === "glow-spark" ? 1 : 0,
    });
  }
  for (let i = 0; i < BACK_LINES; i++) {
    els.push({
      id: `b-line-${i}`,
      type: "text",
      display: "back",
      text: f.lines[i] ?? " ",
      font: "large",
      color: WHITE,
      x: 6,
      y: 13 + i * 13,
      align: "top_left",
    });
  }
  els.push({ id: "b-foot", type: "text", display: "back", text: f.footer, font: "small", color: GREY, x: 6, y: 69, align: "top_left" });
  return els;
}

/**
 * Draws with plain fetch, so the status can be read: busy-lib turns every refusal into "Expected a function".
 * A refusal is logged through drawOutcome (once per cause), never once per frame.
 */
function send(elements: Elements, led: string | undefined, key: string, clearIds: string[]): void {
  drawing = true;
  again = false;
  lastKey = key;
  const body = JSON.stringify(
    led
      ? { application_name: APP, priority: 50, elements, led_notification_color: led }
      : { application_name: APP, priority: 50, elements },
  );
  const apply = (ev: DrawEvent) => {
    const out = drawOutcome(drawState, ev);
    drawState = out.state;
    if (out.log) console[out.log.level](`${APP}: ${out.log.text}`);
    if (out.resend) lastKey = ""; // the frame did not show: the next draw sends the full frame
  };
  const done = (ok: boolean): Promise<void> => {
    // The glow leaves with its own request: an id drawn again is replaced, but an absent one stays.
    if (!ok || clearIds.length === 0) return Promise.resolve();
    return fetch("http://localhost/api/display/draw", {
      method: "DELETE",
      body: JSON.stringify({ application_name: APP, element_ids: clearIds }),
    }).then(() => undefined);
  };
  fetch("http://localhost/api/display/draw", { method: "POST", body })
    .then(
      async (res) => {
        if (res.ok) {
          apply({ type: "ok" });
          return true;
        }
        apply({ type: "status", code: res.status, text: await res.text().catch(() => "") });
        return false;
      },
      (err: unknown) => {
        apply({ type: "error", message: err instanceof Error ? err.message : String(err) });
        return false;
      },
    )
    .then(done)
    .catch(report)
    .finally(() => {
      drawing = false;
      if (again) paint();
    });
}

function paint(): void {
  if (stopped) return;
  if (drawing) {
    again = true;
    return;
  }
  const now = Date.now();
  const frame = frameAt(now);
  const key = `${settings.dogIconPath}|${JSON.stringify(frame)}`;
  const led = pendingLed;
  const clearIds: string[] = [];
  // The glow and the unit leave with a request of their own: an id drawn again is replaced, an absent one stays.
  const ids = glowRects(frame.glow, frame.glowPhase, frame.spark).map((r) => r.id);
  for (const id of glowIds) if (!ids.includes(id)) clearIds.push(id);
  if (frame.valueStyle !== "hero" && unitShown) clearIds.push("value-unit");
  if (key === lastKey && led === undefined && clearIds.length === 0) return;
  glowIds = ids;
  unitShown = frame.valueStyle === "hero";
  pendingLed = undefined;
  send(elementsFor(frame), led, key, clearIds);
}

// ---------- App ----------

/** "HH:MM" (optionally with seconds) to minutes after midnight. */
function parseHM(value: unknown): number | undefined {
  if (typeof value !== "string") return undefined;
  const m = /^(\d{1,2}):(\d{2})(:\d{2})?$/.exec(value);
  if (!m) return undefined;
  const h = Number(m[1]);
  const min = Number(m[2]);
  return h < 24 && min < 60 ? h * 60 + min : undefined;
}

/** ASCII only: the screen has no glyphs for anything else. */
function clean(s: string): string {
  return s.replace(/[^\x20-\x7e]/g, "");
}

/** Reads the settings once. Any problem falls back to the defaults, so the app still works. */
async function loadSettings(): Promise<Settings> {
  try {
    const doc = (await device.AppsSettingsGet({ app_id: APP })) as unknown as {
      version?: unknown;
      values?: Record<string, unknown>;
    };
    if (doc.version !== SETTINGS_VERSION || !doc.values) return DEFAULTS;
    const v = doc.values;

    const perDay =
      typeof v.meals_per_day === "number" ? Math.min(4, Math.max(1, Math.round(v.meals_per_day))) : 2;
    const times = (typeof v.meal_times === "object" && v.meal_times !== null ? v.meal_times : {}) as Record<
      string,
      unknown
    >;
    const all = DEFAULT_MEAL_MIN.map((def, i) => parseHM(times[`meal_${i + 1}`]) ?? def);
    const slots = all.slice(0, perDay).sort((a, b) => a - b);

    const names = parsePeople(v.people);
    const pet = typeof v.pet_name === "string" ? clean(v.pet_name).trim().toUpperCase() : "";
    const breed = (BREEDS as readonly string[]).includes(String(v.dog_icon))
      ? (v.dog_icon as Breed)
      : DEFAULT_BREED;

    return {
      slots,
      petName: pet || "DOG",
      names: [...names, SOMEONE],
      reminder: v.reminder === true,
      dogIcon: breed,
      dogIconPath: `images/${breed}.png`,
    };
  } catch (err) {
    report(err);
    return DEFAULTS;
  }
}

function tick(): void {
  const now = Date.now();
  // The clock was set back (or corrected): the short-lived states would otherwise last until the old time.
  if (lastTick && now < lastTick - 1000) {
    flashUntil = 0;
    notice = undefined;
    cancelChoose();
  }
  lastTick = now;

  const pruned = prune(entries, now);
  if (pruned !== entries) {
    entries = pruned;
    saveEntries();
  }

  if (settings.reminder) {
    const st = statusAt(entries, settings.slots, now);
    const dueMin = st.kind === "late" ? Math.floor(st.dueMs / 60000) : 0;
    // Once per overdue meal: the slot it chimed for is remembered, so a relaunch does not chime again.
    if (st.kind === "late" && dueMin !== chimedFor) {
      chimedFor = dueMin;
      saveChimed(dueMin);
      pendingLed = LED_RED;
      soundUntil = now + SOUND_MS;
      device.AudioPlay({ application_name: APP, stock_path: REMINDER_SOUND }).catch(report);
    }
  }
  paint();
}

function main(): void {
  entries = loadEntries();
  entries = prune(entries, Date.now());
  chimedFor = loadChimed();

  // Back leaves the app. Once the timer is cleared and the handler detached, nothing keeps it alive.
  const unbind = listen("input", (event) => {
    if (stopped) return;
    const now = Date.now();
    if (event.key === "encoder") {
      turn(event.delta);
      paint();
      return;
    }
    if (event.key === "start" && event.action === "short") {
      pressOk(now);
      paint();
      return;
    }
    if (event.key === "start" && event.action === "long") {
      undo(now);
      paint();
      return;
    }
    if (event.key === "back" && event.action === "short") {
      // Choosing who fed the dog: the first Back cancels to the idle screen, a second one quits.
      if (mode !== "idle") {
        cancelChoose();
        paint();
        return;
      }
      stopped = true;
      clearWheelTimer();
      stopGlow();
      if (timer !== undefined) clearInterval(timer);
      // Only while the chime may still be playing: stopping with nothing playing gets a 410 from the device.
      if (Date.now() < soundUntil) device.AudioStop().catch(report);
      // Not detached from inside the handler: with nothing else left, the unbind stops the app on the spot.
      setTimeout(unbind, 0);
    }
  });

  timer = setInterval(tick, TICK_MS);
  paint();

  void loadSettings().then((s) => {
    settings = s;
    selected = lastIndex(s.names);
    paint();
  });
}

main();
