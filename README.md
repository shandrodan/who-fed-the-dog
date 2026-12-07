# Who Fed the Dog?

A shared household log for the pet, on the BUSY Bar. One press of Start records a meal. The front
shows how long ago the dog was last fed, and turns amber when the next meal is due soon and red
when it's late. No account, network or phone: everything stays on the bar.

Status: MVP built, tested on mockbar and BUSY Bar Emulator (firmware 1.4.1 and 1.3.1); not yet run on a
device. See [docs/PROJECT.md](docs/PROJECT.md) for the spec and decisions.

## Controls

| Control | Action |
| --- | --- |
| Start (idle) | Open the feeding flow: the front says `WHO?` and a glow lights under the wheel. Nothing is logged yet. |
| Wheel (in the flow) | Scroll through the people; the name replaces `WHO?`. Turning again after `FEED` goes back to choosing and restarts the wait. |
| Wheel still 1.2 s | The front says `FEED`; Start logs the meal as the person shown and returns to the idle screen. |
| OK (wheel press) | Nothing, in any state. |
| Start (held) | Undo the last meal. |
| Back (in the flow) | Cancel: no meal, back to the idle screen. |
| Back (idle) | Quit. |

## Screens

- **Front:** a dog icon and the time: the count big with a small unit, `3 min ago` (green), `20 min left`
  (amber, 30 min before the next meal), `1 h late` (red, pulsing), `PRESS OK` (first run, nothing logged
  yet). Choosing who fed the dog: `WHO?`, then the name, with a 1-px yellow line on the top row under the
  wheel (columns 56-67) and a 3-row shadow fading and narrowing below it, breathing every 150 ms, plus a
  2-px spark that moves with the wheel; 1.2 s after the wheel stops the value becomes `FEED` and a green
  glow lights under the Start button (columns 17-54). After a meal is logged a bowl animation shows
  `FED 18:05` for 2 s.
- **Back:** `DOG TODAY`, then up to four of today's meals (`07:12  Mum`), and `YESTERDAY n` at the
  bottom.

A meal covers the meal times up to an hour after it. The next meal due is the first scheduled time
after that hour, so a meal logged at 17:50 for the 18:00 meal counts for 18:00.

## Settings

Set in the web UI (or on the bar where it says so):

- `meals_per_day`: 1-4, default 2. The first N meal times below are used.
- `meal_times`: four times, default 07:30, 18:00, 12:30, 21:00 (web UI only).
- `pet_name`: shown on the back screen, default "Dog" (web UI only).
- `people`: the names the wheel steps through. Eight optional text fields, Person 1..Person 8; the first
  two start as "Person 1" and "Person 2". Type a name to add that person, clear a field to skip it.
  "Someone" is always last. Names must be short: each is trimmed and cut to fit the 72 px screen.
  The settings format has no add/remove list, so a fixed set of eight slots is the closest it allows.
- `reminder`: off by default. When on, the LEDs blink red and a sound plays once when a meal turns overdue.

Settings are read when the app starts. Changes apply the next time it starts.

## Run and debug

The app has no device or network calls, so mockbar covers it fully on Linux, macOS and Windows.

```sh
npm test                         # build, then the logic and app tests (73 tests)
node test/screens.mjs            # every front and back state to screenshots/mock/*.png
npx tsc --noEmit                 # typecheck
```

On a BUSY Bar (USB or Wi-Fi), or on BUSY Bar Emulator, use the commands in
`apps/alert-hub/README.md` and `docs/BUSY_BAR_JS_APP_GUIDE.md` section 15. The app id is
`io.github.shandrodan.fed-the-dog` (32 characters, the firmware's limit).

## Layout

```
src/main.ts                    the app: screens, the flow, the draws
src/appmeta/settings.json      the settings above
src/appmeta/manifest.json      id, name, version, api_version
src/images/                    bowl_full.png, bowl_empty.png (8x8, RGBA)
src/images/dogs/               the 12 breed icons (8x8, RGBA; labrador.png is the old dog.png)
tools/gen-dog-icons.mjs        draws the breed icons from pixel maps in the script
src/logic.ts                   pure logic: status, the log, the feeding flow
src/elapsed.ts                 the idle value split into a big number and a small unit
src/people.ts                  the name fields to the wheel's names: trim, fit to the screen
test/logic.test.mjs            logic tests, including the flow steps and every value's width
test/elapsed.test.mjs          the split value, and every width against the real font metrics
test/people.test.mjs           name parsing, and the width of every character
test/app.test.mjs              behaviour tests on mockbar, including the whole feeding flow
test/dog-icons.test.mjs        the 12 breeds, their files, and the fallback
test/screens.mjs               screenshots of every state, the flow's screens included
prototype/index.html           the screen design, drawn at device resolution
docs/PROJECT.md                the spec and the decisions
```
