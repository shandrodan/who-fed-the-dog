/**
 * The front's glow: the line under the wheel while choosing who fed the dog, and under the Start button on
 * "FEED", each with a soft shadow below it. Pure: the app passes the state in and draws what it gets back.
 */

export type GlowKind = "none" | "wheel" | "start";

/** How long one breathing step lasts. */
export const GLOW_STEP_MS = 150;

/** The breath, one factor per phase: full, dimming to half and back. */
export const BREATH = [1, 0.9, 0.75, 0.6, 0.5, 0.6, 0.75, 0.9];

/** The spark's positions across the wheel strip. */
export const SPARK_STEPS = 6;
/** The spark's position when the flow opens: under the middle of the wheel. */
export const SPARK_START = 2;

/** How much of the colour each row of the shadow keeps: the line, then rows 1-3 below it. */
const SHADOW = [1, 0.4, 0.18, 0.08];

export interface GlowRect {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  color: string;
}

/** A colour scaled by a factor, as "#RRGGBBFF". */
export function scaleColor(rgb: [number, number, number], f: number): string {
  const hex = (c: number) => {
    const v = Math.max(0, Math.min(255, Math.round(c * f)));
    return v.toString(16).toUpperCase().padStart(2, "0");
  };
  return `#${hex(rgb[0])}${hex(rgb[1])}${hex(rgb[2])}FF`;
}

/**
 * The glow under a control spanning columns x0-x1: a 1 px line on the top row with a dim end pixel on each
 * side, then three shadow rows that narrow and fade with distance.
 */
function shadowRects(x0: number, x1: number, rgb: [number, number, number], f: number): GlowRect[] {
  const rects: GlowRect[] = [
    { id: "glow-0", x: x0, y: 0, width: x1 - x0 + 1, height: 1, color: scaleColor(rgb, f) },
    { id: "glow-0l", x: x0 - 1, y: 0, width: 1, height: 1, color: scaleColor(rgb, f * 0.35) },
    { id: "glow-0r", x: x1 + 1, y: 0, width: 1, height: 1, color: scaleColor(rgb, f * 0.35) },
  ];
  for (let r = 1; r <= 3; r++) {
    const a = x0 + (r - 1);
    const b = x1 - (r - 1);
    rects.push(
      { id: `glow-${r}`, x: a, y: r, width: b - a + 1, height: 1, color: scaleColor(rgb, f * SHADOW[r]) },
      { id: `glow-${r}l`, x: a - 1, y: r, width: 1, height: 1, color: scaleColor(rgb, f * SHADOW[r] * 0.5) },
      { id: `glow-${r}r`, x: b + 1, y: r, width: 1, height: 1, color: scaleColor(rgb, f * SHADOW[r] * 0.5) },
    );
  }
  return rects;
}

const WHEEL: [number, number, number] = [255, 210, 74];
const START: [number, number, number] = [61, 220, 132];
const SPARK_COLOR = "#FFF6D6FF";

/** The glow's rectangles for a kind, breathing phase and spark position. */
export function glowRects(kind: GlowKind, phase: number, spark: number): GlowRect[] {
  if (kind === "none") return [];
  const f = BREATH[phase % BREATH.length];
  if (kind === "wheel") {
    return [
      ...shadowRects(56, 67, WHEEL, f),
      { id: "glow-spark", x: 56 + 2 * spark, y: 0, width: 2, height: 1, color: SPARK_COLOR },
    ];
  }
  return shadowRects(17, 54, START, f);
}
