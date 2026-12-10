# British English: US rhymes -> British spellings, re-checked with a British accent (espeak en-gb).
import json, re, subprocess, os
import espeakng_loader
from phonemizer.backend.espeak.wrapper import EspeakWrapper
EspeakWrapper.set_library(espeakng_loader.get_library_path()); EspeakWrapper.set_data_path(espeakng_loader.get_data_path())
from phonemizer import phonemize
HERE=os.path.dirname(os.path.abspath(__file__))
us=json.load(open('/Users/davy/Downloads/wheel-up/rhymes.json'))
words=sorted({w for f in us.values() for k,v in f.items() for w in [k,*v]})
DIC=f'{HERE}/../dicts/node_modules/dictionary-en-gb/index'
def bad(ws): return set(subprocess.run(['hunspell','-d',DIC,'-l'],input='\n'.join(ws),capture_output=True,text=True).stdout.split())
SWAP={'mom':'mum','gray':'grey','tire':'tyre','curb':'kerb','plow':'plough','check':'check','program':'programme','aluminum':'aluminium','mold':'mould','pajamas':'pyjamas'}
def variants(w):
    out=[SWAP.get(w,w)]
    for a,b in (('or','our'),('ors','ours'),('ize','ise'),('ized','ised'),('izes','ises'),('ter','tre'),('ber','bre'),('og','ogue'),('ense','ence'),('eled','elled'),('ling','lling')):
        if w.endswith(a): out.append(w[:-len(a)]+b)
    return out
b0=bad(words); cand={w:variants(w) for w in words}
allv=sorted({x for v in cand.values() for x in v}); bv=bad(allv)
gb={}
for w in words:
    if w in SWAP: gb[w]=SWAP[w]; continue
    if w not in b0: gb[w]=w; continue
    ok=[x for x in cand[w] if x not in bv and x!=w]
    if ok: gb[w]=ok[0]
gw=sorted(set(gb.values()))
ph=dict(zip(gw,phonemize(gw,language='en-gb',backend='espeak',strip=True,with_stress=True,njobs=4)))
V=set('aeiouyɐɑɒæɔəɘɛɜɞɪʊʌøœɤɯɵʉɨ')
def rhyme(p):
    p=p.replace('ˌ','').replace('ː','').replace('ɹ','r')
    i=p.rfind('ˈ'); s=p[i+1:] if i>=0 else p
    j=next((k for k,c in enumerate(s) if c in V),None)
    return s[j:] if j is not None else None
out={}; dropped=[]; changed=sorted({(a,b) for a,b in gb.items() if a!=b})
for th,f in us.items():
    fam={}
    for k,v in f.items():
        if k not in gb: continue
        K=gb[k]; rk=rhyme(ph[K]); keep=[]
        for x in v:
            if x not in gb: continue
            X=gb[x]
            if rhyme(ph[X])==rk: keep.append(X)
            else: dropped.append(f'{K}/{X}')
        if len(keep)>=2: fam[K]=keep
    out[th]=fam
json.dump(out,open(f'{HERE}/rhymes-gb.json','w'),separators=(',',':'))
print('spelling changes:',changed[:80]); print('dropped',len(dropped),dropped[:80])
print({t:sum(len(v) for v in f.values()) for t,f in out.items()})
