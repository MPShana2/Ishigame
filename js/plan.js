// The study plan behind the Today page: the routine to start from, the stages, and where to find things.
// It's all plain text and links, so it's easy to change here. Anything changed in the app is saved with the settings instead.

/** The routine to start from. Stages and links refer to these four ids. */
export const STEPS = [
  { id: 'app', name: 'Reviews' },
  { id: 'grammar', name: 'Grammar' },
  { id: 'read', name: 'Reading' },
  { id: 'listen', name: 'Listening' },
];
/** Minutes for each step on a short, usual and long day. A stage can have its own, under `times`. */
export const TIMES = {
  30: { app: 15, grammar: 5, read: 5, listen: 5 },
  60: { app: 20, grammar: 15, read: 15, listen: 10 },
  90: { app: 30, grammar: 15, read: 25, listen: 20 },
};
export const USUAL = 60;

/** Places to study, with the stages each one suits. */
export const RESOURCES = {
  genki: { name: 'Genki I', href: 'https://genki3.japantimes.co.jp/en/student', use: 'Main N5 grammar course. This page has its videos and audio app.', cost: 'Book', stages: [1] },
  genkiVideos: { name: 'Game Gengo’s Genki I videos', href: 'https://www.youtube.com/playlist?list=PLT12i1gB38HFJF2ySBVg_R6Bpc1EsX_9k', use: 'The grammar of each lesson, taught with lines from real games.', cost: 'Free', stages: [1] },
  gameVideos: { name: 'Game Gengo', href: 'https://www.youtube.com/c/GameGengo', use: 'Vocabulary episodes that play through real games.', cost: 'Free', stages: [2] },
  tadoku: { name: 'Tadoku free books', href: 'https://tadoku.org/japanese/en/free-books-en/', use: 'Easy reading, sorted by level.', cost: 'Free', stages: [1, 2] },
  nij: { name: 'Natural Japanese', href: 'https://nijapanese.com/', use: 'Short videos entirely in Japanese. It used to be called Comprehensible Japanese.', cost: 'Part members-only', stages: [1, 2] },
  wagotabi: { name: 'Wagotabi', href: 'https://store.steampowered.com/app/2701720/Wagotabi', use: 'Beginner role-playing game for PC.', cost: 'Paid', stages: [1, 2] },
  teppei: { name: 'Nihongo con Teppei for beginners', href: 'https://nihongoconteppei.com/', use: 'Short podcast episodes.', cost: 'Free', stages: [2] },
  satori: { name: 'Satori Reader', href: 'https://satorireader.com/stories', use: 'Stories with audio, and furigana that adapts to you.', cost: 'First episodes free', stages: [2, 3] },
  yomitan: { name: 'Yomitan', href: 'https://yomitan.wiki/', use: 'Pop-up dictionary for Chrome, Edge and Firefox, including Firefox on Android.', cost: 'Free', stages: [2, 3, 4] },
  marumori: { name: 'MaruMori', href: 'https://marumori.io/', use: 'Extra N5 topics, then the main grammar course for N4 and N3. It has short stories too.', cost: 'Subscription', stages: [1, 2, 3] },
  firstBooks: { name: 'First manga and novels', href: 'https://www.tofugu.com/japanese/japanese-books-for-upper-beginners/', use: 'Notes on Yotsuba&!, Flying Witch, Zenitendo, Kiki’s Delivery Service and others.', cost: 'Guide', stages: [3, 4] },
  chi: { name: 'Words in Chi’s Sweet Home', href: 'https://jpdb.io/anime/1583/chi-s-sweet-home', use: 'An easy first anime, and the words it uses.', cost: 'Free', stages: [3] },
  jiten: { name: 'Jiten', href: 'https://jiten.moe/', use: 'Check how hard an anime, manga, game or novel is before you start.', cost: 'Free', stages: [3, 4] },
  gameRanks: { name: 'Game Gengo’s game rankings', href: 'https://docs.google.com/spreadsheets/d/14TKRFvnDmBsgfxCJzkaNKTKmx4qDcsv7QSmfyzIKxQ4/edit', use: 'Games rated by how well they help learners, and how easy their Japanese is.', cost: 'Free', stages: [2, 3, 4] },
  natively: { name: 'Natively', href: 'https://learnnatively.com/', use: 'Find books, manga and shows by level.', stages: [3, 4] },
};

/** What to use for each step at each stage. {text|key} links to that resource. `jlpt` shows progress through that word list. */
export const STAGES = [
  { n: 1, name: 'N5 basics', jlpt: 5, times: { 60: { app: 20, grammar: 20, read: 10, listen: 10 } },
    grammar: '{Genki I|genki}, lessons 1 to 12, with a {Game Gengo video|genkiVideos} for each, plus the N5 topics on {MaruMori|marumori} that it leaves out', read: '{Tadoku free books|tadoku}, levels 0 and 1', listen: '{Natural Japanese|nij} beginner videos, or Genki audio',
    next: 'you finish a level 1 Tadoku book without needing a dictionary, and 80% of N5 words are at Guru.' },
  { n: 2, name: 'N4',
    grammar: '{MaruMori|marumori}’s N4 region, about one lesson a day', read: '{Tadoku|tadoku} level 2 and {MaruMori|marumori} stories, then easier {Satori Reader|satori} series', listen: '{Nihongo con Teppei|teppei}, or {Satori Reader|satori} audio',
    next: 'you follow a new Satori Reader episode by ear after reading it once, with no translation.',
    games: 'Yo-kai Watch 1 or Shin-chan: Shiro and the Coal Town, near the end of this stage' },
  { n: 3, name: 'First manga and anime',
    grammar: '{MaruMori|marumori}’s N3 region, looked up as you meet each point', read: '{Yotsuba&! or Flying Witch|firstBooks}, a few pages', listen: '{Chi’s Sweet Home|chi}, then slice-of-life anime with Japanese subtitles',
    next: 'you finish a full manga volume, and follow most of an episode with Japanese subtitles.',
    games: 'Animal Crossing: New Horizons, Dragon Quest III Remake, Fushigi Dagashiya Zenitendo, Ni no Kuni: Wrath of the White Witch or Zelda: Echoes of Wisdom' },
  { n: 4, name: 'Your own choices',
    grammar: 'Look up what you meet', read: '{Zenitendo or Kiki’s Delivery Service|firstBooks}, then light novels and literature', listen: 'Anime without subtitles, or story-heavy games',
    games: 'Dragon Quest XI S or Famicom Detective Club 1 and 2, then Persona 4 Golden or Persona 5 Royal' },
];
