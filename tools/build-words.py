"""Builds data/words.json and data/sentences.json for the Vocabulary section.

    python3 tools/build-words.py JMDICT.json JLPT_FOLDER large_ja.msgpack.gz data/ examples.utf JmdictFurigana.json kanjidic2-en.json

  JMDICT.json          jmdict-examples-eng-*.json from github.com/scriptin/jmdict-simplified (EDRDG, CC BY-SA 4.0;
                       its example sentences are from Tatoeba, CC BY 2.0 FR)
  JLPT_FOLDER          original_data/ from github.com/stephenmk/yomitan-jlpt-vocab (Jonathan Waller's lists, CC BY)
  large_ja.msgpack.gz  from the Python package wordfreq (CC BY-SA 4.0). Needs `pip install msgpack`.

  The last three, and what else furigana.py needs, are described there. kanjidic2-en-*.json comes with jmdict-simplified.

words.json holds rows of [id, word, readings, senses, kinds, JLPT level or 0, place by how common it is or 0, other writing].
Ids are JMdict's own, so they stay the same when the list is rebuilt and nobody's progress moves to another word. sentences.json holds {id: [[Japanese with its readings marked, English]]}.
"""
import csv, gzip, json, re, sys
from pathlib import Path
import msgpack
from furigana import Furigana, has_kanji, plain, to_hira

COMMON = 10000
jmdict, jlpt_dir, freq_file, out, index_file, splits_file, kanjidic_file = sys.argv[1:8]
words = {w['id']: w for w in json.load(open(jmdict, encoding='utf-8'))['words']}

freq = {}
for i, bucket in enumerate(msgpack.load(gzip.open(freq_file), raw=False)[1:]):
    for x in bucket: freq[x] = 10 ** (-i / 100)

jlpt, moved, by_form = {}, [], {}
for w in words.values():
    for k in w['kanji'] + w['kana']: by_form.setdefault(k['text'], []).append(w)
content = lambda text: set(re.findall('[a-z0-9]+', text.lower())) - {'to', 'a', 'an', 'the', 'of', 'be', 'or', 'and', 'in', 'on', 'e', 'g', 's', 'one', 'oneself'} | set(re.findall(r'^one$', text.lower()))


def matching(row):
    """The lists come with entry numbers, but a few point at the wrong one of two words written alike. The English settles it."""
    given, want = row['jmdict_seq'], content(row['waller_definition'])
    def overlap(w): return max((len(want & content(' '.join(g['text'] for g in s['gloss']))) / (i + 1) for i, s in enumerate(w['sense'][:3])), default=0)
    if given in words and (not want or overlap(words[given])): return given
    others = [w for w in by_form.get(row['kanji'] or row['kana'], []) if any(k['text'] == row['kana'] for k in w['kana'])]
    best = max(others, key=overlap, default=None)
    return best['id'] if best and overlap(best) else given


for n in (1, 2, 3, 4, 5):  # the easiest level wins when a word is on two lists
    for row in csv.DictReader(open(Path(jlpt_dir) / f'n{n}.csv', encoding='utf-8')):
        wid = matching(row)
        if wid != row['jmdict_seq']: moved.append(f"{row['kana']} {row['waller_definition']}")
        if jlpt.get(wid, (0,))[0] != n: jlpt[wid] = (n, row['kana'], row['kanji'])
print(len(moved), 'list entries matched to a different word:', '; '.join(moved[:40]))

NAMES = {'surname', 'given', 'person', 'char', 'work', 'product', 'company', 'organization', 'group', 'station', 'place', 'fict', 'creat', 'ship', 'serv', 'tradem', 'doc', 'ev', 'obj', 'oth', 'unclass', 'dei', 'leg', 'relig', 'myth'}
SKIP_SENSE = {'arch', 'obs', 'rare', 'vulg', 'X', 'dated', 'poet', 'hist', 'net-sl', 'm-sl', 'joc'} | NAMES
RUDE = {'vulg', 'X', 'derog', 'sens'}
GRAMMAR = {'prt', 'aux', 'aux-v', 'aux-adj', 'cop', 'suf', 'pref', 'ctr', 'n-suf', 'n-pref', 'unc'}
BAD_TAGS = {'sK', 'rK', 'oK', 'iK', 'io', 'sk', 'rk', 'ok', 'ik'}
GODAN = {'k': 'かきくけこい', 'g': 'がぎぐげごい', 's': 'さしすせそ', 't': 'たちつてとっ', 'n': 'なにぬねのん', 'b': 'ばびぶべぼん', 'm': 'まみむめもん', 'r': 'らりるれろっ', 'u': 'わいうえおっ'}
ENDINGS = {'まし', 'ませ', 'たかっ', 'たく', 'なかっ', 'なく', 'でし', 'だっ', 'だろ', 'たら'}
FIRST_READING = {1582710: 'にほん'}  # where the lists put a less usual reading first
kana_only = lambda s: re.fullmatch(r'[\u3040-\u30ffー・]+', s) is not None


