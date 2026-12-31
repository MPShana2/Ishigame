"""Works out the reading of every kanji in a Japanese sentence, for build-words.py.

Each sentence comes back marked up as {強|つよ;く#id}: one pair for each kanji, or for a group such as 今日 that can't be
split, then any kana inside the word, then the word's id in base 36 if the app teaches it. Kana and digits stay as they are.

Where it can, it follows the hand-made index that comes with the Tatoeba sentences, which says which word and reading is
meant. The rest falls back on two analysers (Sudachi and UniDic), corrected by how the index usually reads each word.

  index      examples.utf, the Tanaka/Tatoeba index (CC BY 2.0 FR), for instance inside the Rust crate `tanaka`
  splits     JmdictFurigana.json from github.com/Doublevil/JmdictFurigana (CC BY-SA 4.0)
  analysers  pip install sudachipy sudachidict_core fugashi unidic-lite
"""
import collections, json, re, warnings

warnings.filterwarnings('ignore')
KANJI = r'[\u3400-\u9fff々〆ヶ]'
has_kanji = lambda s: re.search(KANJI, s) is not None
to_hira = lambda s: ''.join(chr(ord(c) - 0x60) if 'ァ' <= c <= 'ヶ' else c for c in s)
kanji_of = lambda s: re.findall(KANJI, s)
B36 = '0123456789abcdefghijklmnopqrstuvwxyz'
def b36(n):
    s = ''
    while n: n, d = divmod(n, 36); s = B36[d] + s
    return s

DIGITS = str.maketrans('０１２３４５６７８９', '0123456789')
NUMERAL = dict(zip('0123456789', '〇一二三四五六七八九'))
# Said by hand, because the sources give a stiffer reading than people use.
USUAL = {'私': 'わたし', '明日': 'あした', '日本': 'にほん', '昨日': 'きのう', '今日': 'きょう', '行く': 'いく', '家': 'いえ', '何': 'なに', '他': 'ほか', '一人': 'ひとり', '二人': 'ふたり', '日本人': 'にほんじん', '日本語': 'にほんご', '明後日': 'あさって', '一昨日': 'おととい', '昨夜': 'ゆうべ', '貴方': 'あなた', '言う': 'いう', '沢山': 'たくさん', '吐く': 'はく', '一見': 'いっけん', '点々': 'てんてん', '夜中': 'よなか', '住居': 'じゅうきょ', '難い': 'がたい'}


COUNT = {'一': 'ひと', '二': 'ふた', '三': 'みっ', '四': 'よっ', '五': 'いつ', '六': 'むっ', '七': 'なな', '八': 'やっ', '九': 'ここの'}
# Set phrases where the word on its own is read another way: what's just before, the word, what's just after, the reading.
PHRASES = [('いぬ', '間', '', 'ま'), ('[東西南北]の', '方', '', 'ほう'), ('', '文', 'は人', 'ぶん'), ('', '未', 'だに', 'いま'), ('の', '内', '[にでのを]', 'うち'), ('嘘を', '吐', '', 'つ'), ('[0-9０-９]', '分', 'の利益', 'ぶ'), ('の', '臭', 'い[がをはに。]', 'にお'), ('', '探', 'し', 'さが'), ('', '仏', '政府', 'ふつ'), ('', '来', '[学年週月]', 'らい'), ('とばりが', '下', '', 'お'), ('', '実', 'は|に', 'じつ'), ('', '開', 'かれ', 'ひら'),
           ('[いきしちひみりえけせてねめれじ]', '難', '(い|かっ|く|けれ)', 'がた'), ('', '数', '[分時日年月人名百千万回か]', 'すう'), ('[いきしちにひみりえけせてねめれ]', '得', '[るなま]', None)]
