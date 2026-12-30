# Duel terminal: UI/UX specification

The duel screen as a calm command terminal: dark, quiet, and bright only where the player can act.
Components: `src/ui/terminal/`. Sizes are in points, for a 393 × 852 iPhone unless noted.

## 1. Principles

1. **Light means "you can act here".** Cyan glow marks playable zones, the current phase and the main
   button. Everything else stays dim, so the board answers "what can I do?" at a glance.
2. **Every readout is true.** Show the turn, the link time, the count. No decorative numbers, and no
   "SECURE LINK" unless it follows the real connection. Wording that is always on stops being trusted.
3. **Cards carry the colour.** The frame around them stays blue-black.
4. **Red is rare.** Only a loss of the duel, or the negation of your own card.

## 2. Tokens

### Colour

| Token | Value | Use | Contrast on `#0B111E` |
|---|---|---|---|
| `base` → `baseDeep` | `#0B111E` → `#040814` | Background, top to bottom | – |
| `panel` | `rgba(11,17,30,0.78)` | Panel fill | – |
| `cyan` | `#00F3FF` | Active borders, playable zones, main action | 13.7 |
| `electric` | `#0072FF` | Finished phases, secondary lines. Not small text | 4.4 |
| `text` | `#E6F1FF` | Names, values, rules | 16.5 |
| `label` | `#8A9BC0` | Small labels | 6.8 |
| `telemetry` | `#4A5A80` | Lines, ticks, idle borders | 2.8 |
| `amber` | `#FFB400` | A change of state, waiting for an answer | 10.6 |
| `critical` | `#FF3B30` | Warnings (principle 4) | 5.3 |

Changes from the brief:

- `#4ASA80` isn't a valid colour, so it is read as `#4A5A80`. At 2.8:1 it is too faint for words
  (4.5:1 is the usual minimum), so labels use the lighter `#8A9BC0`.
- `#FF9B30` is orange and hard to tell from the amber. `#FF3B30`, the iOS system red, is used instead.

### Type

| Role | Font | Size / line | Notes |
|---|---|---|---|
| Phase, card name | SF Pro Rounded Bold | 15 / 18 | Uppercase, tracking 2.4 |
| Button | SF Pro Rounded Bold | 14 / 18 | Uppercase, tracking 1.6 |
| LP, ATK, DEF | SF Mono Semibold | 24 / 28 | Fixed-width digits, so counting doesn't shift |
| Telemetry | SF Mono Medium | 10 / 12 | Never smaller |
| Card rules | SF Pro Text | 13 / 17 | Sentence case; scrolls rather than shrinks |

React Native reaches the iOS fonts as `ui-rounded` and `ui-monospace`, so there are no font files to
load. Orbitron can replace the phase style later; keep it out of anything longer than two words.

### Shape and spacing

- Spacing: 4, 6, 8, 12, 16. Touch targets are at least 44 high; buttons are 48.
- Cuts are 45°: 14 on panels, 10 on buttons, 9 on LP modules, 7 on zones. Panels and buttons cut the
  top-left and bottom-right corners; zones cut all four.
- Borders: 1 idle, 1.5 active. The glow is three layered strokes inside the border.

## 3. Main Duel Screen

The zone grid keeps today's geometry (`src/utils/screenSize.js`): 7 across, each `width / 7.1` by
`height / 12`. Drag, drop and hit-testing don't change.

| Area | y | Height | Contents |
|---|---|---|---|
| Opponent's hand | 0 | 41 | Card backs, cut off by the top edge |
| Status strip | 50 | 12 | Link dot and time on the left, Match score on the right |
| Opponent's field | 71 | 142 | Spell & Trap row, then Monster row |
| Command band | 320 | 170 | My LP · phase panel · their LP (`boardLayout()` works out where they start) |
| Banished row | 489 | 71 | Banished pile at the right-hand end; the rest is empty |
| My field | 560 | 142 | Monster row, then Spell & Trap row |
| My hand | 702 | 150 | Fanned; the held card rises 14 |

**Command band.** Three modules, 8 side margins, 6 gaps: LP 84 wide, phase panel 197, LP 84. LP turn
amber at 1000 or less. The
player whose turn it is has the active glow. The duel log's latest line sits under the phase panel,
one line, and opens the log.

**Short screens** (height under 740, such as 375 × 667). The band is only 100 high. Align the modules
to its top; the 113-high phase panel then runs into the empty part of the Banished row. Hide the
status strip, which would overlap the opponent's Deck, and move the link dot into the phase panel.

**Zones**

| State | Border | Fill | Motion |
|---|---|---|---|
| Empty | `telemetry` 55%, 1 | `electric` 5% | – |
| Occupied | `telemetry` 55%, 1 | – | – |
| Playable, or a legal drop | `cyan`, 1.5, glow | `cyan` 10% | Fades in over 120 ms |
| Under the finger | `cyan`, 1.5, full glow | `cyan` 18% | Selection haptic once on entry |
| Can be attacked | `amber`, 1.5, glow | `amber` 10% | – |
| Blocked by an effect | `telemetry`, dashed | Diagonal hatch | – |

Piles show a count in the bottom-right corner; empty ones show `GY`, `BAN` or `FIELD`.

