# Grow every theme ~10x (2026-12-20): many more on-theme rhyme pairs, so rounds stop repeating words.
#   python grow.py us|fr|es|pt <emb binary> [top_n]
# 1. vocabulary: common, real, clean words (English: CMU + wordfreq + WordNet; others: wordfreq + Hunspell)
# 2. theme fit: Apple word vectors (emb.swift) score each word against the theme's current words
# 3. the top words per theme (plus more/<lang>.txt, hand-written families) are grouped by rhyme sound
#    and paired inside each group. Existing pairs are kept.
import sys, json, re, os, subprocess, importlib
from wordfreq import zipf_frequency as Z, top_n_list
L, EMB = sys.argv[1], sys.argv[2]; TOP = int(sys.argv[3]) if len(sys.argv) > 3 else 900
HERE = os.path.dirname(os.path.abspath(__file__)); TOOLS = os.path.abspath(f'{HERE}/../..'); ROOT = os.path.dirname(TOOLS)
OUT = f'{ROOT}/rhymes.json' if L == 'us' else f'{ROOT}/rhymes-{L}.json'
WL = 'en' if L == 'us' else L
d = json.load(open(OUT, encoding='utf-8'))
themes = [t for t in d if not t.startswith('_')]
BAD = set(open(f'{TOOLS}/bad_words_src.py').read().split('BAD=set("""')[1].split('"""')[0].split())
TBAD = {}
for line in open(f'{HERE}/bad-extra.txt', encoding='utf-8'):
    if line.startswith('#') or not line.strip(): continue
    if ':' in line.split()[0]: TBAD.setdefault(line.split(':')[0].strip(), set()).update(line.split(':', 1)[1].split())
    else: BAD |= set(line.split())
# long abstract words are hard to rap and say nothing on a board
ABSTRACT = re.compile(r'(tion|sion|ology|ism|ity|ness|ment|ance|ence|ive|ical|ize|ise|ious|ible|able)$' if L in ('us',) else r'(ción|sión|tion|ção|são|dade|idad|ité|isme|ismo|mente|ment|logie|logia|logía)$')
# filler words that carry no picture: never worth a spot on the board
FILL = set('''about above after again ago ahead along already alright also although always among anymore anyway apart around away awhile back because become before behind below beneath beside between beyond both but could during either else enough ever every few further hello however indeed instead into just later least less lest maybe meanwhile might more most much must near nearly neither never next none nor now okay often once only onto other otherwise over perhaps quite rather really said same seem seems should since some somehow sometimes soon still such than that then there these thing things those though through thus till too toward under unless until upon very what whatever when where whether which while who whom whose why will with within without would yet you your yours yes yeah guys ones done gone got get gets getting goes went come came make made making take took let lets say says tell told know knew known knows knowing think thinking thought suppose seem seemed keep kept put puts'''.split())

# hand-written families (optional)
hand = {}
src = f'{HERE}/more/{WL}.txt'
if os.path.exists(src):
    th = None
    for line in open(src, encoding='utf-8'):
        line = line.strip()
        if line.startswith('##'): th = line[2:].strip(); continue
        if not line or line.startswith('#') or th is None: continue
        hand.setdefault(th, set()).update(w for w in line.lower().split() if w.isalpha())

if L == 'us':
    import pronouncing
    from nltk.corpus import wordnet as wn
    pronouncing.init_cmu()
    sys.path.insert(0, TOOLS); T = importlib.import_module('themes').T
    REJ = set(open(f'{TOOLS}/reject.txt').read().split())
    NAMES = set(l.strip().lower() for l in open('/usr/share/dict/propernames'))
    KEEP = {w for t in T.values() for w in t.split()} | {w for f in d.values() for k, v in f.items() for w in [k, *v]}
    def rp(ph):
        p = ph.split(); st = [j for j, x in enumerate(p) if x.endswith('1')]; i = st[-1] if st else 0
        return re.sub(r'[012]', '', ' '.join(p[i:]))
    vocab = {}
    for w in {w for w, _ in pronouncing.pronunciations}:
        if not (w.isalpha() and w.islower() and 3 <= len(w) <= 11): continue
        if w in BAD or w in REJ: continue
        if w not in KEEP and (w in FILL or w.endswith('ly') or (len(w) >= 8 and ABSTRACT.search(w)) or len(w) > 9): continue
        if w not in KEEP and (w in NAMES or Z(w, 'en') < 3.3 or not wn.synsets(w)): continue
        ks = {rp(p) for p in pronouncing.phones_for_word(w)}
        if len(ks) != 1: continue                      # heteronyms are too ambiguous
        vocab[w] = (ks.pop(), pronouncing.phones_for_word(w)[0])
    key = {w: v[0] for w, v in vocab.items()}; snd = {w: v[1] for w, v in vocab.items()}