# Endings the index lists under the word they come from, such as 店 (みせ) in ハンバーガー店.
ENDINGS = {'店': 'てん', '車': 'しゃ', '国': 'こく', '家': 'か', '戦': 'せん', '品': 'ひん', '時': 'じ', '君': 'くん', '名': 'めい', '後': 'ご', '上': 'じょう', '者': 'しゃ', '人': 'にん', '金': 'きん', '機': 'き', '館': 'かん'}
VOICED = str.maketrans('かきくけこさしすせそたちつてとはひふへほ', 'がぎぐげござじずぜぞだぢづでどばびぶべぼ')
HALF = str.maketrans('はひふへほ', 'ぱぴぷぺぽ')
# 何 is なん before these, and なに otherwise.
NAN = r'です|でし|でしょ|だ|の|で(?!も)|と(?!か)|て|なの|なん|ら|[時人度回年日月歳才枚本個階曜分冊匹杯台番点百千万億語件軒着足列秒行名種校社頁]|か[月国所]|ヶ|カ'


class Furigana:
    def __init__(self, index_file, splits_file, kanjidic_file, words, taught):
        """`words` is JMdict as {id: entry}; `taught` is {(form, reading): id} for words in the app."""
        self.taught, self.index, self.splits = taught, {}, {}
        for e in json.load(open(splits_file, encoding='utf-8-sig')): self.splits[e['text'], to_hira(e['reading'])] = [(p['ruby'], p.get('rt')) for p in e['furigana']]
        self.by_id = words
        self.sounds = {}  # every way each kanji is read, including how it changes inside a word
        for c in json.load(open(kanjidic_file, encoding='utf-8'))['characters']:
            out = set()
            for g in (c.get('readingMeaning') or {}).get('groups', []):
                for r in g['readings']:
                    if r['type'] in ('ja_on', 'ja_kun'):
                        r = to_hira(r['value']).strip('-'); out |= {r.split('.')[0], r.replace('.', '')}
            for r in list(out):
                if not r: continue
                out |= {r[0].translate(VOICED) + r[1:], r[0].translate(HALF) + r[1:]}
            for r in list(out):
                if len(r) > 1 and r[-1] in 'つちくき': out.add(r[:-1] + 'っ')
            self.sounds[c['literal']] = out
        self.forms = collections.defaultdict(list)
        for w in words.values():
            for k in w['kanji']:
                for r in w['kana']:
                    if r['appliesToKanji'] == ['*'] or k['text'] in r['appliesToKanji']: self.forms[k['text']].append((not (k['common'] and r['common']), 'sk' in r['tags'], len(self.forms[k['text']]), r['text']))
        lines = open(index_file, encoding='utf-8').read().split('\n')
        for a, b in zip(lines, lines[1:]):
            m = a.startswith('A: ') and b.startswith('B: ') and re.match(r'A: (.*)\t(.*?)#ID=', a)
            if m:
                for side in m.groups(): self.index.setdefault(side, b[3:])
        self.lemma = collections.defaultdict(collections.Counter)  # and each dictionary form
        self.usual = collections.defaultdict(collections.Counter)  # how the index reads each written form, as (kanji, reading) pairs
        for text, line in self.index.items():
            for _, _, pairs, _, _ in self.follow(text, line):
                for run, rt in self.runs(pairs): self.usual[run][rt] += 1
        from sudachipy import Dictionary, SplitMode
        import fugashi
        self.sudachi, self.mode, self.unidic = Dictionary(dict='core').create(), SplitMode.C, fugashi.Tagger()

    @staticmethod
    def runs(pairs):
        """A word's kanji with the kana after it, which is what tells 行[い]った from 行[おこな]った."""
        base = ''.join(b for b, _ in pairs)
        if has_kanji(base): yield base, '|'.join(r or '' for _, r in pairs)

    def reading(self, head):
        if head in USUAL: return USUAL[head]
        found = sorted(self.forms.get(head, []))
        return found[0][3] if found else None

    def split(self, head, reading):
        """[(kanji, reading)] with (kana, None) between, for a word as it stands."""
        r = to_hira(reading)
        found = self.splits.get((head, r))
        if found and all(rt or not has_kanji(b) for b, rt in found) and ''.join(to_hira(rt or b) for b, rt in found) == r: return [(b, rt if has_kanji(b) else None) for b, rt in found]
        return self.align(head, r)

    def align(self, head, r):
        """Shares a reading out among the kanji by the ways each can be read, or gives a run of kanji the whole of it."""
        def walk(i, j):
            if i == len(head): return [] if j == len(r) else None
            c = head[i]
            if not has_kanji(c):
                rest = walk(i + 1, j + 1) if r[j:j + 1] == to_hira(c) else None
                return None if rest is None else [(c, None)] + rest
            known = self.sounds.get(head[i - 1] if c == '々' and i else c, ())
            for n in sorted({len(k) for k in known if k and r.startswith(k, j)}, reverse=True):
                rest = walk(i + 1, j + n)
                if rest is not None: return [(c, r[j:j + n])] + rest
            return None
        out = walk(0, 0)
        if out is None:
            runs = re.findall(f'(?:{KANJI})+|(?:(?!{KANJI}).)+', head)
            m = re.fullmatch(''.join('(.+?)' if has_kanji(x) else f'({re.escape(to_hira(x))})' for x in runs), r)
            if not m: return None
            out = [(x, g if has_kanji(x) else None) for x, g in zip(runs, m.groups())]
        joined = []
        for b, rt in out:
            if rt is None and joined and joined[-1][1] is None: joined[-1] = (joined[-1][0] + b, None)
            else: joined.append((b, rt))
        return joined

    def fit(self, head, reading, surface, after=''):
        """The reading of a word as it's written in the sentence: conjugated, with a digit in it, or with other okurigana."""
        if surface != head and surface in self.forms:
            own = [x[3] for x in sorted(self.forms[surface]) if to_hira(x[3]) == to_hira(reading)]
            if own: head = surface
        pairs = self.split(head, reading)
        if not pairs: return None
        text = ''.join(NUMERAL.get(c, c) for c in surface.translate(DIGITS))
        out, at = [], 0
        for n, (base, rt) in enumerate(pairs):
            if rt is None: continue
            i = text.find(base, at)
            if i < 0:
                if kanji_of(text[at:]): return None
                break
            if i > at: out.append((surface[at:i], None))
            real, at = surface[i:i + len(base)], i + len(base)
            follows, given = pairs[n + 1][0] if n + 1 < len(pairs) and pairs[n + 1][1] is None else '', re.match(r'[\u3040-\u30ff]*', text[at:])[0]
            inside = n + 2 < len(pairs)  # kana between two kanji, which can be left out: 乗物 for 乗り物
            if follows and '\u3040' < follows[0] < '\u30a0' and given[:1] != follows[0] and (inside or len(follows) > 1) and follows not in ('する', 'ずる', 'じる'):
                if rt[-1:] == given[:1] and len(rt) > 1: rt = rt[:-1]  # 現われる for 現れる
                elif inside and not given: rt += follows
                else: rt += follows[:follows.find(given[:1])] if given and given[0] in follows else follows[:-1]  # 暮して for 暮らして
            out.append((real, None if re.fullmatch('[0-9０-９]+', real) else rt))
        if has_kanji(surface[at:]): return None
        if at < len(surface): out.append((surface[at:], None))
        for k, (b, r) in enumerate(out):  # １人 is read as a whole
            if b == '人' and r == 'り' and k and re.fullmatch('[12１２]', out[k - 1][0]): out[k - 1:k + 1] = [(out[k - 1][0] + '人', 'ひとり' if out[k - 1][0] in '1１' else 'ふたり')]; break
        for k, (b, r) in enumerate(out):
            then = out[k + 1][0][:1] if k + 1 < len(out) else ''
            if (b, r) == ('良', 'い') and then != 'い': out[k] = (b, 'よ')
            if (b, r) == ('得', 'う') and then != 'る': out[k] = (b, 'え')
            if (b, r) == ('一', 'いち') and then == 'つ': out[k] = (b, 'ひと')
        if re.search('(^|[てでに])来る$', head): out = [self.kuru(b, r, surface[surface.find(b) + 1:] + after) if b == '来' else (b, r) for b, r in out]
        return out

    @staticmethod
    def kuru(b, r, rest):
        return b, 'こ' if re.match('な[いくかけ]|られ|させ|い|よう|ず|ぬ|ねば', rest) else 'く' if re.match('る|れ|んな', rest) else 'き'

    def follow(self, text, line):
        """The words of an indexed sentence that hold kanji: (start, end, pairs, word id, whether the index gave the reading)."""
        out, at = [], 0
        for item in line.split():
            m = re.match(r'([^(\[{~]+)(?:\(([^)]*)\))?(?:\[\d+\])?(?:\{([^}]*)\})?', item)
            if not m: continue
            head, hint, surface = m[1], m[2] or '', m[3] or m[1]
            i = text.find(surface, at)
            if i < 0: continue
            at = i + len(surface)
            if not has_kanji(surface): continue
            entry = self.by_id.get(hint[1:]) if hint.startswith('#') else None
            reading = entry['kana'][0]['text'] if entry else hint if hint and not hint.startswith('#') else self.reading(head)
            pairs = reading and self.fit(head, reading, surface, text[at:at + 2])
            if pairs: out.append((i, at, pairs, self.taught.get((head, to_hira(reading))), bool(entry or hint)))
            if pairs: self.lemma[head][to_hira(reading)] += 1
        return out

    def counter(self, before, pairs, after):
        """Counters after a digit or 何: ３人, ２０日, １０分, 何本."""
        word = ''.join(b for b, _ in pairs)
        m = re.search(r'(\d+|何)$', before.translate(DIGITS))
        if not m: return pairs
        what = m[1] == '何'
        n, last = (3, 3) if what else (int(m[1]), int(m[1][-1]))
        ten = last == 0 and n > 0
        soft = lambda h, b, p: b if last == 3 else p if last in (1, 6, 8) or ten else h
        fixed = {'人': 'にん', '時': 'じ', '年': 'ねん', '月': 'がつ', '歳': 'さい', '才': 'さい', '円': 'えん', '回': 'かい', '階': 'がい' if last == 3 else 'かい', '度': 'ど', '番': 'ばん', '枚': 'まい', '台': 'だい', '冊': 'さつ', '個': 'こ', '倍': 'ばい', '点': 'てん', '名': 'めい', '脚': 'きゃく', '曲': 'きょく', '位': 'い', '次': 'じ', '件': 'けん', '着': 'ちゃく', '本': soft('ほん', 'ぼん', 'ぽん'), '匹': soft('ひき', 'びき', 'ぴき'), '杯': soft('はい', 'ばい', 'ぱい'),
                 '分': 'ぶん' if re.match('の[0-9０-９一二三]', after) else 'ぷん' if last in (1, 3, 4, 6, 8) or ten else 'ふん', '日': 'か' if n in (2, 3, 4, 5, 6, 7, 8, 9, 10, 14, 20, 24) and not what else 'にち'}
        return [(word, fixed[word])] if word in fixed else pairs

    def read(self, text):
        """What each analyser makes of the sentence, as {(start, end): reading}."""
        sud, uni, at = {}, {}, 0
        for w in self.unidic(text):
            i = text.find(w.surface, at); at = i + len(w.surface); uni[i, at] = to_hira(w.feature.kana or w.surface)
        for m in self.sudachi.tokenize(text, self.mode): sud[m.begin(), m.end()] = m
        return sud, uni

    def guess(self, text, skip, sud, uni):
        """Words the index doesn't cover, read by the analysers."""
        out = []
        for (i, j), m in sud.items():
            s = m.surface()
            if not has_kanji(s) or any(a < j and i < b for a, b in skip): continue
            head, r, kind = m.dictionary_form(), to_hira(m.reading_form()), m.part_of_speech()[0]
            if not has_kanji(head): head = s
            changes = kind in ('動詞', '形容詞')
            glued = i > 0 and re.match(f'{KANJI}|[ァ-ヺーＡ-Ｚa-zA-Z]', text[i - 1])
            seen, usual, pairs = self.usual.get(s), self.lemma.get(head), None
            if s in COUNT and text[j:j + 1] == 'つ': pairs = [(s, COUNT[s])]
            elif changes and head in self.forms:
                known = [to_hira(x[3]) for x in sorted(self.forms[head])]
                pick = 'いく' if head == '行う' and s == '行っ' and text[max(0, i - 1):i] != 'を' else next((k for k in known if k[:2] == r[:2]), None) or next((k for k in known if k[:1] == r[:1]), known[0])
                if usual and usual.most_common(1)[0][1] / sum(usual.values()) >= .9 and pick != 'いく': pick = usual.most_common(1)[0][0]
                pairs = self.fit('行く' if pick == 'いく' else head, pick, s, text[j:j + 2])
            elif len(s) == 1 and glued: pairs = [(s, r)]
            elif s in USUAL: pairs = self.split(s, USUAL[s])
            elif seen and seen.most_common(1)[0][1] / sum(seen.values()) >= .6: pairs = self.pairs_of(s, seen.most_common(1)[0][0].split('|'))
            pairs = pairs or self.split(s, r) or [(s, r)]
            out.append((i, j, pairs, self.taught.get((head, to_hira(self.reading(head) or ''))), False))
        return out

    def pairs_of(self, s, rts):
        """Puts a remembered reading back on the same written form."""
        runs = [c for run in re.findall(f'(?:{KANJI})+|(?:(?!{KANJI}).)+', s) for c in (list(run) if has_kanji(run) else [run])]
        if len(rts) == len(runs): return [(c, r or None) for c, r in zip(runs, rts)]
        runs = re.findall(f'(?:{KANJI})+|(?:(?!{KANJI}).)+', s)
        return [(c, r or None) for c, r in zip(runs, rts)] if len(rts) == len(runs) else None

    def mark(self, text):
        """The sentence with its readings, and whether the index vouches for all of them."""
        line = self.index.get(text)
        sud, uni = self.read(text)
        sure = self.follow(text, line) if line else []
        rest = self.guess(text, [(x[0], x[1]) for x in sure], sud, uni)
        out, at = '', 0
        for i, j, pairs, word, told in sorted(sure + rest, key=lambda x: x[0]):
            if i < at: continue
            s = text[i:j]
            both = sud.get((i, j)), uni.get((i, j))
            heard = {to_hira(b if isinstance(b, str) else b.reading_form()) for b in both if b}
            if len(s) == 1 and i and re.match(f'{KANJI}|[ァ-ヺーＡ-Ｚa-zA-Z]', text[i - 1]) and len(heard) == 1 and (not told or ENDINGS.get(s) in heard): pairs, word = [(s, heard.pop())], None  # an ending: 産業国, 新型車
            if s == '人' and i and re.match('[ァ-ヺー]', text[i - 1]): pairs = [('人', 'じん')]
            pairs = self.counter(text[:i], pairs, text[j:])
            if s == '何': pairs = [('何', 'なん' if re.match(NAN, text[j:]) else 'なに')]
            for before, k, after, r in PHRASES:
                if pairs[0][0] == k and re.search(before + '$', text[:i]) and re.match(after, text[i + len(k):]): pairs = [(k, r or 'う')] + list(pairs[1:])
            segs = ';'.join(b if not r or not has_kanji(b) else f'{b}|{to_hira(r)}' for b, r in pairs)
            out += text[at:i] + ('{' + segs + (f'#{b36(word)}' if word else '') + '}' if '|' in segs else s); at = j
        out += text[at:]
        for d, n, r in (('1', '１', 'ひとり'), ('2', '２', 'ふたり')): out = re.sub(rf'(?<![0-9０-９.．])([{d}{n}])\{{人\|にん(#\w+)?\}}(?!前)', rf'{{\1人|{r}}}', out)
        return out, bool(line) and not rest


plain = lambda marked: re.sub(r'\{([^}]*)\}', lambda m: ''.join(s.split('|')[0] for s in m[1].split('#')[0].split(';')), marked)
kana = lambda marked: re.sub(r'\{([^}]*)\}', lambda m: ''.join(s.split('|')[-1] for s in m[1].split('#')[0].split(';')), marked)
