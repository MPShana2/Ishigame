# Ishigame

A personal kanji and vocabulary review app that installs from the browser on Android and Windows, works offline, and syncs your progress through a private GitHub repo you own. The lessons are downloaded once from WaniKani and frozen in that private repo, so no WaniKani account is needed afterwards. No WaniKani content is stored in this public repo, and nothing is ever written to your WaniKani account.

## Set it up

**1. Put the app online (once)**
1. On a free GitHub account, Pages only works from a public repo. In **Settings > General > Danger Zone**, choose **Change visibility > Public**. This repo only holds the app, never your tokens or progress. With GitHub Pro it can stay private.
2. In **Settings > Pages**, set **Branch** to `main`, folder `/ (root)`, and press **Save**.
3. After a minute or two the app is at `https://mpshana2.github.io/Ishigame/`. Keep the capital I.

**2. Set up your PC first**
1. Open that address in Chrome or Edge. Connect a second, **private** GitHub repo, `ishigame-progress`, and make a token that can only reach that repo, with **Contents: Read and write**.
2. Enter your WaniKani token once. Ishigame downloads every level your account covers, saves a frozen copy in the private repo, and then forgets the token.
3. Choose your WaniKani progress or a fresh start.
4. Press the install icon in the address bar.

**3. Add your phone and tablet**
1. On the phone or tablet, open the same address in Chrome and connect the same private repo. The lessons load from there — no WaniKani token needed.
2. If you prefer, use **Settings > Sync between devices > Add another device** on the PC to get a setup code, then paste or scan it on the other device.
3. In Chrome's menu choose **Add to Home screen > Install**.
4. For sound without a connection, use **Settings > Sound > Save sound**.

## Good to know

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
| `js/srs.js` | Stages, timings, unlocks and levelling |
| `js/answers.js` | Answer checking and the typo options |
| `js/merge.js`, `js/sync.js` | Combining devices and GitHub sync |
| `js/wk.js` | One-time download from the WaniKani API |
| `js/store.js` | Storage on the device |
| `js/session.js`, `js/views/` | Quizzes and screens |
| `js/keytest.js` | The keyboard test in Settings |

## Credits

- Typo rules and many options follow [Smouldering Durtles](https://github.com/jerryhcooke/smouldering_durtles), based on Flaming Durtles by Ernst Jan Plugge, Apache License 2.0. `js/answers.js` is a modified port.
- `data/strokes.json` is from [KanjiVG](https://kanjivg.tagaini.net) by Ulrich Apel, CC BY-SA 3.0, reduced and rounded.
- `data/pitch.json` is from [Kanjium](https://github.com/mifunetoshiro/kanjium), CC BY-SA 4.0, reduced.
- `data/kanji.json` uses frequency data from [KANJIDIC](https://www.edrdg.org/edrdg/licence.html) (EDRDG), with JLPT and school grades as compiled in Smouldering Durtles.
- [WanaKana](https://github.com/WaniKani/WanaKana) and [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator), MIT.
- Klee One, Shippori Mincho, Yuji Syuku and Alegreya Sans, SIL Open Font License. Cut down to the characters used here.

Licence texts are in `licences/`. WaniKani is a service by Tofugu, which has no connection with this app.