**Screen edge.** Grid ticks every 24, longer every fourth. Drawn once, never animated, hidden from
VoiceOver.

**Chain link.** When a card is chained, a 1.5 line runs from it to the card it answers.

- Drawn over 180 ms by animating `strokeDashoffset`, `cyan` for your links and `amber` for theirs.
- A numbered node (12) marks each card; links light up in reverse as they resolve, 120 ms apart.
- Particles: at most 12 small dots per link, fading over 400 ms, moved only by transform.
- Haptic: light when a link is added, rigid when the Chain starts to resolve.

## 4. Card Detail HUD

A panel anchored to the bottom, 12 from each side, over the dimmed board. Dragging down closes it.

| Order | Element | Size |
|---|---|---|
| 1 | Name, then a telemetry line: attribute · Type · kind | 18 + 12 |
| 2 | Card art, left | 148 × 216 (59:86) |
| 3 | ATK, DEF, Level modules, right | 3 × 54, gap 8 |
| 4 | Rules text | At most 35% of the screen, then scrolls |
| 5 | Main action, solid | 48 |
| 6 | Other actions, outlined, two per row | 48 |

- **Changed stats** show the current value, then the difference: `1600 +400`. Cyan for a gain, amber
  for a loss.
- **Corners:** where the card is (`HAND 3 OF 5`), and whether it can be played now.
- **Why not:** when it can't be played, the bottom-left corner says why in plain words. The main
  action stays visible but dimmed.
- Spells and Traps have no stat modules; the art stays left and the rules sit beside it.
- An opponent's face-down card shows only its zone. Nothing here may reveal it.
- Opens with a spring from below in about 280 ms; the art fades in when it has loaded.

## 5. Phase Indicator bar

The centre panel, 197 wide.

1. **Top line:** `TURN 08 · YOUR TURN` in cyan, or the opponent's name in `label`; the ••• menu right.
2. **Six segments:** `DP SP M1 BP M2 EP`, 3 apart, each with a 2-high bar.
3. **Button:** the next phase (`BATTLE`), or `END TURN`. On the opponent's turn it becomes the current
   phase as plain text, so there is nothing to press by mistake.

| Segment | Text | Bar |
|---|---|---|
| Done | `label` | `electric` |
| Now | `cyan` | `cyan` |
| To come | `label` | `telemetry` |
| Skipped (turn 1 Battle and Main 2) | `label` 35% | None |

**When the phase changes:** the text switches at once, then a refresh line crosses the panel in 420 ms
(`sweepKey={phase}`) with a rigid haptic. The new state never waits for the animation. When a question
is waiting for you, the panel turns amber and an amber button, `ANSWER` or `RESPOND`, appears under the
phase button.

These controls exist today and must survive: the ••• menu (replay, log, response windows, surrender),
the Match score, "Show the response window", "Show the waiting question", and the rematch button.

## 6. Motion and haptics

| Moment | Motion | Haptic |
|---|---|---|
| Press | Scale to 0.97, brackets close in, glow to full | Light on touch-down |
| Release | Spring back | – |
| Phase change | 420 ms sweep | Rigid |
| Readout changes | Flashes, settles in 600 ms | – |
| Critical warning | Red panel, one glow rise | Warning |
| Pick up / drop a card | As today | As today |

**Performance rules**

- Animate only `transform` and `opacity` on views. SVG paths are drawn once per size, so an animation
  never redraws them. The chain line is the one exception, and it lasts 180 ms.
- Gestures and springs run as worklets on the UI thread. A busy JS thread can't delay the press, though
  the action itself and the haptic still go through JS.
- One looping animation on screen at a time. No live blur, and no iOS shadows on moving views.
- `CADisableMinimumFrameDurationOnPhone` is already on, so ProMotion iPhones can run at 120 Hz. Other
  iPhones, and Low Power Mode, run at 60.
- With Reduce Motion on, the scaling, sweep and breathing dot stop; colour and glow still change.

## 7. Library decisions

- **Reanimated 4, not 3.** The app has 4.7. Worklets come from `react-native-worklets`, and
  `scheduleOnRN` replaces the deprecated `runOnJS`.
- **Gesture Handler 3.** `useTapGesture` replaces the deprecated `Gesture.Tap()`.
- **`react-native-svg`, not Skia.** It is already in the TestFlight build, so this can ship as a phone
  update. Skia is a native library and would need a new build. It becomes worth it for shaders or
  hundreds of particles.
- **TypeScript.** `expo start` can stop when `.ts` files exist and `typescript` isn't installed, so it
  is a dev dependency. Check types with `npx tsc -p .`.
- Inside a React Native `<Modal>`, wrap the content in `GestureHandlerRootView` or buttons won't respond.

## 8. Rollout

1. Phase panel and LP modules. **Done.**
2. Zones and background. **Done**, except the glow on every zone a dragged card may go to, and the
   status strip.
3. Card Detail HUD.
4. Response, choice and warning windows.
5. Chain line.
6. The other screens, which still use the plum theme in `src/ui/theme.js`.

Steps 1 and 2 ship together: a dark panel on the old white board looks broken. Until step 4, pop-ups
keep the plum and white look over the dark board.
