# Changelog

All notable changes to **KEYRING** are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/); the project uses
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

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

[1.0.0]: https://github.com/engincanklmci/keyring/releases/tag/v1.0.0