def tokens(word, pos):
    """The pieces a word turns up as once text is split up, because the frequency list counts those."""
    out = {word}
    if any(p in ('v1', 'v1-s') for p in pos): out |= {word[:-1] + x for x in ('', 'れ', 'よ', 'ろ')}
    for p in pos:
        m = re.match(r'v5(k-s|aru|r-i|u-s|uru|[kgstnbmru])$', p)
        if m: out |= {word[:-1] + x for x in GODAN[{'k-s': 'k', 'aru': 'r', 'r-i': 'r', 'u-s': 'u', 'uru': 'r'}.get(m[1], m[1])] + ('っ' if m[1] == 'k-s' else '')}
    if 'vk' in pos: out |= {'来', '来れ', '来い'}
    if any(p in ('adj-i', 'adj-ix') for p in pos): out |= {word[:-1] + x for x in ('く', 'かっ', 'けれ')}
    # 'まし' and friends are bits of polite endings, whatever else they could be.
    return {t for t in out if (len(t) > 1 or not kana_only(t)) and t not in ENDINGS}


entries = []
for wid, w in words.items():
    level, jk, jc = jlpt.get(wid, (0, None, None))
    common = any(k['common'] for k in w['kanji'] + w['kana'])
    if not level and not common: continue
    kanji = [k for k in w['kanji'] if not BAD_TAGS & set(k['tags'])]
    form = '' if jk and not jc else next((k['text'] for k in kanji if k['common']), kanji[0]['text'] if kanji else '')
    if re.fullmatch('[0-9０-９]+', form): form = ''
    senses = [s for s in w['sense'] if not SKIP_SENSE & set(s['misc']) and not s['dialect'] and (not form or s['appliesToKanji'] == ['*'] or form in s['appliesToKanji'])]
    if not senses and level: senses = w['sense'][:1]
    if not senses or (not level and RUDE & set(w['sense'][0]['misc'])): continue
    usually_kana = 'uk' in senses[0]['misc']
    kana = [k for k in w['kana'] if not BAD_TAGS & set(k['tags']) and (not form or usually_kana or k['appliesToKanji'] == ['*'] or form in k['appliesToKanji'])] or w['kana'][:1]
    readings = [k['text'] for k in kana if k['common']] or [kana[0]['text']]
    jk = FIRST_READING.get(int(wid), jk)
    if jk and jk in [k['text'] for k in w['kana']]: readings = [jk] + [r for r in readings if r != jk]
    c = readings[0] if usually_kana or not form else form
    if usually_kana or not form: readings = [r for r in readings if r == c or not kana_only(c)] or [c]
    pos = senses[0]['partOfSpeech']
    entries.append(dict(id=int(wid), c=c, alt=form if form and form != c else '', r=readings[:3], senses=senses, pos=pos, level=level, common=common, use=sum(len(s.get('examples') or []) for s in w['sense']), grammar=set(pos) <= GRAMMAR))

# A piece can belong to several words: 伝え to 伝える and 伝う, 思い to 思う and the noun. The likeliest word gets all of it.
claims = {}
for e in entries:
    for t in tokens(e['c'], e['pos']): claims.setdefault(t, []).append(e)
    e['p'] = 0
for t, who in claims.items():
    who.sort(key=lambda e: (e['grammar'], -e['level'], not e['common'], e['c'] != t, -e['use'], e['id']))
    share = freq.get(t, 0)
    if who[0]['c'] == t and any(e['grammar'] and e['c'] == t for e in who[1:]): share *= .3 if who[0]['level'] >= 4 else .05  # mostly used as a suffix or counter
    who[0]['p'] += share
    for i, e in enumerate(who[1:], 1):
        if e['c'] == t and e['level']: e['p'] += share * .3 ** i


