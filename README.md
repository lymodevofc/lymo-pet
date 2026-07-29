# LymoPet

A pixel-art desktop pet that lives on top of your screen: it wanders, climbs the
screen edges, sits on your application windows, naps when you leave it alone,
catches whatever you copy, chats to you, runs your pomodoro timer, nags you
about reminders and about drinking water, has moods, and wears hats.

## Run

```
npm install
npm start
```

Build an installer / portable exe:

```
npm run dist
```

## How it works

| File | Role |
| --- | --- |
| `src/main.js` | Overlay window, tray menu, click-through hit testing, clipboard polling and history, pomodoro engine, reminder scheduler, health nudges, notification intake, panel windows, settings storage |
| `src/windows.js` | Finds the real application windows the pet can stand on |
| `src/preload.js` | Context-isolated IPC bridge (`window.lymo`) |
| `src/icon.js` | Builds the tray PNG at runtime, so there are no binary assets in the repo |
| `src/renderer/sprite.js` | Shared pixel toolkit (buffer, ellipse, silhouette outline, mirror, scoped `stamp`, shadow), the pose table, the Zzz/sparkle/held-item overlays, and the character registry |
| `src/renderer/accessories.js` | Cosmetic overlay catalogue: hats, glasses, held items |
| `src/renderer/characters/*.js` | One file per character, each self-registering |
| `src/renderer/app.js` | Behaviour state machine, physics, surfaces, input, render loop, speech, timer readout |
| `src/renderer/mood.js` | Happiness / energy / boredom, and what they do to behaviour |
| `src/renderer/characters/quadruped.js` | The four-legged body the dog is built from |
| `src/renderer/holidays.js` | The date-to-theme table |
| `src/renderer/menu.js` | The pet's right-click menu |
| `src/renderer/phrases.js` | Everything the pet says |
| `src/renderer/panels/*` | The frameless tool windows: clipboard history, reminders, accessories, mood, game |
| `src/renderer/settings.*` | Settings window |

### Characters

Four ship, switchable live from Settings:

| | Rig | Notes |
| --- | --- | --- |
| **Lemon** | biped | The original: ellipse body with end nubs, stubby limbs, a leaf |
| **Strawberry** | biped | Same rig, tapered body, calyx of leaves, seeds |
| **Cat** | biped | Redrawn from `cat.png`: front-facing, huge eyes, pink-lined ears |
| **Dog** | quadruped | Brown pup, floppy ears, stubby wagging tail, rump patch |

Nothing about the state machine is specific to any of them. A character is an
object registered under an id:

```js
LymoCharacters.register('cat', {
  label, GRID, CX, FEET, HIT, BODY_HALF, draw(ctx, state),
});
```

`GRID` is the sprite's pixel grid, `CX`/`FEET` are the anchor the pet is
positioned by, `HIT` is the mouse hit box, `BODY_HALF` is how close it can get
to a screen edge. Adding another is one new file plus a `<script>` tag in
`index.html`, `settings.html` and `panels/accessories.html` — the dropdown
builds itself from the registry.

#### Two rigs

The pose table turns an animation name and its progress into posture knobs, and
there are two of them because a side-on animal and a front-facing one do not
share a vocabulary:

- **`poseFor(state)`** — bipeds. Body offset and squash, expression keys, arm
  offsets, leg lengths, step offset.
- **`poseQuadFor(state)`** — quadrupeds. Body offset and squash, head offset,
  ear position, tail height and wag, four legs each with a lift and a stride
  offset, plus `sitting` / `lying` / `frontUp` flags for the poses where the
  animal is not simply standing.

Both cover every state the behaviour engine can ask for — idle, walk, jump,
fall, drag, climb, hang, yawn, sit, sleep, catch, happy — so a character built
on either plugs into everything (window-walking included) unchanged.

The quadruped gait is diagonal, which is what a real dog does at a walk: the
near front paw swings with the far back paw and vice versa. Getting that
pairing wrong is the difference between a walk and a hobble. Far legs are drawn
in the shade colour and near legs over the body, which is the whole depth cue
and the only one that survives at this size.

