/**
 * Pure logic for Who Fed the Dog?: no device calls, no globals, so the tests can import it directly.
 */

/** One meal: [minutes since epoch, index into the names]. */
export type Entry = [number, number];

export type Status =
  | { kind: "first" }
  | { kind: "fed"; agoMin: number }
  | { kind: "soon"; inMin: number }
  | { kind: "late"; lateMin: number; dueMs: number };

/**
 * An entry this far ahead of the clock was logged while the clock was set forward, or the clock has since
 * corrected itself. Such an entry is ignored for "last fed" and the colour until the clock catches up. It is
 * kept in the log, not deleted.
 */
export const FUTURE_TOLERANCE_MS = 2 * 60 * 1000;

/** A meal covers every meal time up to this long after it. */
export const MIN_GAP_MIN = 60;

/** The value turns amber this long before the next meal is due. */
export const DUE_SOON_MIN = 30;

/** Entries older than this are dropped. */
export const KEEP_MIN = 7 * 24 * 60;

/** Meal times on the front and back: up to this many lines of today's log. */
export const BACK_LINES = 4;

/**
 * The feeding flow. Idle shows time since the last meal. OK opens it on "Who?"; the wheel chooses a
 * person; once the wheel has been still for SETTLE_MS, the screen says "Feed"; OK there logs the meal.
 * Back from any of these returns to idle.
 */
export type FlowMode = "idle" | "choose" | "ready";

/** How long the wheel is still before the choice is ready ("Feed"). */
export const SETTLE_MS = 1200;

/**
 * What OK does. Opening the flow shows "Who?" without logging anything; in the flow it moves on to
 * "Feed"; there it logs the person shown. `log` is true only on the last one.
 */
export function okStep(mode: FlowMode): { next: FlowMode; log: boolean } {
  if (mode === "choose") return { next: "ready", log: false };
  if (mode === "ready") return { next: "idle", log: true };
  return { next: "choose", log: false };
}

/** A wheel turn only chooses inside the flow; it re-arms the settle wait. */
export function turnStep(mode: FlowMode): FlowMode {
  return mode === "idle" ? "idle" : "choose";
}

/** The next person in the wheel, wrapping in both directions. */
export function stepPerson(selected: number, delta: number, count: number): number {
  if (count <= 0) return 0;
  return ((selected + delta) % count + count) % count;
}

/**
 * The front's value while choosing who fed the dog: the prompt before the wheel is touched, then the
 * name the wheel landed on.
 */
export function whoText(spun: boolean, name: string): string {
  return spun ? name.toUpperCase() : "WHO?";
}

