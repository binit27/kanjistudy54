# Kanji 320 · MLC Study Companion

A clean, static study site for the 320 kanji in Meguro Language Center's **Basic Kanji 320**. It turns the printed kanji sheets into an interactive reference with complete furigana, stroke-order animation and English example translations.

## What's inside

- **One kanji card at a time**, laid out like the source sheet:
  - top-left: the kanji, its number and a short English meaning
  - top-middle: kun (hiragana) and on (katakana) readings, with `★` flags from the book
  - top-right: stroke-order animation with play / pause / replay and speed control
  - below: vocabulary and example sentences in the book's order (word → reading → meaning → example)
- **Separate N5 and N4 sections:** N5 = kanji 1–120, N4 = kanji 121–320. Tabs switch levels and the side navigator lists the active level.
- **Per-row study toggles** at the right of every example sentence:
  - `あ` reveals regenerated furigana (hidden by default)
  - `EN` reveals the English translation (hidden by default)
  - toggles work on a whole vocabulary row, including rows with more than one sentence
- **Furigana and translations added as study aids.** The PDF's small printed furigana is clipped or missing in many places; it has been regenerated for the complete sentences. The PDF has no sentence translations, so natural English translations were written for all 769 example sentences. Both are aids, not MLC content.
- **Global search** across kanji, entry numbers, kun/on readings, vocabulary, meanings, examples and translations. It accepts kanji, kana, **romaji** (`benkyou` → べんきょう, `hito` → ひと) and English. Open with `/` or `Ctrl/⌘ + K`; move with `↑ ↓`, open with `Enter`, close with `Esc`.
- **Other kanji previews:** any other kanji from the 320 list that appears in a word or example gets a faint dotted underline. Hover (desktop) or tap (phone) for a small preview with the kanji, its English meaning and reading. Click/tap the preview to open that card. Keyboard focus opens the same preview; `Enter` opens the card.
- **“Appears in earlier cards”** at the bottom of each card, collapsed by default, links back to earlier entries whose words or examples use the current kanji.
- **Progress and resume:** “Mark as studied” is saved in `localStorage`, as is the last kanji opened. Both levels have their own progress count. The drawer/header shows total progress.
- **Keyboard shortcuts:** `←` / `→` previous/next kanji, `H` all furigana, `E` all English translations, `R` replay strokes, `/` search. Shortcuts are ignored while typing in a field.

A few entries (8 in total: 天, 映, 勉, 質, 野, 研, 試, 公) have no vocabulary examples in the source; those cards show the readings and a short empty-state note instead. `★` marks items the book identifies as not required for JLPT N5.

## Run locally

No build step and no server required. Open `index.html` in a modern browser. Everything is loaded from local files with classic scripts, so it works offline and from `file://`.

If you prefer a local server:

```powershell
# from this folder, with any static server available
npx serve .
```

Deployed copy: <https://binit27.github.io/kanjistudy54/>

## Project structure

```
index.html        Static page shell
styles.css        Responsive, print-friendly styles
app.js            Rendering, routing, search, stroke animation, progress, popover, keyboard support
data/kanji-data.js  Study data (entries, readings, vocabulary, regenerated ruby HTML, translations)
data/strokes.js     KanjiVG stroke paths keyed by entry number 1–320
```

### Data shape (overview)

`window.KANJI_DATA.entries` contains 320 objects:

```js
{
  n: 1, level: "N5", kanji: "人", meaning: "person",
  kun: [{ t: "ひと", s: false }],
  on:  [{ t: "ジン", s: false }, { t: "ニン", s: false }],
  vocab: [{
    w: "人", r: "ひと", g: "person", star: false,
    sentences: [{
      jp: "ここは人が多いですね。",
      ruby: "ここは<ruby>人<rt>ひと</rt></ruby>が<ruby>多<rt>おお</rt></ruby>いですね。",
      en: "There are many people here."
    }]
  }]
}
```

`window.KANJI_STROKES["1"]` contains `{ paths: ["M…", …], nums: [] }`. Stroke order is the array order.

## Data provenance and credits

- **Kanji list, readings, vocabulary, example sentences and `★` flags** come from *Basic Kanji 320* by **Meguro Language Center (MLC)**. The source PDF is not redistributed in this repository. Entries and readings follow the printed book; the eight entries with no vocabulary have no example rows in the source.
- **Furigana** in the example sentences is regenerated with `kuroshiro` / `kuromoji` plus a vocabulary-driven reading dictionary and manual corrections for counters, dates, durations and irregular readings. It does not copy the PDF's clipped ruby.
- **English example translations** were authored for this site and are study aids, not official MLC translations.
- **Short English meanings** for the kanji (used in card metadata and previews) were authored for this site.
- **Stroke-order graphics** are from [KanjiVG](https://kanjivg.tagaini.net/) by Ulrich Apel and contributors, licensed under [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/). The paths in `data/strokes.js` are derived from KanjiVG (via the earlier local study file); the CC BY-SA 3.0 licence applies to that stroke data.

## Notes on accuracy

- Furigana, translations and the short meanings were checked against the source wording, but they are study aids: if something disagrees with MLC's book, treat the book as the source of truth for vocabulary and readings.
- Inline annotations that appear inside some examples in the book (for example `木の上にカラス(crow)が…` or `少し＋[verb]：…`) are kept as part of the sentence/translation rather than treated as separate entries.
- `nums` in the original KanjiVG extract was empty; stroke numbering in the UI is derived from the path order.
- Progress and the last opened kanji are stored only in the browser's local storage.

## Browser support

Modern evergreen browsers (Chrome, Edge, Firefox, Safari) on desktop and mobile. Uses CSS ruby, grid, `prefers-reduced-motion` and `localStorage`. With reduced motion enabled, stroke animation is shown complete instead of auto-playing; the play button still animates on request.