# Longer words such as 誕生日 are split up before counting, so they have no count of their own. Place them mid-way through their level.
for level in range(1, 6):
    counted = sorted(e['p'] for e in entries if e['level'] == level and e['p'] and not e['grammar'])
    for e in entries:
        if e['level'] == level and not e['p']: e['p'] = counted[len(counted) // 2]
        elif e['level'] == level >= 4: e['p'] = max(e['p'], counted[len(counted) // 8])


def teachable(e):
    c = e['c']
    if e['grammar'] or not e['p']: return False
    if e['level']: return True
    if 'exp' in e['pos'] and re.match('[にとをでは]', c): return False  # について and so on are grammar more than words
    if re.search('erotic|porn|sexual|boob', ' '.join(g['text'] for g in e['senses'][0]['gloss'])): return False
    return not kana_only(c) or len(c) > 2 or bool(re.search('[ァ-ヺ]', c)) and len(c) > 1


# Beginner words come a little sooner than their frequency alone would put them.
NUDGE = {5: 4, 4: 2.2, 3: 1.4}
ranked = sorted((e for e in entries if teachable(e)), key=lambda e: (-e['p'] * NUDGE.get(e['level'], 1), e['id']))[:COMMON]
for i, e in enumerate(ranked): e['rank'] = i + 1
keep = [e for e in entries if e.get('rank') or e['level']]
keep.sort(key=lambda e: (e.get('rank', 10 ** 6), -e['level'], -e['p'], e['id']))


def gloss_list(senses):
    out = []
    for s in senses[:4]:
        g = [x['text'].replace(';', ',') for x in s['gloss'] if not x['type']][:4]
        if g: out.append('; '.join(g))
    return out


GRIM = re.compile('殺|死|自殺|レイプ|セックス|売春|麻薬|ナチ|虐')
sentences, rows, unsure = {}, [], 0
taught = {}
for e in keep:
    for r in e['r']:
        for c in (e['c'], e['alt']):
            if c: taught.setdefault((c, to_hira(r)), e['id'])
furigana = Furigana(index_file, splits_file, kanjidic_file, words, taught)
for e in keep:
    g = gloss_list(e['senses']) or ['; '.join(x['text'] for x in e['senses'][0]['gloss'][:3])]
    rows.append([e['id'], e['c'], '|'.join(e['r']), g, ','.join(e['pos'][:3]), e['level'], e.get('rank', 0), e['alt']])
    found = []
    for i, s in enumerate(e['senses'][:4]):
        for x in s.get('examples') or []:
            t = {q['lang']: q['text'] for q in x['sentences']}
            if 'jpn' in t and 'eng' in t and 5 <= len(t['jpn']) <= 48 and (not GRIM.search(t['jpn']) or GRIM.search(e['c'])):
                marked, sure = furigana.mark(t['jpn'])
                if not has_kanji(re.sub(r'\{[^}]*\}', '', marked)): found.append((not sure, i, abs(len(t['jpn']) - 16), marked, t['eng']))
    found.sort()
    if found and not found[0][0]: found = [x for x in found if not x[0]]  # leave out guessed readings where there's a choice
    unsure += sum(x[0] for x in found[:2])
    if found: sentences[e['id']] = [list(x[3:]) for x in found[:2]]  # the main meaning first

out = Path(out)
line = lambda x: json.dumps(x, ensure_ascii=False, separators=(',', ':'))
(out / 'words.json').write_text('[\n' + ',\n'.join(map(line, rows)) + '\n]\n', encoding='utf-8')
(out / 'sentences.json').write_text('{\n' + ',\n'.join(f'"{k}":{line(v)}' for k, v in sentences.items()) + '\n}\n', encoding='utf-8')
print(len(rows), 'words,', len(ranked), 'ranked,', sum(1 for e in keep if e['level']), 'on a JLPT list,', len(sentences), 'with sentences,', sum(map(len, sentences.values())), 'in all,', unsure, 'of them with readings the index couldn’t confirm')