/** Local "HH:MM". */
export function hm(ms: number): string {
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** Local midnight at or before the given time. */
export function dayStart(ms: number): number {
  const d = new Date(ms);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

/**
 * Minutes as "45M", "2H" or "3D". Never negative: a value below zero is shown as zero, so a clock that moved
 * back cannot put "-2456M" on the screen. From 60 minutes on it is always hours.
 */
export function span(min: number): string {
  const m = Math.max(0, Math.floor(min));
  if (m < 60) return `${m}M`;
  if (m < 48 * 60) return `${Math.floor(m / 60)}H`;
  return `${Math.floor(m / 1440)}D`;
}

/** The first scheduled meal strictly after the given time. `slots` are minutes after midnight, sorted. */
export function nextSlotAfter(ms: number, slots: number[]): number {
  const d = new Date(ms);
  for (let day = 0; day <= 2; day++) {
    for (const slot of slots) {
      const t = new Date(d.getFullYear(), d.getMonth(), d.getDate() + day, Math.floor(slot / 60), slot % 60).getTime();
      if (t > ms) return t;
    }
  }
  return ms + 24 * 60 * 60 * 1000; // unreachable with at least one slot
}

/** Entries sorted oldest first. */
export function sortEntries(entries: Entry[]): Entry[] {
  return [...entries].sort((a, b) => a[0] - b[0]);
}

/** The newest entry that is not in the future, or undefined. `entries` must be sorted. */
export function latestMeal(entries: Entry[], now: number): Entry | undefined {
  for (let i = entries.length - 1; i >= 0; i--) {
    if (entries[i][0] * 60000 <= now + FUTURE_TOLERANCE_MS) return entries[i];
  }
  return undefined;
}

/** Fed, due soon or late, from the newest meal that is not in the future. */
export function statusAt(entries: Entry[], slots: number[], now: number): Status {
  const last = latestMeal(entries, now);
  if (!last) return { kind: "first" };
  const lastMs = last[0] * 60000;
  const dueMs = nextSlotAfter(lastMs + MIN_GAP_MIN * 60000, slots);
  if (now >= dueMs) return { kind: "late", lateMin: Math.max(1, Math.floor((now - dueMs) / 60000)), dueMs };
  const untilMin = (dueMs - now) / 60000;
  if (untilMin <= DUE_SOON_MIN) return { kind: "soon", inMin: Math.ceil(untilMin) };
  return { kind: "fed", agoMin: Math.max(0, Math.floor((now - lastMs) / 60000)) };
}

/** The bold value on the front, for a status. Every string fits the 59 px beside the icon (checked in tests). */
export function valueText(st: Status): string {
  switch (st.kind) {
    case "first":
      return "PRESS OK";
    case "fed":
      return `${span(st.agoMin)} AGO`;
    case "soon":
      return `DUE ${st.inMin}M`;
    case "late":
      return `${span(st.lateMin)} LATE`;
  }
}

/** Today's meals (not in the future), oldest first. */
export function todayEntries(entries: Entry[], now: number): Entry[] {
  const start = dayStart(now);
  return sortEntries(entries).filter((e) => {
    const ms = e[0] * 60000;
    return ms >= start && ms <= now + FUTURE_TOLERANCE_MS;
  });
}

/** Yesterday's meal count. */
export function yesterdayCount(entries: Entry[], now: number): number {
  const today = dayStart(now);
  const yesterday = dayStart(today - 1);
  return entries.filter((e) => {
    const ms = e[0] * 60000;
    return ms >= yesterday && ms < today;
  }).length;
}

/** Drops entries older than a week. Returns the same array when nothing is dropped. */
export function prune(entries: Entry[], now: number): Entry[] {
  const cutoff = Math.floor(now / 60000) - KEEP_MIN;
  if (!entries.some((e) => e[0] < cutoff)) return entries;
  return entries.filter((e) => e[0] >= cutoff);
}

/** What the bar answered to a display draw. */
export type DrawEvent =
  | { type: "ok" }
  | { type: "status"; code: number; text: string }
  | { type: "error"; message: string };

export interface DrawState {
  /** The screen belongs to a higher-priority owner (a BUSY session or a firmware screen). */
  busy: boolean;
  /** Refusal codes already logged, so each is logged once. */
  seen: number[];
  /** A failed network error has been logged. */
  errorLogged: boolean;
}

export const INITIAL_DRAW_STATE: DrawState = { busy: false, seen: [], errorLogged: false };

/**
 * How a draw answer changes the state. A 409 is normal (the screen is busy): one line when it starts, one when
 * drawing works again, and never an error per frame. `resend` means the last frame did not show, so the next
 * draw sends the full frame again.
 */
export function drawOutcome(
  state: DrawState,
  ev: DrawEvent,
): { state: DrawState; resend: boolean; log?: { level: "log" | "error"; text: string } } {
  if (ev.type === "ok") {
    if (!state.busy) return { state, resend: false };
    return { state: { ...state, busy: false }, resend: false, log: { level: "log", text: "screen free again: drawing resumes" } };
  }
  if (ev.type === "status" && ev.code === 409) {
    if (state.busy) return { state, resend: true };
    return {
      state: { ...state, busy: true },
      resend: true,
      log: { level: "log", text: "screen busy (a higher-priority screen owns it): waiting" },
    };
  }
  if (ev.type === "status") {
    if (state.seen.includes(ev.code)) return { state, resend: true };
    return {
      state: { ...state, seen: [...state.seen, ev.code] },
      resend: true,
      log: { level: "error", text: `draw refused: ${ev.code} ${ev.text.slice(0, 80)}` },
    };
  }
  if (state.errorLogged) return { state, resend: true };
  return {
    state: { ...state, errorLogged: true },
    resend: true,
    log: { level: "error", text: `draw failed: ${ev.message}` },
  };
}