`characters/quadruped.js` is parameterised by species — palette, ears, tail,
muzzle width, markings — even though only the dog uses it today, so a second
four-legged animal is a small file rather than a rewrite. Two gotchas are baked
into its comments because both cost a render to find: the tail is drawn
*before* the body, so it has to clear the rump or it is simply painted over;
and the carried-icon anchor has to be pulled back from the head, because an
icon anchored on a head that far forward runs off the edge of the grid.

The **cat** is a biped despite being an animal: it is drawn front-facing, from
`cat.png`, so it has two visible legs and a pair of arms and fits the lemon's
rig exactly. The source is a 36×36 illustration with ~630 colours — heavily
anti-aliased rather than clean pixel art — so it is redrawn on the 48×48 grid
rather than downscaled, keeping what identifies it: huge dark eyes with double
highlights, tall pink-lined ears, grey-green fur with a white muzzle and chest.
Its legs are a shade darker than its belly with white paws, because a leg in
the same grey as the body it hangs from is invisible, and an invisible leg
means an invisible step.

### Accessories

Three independent slots, all worn at once, persisted in settings:

| Slot | Options |
| --- | --- |
| Hat | cap, crown, party hat, top hat, santa, witch, beanie, headphones, flower crown, bow |
| Glasses | round, sunglasses |
| Held item | coffee, balloon, flower, wand |

Everything in the catalogue is available from the start — nothing is locked,
earned or unlocked.

A character does not know what a hat looks like: it publishes anchors for the
current pose — `hat`, `eyeL`, `eyeR`, `hand` — and `accessories.js`
positions the art against them, so the catalogue works for every character
including any added later.

```js
function anchors(cy, pose) {
  return {
    hat:  { x, y, hw },   // centre of the head, top of it, half width
    eyeL: { x, y },       // top-left of each eye's 3x3 cell
    eyeR: { x, y },
    hand: { x, y },       // the near hand, wherever this pose put it
  };
}
```

That indirection is what keeps a hat glued on through the walk cycle, the sit,
the climb and the squash of a jump. Accessories are drawn before the mirror
pass, so facing direction comes free — art is authored facing right and comes
out correct facing left.

Two rules govern the art, both learned the hard way from a preview sheet:

- **Nothing thinner than 3px** goes through the outline pass. `LymoDraw.stamp()`
  traces a silhouette around only the pixels an accessory added, claiming one
  pixel on each side — so a 2px crown spike or a 1px brim comes out as solid
  outline colour and vanishes. Shapes are also kept touching, so the outline
  traces the outside of the whole hat rather than boxing in each part.
- **Thin details are drawn after the stamp**: steam, a balloon string, a wand
  shaft, a flower stem, and the glasses, which are small and already
  dark-rimmed and turned into a blindfold when outlined.

`stamp()` tracks the pixels an accessory *painted* rather than the pixels that
became newly opaque. That distinction is the whole feature: where a hat sits
over a head those pixels were already opaque, so the cheaper test excluded the
hat's own brim, and the traced boundary ran along the body's silhouette —
a dark line straight through the middle of the hat.

### Carried items

After a catch the pet holds a small icon: a document, a photo, an envelope, a
coffee, a book, a musical note, a heart, a star or a gift. Text gets a document
and an image gets a photo, but the content is checked for keywords first — a
notification about a build being *shipped* gets a star, one mentioning *coffee*
gets a cup — and a text catch has a small chance of something unrelated, which
keeps it from feeling mechanical. Icons are authored as pattern strings and run
through `stamp()`, so each gets the sprite's hard edge without hand-placing a
single outline pixel.

### Notifications

**LymoPet cannot read your Windows notifications, and does not pretend to.**
Reading the Action Center means the WinRT `UserNotificationListener`, which is
not reachable from Electron without a native module and which requires a
package identity a plain Win32 desktop app does not have. Anything claiming
otherwise would be scraping, fragile, and a privacy problem.

Instead it offers somewhere for *your own* tools to send notifications, and the
pet treats them exactly like a clipboard catch: it runs somewhere visible,
plays the catch animation, and then carries a little sealed envelope until you
click it to read the contents.

Two ways in — both local, neither requiring the sender to know anything about
Electron:

