# Ishigame

A personal Japanese study app that installs from the browser on Android and Windows, works offline, and syncs your progress through a private GitHub repo you own. Kanji and Vocabulary share one review schedule, one sync file and one quiz screen:

- **Today:** a daily routine to tick off, the minutes you spend on each part, and links to places to study outside the app.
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

- Vocabulary uses the device's own Japanese voice, or a recording when the kanji section has one. On Android it's under **Settings > General management > Text-to-speech** or similar. Without a voice, listening questions are skipped.
- Reviews done offline sync the next time the app is open with a connection.
- If the same item is reviewed on two offline devices, the later review counts.
- The GitHub token lasts up to a year. When it ends, the app asks for a new one. Your progress stays on each device in the meantime.
- Every sync is a commit in your private repo, so older versions of your progress can be found in its history.
- Other apps on the same `github.io` address share the browser's storage. When removing one, leave “Also clear data” unticked, or it clears them all.
- If you rename the repo, change `id` in `manifest.webmanifest` to match. It must differ from your other apps', or the browser treats them as one app.
- Updating the app: upload the changed files, and change `VERSION` in both `sw.js` and `js/ui.js` so devices notice.

## How it's built

Plain HTML, CSS and JavaScript with no build step.

| File | What it does |
|---|---|
| `js/sections.js` | The list of sections, and how to add one |
| `js/plan.js` | The routine to start from, the stages and the resource links. Plain text, easy to change |
| `js/routine.js` | The Today page's routine, ticks and minutes |
| `js/words.js` | The Vocabulary section: what comes next, and which answers count |
| `js/furigana.js` | Readings above kanji you haven't studied |
| `tools/build-words.py`, `tools/furigana.py` | Make `data/words.json` and `data/sentences.json` |
| `js/srs.js` | Stages, timings, unlocks and levelling |
| `js/answers.js` | Answer checking and the typo options |
| `js/merge.js`, `js/sync.js` | Combining devices and GitHub sync |
| `js/store.js` | Storage on the device |
| `js/session.js`, `js/views/` | Quizzes and screens |
| `js/sounds.js` | Recordings in the private repo, one zip per level |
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
