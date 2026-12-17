# Rhymes by sound for fr / es / pt: espeak-ng phonetics, Hunspell dictionary check, wordfreq commonness.
import sys, json, re, subprocess, os, importlib
import espeakng_loader
from phonemizer.backend.espeak.wrapper import EspeakWrapper
EspeakWrapper.set_library(espeakng_loader.get_library_path()); EspeakWrapper.set_data_path(espeakng_loader.get_data_path())
from phonemizer import phonemize
from wordfreq import zipf_frequency as Z, top_n_list
from nltk.corpus import stopwords
L=sys.argv[1]; HERE=os.path.dirname(os.path.abspath(__file__))
VOICE={'fr':'fr-fr','es':'es-419','pt':'pt-br'}[L]; SW={'fr':'french','es':'spanish','pt':'portuguese'}[L]
sys.path.insert(0,HERE); T=importlib.import_module('themes_'+L).T
REJ=set(w for line in open(f'{HERE}/reject_{L}.txt') if not line.startswith('#') for w in line.split()) if os.path.exists(f'{HERE}/reject_{L}.txt') else set()
STOP=set(stopwords.words(SW))
theme={w for t in T.values() for w in t.split()}
vocab=[w for w in top_n_list(L,40000) if w.isalpha() and w==w.lower() and 3<=len(w)<=11 and Z(w,L)>=3.0 and w not in STOP and w not in REJ]
vocab=sorted(set(vocab)|theme)
DIC=f'{HERE}/../dicts/node_modules/dictionary-{L}/index'
bad=set(subprocess.run(['hunspell','-i','utf-8','-d',DIC,'-l'],input='\n'.join(vocab),capture_output=True,text=True).stdout.split())
ok=(set(vocab)-bad)|theme
words=sorted(ok)
ph=dict(zip(words,phonemize(words,language=VOICE,backend='espeak',strip=True,with_stress=True,njobs=4)))
V=set('aeiouyɐɑɒæɔəɘɛɜɞɪʊʌøœɤɯɵʉɨ')
def rhyme(p):
    if '(' in p or not p: return None
    p=p.replace('ˌ','').replace('ː','')
    i=p.rfind('ˈ'); s=p[i+1:] if i>=0 else p
    j=next((k for k,c in enumerate(s) if c in V),None)
    if j is None: return None
    r=s[j:]
    if not any(c not in V and c not in '̃̃ʊ̯ɪ' and c.isalpha() for c in r):   # open ending: also match the consonant before it
        pre=(p[:i+1+j] if i>=0 else p[:j]).replace('ˈ','')
        r=(pre[-1] if pre and pre[-1] not in V else '')+r
    return r
idx={}
for w in words:
    if w in theme and w not in ok: pass
    r=rhyme(ph[w])
    if r and w not in REJ: idx.setdefault(r,set()).add(w)
def same_root(a,b): return a.startswith(b[:max(4,len(b)-2)]) or b.startswith(a[:max(4,len(a)-2)]) or a.endswith(b) or b.endswith(a)
out={}; stats={}; used=set()
for th,txt in T.items():
    fam={}
    for w in sorted(set(txt.split())):
        r=rhyme(ph.get(w,''))
        if not r: continue
        rs=[x for x in idx.get(r,()) if x!=w and ph[x]!=ph[w] and not same_root(w,x) and x not in theme|set()]
        rs+= [x for x in idx.get(r,()) if x in theme and x!=w and ph[x]!=ph[w] and not same_root(w,x)]
        rs=set(rs); rs={x for x in rs if not ((x.endswith('s') and (x[:-1] in rs or x[:-2] in rs)) or (x.endswith('x') and x[:-1] in rs))}
        rs=sorted(rs,key=lambda x:-Z(x,L))[:30]
        if len(rs)>=2: fam[w]=rs; used|=set(rs)
    out[th]=fam; stats[th]=(len(fam),sum(len(v) for v in fam.values()))
print(L,stats,len(used))
json.dump(out,open(f'{HERE}/rhymes-{L}.json','w'),ensure_ascii=False,separators=(',',':'))
open(f'{HERE}/used_{L}.txt','w').write(' '.join(sorted(used)))