```bash
# 1. loopback HTTP (default 127.0.0.1:47821, configurable, can be turned off)
curl -X POST http://127.0.0.1:47821/notify \
     -H 'Content-Type: application/json' \
     -d '{"title":"Build finished","body":"lymo-web deployed to staging"}'

# GET works too, for things that cannot POST
curl 'http://127.0.0.1:47821/notify?title=Hello&body=From%20another%20app'

# 2. the command line - the running instance picks this up and exits
LymoPet.exe --notify "Build finished" "All 240 tests passed"
```

The server binds `127.0.0.1` only and takes no credentials: anything already
running as your user could pop a notification by other means anyway. Turn it
off in Settings if you would rather only use the command line.

### Mood

Three stats, 0–100, in `renderer/mood.js`:

| Stat | Rises | Falls |
| --- | --- | --- |
| Happiness | clicks, petting, catches, games, holidays | slowly, back towards neutral |
| Energy | sitting, sleeping | moving about, slowly while idle |
| Boredom | nothing happening | anything happening |

They are deliberately slow — a neglected pet is thoroughly bored in about
fifteen minutes, and a sleeping one is rested in about three. The stats do not
drive the pet directly; `profile()` turns them into behaviour weights, a speed
multiplier and a chatter bias, which is the only thing `app.js` consults. So a
happy pet jumps and climbs more, a bored one paces and turns in early, and a
tired one moves noticeably slower, yawns constantly and falls asleep sooner.

Mood is persisted, and aged for the time the app was closed — otherwise a pet
shut down exhausted would still be exhausted a week later, which reads as a bug
rather than as a mood. The right-click menu shows the one-word summary and
opens a live panel.

### Naming and special days

Name your pet in Settings. The name shows up in the tray tooltip, in the menu's
show/hide entry, and in chatter — `{name}` in a phrase is substituted, so lines
like `{name} is bored...` need no duplicate copy for every possible name.

`renderer/holidays.js` maps dates to themes. On a themed day the pet wears the
theme's accessories over whatever is equipped (for that day only) and mixes the
theme's lines into its chatter. Shipped: New Year, Halloween, Christmas, and
your birthday from Settings (`MM-DD`), which wins over a calendar holiday on
the same date. Adding one is a single entry:

```js
{
  id: 'talklikeapirate',
  label: 'Pirate Day',
  match: (d) => d.getMonth() + 1 === 9 && d.getDate() === 19,
  accessories: { hat: 'tophat' },
  greeting: 'Arrr!',
  lines: ['Shiver me timbers!', 'Where be the treasure?'],
}
```

`match(date, cfg)` gets the settings object too, which is all the birthday
entry uses to read a date the user configured.

### Water and posture reminders

Water is a plain interval (default hourly, configurable, can be disabled).

Posture is not an interval — it counts *active* time, using
`powerMonitor.getSystemIdleTime()`. After the configured stretch of continuous
use (default 50 minutes) the pet suggests a break and resting your eyes. Go
idle for several minutes (default 5) and the counter resets, on the assumption
you took one. This is why a reminder to take a break can never arrive because
you were already having one.

Both nudges hop on the spot and hold a bubble for a few seconds, rather than
sprinting to the middle of the screen — they should be hard to miss but they
are not emergencies.

### Standing on windows

The pet can walk along and sit on the top edges of your real application
windows, not just the screen edges. This is the least certain feature in the
app, so it is worth being precise about how it works and where it stops.

**How the bounds are found.** Electron can tell you about *your* windows and
nothing about anyone else's, and there is no cross-platform API for enumerating
other processes' windows. Rather than take on a native module and its
toolchain, `src/windows.js` spawns **one long-lived PowerShell process** that
P/Invokes user32's `EnumWindows` and prints one line per snapshot, ~1.4 times a
second. Spawning PowerShell per poll would cost far too much; spawning it once
and letting it loop costs a few hundred microseconds a second. The interop
lives in C# rather than in PowerShell callbacks, because marshalling a
PowerShell script block into `EnumWindows` is fragile across versions — here
PowerShell only calls one static method and prints the result.

