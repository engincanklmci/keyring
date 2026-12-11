# 🎹 KEYRING

**A piano you play by tapping a ring — six original pieces, one HTML file, no dependencies, no assets, no network.**

[![Play now](https://img.shields.io/badge/play-live%20demo-e8b04b?style=flat-square)](https://engincanklmci.github.io/keyring/)
![Dependencies](https://img.shields.io/badge/dependencies-0-7fb069?style=flat-square)
![License MIT](https://img.shields.io/badge/license-MIT-4a6b8a?style=flat-square)
![Language EN·TR](https://img.shields.io/badge/language-EN%20%C2%B7%20TR-f27d9f?style=flat-square)
![Size](https://img.shields.io/badge/one%20file-80%20KB-9a7b4f?style=flat-square)

Four registers orbit a single ring. Each key passes one strike mark at the bottom.
**Tap the ring where a key crosses the mark and the piano sounds that note** — the music you
hear is the music you are playing.

![Keys in flight over the strike mark](docs/play.png)

> **Türkçe:** Dört kayıt tek bir halkanın etrafında döner ve her tuş aşağıdaki tek bir işaretin
> yanından geçer. İşareti geçen tuşa dokunduğunda piyano o notayı çalar. Oyunun tamamı tek
> `index.html` içinde, çevrimdışı çalışır. Arayüzde **EN / TR** düğmesi var.

---

## ▶ Quick start

There is no `npm install`, no bundler, no framework and no asset folder. The file is the product.
Play it in a browser at <https://engincanklmci.github.io/keyring/>, or run it off your own disk:

```bash
curl -O https://raw.githubusercontent.com/engincanklmci/keyring/main/index.html
open index.html
```

Clone the repo instead if you want the screenshots, the QA harness and the MIT licence next to it:

```bash
git clone https://github.com/engincanklmci/keyring.git
cd keyring
python3 -m http.server 8000
```

Then open <http://127.0.0.1:8000>. Double-clicking `index.html` works just as well — the game never
makes a network request, and the whole thing is 80 KB.

## 🎮 How it plays

- **One input, four registers.** The innermost lane is the bass, the outermost the treble. A key is
  live for a short window as it crosses the mark: dead-on is `perfect`, early/late is `good` or
  `late`, and letting it pass is a `miss`.
- **Chords exist.** Two or three keys can share a beat, so one well-timed tap resolves all of them.
- **Three misses end the piece.** A finished run is therefore already accurate; the ladder measures
  which pieces you can carry to the end.
- **Encore ×2.** Every 100 keys struck in a row doubles the score until the combo breaks, and the
  ring visibly heats up as it approaches.
- **Six pieces, six temperaments.** A gentle pentatonic lullaby through a 126 BPM étude, each with its
  own scale, register span, bar count and note density.

| Piece | Feel | Length | Notes | Clean-run score |
| --- | --- | --- | --- | --- |
| Warm Milk / *Ilık Süt* | gentle · pentatonic | 1:10 | 72 | 18 300 |
| First Snow / *İlk Kar* | sparse · dorian chords | 1:05 | 80 | 20 900 |
| Night Ferry / *Gece Vapuru* | wide · minor arpeggios | 1:10 | 99 | 27 950 |
| Copper Waltz / *Bakır Valz* | steady · 3/4 | 0:55 | 156 | 63 100 |
| Back Room Stride / *Arka Oda Stride* | swung · walking bass | 0:55 | 198 | 80 000 |
| Sixteen / *On Altı* | hard · 126 BPM runs | 0:55 | 176 | 90 300 |

### Controls

| Input | Action |
| --- | --- |
| **tap / click** the ring | strike the key crossing the mark at that radius |
| <kbd>A</kbd> <kbd>S</kbd> <kbd>D</kbd> <kbd>F</kbd> | the four registers, innermost to outermost |
| <kbd>Space</kbd> | strike the nearest key — one finger is enough |
| <kbd>T</kbd> | cycle the theme |
| <kbd>M</kbd> | mute |
| <kbd>Esc</kbd> / <kbd>P</kbd> | pause |

## 🖼 Screens

The menu is the whole game in one card: pick a piece, pick a light, press Play.

![Menu with the piece picker and theme swatches](docs/menu.png)

On a phone the picker becomes two columns and the card is centred under the HUD strip, so the
settings row stays reachable.

![Phone portrait during a run](docs/phone.png)

`Paper` is the light theme — same layout, measured 10.6:1 body contrast.

![Paper theme](docs/paper.png)

## 🏛 Ranks and the nickname board

Eight tiers, tuned against measured clean runs rather than guesses:

`Sight-reader` → `Hummer` → `Apprentice` → `Chordist` → `Étudist` → `Nocturnist` → `Concertist` → `Kapellmeister`

A clean *Warm Milk* reaches **Chordist**; a clean *Sixteen* alone reaches **Kapellmeister**.

The board is a **nickname board**. You type a name (max 14 characters), it is stored in
`localStorage` on that device, and that is the whole system — no account, no login, no server, no
email, no analytics. Clearing site data resets it completely.

![Report card after a clean run](docs/report.png)

## 🧠 What is actually going on inside

- **The pieces are composed, not stored.** No MIDI, no audio files, no note tables checked in. Each
  piece is generated at load from a fixed seed (`mulberry32`) plus a scale, a register span, a bar
  count and a density. The seed is why your 90 300 and my 90 300 mean the same thing: every player
  gets the identical note stream.
- **The piano is synthesised.** A small additive-voice engine with per-note envelope, string resonance
  and a shared reverb tail, built on `AudioContext` at runtime. Muting stops scheduling entirely
  instead of turning the volume down.
- **One canvas, DPR-aware.** The ring, the keys, the gate mark and the hit bursts are drawn on a single
  canvas capped at a 2× device ratio; the cards are real HTML on top, so text stays selectable and
  zoomable rather than being painted into pixels.
- **Five themes from five hexes.** `Lamp`, `Café`, `Night`, `Moss` and the light `Paper` are derived
  from one token set (`--surf`, `--well`, `--tint`, `--glow`, `--edge`, warm/bad RGB triplets), so a
  light theme needs no override table. Contrast is measured in-page, not eyeballed: 13.05:1 body text
  on Lamp, 10.6:1 on Paper.

## ⚙ Settings & saved data

Everything lives under **one** `localStorage` key, `keyring.save.v1`, holding one small JSON object — no
cookies, no server, nothing uploaded. Clearing site data resets the game completely.

| Field | Written by | Note |
| --- | --- | --- |
| `nick` | the report card | the name shown on the board for this device (max 14 characters) |
| `theme` | <kbd>T</kbd> or the swatch row | survives a reload |
| `lang` | the **EN / TR** button | swaps the whole interface, not just labels |
| `muted` | <kbd>M</kbd> or the **Sound** button | zero new voices are scheduled while muted |
| `board` | every finished run | top ten per piece *and* an all-pieces top ten: score, accuracy, best combo, time, date |
| `best` / `rank` | every finished run | the headline number and the tier it maps to |
| `seen` / `runs` | play / finish | pieces started and pieces carried to the end |

## ♿ Accessibility notes

- Keyboard-only playable; every pointer action has a key equivalent, and <kbd>Space</kbd> removes the
  need to aim at a radius.
- 44 px floor on every tap target on coarse-pointer devices — asserted by the harness, not assumed.
- The interface is fully bilingual, including the HUD counters, the judgement words and the rank names.
- Colour is never the only signal: lane identity is radius *and* hue, a miss is geometry *and* sound.
- `prefers-reduced-motion` is honoured, and the cards are HTML so screen readers reach the text.

## 🧪 How it is tested

`tools/shots-keyring.cjs` boots the file in headless Chrome at 390×844, 844×390, 360×640, 1024×768 and
1440×900 with touch emulation on, then asserts the things a screenshot cannot:

- zero horizontal overflow, no card that needs its own scrollbar, and no card that collides with the
  HUD pill row or the studio wordmark;
- a 44 px floor on the smallest tap target at every viewport;
- guide arcs and note pills actually rasterised inside the ring, sampled per CSS pixel;
- a bot that strikes every key of all six pieces at its exact beat, so a timing regression shows up as
  a lost note rather than a vibe;
- the rank ladder mapped back onto those measured scores, so a tier can never drift above what is
  reachable — or below the tutorial piece;
- five distinct theme panels with real computed-contrast ratios, and a language swap that changes the
  HUD, not only the buttons;
- persistence across a reload (score, nickname, theme) and a 60-frame 16 ms budget check.

```bash
node tools/shots-keyring.cjs                       # five viewports + audio + localisation + ladder
CHROME=/path/to/chrome node tools/shots-keyring.cjs  # if Chrome is not in a usual place
```

Screenshots land in `os.tmpdir()/upstate/keyring-shots`; pass `OUT=/some/dir` to choose another.

Last run on this file: `HATALAR: yok` — 0 uncaught exceptions, 6/6 taps per viewport, 16.3–16.5 ms
average frames on the phones and desktop (1024×768 lands at 18.4 ms / 55 fps under this harness's
emulation), all six pieces clean-completed at the exact scores in the table above, `overPills: 0` and
`overBrand: 0` everywhere.

## 🗂 Repo layout

```
keyring/
├── index.html        the entire game (markup + CSS + JS)
├── docs/             screenshots used by this README
├── tools/            the headless-Chrome QA harness above
├── .github/          quality workflow
└── LICENSE           MIT
```

## 🛣 Roadmap

- [ ] A daily seed mode so friends compare the same generated piece
- [ ] Two more ring-tap siblings in the same single-file format
- [ ] Gamepad support for TV-sized play
- [ ] A third language (the dictionary is already flat, so it is a copy-paste job)

Found a rough edge? [Open an issue](https://github.com/engincanklmci/keyring/issues) — or send a pull
request. If you fork it and ship something better, tell me; I would genuinely like to play it.

## Related work

- [**LAMPLIGHT**](https://github.com/engincanklmci/lamplight) — the one-button ring game this grew out of
- [**Cafe Rush**](https://github.com/engincanklmci/cafe-rush) — a one-button cozy arcade game in one file
- [**cozy-arcade-sfx**](https://github.com/engincanklmci/cozy-arcade-sfx) — 24 CC0 UI sounds generated by a numpy script
- [**gitfit**](https://github.com/engincanklmci/gitfit) — a zero-dependency CLI that audits a GitHub profile
- [**readmefit**](https://github.com/engincanklmci/readmefit) — scores a README out of 100 and ranks the fixes
- [**shiplog**](https://github.com/engincanklmci/shiplog) — turns a git log into a CHANGELOG you would ship
- [**engincanklmci.github.io**](https://engincanklmci.github.io) — the bilingual portfolio · [itch.io](https://engincanklmci.itch.io)

---

<details>
<summary><b>Türkçe — tam tanıtım</b></summary>

**KEYRING** tek dokunuşlu bir ritim oyunu. Dört kayıt tek bir halkanın etrafında döner ve her tuş
aşağıdaki işareti geçerken kısa bir pencere boyunca canlıdır: o anda dokunursan piyano o notayı çalar.
Tam isabet `mükemmel`, erken/geç isabet `iyi`/`geç`, hiç dokunmamak `kaçtı` sayılır. Üç kaçırma parçayı
bitirmeden çökertir; 100 tuşluk seri ise bis modunu açar ve puanı ikiye katlar.

Altı parça birer dosya olarak depolanmıyor — her biri sabit bir tohumdan (mulberry32), gamdan, ölçü
sayısından ve yoğunluktan yükleme anında üretilir. Tohum sabit olduğu için senin 90 300'unuz ile benimki
aynı anlama gelir. Piyano sesi `AudioContext` ile gerçek zamanlı sentezlenir; sustuğunda yeni ses
zamanlanmaz.

Rekor tahtası bir **takma ad** tahtasıdır: bir isim yazarsın, `localStorage`'a kaydedilir, hepsi bu —
hesap yok, giriş yok, sunucu yok, e-posta yok. Tema, dil ve ses tercihi de aynı şekilde cihazda kalır.

</details>

---

## Built with AI assistance

The production of this game was AI-assisted: scaffolding, the headless-Chrome harness, and a lot of
CSS arithmetic. The direction, the tuning, the musical material, the copy and every judgement about
whether it feels good were made by a human who played it. This is stated in the game's own credits
line as well.

Made in Istanbul by one person as **Upstate Interactive**.

## License

MIT — see [LICENSE](LICENSE). The music is generated in-browser from the seeds in this file, so there
are no third-party audio or image rights involved.
