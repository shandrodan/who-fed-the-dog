/**
 * The people setting: a group of optional name fields, turned into the list the wheel steps through.
 *
 * The BUSY Bar settings schema has no list type (its field types are boolean, integer, string, enum,
 * color, time, geolocation and group only), so a true "add a person" list cannot be stored. The closest
 * supported shape is one optional text field per person: filled in, that person is in the list; empty,
 * they are skipped.
 */

/** How many optional name fields the settings file offers. */
export const PEOPLE_MAX = 8;

/** The front value area: 72 px wide, the value starts at x = 12, a 1 px margin on the right. */
export const NAME_MAX_PX = 72 - 12 - 1;

/** A guard on silly input; the pixel cap below is the real limit. */
export const NAME_MAX_CHARS = 10;

export const DEFAULT_PEOPLE = ["Person 1", "Person 2"];

/**
 * The bold font's advance widths for ASCII 32-126, one base-36 digit each (the app draws names with
 * `font: "bold"`). The device has no font metrics for the app to ask, so the table is kept here.
 */
const BOLD_WIDTHS =
  "54489982444734467777777777235757a777766775676a877777778b777464755666666665565866665666787665456";

const FALLBACK_PX = 7;

/** Width in px of one ASCII character in the bold font. */
export function charPx(code: number): number {
  const at = code - 32;
  if (at < 0 || at >= BOLD_WIDTHS.length) return FALLBACK_PX;
  const n = parseInt(BOLD_WIDTHS.charAt(at), 36);
  return Number.isFinite(n) ? n : FALLBACK_PX;
}

/** Width in px of a name as the front draws it: upper-case bold. */
export function namePx(text: string): number {
  let total = 0;
  for (const ch of text.toUpperCase()) total += charPx(ch.charCodeAt(0));
  return total;
}

/** ASCII only (the screen has no other glyphs), single spaces, no ends. */
function tidy(value: string): string {
  return value.replace(/[^\x20-\x7e]/g, " ").replace(/\s+/g, " ").trim();
}

/**
 * A name cut to what the front can show: at most NAME_MAX_CHARS, and never wider than NAME_MAX_PX.
 * Words are dropped from the end before letters are, so "Mary Jane" becomes "Mary", not "Mary Jan".
 */
export function fitName(value: string): string {
  let name = tidy(tidy(value).slice(0, NAME_MAX_CHARS));
  while (name.length > 1 && namePx(name) > NAME_MAX_PX) {
    const cut = name.lastIndexOf(" ");
    name = (cut > 0 ? name.slice(0, cut) : name.slice(0, -1)).trim();
  }
  return name;
}

/**
 * The names from the setting's group: `{ person_1: "Mum", person_2: "Dad", ... }`. Empty fields are
 * skipped, so filling in two names is a two-person list. Falls back to DEFAULT_PEOPLE when nothing usable
 * is set, so the wheel is never empty.
 */
export function parsePeople(value: unknown): string[] {
  const group = typeof value === "object" && value !== null ? (value as Record<string, unknown>) : {};
  const names: string[] = [];
  const seen: string[] = [];
  for (let i = 1; i <= PEOPLE_MAX; i++) {
    const raw = group[`person_${i}`];
    if (typeof raw !== "string") continue;
    const name = fitName(raw);
    if (!name) continue;
    const key = name.toUpperCase();
    if (seen.indexOf(key) >= 0) continue;
    seen.push(key);
    names.push(name);
  }
  return names.length ? names : [...DEFAULT_PEOPLE];
}

/** The index of the last name, where "Someone" sits: the default selection. */
export function lastIndex(names: string[]): number {
  return Math.max(0, names.length - 1);
}
