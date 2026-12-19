import sys,json,importlib,os
import espeakng_loader
from phonemizer.backend.espeak.wrapper import EspeakWrapper
EspeakWrapper.set_library(espeakng_loader.get_library_path()); EspeakWrapper.set_data_path(espeakng_loader.get_data_path())
from phonemizer import phonemize
L=sys.argv[1]; S=sys.argv[2]; HERE=os.getcwd()
VOICE={'fr':'fr-fr','es':'es-419','pt':'pt-br'}[L]
sys.path.insert(0,HERE); T=importlib.import_module('themes_'+L).T
exec(open(f'{S}/emb/keep-{L}.py').read())
d=json.load(open(f'../../rhymes-{L}.json'))
allw=sorted({w for t in d for w in list(d[t])+K[t].split()}|{w for t in T.values() for w in t.split()})
ph=dict(zip(allw,phonemize(allw,language=VOICE,backend='espeak',strip=True,with_stress=True,njobs=4)))
V=set('aeiouyɐɑɒæɔəɘɛɜɞɪʊʌøœɤɯɵʉɨ')
def rhyme(p):
    if '(' in p or not p: return None
    p=p.replace('ˌ','').replace('ː','')
    i=p.rfind('ˈ'); s=p[i+1:] if i>=0 else p
    j=next((k for k,c in enumerate(s) if c in V),None)
    if j is None: return None
    r=s[j:]
    if not any(c not in V and c not in '̃̃ʊ̯ɪ' and c.isalpha() for c in r):
        pre=(p[:i+1+j] if i>=0 else p[:j]).replace('ˈ','')
        r=(pre[-1] if pre and pre[-1] not in V else '')+r
    return r
def same_root(a,b): return a.startswith(b[:max(4,len(b)-2)]) or b.startswith(a[:max(4,len(a)-2)]) or a.endswith(b) or b.endswith(a)
out={}; row=[]
for t,fam in d.items():
    keys=set(fam)|set(T[t].split()); pool=keys|set(K[t].split())
    idx={}
    for w in pool:
        r=rhyme(ph.get(w,''))
        if r: idx.setdefault(r,set()).add(w)
    new={}
    for k in keys:
        r=rhyme(ph.get(k,''))
        old=[w for w in fam.get(k,[]) if w in pool and w!=k]
        add=[w for w in idx.get(r,()) if w!=k and ph[w]!=ph[k] and not same_root(w,k)] if r else []
        v=sorted(set(old)|set(add))
        if v: new[k]=v
    out[t]=new; row.append(f'{t[:5]}:{len(new)}k/{sum(map(len,new.values()))}p')
print(L,' '.join(row))
json.dump(out,open(f'{S}/emb/new-{L}.json','w'),ensure_ascii=False)
