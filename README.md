# Ishigame

A personal Japanese study app that installs from the browser on Android and Windows, works offline, and syncs your progress through a private GitHub repo you own. Kanji and Vocabulary share one review schedule, one sync file and one quiz screen:

- **Today:** a daily routine to tick off, the minutes you spend on each part, and links to places to study outside the app.
- **Lessons:** courses to work through, with words, grammar, a dialogue, practice and self-tests, and a shelf of books to read beside them. All of it is in the private repo, and this one only holds the code that shows it. See [Lessons](#lessons) and [Books and recordings](#books-and-recordings).
- **Kanji:** radicals, kanji and the words built from them, level by level. These lessons are frozen in the private repo, and none of their content is stored in this public one.
- **Vocabulary:** 10,000 of the most common words and the JLPT N5 to N1 lists, from open dictionary data. Reviews go Japanese to English, English to Japanese, and by ear.

## Set it up

**1. Put the app online (once)**
1. On a free GitHub account, Pages only works from a public repo. In **Settings > General > Danger Zone**, choose **Change visibility > Public**. This repo only holds the app, never your tokens or progress. With GitHub Pro it can stay private.
2. In **Settings > Pages**, set **Branch** to `main`, folder `/ (root)`, and press **Save**.
3. After a minute or two the app is at `https://mpshana2.github.io/Ishigame/`. Keep the capital I.

**2. Set up your PC first**
1. Open that address in Chrome or Edge. Connect a second, **private** GitHub repo, `ishigame-progress`, and make a token that can only reach that repo, with **Contents: Read and write**.
2. Choose a fresh start, or import your progress from a backup.
3. Press the install icon in the address bar.

**3. Add your phone and tablet**
1. On the phone or tablet, open the same address in Chrome and connect the same private repo. The lessons load from there.
2. If you prefer, use **Settings > Sync between devices > Add another device** on the PC to get a setup code, then paste or scan it on the other device.
3. In Chrome's menu choose **Add to Home screen > Install**.
4. For sound, first use **Settings > Sound > Upload sounds to repo** on the device that has the recordings. Other devices then fetch a level the first time you play a word from it, or ahead of time with **Save sound**.

## Good to know

- Vocabulary plays a recording of a word when there is one, and uses the device's own Japanese voice for the rest. On Android the voice is under **Settings > General management > Text-to-speech** or similar. Without a voice, listening questions are only asked for words that have a recording.
- On mobile data, recordings that aren't on the device yet aren't fetched on their own. To have them all ready, use **Save them all on this device** in the vocabulary settings.
- Reviews done offline sync the next time the app is open with a connection.
- If the same item is reviewed on two offline devices, the later review counts.
- The GitHub token lasts up to a year. When it ends, the app asks for a new one. Your progress stays on each device in the meantime.
- Every sync is a commit in your private repo, so older versions of your progress can be found in its history.
- Other apps on the same `github.io` address share the browser's storage. When removing one, leave “Also clear data” unticked, or it clears them all.
- If you rename the repo, change `id` in `manifest.webmanifest` to match. It must differ from your other apps', or the browser treats them as one app.
- Updating the app: upload the changed files, and change `VERSION` in both `sw.js` and `js/ui.js` so devices notice.

## Lessons

Lessons load from `lessons.json` in the private repo, and the app checks for a new version when it opens. Without that file, nothing about lessons shows. A course is a list of weeks, each with one lesson or more:

```json
{ "app": "ishigame-lessons", "v": 1, "courses": [{
  "id": "demo", "name": "Demo lessons", "stage": 1, "from": "2030-01-07",
  "weeks": [{ "id": "w1", "parts": [{
    "id": "l1", "name": "Lesson 1", "title": "Saying what something is",
    "tasks": [
      { "id": "l1-words", "open": "words", "step": "grammar", "text": "Words" },
      { "id": "l1-grammar", "open": "grammar", "step": "grammar", "text": "Grammar" },
      { "id": "l1-video", "step": "listen", "text": "A video", "video": "YouTube id" }
    ],
    "words": [{ "id": 1467640, "word": "猫", "kana": "ねこ", "meaning": "cat", "group": "Animals", "core": true }],
    "grammar": [{ "id": "l1-1", "title": "X は Y です", "meaning": "X is Y", "body": ["A paragraph."], "examples": [{ "ja": "{猫|ねこ#vgfs}です。", "en": "It’s a cat." }], "checks": [] }]
  }] }]
}] }
```

- **Tasks** are what gets ticked off. `step` puts one on the Today page under that part of the routine, and `open` names the part of the lesson it opens: `words`, `dialogue`, `grammar`, `practice`, `reading` or `selftest`. A task can also have `book` and `pages`, a `video`, or `"extra": true` if it's optional. Instead of `pages`, `refs` lists several places in the book, such as `[["Verbs", "41-42"], ["Counters", "57"]]`. A `name`, such as `"Chapter 3"`, goes in front of the text, and stands in for the lesson's name on the Today page. A check that goes back over the self-tests has `need`, such as `[19, 24]` for 19 right out of 24, and can have `tests` to name the lessons it covers.
- **Book pages** can open inside the lesson, if you own the book. Put one picture per page in the private repo, such as `books/my-book/041.webp`, and describe the book in the course: `"books": { "b1": { "name": "My book", "folder": "books/my-book", "last": 300 } }`, with `first` too if the pictures don't start at page 1. Then give a lesson `"book": "b1"`, and any grammar point or practice question a `page`, such as `"41-42"`. A lesson's own `pages` do the same for its `vocabulary`, `dialogue`, `reading` and `notes`. Pages load when opened, then stay on the device.
- **Questions** go in `checks`, `questions`, `practice` and `selftest`. Each has an `id`, a `type` and a `q`. The types are `choose` (`options`, and `answer` as a position), `order` (`tiles` in the right order), `type` (`answer` and `accept`), `reading` (`ja`, and `answer` in kana) and `say` (`answer`, marked by you). An `order` question can list other right orders in `also`, and practice questions can have a `section` heading. Each kanji in a typed answer can be typed as itself or as its reading.
- **Japanese** is written like the example sentences: `{kanji|reading;kanji|reading#word}`, where `word` is the word's id in base 36.
- **Words** are JMdict ids. One that isn't in `data/words.json` joins the Vocabulary section from here, and words JMdict doesn't have use numbers from 9000001.
- **Ids are permanent,** because ticks and answers are saved against them.

## Books and recordings

`lessons.json` can also describe books and recordings of words. Both are optional:

```json
"library": {
  "sources": { "s1": { "name": "My books", "folder": "books/mine", "credit": "Who made them.", "href": "https://example.com", "licence": { "name": "CC BY 4.0", "href": "https://creativecommons.org/licenses/by/4.0/" } } },
  "levels": [{ "id": "easy", "name": "Easy", "about": "Short sentences." }],
  "books": [{ "id": "b1", "source": "s1", "level": "easy", "title": "ねこ", "pages": 12, "audio": "audio.mp3" }]
},
"recordings": {
  "folder": "audio/words", "name": "Example", "credit": "Who recorded them.", "href": "https://example.com", "licence": { "name": "CC BY 4.0", "href": "https://creativecommons.org/licenses/by/4.0/" },
  "packs": [{ "name": "common", "ids": [1467640] }]
}
```

- **Books** are in `<folder>/<book id>/` in the private repo, with `cover.webp` and a picture of each page, `001.webp` onwards. Add `"rtl": true` if the pages go from right to left, `"wide": true` if each picture is already two pages, and `audio` with the name of a recording of the whole book. A book can have its own `credit` and `licence`, and a `note` to show instead of its level.
- **Titles** can have readings, written like the lessons: `{黒|くろ}い{犬|いぬ}`.
- **Stories** have `"story": true`. Their text is in `story.json` as `{ "title": "…", "pages": [["Japanese", "English"]] }`, written like the lessons, so readings follow your furigana setting and words open in Vocabulary. Each page has a picture, and `001.mp3` onwards if the story has `"audio": true`.
- **A week's books:** give a week `"books": ["b1"]` to show them beside its lessons.
- **Recordings** are ordinary zips, `<folder>/<pack>.zip`, holding `<word id>.mp3`. The first word played from a pack brings the whole pack.
- **Files stay on the device** once opened, so a changed one needs a new name.
- **Check the licence** before adding anything, and don't change books whose licence rules that out.

## How it's built

Plain HTML, CSS and JavaScript with no build step.

| File | What it does |
|---|---|
| `js/sections.js` | The list of sections, and how to add one |
| `js/plan.js` | The routine to start from, the stages and the resource links. Plain text, easy to change |
| `js/routine.js` | The Today page's routine, ticks and minutes |
| `js/files.js` | Fetches files from the private repo once and keeps them on the device |
| `js/views/book.js` | Opens pages of a coursebook from a lesson |
| `js/library.js`, `js/views/books.js`, `js/views/reader.js` | Books: what to read next, the shelves and the reader |
| `js/recordings.js` | Recordings of words in the Vocabulary section |
| `js/course.js` | Lessons: reading the file, what's next, and which words come first |
| `js/words.js` | The Vocabulary section: what comes next, and which answers count |
| `js/furigana.js` | Readings above kanji you haven't studied |
| `tools/build-words.py`, `tools/furigana.py` | Make `data/words.json` and `data/sentences.json` |
| `js/srs.js` | Stages, timings, unlocks and levelling |
| `js/answers.js` | Answer checking and the typo options |
| `js/merge.js`, `js/sync.js` | Combining devices and GitHub sync |
| `js/store.js` | Storage on the device |
| `js/session.js`, `js/views/` | Quizzes and screens |
| `js/sounds.js` | The kanji section's recordings in the private repo, one zip per level |
| `js/keytest.js` | The keyboard test in Settings |

## Credits

- Typo rules and many options follow [Smouldering Durtles](https://github.com/jerryhcooke/smouldering_durtles), based on Flaming Durtles by Ernst Jan Plugge, Apache License 2.0. `js/answers.js` is a modified port.
- `data/strokes.json` is from [KanjiVG](https://kanjivg.tagaini.net) by Ulrich Apel, CC BY-SA 3.0, reduced and rounded.
- `data/pitch.json` is from [Kanjium](https://github.com/mifunetoshiro/kanjium), CC BY-SA 4.0, reduced.
- `data/words.json` and `data/sentences.json` are made from [JMdict](https://www.edrdg.org/edrdg/licence.html) (EDRDG, CC BY-SA 4.0) through [jmdict-simplified](https://github.com/scriptin/jmdict-simplified), [Jonathan Waller's JLPT lists](http://www.tanos.co.uk/jlpt/) (CC BY) as matched to JMdict by [stephenmk](https://github.com/stephenmk/yomitan-jlpt-vocab) (CC BY-SA 4.0), word frequency from [wordfreq](https://github.com/rspeer/wordfreq) by Robyn Speer (CC BY-SA 4.0), and sentences from [Tatoeba](https://tatoeba.org) (CC BY 2.0 FR). Their readings come from Tatoeba's word index, split between the kanji with [JmdictFurigana](https://github.com/Doublevil/JmdictFurigana) (CC BY-SA 4.0). Both files are shared under CC BY-SA 4.0.
- `data/kanji.json` uses frequency data from [KANJIDIC](https://www.edrdg.org/edrdg/licence.html) (EDRDG), with JLPT and school grades as compiled in Smouldering Durtles.
- [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator), MIT.
- Klee One, Shippori Mincho, Yuji Syuku and Alegreya Sans, SIL Open Font License. Cut down to the characters used here.

Licence texts are in `licences/`.
