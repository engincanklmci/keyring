# Changelog

All notable changes to **KEYRING** are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/); the project uses
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.1.0] — 2026-12-12

A difficulty pass, prompted by direct player feedback on the day of release: *"oyunların oynanışı aşırı
zor"* — the games are way too hard to play. Nobody is supposed to be punished for not having seen the
ring before. The pressure moved from the first two seconds of a piece to the middle of it, and every
number below is read out of the shipped build by the harness rather than typed in by hand.

### Changed

- **Judgement windows widened** from 55 / 110 / 170 ms to **95 / 170 / 215 ms** (`perfect` / `good` /
  `late`). A tap still resolves every key in its own lane inside the window, so chords stay one gesture.
- **The miss budget is now a string budget.** 1.0.0 gave three pips and drained one per miss, so the
  fourth mistake ended the run wherever it happened. Now: five strings, one goes slack on every **6th**
  cumulative loss (29 misses survivable, the 30th closes the piece), and a clean streak of **20** keys
  retunes one string. The streak still breaks on the first miss — heat and the combo multiplier are
  where a sloppy run actually pays for it.
- **Every piece ramps into itself.** The first two bars are written at half density with a 1.16× beat
  length, bars three and four at three-quarters density and 1.07×, notated tempo and full density from
  bar five, and the last four bars of the five non-run pieces answer the opening with a coda echo. A
  never-before-seen player has four bars to learn which radius is which before the piece asks anything
  of them. The étude's sixteenths stay 238 ms apart at full tempo, still inside the 215 ms window.
- **Encore has two tiers**: ×2 at a 40-key streak (was ×2 at 100) and **×3 for eight seconds at 90**,
  with a thicker ring and its own label. Reachable in the pieces they name — the tutorial piece now
  demonstrates ×2, the étude ×3.
- **Rank ladder retuned** from `0 / 6k / 12k / 18k / 26k / 45k / 62k / 85k` to
  **`0 / 8 000 / 15 000 / 22 000 / 30 000 / 40 000 / 70 000 / 120 000`**, pinned against re-measured
  clean runs (Warm Milk 28 000 → Chordist, First Snow 34 050 → Étudist, Night Ferry 45 800 → Nocturnist,
  Copper Waltz 107 000 → Concertist, Back Room Stride 135 050 and Sixteen 132 800 → Kapellmeister).
- **Picker order is now difficulty order** — Warm Milk, First Snow, Night Ferry, Copper Waltz, Back Room
  Stride, Sixteen — because that is the order a stranger reads it in.
- **Advertised lengths re-measured** after the ramp: 1:08 / 1:25 / 1:16 / 0:50 / 0:53 / 0:43, and the
  piece chips print those values.
- The in-game help text and the pip row describe the rules that actually ship (the row's accessible
  label states how many strings are left, e.g. `çalınan tel 4/5` in Turkish), and switching language
  mid-run repaints the HUD instead of leaving English counters on screen.

### Added

- **Harness gates for the difficulty contract**: the tuning constants are read from the live page and
  compared with the published ones; each piece must open thinner *and* slower than its own body and
  reach notated tempo before the coda; the miss grace must stay under the tightest same-lane note gap;
  a scripted bot that never touches the first 12 keys of the two easiest pieces — and the first 20 of
  Night Ferry and Sixteen — has to reach the end with strings left, a 200-key skip still has to die, and
  a 20-key streak has to refund a string. EN/TR key parity, rank-ladder thresholds and the picker's
  advertised lengths are asserted too.
- A sixth QA viewport, 412×915 at DPR 2.

## [1.0.0] — 2026-12-11

First public release. The entire game — markup, styling, ring renderer, piano synthesis, piece
generation, leaderboard — lives in one `index.html` and makes no network request.

### Added

- **Ring input model.** Four registers orbit a single strike mark; a tap at a radius resolves every
  key inside that lane's timing window, so chords are one gesture.
- **Six generated piano pieces.** `Warm Milk`, `Copper Waltz`, `Night Ferry`, `Sixteen`,
  `Back Room Stride`, `First Snow` — each composed at load from a fixed seed plus scale, register
  span, bar count and density, so scores are comparable between players.
- **Runtime piano synthesis.** Additive voices with per-note envelope, string resonance and a shared
  reverb tail on `AudioContext`. Muting stops scheduling new voices entirely.
- **Judgement and pressure.** `perfect` / `good` / `late` / `missed`, stray taps stay quiet, three
  misses collapse the piece, and every 100 clean keys opens an encore that doubles the score while
  the ring heats up.
- **Eight-tier rank ladder** (`Sight-reader` → `Kapellmeister`) tuned against measured clean-run
  scores rather than guesses.
- **Nickname hall of fame.** Top ten per device in `localStorage`; no account, no login, no server.
- **Five themes** (`Lamp`, `Café`, `Night`, `Moss`, `Paper`) derived from one token set, including a
  fully light variant.
- **Full EN / TR localisation** of the interface, HUD counters, judgement words and rank names.
- **Keyboard play.** <kbd>A</kbd><kbd>S</kbd><kbd>D</kbd><kbd>F</kbd> per register, <kbd>Space</kbd>
  for the nearest key, <kbd>T</kbd> theme, <kbd>M</kbd> mute, <kbd>Esc</kbd>/<kbd>P</kbd> pause.
- **Headless-Chrome QA harness** (`tools/shots-keyring.cjs`): five viewports, overflow and
  card/HUD-collision assertions, 44 px tap-target floor, per-pixel ring rasterisation checks, a bot
  that strikes every key of all six pieces, rank-ladder mapping, computed contrast per theme,
  language swap, reload persistence and a 16 ms frame budget.

### Fixed (during the release pass)

- The menu card overlapped the HUD pill row on phones, leaving language and sound unreachable by
  touch; cards are now centred in the space under the strip and the wordmark shortens instead of
  forcing a pill to wrap.
- In landscape the menu was painted over the ring and swallowed every tap — an id-level grid rule
  outranked the `.hide` class. The rule is now scoped to `#menu:not(.hide)`.
- The piece picker needed its own scrollbar at 390×844, 360×640 and 1024×768; the menu was regrouped
  into header / picker / footer with a compact type scale and a two-column picker on short screens.
- The theme probe reported a skin that never changed because Chrome returns the previously resolved
  computed style when a custom property is written and read in one script task; the harness now
  yields a real repaint between write and read.

[1.1.0]: https://github.com/engincanklmci/keyring/releases/tag/v1.1.0
[1.0.0]: https://github.com/engincanklmci/keyring/releases/tag/v1.0.0
