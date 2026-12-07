# Who Fed the Dog?

A shared household log for the pet. One press means "fed", and everyone in the house can see
when the dog was last fed and whether the next meal is due. It works offline.

Status: MVP built, tested on mockbar and BUSY Bar Emulator (firmware 1.4.1 and 1.3.1); not yet run on a device. Idea #2 of the
catalog analysis (score 29/30), see `research/catalog-analysis/report.md`.

App id: `io.github.shandrodan.fed-the-dog` (the spec's `who-fed-the-dog` is 36 characters, over the
firmware's 32-character limit; see Decisions).

## Concept

- One press of Start records a meal. The front shows how long ago the dog was fed, in big type.
- The colour carries the state: green while fed, amber as the next meal comes due, red once it's
  overdue.
- It needs no account, network or companion; everything stays on the bar.

## Why the desk beats the phone

It's the fridge-magnet problem: everyone in the house needs the answer, nobody wants a shared
account, and a kid can press a button. Phone pet apps need every family member to install the
app and sign in.

## Catalog gap (evidence)

No catalog app matches "fed the", "feed the" or pet care (searched 2026-12-05 across 307 apps). The pet
apps are virtual pets: `io.github.windagh.fish_tank` (#219), `io.github.torm89.little_fish` (#297)
and `io.github.gtobi.burrow` (#240). The only plant log is the hidden `io.ncoooooper.plantpour`, whose
source is gone.

## Screens

- **Front, fed:** a dog icon on the left and the time since the last meal: the count big
  (`extra_large`) with a small unit, `3` + `min ago`, in green.
- **Front, due soon:** the same shape in amber, with the time left: `20` + `min left`.
- **Front, overdue:** red, a gentle pulse, and the time past: `1` + `h late`.
- **Front, choosing who fed the dog:** `WHO?` until the wheel is turned, then the name (`MUM`), and a
  1-px yellow line on the top row under the wheel (columns 56-67), with a shadow fading over the three rows
  below it and a 2-px spark that moves with the wheel.
- **Front, wheel still:** 1.2 s after the last turn the value becomes `FEED` in green and the glow moves
  under the Start button (columns 17-54, green).
- **Front, just logged:** a short bowl animation and `FED 18:05` for 2 s; the glow goes out.
- **Front, first run:** `PRESS OK`.
- **Back:** today's log, one line per meal: time and who pressed (`07:12  Mum`, `18:05  Dad`),
  up to the last four, then yesterday's count at the bottom.

## Controls

| Control | Action |
| --- | --- |
| Start (idle) | Open the feeding flow: `WHO?`, the glow under the wheel. Nothing is logged yet. |
| Wheel (in the flow) | Scroll through the people; the name replaces `WHO?`. Turning again after `FEED` goes back to choosing and restarts the 1.2 s wait. |
| Wheel still 1.2 s | `WHO?`/the name becomes `FEED`. |
| Start (`WHO?` or a name) | Jump straight to `FEED` without waiting. |
| Start (`FEED`) | Log the meal as the person shown, and return to the idle screen. |
| OK (the wheel press) | Nothing, in any state. |
| Back (in the flow) | Cancel: no meal, the idle screen and the glow goes out. |
| Start (long) | Undo the last entry. |
| Back (idle) | Quit. |

## Settings

- `meals_per_day`: integer 1-4, default 2.
- `meal_times`: `time` settings for each meal, defaults 07:30 and 18:00 (meals 3 and 4: 12:30 and 21:00).
  These can only be set in the web UI, so the defaults must be sensible.
- `pet_name`: string, default "Dog" (web UI only, optional).
- `people`: a group of eight optional `string` fields, `person_1`..`person_8`, default "Person 1" and
  "Person 2" (the rest empty). A field with a name is a person; an empty field is skipped, so filling in
  two names is a two-person list and typing a third name adds a third person. `person_1` and `person_2`
  start filled, which is the "starts with Person 1, Person 2" list. Names are trimmed, capped at 10
  characters and cut to fit the 59 px front value (`fitName` in `src/people.ts`). "Someone" is always last.
  **A true "+ add" list is not possible:** the settings schema has no list/array type (see Decisions).
- `reminder`: boolean, default off. When on, blink the LEDs red and play a sound once a meal is overdue.
- `dog_icon`: enum of 12 dog breeds, default `labrador` (the original dog art, so the default look is
  unchanged). Each value draws `src/images/dogs/<value>.png`, an 8x8 RGBA icon, beside the time on the
  front; the build flattens that folder, so the app asks for `images/<value>.png`. The others: Golden
  Retriever, German Shepherd, French Bulldog, Bulldog, Poodle, Beagle,
  Rottweiler, Dachshund, Corgi, Husky, Chihuahua. `tools/gen-dog-icons.mjs` draws them (they are pixel
  maps in the script, not hand-made files); the bowl frames keep their own icons. An unknown value
  falls back to `labrador`.

## MVP scope

- One pet, fixed meal times, a 7-day log in `localStorage`.
- Front states and the back log.

## Out of scope

- Several pets or plants in one app. A "Who Watered the Plants?" variant could share the code later.
- Syncing between two bars. A JS app can't talk to another bar without a server.

## Technical notes

- Store entries as compact `[minutes since epoch, person index]` pairs and drop entries older than 7
  days, so the saved data stays tiny.
- Save once per press. That's rare, so flash wear is no concern.
- "Ago" text needs the bar's clock to be right. Whether JS `Date` follows the device time zone is
  unverified (see `platform_findings.md`), so test on a device.

## Open questions

1. Who-pressed via the wheel: is it worth the extra step, or should the MVP log time only?
2. Should the front ever go dark at night, or keep showing the state?
3. A name for the catalog: "Who Fed the Dog?" is clear but dog-only. "Fed Yet?" fits cats too.

## Decisions

Open questions, and what the build does:

1. **Who-pressed via the wheel.** Built: Start opens `WHO?`, the wheel steps through the names, and after
   1.2 s of stillness `FEED` offers the choice; Start then logs the person shown. Pressing the wheel (OK)
   does nothing, in every state. It is in the spec's controls table, so the MVP keeps it. The default is
   the last name ("Someone"), so a turn is optional: Start, Start, Start logs "Someone". The wheel adds no
   screen, only a step in the flow.
   The old double-feed guard (a second press within 2 minutes asked `AGAIN?`) is gone: the three-press
   flow itself makes an accidental double log unlikely, and asking again on the second meal of the day
   was noise.
2. **Front at night.** Not dark. The front keeps showing the state. A night mode would need a setting
   and a time window, which the MVP leaves out.
3. **Name.** Display name "Who Fed the Dog?" (the catalog and the apps menu show it). The app id is
   `io.github.shandrodan.fed-the-dog`: the spec's `who-fed-the-dog` made `io.github.shandrodan.who-fed-the-dog`,
   36 characters, and the guide's section 6 caps ids at 32 for the firmware. "Fed Yet?" was not used.

Clock changes (found on the emulator):

- **Entries in the future.** An entry more than 2 minutes ahead of the clock is ignored for "last fed"
  and for the colour, and is not shown on the back until the clock catches up. It stays in the log: not
  clamped to "FED NOW" (that would invent a meal) and not deleted (the clock may be right later). Undo
  removes the newest entry in the log, whatever its time.
- **No negative durations.** `span()` clamps below zero to `0M`, so `-2456M` cannot be drawn.
- **Log order.** Entries are kept sorted oldest first; the back shows today's last four in that order.
- **Chime once per meal.** The overdue meal's due time (minutes) is saved under `chimed` in `localStorage`
  when the chime plays, so a relaunch does not chime again for the same meal. A new overdue meal chimes once.
- **Width.** Every value from -1 day to 8 days is measured with the busy-lib font metrics
  (`test/logic.test.mjs` for the old one-line form, `test/elapsed.test.mjs` for the split form): the
  widest idle value is `20 min late`, 45 of the 59 px beside the icon.

Other choices made while building:

- **The idle value: number big, unit small.** The front reads "45 min", "3 h", "2 d", not "45m". The
  number is `extra_large` (14 px line, 10 px caps) at x 12, y 1, and its unit and qualifier are `small`
  (9 px line, 5 px caps) at `unitX()` in `src/elapsed.ts`, on y 6 so the small caps end on the number's
  bottom row: bottom-aligned, about 50% of the number's height. Minutes say "min", never "m"; hours and
  days keep "h" and "d" because the number beside them is what grew. "ago" and "late" stay, small, and
  every other front state (`PRESS OK`, `FEED`, `WHO?`, `FED 12:00`, `UNDONE`) is one `small` line at y 6.
  `src/elapsed.ts` holds the split and the widths; the unit is its own element, `value-unit`, cleared once
  with a `DisplayClear` when the value goes back to a single line.
- **Due and late times.** A meal covers the meal times up to one hour after it. The next meal due is the
  first scheduled time after that hour. Due soon is the last 30 minutes before it; late is at or after it.
  Example: fed 17:50 for the 18:00 meal, the next due is 07:30 tomorrow.
- **Values.** Minutes, then hours from 60 min, then days after 48 h: `45 min ago`, `3 h ago`, `2 d late`,
  `20 min left`. A count above 999 days is clamped, so it cannot widen past the screen. The front keeps
  one word at most (`PRESS OK`, `WHO?`, `FEED`, `UNDONE`, `NOTHING`); the state is carried by colour and
  the dog icon. The spec's "NOT FED" and "DINNER" labels are dropped for the 2-text rule (PROTOTYPE.md Rule 2).
- **The glow.** A 1-px line on the top row under the control: yellow `#FFD24A` under the wheel (columns
  56-67) while choosing, green `#3DDC84` under the Start button (columns 17-54) on `FEED`. Below it three
  shadow rows fade and narrow with distance, like a soft shadow, and the whole thing breathes once every
  150 ms. A 2-px spark on the line moves with the wheel. The rects are pure and live in `src/glow.ts`
  (`glowRects`), drawn with the ids `glow-0`..`glow-3` and their end pixels; each is removed with a
  `DisplayClear` for that id: the device replaces a drawn id but keeps one that is absent, so leaving it out
  of the next frame is not enough. `paint()` compares the ids of the last frame with the new ones and clears
  the ones that went.
- **FEED after 1.2 s of stillness.** A turn re-arms a `setTimeout(SETTLE_MS)`; when it fires the
  screen moves to `FEED`. Start from `WHO?`/a name skips the wait. A turn after `FEED` returns to choosing.
  The timeout is cleared when the flow ends, on Back, on a log, and on quit, so no timer outlives it.
- **Back in the flow cancels.** Unlike the idle screen's Back (which quits), a Back while choosing or
  showing `FEED` returns to the idle screen without logging. A second Back quits.
- **First run and after a week.** With no meal in the log, the front shows `PRESS OK`. Entries older
  than 7 days are dropped, so a dog left unlogged for a week shows `PRESS OK` again.
- **Undo.** Start held removes the last entry, whoever logged it, and shows `UNDONE`.
- **Reminder.** Default off. Blinks the LEDs with `led_notification_color` once per overdue meal. Plays
  `shared/sounds/calendar_reminder_ends.snd`, a stock sound the emulator accepts (the name comes from the
  emulator's own examples). `beep.snd`, which mockbar's self-test used, is refused with "Wrong file name".
- **Log format.** `{"v":1,"e":[[minutes since epoch, person index], ...]}` in `localStorage` under `log`.
  The person index maps to the names at display time, so changing the people set renames old entries.
- **Who can feed (people).** The schema has no list type, so the setting is a `group` of eight optional
  `string` fields rather than an add/remove list. Filled fields are the people, in field order, and empty
  ones are skipped; `parsePeople()` in `src/people.ts` does the reading. Names are ASCII, trimmed, capped
  at 10 characters and cut to fit the 59 px front value (measured with the bold font's real metrics in
  `test/people.test.mjs`). Duplicate names are dropped, and an all-empty group falls back to
  "Person 1", "Person 2". The opening selection is the last index, "Someone". This bump made
  `settings.json` version 2, which drops the old preset value.
- **Pet name.** Shown on the back as upper-case ASCII, with a 16-character maximum.

Known gaps, unverified or skipped:

- Not run on a device. The emulator runs covered both firmwares; the real bar is not checked.
- Time zone: the app uses the bar's local time through `Date`. Whether the bar's `Date` follows its
  time zone is unverified (see `platform_findings.md`).
- mockbar does not expose its `localStorage` store, so tests load a seeded log but cannot read back
  what the app saved. The save path is covered only by the code and by the device run.
- The icons are hand-drawn 8x8 PNGs. The template's app icons are still in `src/appmeta/`.
- The prototype's glyph shapes are approximate (the browser's fonts), as PROTOTYPE.md says. The
  screenshots from mockbar use mockbar's approximate bitmap font too.

## What the BUSY Bar Emulator found

Run on firmware 1.4.1 and 1.3.1 (heap peak about 75 KiB of 128 KiB in every run):

- **Reminder sound refused.** `beep.snd` returns "Wrong file name". The emulator's own examples use
  `shared/sounds/*.snd`; `shared/sounds/calendar_reminder_ends.snd` plays. Fixed in `src/main.ts`.
- **Audio stop after the sound ended.** Back sent `DELETE /api/audio/play` unconditionally, and the device
  answers 410 when nothing plays. Now sent only within the chime's 1.6 s window.
- **Notice stuck after the clock moved back.** The "UNDONE" notice ends at a time computed from `Date.now()`,
  so setting the clock back held it for hours. The app now clears short-lived states when the clock goes back.
- **Dim red too dark.** The overdue pulse's dim colour was nearly invisible on the panel. Now `#8C2226`.
- **Real font widths.** Checked on the emulator at the time: `PRESS OK`, `UNDONE`, `FED 12:00` and the
  longest name `PERSON 1` fit inside the 72 px front with a 1 px margin, and so did the old one-line values
  `AGAIN?`, `DUE 20M` and `42H LATE` before they were replaced by the split number-and-unit form
  (`test/elapsed.test.mjs` re-checks every current value against the real metrics).
- **Log persistence.** The meals survive a stop and relaunch (localStorage).
- **Reminder on relaunch.** A restart while a meal is overdue plays the chime once more: the once-per-meal
  memory is in RAM only. Accepted for the MVP.
- **Time zone.** The bar's clock is local time (+02:00 on this emulator) and the app's `Date` follows it.
- **Clock set forward, then back (second round).** A meal logged with the clock forward sat in the future
  after `time reset` and printed `-2456M AGO`. Fixed: future entries are ignored, durations are clamped,
  and every value is tested for width. See Decisions, "Clock changes".
- **Build split the modules.** The logic in its own file was emitted as `scripts/logic.js`, which the
  device does not load. Fixed by building with `--bundle`.
- **Chime on every relaunch.** Fixed: the chimed slot is remembered under `chimed`. Checked on the emulator:
  one chime for a new overdue meal, none after a stop and relaunch.
- **Busy screen (409) and refusals.** Draws use plain `fetch` and read the status. A 409 (a BUSY session or
  firmware screen owns the screen) logs one line when it starts and one when drawing resumes; the next draw
  after a refusal sends the full frame. Other statuses are logged once per code, network errors once. Tested
  with `drawOutcome` in `test/logic.test.mjs`: mockbar answers every localhost draw with 200 and cannot fake
  a 409, so the end-to-end 409 path is not covered there.
- **Icons.** Installed: variant v2 (the food bowl). The emulator's `icon` command re-encoded both from it, and the
  back's opaque pixels came out white (L=255); the back icon's grey was set back to #888888 (L=136) with the
  same alpha mask. Front 8x8 RGBA, back 11x11 LA.
- **The feeding flow on the emulator.** Walked end to end with screenshots: `1 min ago` (idle), Start →
  `WHO?` with the glow lit, `press up` → `PERSON 1`, `time advance 1.4s` → `FEED` in green, Start →
  `FED 21:43` and the glow out; the back shows `21:43  Person 1`. `press down` wrapped to `SOMEONE`, and
  Back on the name screen returned to idle and logged nothing. The glow's geometry is checked in
  `test/glow.test.mjs` and its placement on the front in `test/app.test.mjs`. The glow needs its own
  `DisplayClear`: mockbar's `elements()` and the device both keep a drawn id until it is deleted, so
  `paint()` clears the ids that went in the same round trip that draws the next frame.