Windows are filtered down to things you could sensibly stand on: visible, not
minimised, titled, not a tool window, not DWM-cloaked (suspended UWP apps and
virtual-desktop strays report perfectly good bounds while being invisible), at
least 80px wide, and not our own. Bounds come from `DWMWA_EXTENDED_FRAME_BOUNDS`
rather than `GetWindowRect`, because the latter includes the invisible ~8px
resize border — standing on that would put the pet *next to* the window rather
than on it.

**How the pet uses them.** Every surface — the floor and every window edge — is
the same kind of thing to the physics. Landing is by crossing: whatever the pet
passes through on the way down is what it lands on, which means jumping onto a
window, *and being thrown onto one*, both work without any pathfinding. On top
of that it deliberately hops up onto edges within reach (about 70px of rise,
the height a jump actually clears), walks along an edge and turns at the ends,
and occasionally steps off.

It keeps checking the window under its feet, so it **falls when that window is
closed, minimised, or dragged out from under it**, and **rides the window
sideways** when you drag it horizontally.

**Limitations, honestly:**

- **Windows only.** On any other platform the watcher reports that it is
  unsupported and the pet uses screen edges, exactly as it did before.
- **Top edges only.** It does not stand on the sides or bottoms of windows, and
  it has no notion of one window being in front of another — a window buried
  behind three others is still a valid perch, because Z-order is not consulted.
- **~700ms of latency.** Drag a window quickly and the pet lags behind before
  catching up or falling.
- **Very high edges are unreachable** by jumping; the pet can only get to them
  by being dropped there.
- If PowerShell is missing, blocked by policy, or returns junk, the failure is
  logged once and the pet **falls back to screen edges** rather than breaking.
  The health check is "did a snapshot actually arrive within 20 seconds", not
  "did anything appear on stderr" — PowerShell writes a `#< CLIXML` preamble to
  stderr as a matter of course, and treating that as fatal disables the feature
  on a perfectly healthy run.

Turn the whole thing off with **Walk on application windows** in Settings.

### Shadow

A pixel-art blob on the surface below the pet, which shrinks and fades as it
climbs away from it — most of what sells the height in the first place. It gets
its own canvas rather than being drawn into the sprite, because when the pet is
300px up a screen edge its shadow is still down on the floor. It is repainted
only when the blob visibly changes, not every frame.

### Click-through

The window covers the whole screen, so it runs with
`setIgnoreMouseEvents(true, { forward: true })`. The renderer publishes the pet's
bounding box over IPC; the main process compares it against the cursor position
every 40 ms and turns mouse events back on only while the cursor is over the pet
(and for the whole duration of a drag). Everywhere else, clicks land on whatever
is underneath.

Two things widen that: an open context menu takes the whole surface (so a click
anywhere dismisses it, with a 20 s failsafe so the desktop can never get stuck
behind a forgotten menu), and a waiting reminder bubble is folded into the
published hit box so it can be clicked away.

### Behaviours

- **Wander** – strolls along the bottom of the screen, turning at random
- **Jump** – hops mid-stroll with a squash/stretch arc
- **Climb** – walks to a screen edge, climbs up it, hangs for a few seconds,
  then either climbs back down or lets go and falls
- **Yawn** – stops for a stretch now and then
- **Sleep** – sits down and sleeps after ~2 minutes of no interaction, with
  rising Zzz. Wakes on a click or when you copy something
- **Clipboard catch** – on new clipboard content it runs to a visible spot,
  plays a catch animation, then carries a tiny document (text) or photo (image)
  icon. Click it to see a preview bubble
- **Chatter** – every few minutes while loafing it shows a speech bubble with a
  random line (bored, curious, encouraging, playful, sleepy), fading in, staying
  ~4 s and fading out. Which mood it draws from is biased by the mood stats.
  Contextual lines fire on a clipboard catch, on waking and while being dragged.
  Clicking the pet dismisses whatever it is saying
- **Focus** – during a pomodoro work session it sits calmly, stops chattering,
  and shows a small timer readout above its head
- **Window hopping** – jumps up onto the top edges of application windows,
  walks along them, and falls when one closes or moves away

### Right-click menu

Right-clicking the pet opens a dark pixel-art menu:

