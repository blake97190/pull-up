# Kids themes (2026-12-20, on-theme partners 2026-12-21): hand-written kid-safe words in <lang>.txt.
# A pair is a board word + a word from the same theme's list (## theme or ## theme+), paired by rhyme sound.
#   python kids.py us|fr|es|pt     (British English: kids.py gb copies the US kids themes, gray -> grey)
import sys, json, re, os
L = sys.argv[1]; HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.abspath(f'{HERE}/../../../..')
OUT = f'{ROOT}/rhymes.json' if L == 'us' else f'{ROOT}/rhymes-{L}.json'
d = json.load(open(OUT, encoding='utf-8'))
if L == 'gb':
    us = json.load(open(f'{ROOT}/rhymes.json', encoding='utf-8')); g = lambda w: 'grey' if w == 'gray' else w
    for t in ('kfarm', 'kwords'):
        d.pop('kcolor', None); d['_end'].pop('kcolor', None)
        d[t] = {g(k): sorted({g(x) for x in v}) for k, v in us[t].items()}; d['_end'][t] = [g(w) for w in us['_end'][t]]
    json.dump(d, open(OUT, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':')); sys.exit()
sec, th = {}, None
for line in open(f'{HERE}/{"en" if L == "us" else L}.txt', encoding='utf-8'):
    line = line.strip()
    if line.startswith('##'): th = line[2:].strip(); continue
    if line and not line.startswith('#'): sec.setdefault(th, []).extend(line.lower().split())
plus = {t[:-1]: sec.pop(t) for t in list(sec) if t.endswith('+')}   # partners allowed per theme
pool = {w for v in [*sec.values(), *plus.values()] for w in v}
if L == 'us':
    import pronouncing
    def rp(ph):
        p = ph.split(); st = [j for j, x in enumerate(p) if x.endswith('1')]; i = st[-1] if st else 0
        return re.sub(r'[012]', '', ' '.join(p[i:]))
    snd = {w: pronouncing.phones_for_word(w)[0] for w in pool if pronouncing.phones_for_word(w)}
    print('no sound:', sorted(pool - set(snd)))
    key = {w: rp(p) for w, p in snd.items()}
else:
    import espeakng_loader
    from phonemizer.backend.espeak.wrapper import EspeakWrapper
    EspeakWrapper.set_library(espeakng_loader.get_library_path()); EspeakWrapper.set_data_path(espeakng_loader.get_data_path())
    from phonemizer import phonemize
    ws = sorted(pool); VOICE = {'fr': 'fr-fr', 'es': 'es-419', 'pt': 'pt-br'}[L]
    snd = dict(zip(ws, phonemize(ws, language=VOICE, backend='espeak', strip=True, with_stress=True, njobs=4)))
    VW = set('aeiouyɐɑɒæɔəɘɛɜɞɪʊʌøœɤɯɵʉɨ')
    def rhyme(p):  # grow.py's rule, looser
        if '(' in p or not p: return None
        p = p.replace('ˌ', '').replace('ː', '')
        i = p.rfind('ˈ'); s = p[i+1:] if i >= 0 else p
        j = next((k for k, c in enumerate(s) if c in VW), None)
        if j is None: return None
        r = s[j:]
        return r   # kids: plain vowel rhyme (chat/rat, mamá/papá); the adult themes also match the consonant before an open vowel
    key = {w: k for w in ws if (k := rhyme(snd[w]))}
def same_root(a, b): return a.startswith(b[:max(3, len(b)-1)]) or b.startswith(a[:max(3, len(a)-1)])   # egg/eggs, chat/chaton; up/cup and ojo/rojo are fine
idx = {}
d.setdefault('_end', {})
for t in ('kcolor',): d.pop(t, None); d['_end'].pop(t, None)   # removed 2026-12-21
for t, words in sec.items():
    idx = {}
    for w in {*words, *plus.get(t, [])}:
        if w in key: idx.setdefault(key[w], set()).add(w)
    fam = {}
    for w in dict.fromkeys(words):
        if w not in key: continue
        p = sorted(x for x in idx[key[w]] if x != w and snd[x] != snd[w] and not same_root(w, x))
        if p: fam[w] = p
    d[t] = fam
    d['_end'][t] = sorted(fam, key=lambda w: -len(fam[w]))[:8]
    n = sum(len(v) for v in fam.values())
    print(f'{t}: {len(fam)}/{len(set(words))} board words, {n} pairs; no partner: {" ".join(w for w in dict.fromkeys(words) if w not in fam)}')
json.dump(d, open(OUT, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