else:
    import espeakng_loader
    from phonemizer.backend.espeak.wrapper import EspeakWrapper
    EspeakWrapper.set_library(espeakng_loader.get_library_path()); EspeakWrapper.set_data_path(espeakng_loader.get_data_path())
    from phonemizer import phonemize
    from nltk.corpus import stopwords
    sys.path.insert(0, f'{TOOLS}/lang'); T = importlib.import_module('themes_' + L).T
    REJ = set(w for line in open(f'{TOOLS}/lang/reject_{L}.txt') if not line.startswith('#') for w in line.split())
    STOP = set(stopwords.words({'fr': 'french', 'es': 'spanish', 'pt': 'portuguese'}[L]))
    KEEP = {w for t in T.values() for w in t.split()} | {w for f in d.values() for k, v in f.items() for w in [k, *v]} | {w for s in hand.values() for w in s}
    # conjugated verb forms make clumsy board words: keep nouns, adjectives and plain verbs
    CONJ = re.compile({'fr': r'(aient|èrent|erait|eraient|erons|eront|issait|issaient|assent|âmes|âtes|ait|iez|erez|erai|eras)$',
                       'es': r'(aban|aste|asteis|aron|ieron|íamos|ábamos|aría|arían|aremos|ería|erían|iría|irían|amos|emos|imos|ó|ando|endo|iendo)$',
                       'pt': r'(avam|aram|eram|iram|ávamos|íamos|ariam|eriam|iriam|aremos|eremos|iremos|ou|ando|endo|indo|amos|emos|imos)$'}[L])
    cand = [w for w in top_n_list(L, 50000) if w.isalpha() and w == w.lower() and 3 <= len(w) <= 11 and Z(w, L) >= 3.0 and w not in STOP and w not in REJ and w not in BAD and Z(w, L) < 6.2 and not (len(w) > 10 or (len(w) >= 8 and ABSTRACT.search(w)) or (len(w) >= 6 and CONJ.search(w)))]
    DIC = os.environ.get('DICTS', f'{TOOLS}/dicts') + f'/node_modules/dictionary-{L}/index'
    bad = set(subprocess.run(['hunspell', '-i', 'utf-8', '-d', DIC, '-l'], input='\n'.join(cand), capture_output=True, text=True).stdout.split())
    words = sorted((set(cand) - bad) | KEEP)
    VOICE = {'fr': 'fr-fr', 'es': 'es-419', 'pt': 'pt-br'}[L]
    PH = dict(zip(words, phonemize(words, language=VOICE, backend='espeak', strip=True, with_stress=True, njobs=4)))
    VW = set('aeiouyɐɑɒæɔəɘɛɜɞɪʊʌøœɤɯɵʉɨ')
    def rhyme(p):  # same rule as gen.py / pairs.py
        if '(' in p or not p: return None
        p = p.replace('ˌ', '').replace('ː', '')
        i = p.rfind('ˈ'); s = p[i+1:] if i >= 0 else p
        j = next((k for k, c in enumerate(s) if c in VW), None)
        if j is None: return None
        r = s[j:]
        if not any(c not in VW and c not in '̃̃ʊ̯ɪ' and c.isalpha() for c in r):
            pre = (p[:i+1+j] if i >= 0 else p[:j]).replace('ˈ', '')
            r = (pre[-1] if pre and pre[-1] not in VW else '') + r
        return r
    key = {w: rhyme(PH[w]) for w in words}; key = {w: k for w, k in key.items() if k}; snd = PH

# plural/variant folding: skip "lights" when "light" is there too (more variety per board)
def dup(w):
    return (w.endswith('s') and (w[:-1] in key or w[:-2] in key and w.endswith('es'))) or (L == 'us' and w.endswith('ed') and (w[:-2] in key or w[:-1] in key))
pool = [w for w in key if w in KEEP or not dup(w)]

# theme fit
anchors = {t: sorted(set(T.get(t, '').split()) | set(d[t]) | {w for v in d[t].values() for w in v} | hand.get(t, set())) for t in themes}
inp = json.dumps({t: {'anchors': anchors[t], 'words': pool} for t in themes})
score = json.loads(subprocess.run([EMB, WL], input=inp, capture_output=True, text=True).stdout)

MEAN = {w: sum(score[t].get(w, 0) for t in themes) / len(themes) for w in pool}
def same_root(a, b): return a.startswith(b[:max(4, len(b)-2)]) or b.startswith(a[:max(4, len(a)-2)]) or a.endswith(b) or b.endswith(a)
report = []
for t in themes:
    fam = d[t]
    before_p = sum(map(len, fam.values())); before_w = len(set(fam) | {w for v in fam.values() for w in v})
    tb = TBAD.get(t, set())
    ok = [w for w in pool if score[t].get(w, -9) > -9 and w not in tb]
    # how much better a word fits this theme than themes in general: generic words sink
    ranked = sorted(ok, key=lambda w: -(score[t][w] - 0.8 * MEAN[w]))
    pick = set(ranked[:TOP]) | {w for w in anchors[t] if w in key and w not in tb}
    groups = {}
    for w in pick: groups.setdefault(key[w], []).append(w)
    for g in groups.values():
        g.sort(key=lambda w: -score[t].get(w, 0))
        g = g[:14]   # one ending (-ão, -ar, -ation...) must not flood the board
        for i, a in enumerate(g):
            for b in g[i+1:]:
                if snd[a] == snd[b] or same_root(a, b): continue
                fam.setdefault(a, []); fam.setdefault(b, [])
                if b not in fam[a]: fam[a].append(b)
                if a not in fam[b]: fam[b].append(a)
    after_w = len(set(fam) | {w for v in fam.values() for w in v})
    report.append(f'{t:9} pairs {before_p:>5} -> {sum(map(len, fam.values())):>6}   words {before_w:>4} -> {after_w:>5}')
json.dump(d, open(OUT, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
print(L, '\n'.join(report), sep='\n')