| Item | Does |
| --- | --- |
| Talk to me | A line on demand |
| Start Timer / Pause / Stop | Pomodoro, with the remaining time as a hint |
| Set Reminder | Opens the reminder composer |
| Clipboard History | Opens the history panel |
| Play a Game | Rock paper scissors against the pet |
| Accessories | Opens the cosmetics picker |
| Mood | Live happiness / energy / boredom, with the current mood as a hint |
| Sleep / Wake Up | Sends it to bed or gets it up |
| Hide | Same as the tray toggle |
| Settings | Opens Settings |

Active reminders are listed underneath with their countdowns.

The overlay is deliberately non-focusable, so it never receives key events — the
menu is pointer-only.

### Pomodoro

Default 25 min work / 5 min break, configurable in Settings. The countdown lives
in the **main** process so it keeps running while the pet is hidden and survives
a reload of the overlay. During work the pet sits still with a progress bar over
its head; when a session ends it jumps up, plays an excited animation and
announces the change in a bubble. Work always rolls into the break; whether the
break rolls back into work is the "Start the next session automatically" toggle.

### Reminders

Type what and when — `20 min`, `1h30m`, `1.5 hours`, `14:30`, `9pm` — and the
panel shows exactly when it will fire before you commit. A clock time that has
already passed today means tomorrow. Multiple reminders can be active; they are
listed in the panel and in the right-click menu, and persist across restarts.

When one fires the pet runs to the centre of the screen, hops, and shows the
reminder in a bubble that stays until it is clicked. Reminders that came due
while the app was shut still fire on launch, unless they are more than 12 hours
overdue — a week of backlog on startup helps nobody.

### Clipboard history

The last 10 copied items, text and images, newest first. Clicking an entry puts
it back on the clipboard (and the watcher is primed so the pet does not chase
its own tail re-catching it).

History is deliberately **memory-only** and dies with the app: it holds whatever
you have copied, which is exactly the kind of thing — passwords, tokens — that
should not be written to disk.

### CPU

The render loop is a single `requestAnimationFrame` with a frame budget: ~30 fps
while moving, ~18 fps while idle, ~10 fps while asleep. Each frame builds a
signature of the visible state and skips `putImageData` entirely when nothing
changed, so a sleeping pet redraws only for the drifting Zzz. The accessory
preview in the picker runs at 12 fps and only while that window is open.

## Settings

Stored in `%APPDATA%/LymoPet/settings.json`: character, name, size, speed, sleep delay,
clipboard/climb/jump/shadow/window-walking toggles, chatter on/off and
frequency, work and break lengths, auto-loop, water and posture reminder
settings, birthday, notification server on/off and port, equipped accessories,
active reminders, the game score and the mood stats. Changes apply live.
"Reset to defaults" leaves your reminders alone — they are user data, not a
preference.

Mood is the one setting not written on every change: it moves every frame, so
it is coalesced into one write a minute, plus one on quit.

## Debug log

`DEBUG` at the top of `src/renderer/app.js` (on by default) traces every
behaviour choice and each climb transition. Lines go to the renderer console and
to `%APPDATA%/LymoPet/lymopet-debug.log`, which the tray menu opens via
**Open debug log**. The file is truncated on each run. A climb reads like:

```
behaviour: climb
CLIMB ENTER: wall=left x=32 y=824 -> top=310 (ground=824)
CLIMB: reached top y=310, hanging 4.2s
CLIMB EXIT: letting go at y=310, falling
```

If `behaviour: climb` never appears, the state machine is not picking it; if it
appears without a following `CLIMB ENTER`, the walk to the edge is not arriving.
Timers, reminders, health nudges, notifications, mood ageing and the window
watcher all log from the main process the same way — if window walking is not
working, the log says why:

```
window tracking unavailable: no window data after 20s - falling back to screen edges
```

## Notes

- The overlay window is created with `focusable: false` so it never steals focus
  from the app you are working in. If clicks are not reaching the pet on your
  system, flip `FOCUSABLE` at the top of `src/main.js`.
- The pet uses the primary display and stands on the work area, i.e. on top of
  the taskbar rather than behind it.
- The tool panels are frameless and always-on-top, dragged by their title bar.
