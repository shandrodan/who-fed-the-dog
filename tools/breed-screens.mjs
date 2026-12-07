// Screenshots of every dog_icon breed on the front display, for looking at the pixel art.
// node tools/breed-screens.mjs /private/tmp/dog-note3
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createBar } from "../../../tools/mockbar/index.mjs";

const APP_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = process.argv[2] || "/private/tmp/dog-note3";
fs.mkdirSync(OUT, { recursive: true });

const settingsDoc = JSON.parse(fs.readFileSync(path.join(APP_DIR, "src", "appmeta", "settings.json"), "utf8"));
const breeds = settingsDoc.fields.dog_icon.options.map((o) => o.value);

const MIN = 60 * 1000;
const now = new Date(2026, 11, 6, 15, 0, 0).getTime();
// Fed at 12:00, so the frame is the green "3H AGO" state with the dog icon.
const log = JSON.stringify({ v: 1, e: [[Math.floor(new Date(2026, 11, 6, 12, 0, 0).getTime() / MIN), 0]] });

for (const breed of breeds) {
  const bar = createBar({
    appDir: APP_DIR,
    build: false,
    startTime: now,
    net: async () => ({ status: 404, body: "no network" }),
    localStorage: { log },
    settings: { dog_icon: breed },
  });
  await bar.start();
  await bar.flush();
  const icon = bar.elements("front").find((e) => e.id === "icon");
  if (icon?.path !== `images/${breed}.png`) throw new Error(`${breed}: icon is ${icon?.path}`);
  bar.screenshot("front", path.join(OUT, `${breed}.png`), { scale: 8 });
  await bar.press("back");
  console.log(`wrote ${breed}.png`);
}
