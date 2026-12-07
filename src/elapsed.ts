/**
 * The idle front value, split into a big number and a small unit, so the number is the main element.
 * Pure logic: no device calls, so the tests import it directly.
 *
 * The widths are busy-lib's font metrics copied into two small tables, and `test/elapsed.test.mjs`
 * checks every one of them against `measureTextWidth`.
 */

/** The font the number is drawn in: the largest one, digits only. Line height 14, caps 10 px. */
export const BIG_FONT = "extra_large";
/** Everything else on the front. Line height 9, caps 5 px. */
export const SMALL_FONT = "small";

/** Where the value starts: right of the dog icon, which covers x 1-10. */
export const VALUE_X = 12;
/** One pixel of breathing room on the right. The widest value must stay inside it. */
export const VALUE_MAX_PX = 72 - VALUE_X - 1;

/** Gap between the number and its unit. */
export const UNIT_GAP = 2;

/**
 * y of each part's line top. The big caps cover rows 3-12; the small caps cover rows 8-12, so the unit
 * is bottom-aligned with the number and the whole value sits centred on the 16 px front.
 */
export const BIG_Y = 1;
export const UNIT_Y = 6;
/** A one-line value in the small font, centred: its caps cover rows 8-12. */
export const LINE_Y = 6;

/** Advance widths in the small font, from busy-lib's `small` map. */
const SMALL_WIDTHS: Record<string, number> = {
  " ": 2,
  "!": 2, "?": 4, ":": 2,
  "0": 4, "1": 3, "2": 4, "3": 4, "4": 4, "5": 4, "6": 4, "7": 4, "8": 4, "9": 4,
  a: 4, b: 4, c: 4, d: 4, e: 4, f: 3, g: 4, h: 4, i: 2, j: 3, k: 4, l: 2, m: 6, n: 4,
  o: 4, p: 4, q: 4, r: 3, s: 4, t: 3, u: 4, v: 4, w: 6, x: 4, y: 4, z: 4,
  A: 5, B: 5, C: 5, D: 5, E: 5, F: 5, G: 5, H: 5, I: 2, J: 4, K: 5, L: 4, M: 6, N: 5,
  O: 5, P: 5, Q: 5, R: 5, S: 5, T: 4, U: 5, V: 4, W: 6, X: 4, Y: 4, Z: 4,
};

/** Advance widths of the digits in the big font. */
const BIG_WIDTHS: Record<string, number> = {
  "0": 8, "1": 5, "2": 8, "3": 8, "4": 8, "5": 8, "6": 8, "7": 8, "8": 8, "9": 8,
};

/** A string's width in the small font. A character the table omits counts as 5 px. */
export function smallWidth(text: string): number {
  let w = 0;
  for (const ch of text) w += SMALL_WIDTHS[ch] ?? 5;
  return w;
}

/** A string's width in the big font. */
export function bigWidth(text: string): number {
  let w = 0;
  for (const ch of text) w += BIG_WIDTHS[ch] ?? 5;
  return w;
}

/** The idle value in two parts. */
export interface ValueParts {
  /** The number, drawn big. */
  big: string;
  /** The unit and qualifier, drawn small: "min", "h", "d", "min ago", "h late". */
  unit: string;
}

/** The largest count drawn, so a clock far ahead cannot widen past the screen. */
const MAX_COUNT = 999;

/** A duration in whole minutes, floored and never negative. */
function minutes(min: number): number {
  return Math.max(0, Math.floor(min));
}

/** The number for a duration: minutes, then hours from 60 min on, then days from 48 h on. */
export function countFor(min: number): string {
  const m = minutes(min);
  const count = m < 60 ? m : m < 48 * 60 ? Math.floor(m / 60) : Math.floor(m / 1440);
  const text = String(count);
  return text.length > 3 ? String(MAX_COUNT) : text;
}

/**
 * The unit for a duration: "min" for minutes, never "m", so 45 minutes reads "45 min". Hours and days
 * keep one letter, because the number beside them is what grew.
 */
export function unitFor(min: number): string {
  const m = minutes(min);
  if (m < 60) return "min";
  if (m < 48 * 60) return "h";
  return "d";
}

/** A duration and its qualifier as the two parts: `{ big: "45", unit: "min ago" }`. */
export function spanParts(min: number, qualifier: string): ValueParts {
  const unit = unitFor(min);
  return { big: countFor(min), unit: qualifier ? `${unit} ${qualifier}` : unit };
}

/** Idle, fed: how long ago, with "ago". */
export function agoParts(agoMin: number): ValueParts {
  return spanParts(agoMin, "ago");
}

/** Overdue: how far past the due time, with "late". */
export function lateParts(lateMin: number): ValueParts {
  return spanParts(lateMin, "late");
}

/** Due soon: how long is left, with "left". */
export function leftParts(inMin: number): ValueParts {
  return spanParts(inMin, "left");
}

/** x of the unit, so it sits right after the number. */
export function unitX(parts: ValueParts): number {
  return VALUE_X + bigWidth(parts.big) + UNIT_GAP;
}

/** How wide the value is, number, gap and unit. */
export function partsWidth(parts: ValueParts): number {
  return bigWidth(parts.big) + UNIT_GAP + smallWidth(parts.unit);
}

/** The value as one line of text, for tests and for logging: "45 min ago". */
export function partsText(parts: ValueParts): string {
  return `${parts.big} ${parts.unit}`;
}
