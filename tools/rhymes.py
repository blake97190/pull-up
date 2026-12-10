# Rebuild rhymes.json: cd tools && python rhymes.py  (needs: pip install pronouncing wordfreq nltk; nltk wordnet data)
# Rules: perfect rhymes by sound (CMU dictionary, main stressed syllable), real common words only, reject.txt for hand-struck words.
import pronouncing, json, re, sys
from wordfreq import zipf_frequency as Z
from nltk.corpus import wordnet as wn
sys.path.insert(0,'.'); from themes import T
exec(open('bad_words_src.py').read().split('DICT=')[0].split('BAD=')[1].join(['BAD=','']) if False else '')
BAD=set(open('bad_words_src.py').read().split('BAD=set("""')[1].split('"""')[0].split())
NAMES=set(l.strip().lower() for l in open('/usr/share/dict/propernames'))
_W=[l.strip() for l in open('/usr/share/dict/words')]; _low=set(x for x in _W if x.islower()); NAMES|={x.lower() for x in _W if x[:1].isupper() and x.lower() not in _low}
REJ=set(open('reject.txt').read().split()) if __import__('os').path.exists('reject.txt') else set()
SLANG=set('vibe vibes hype drip flex bling selfie twerk viral squad'.split())
# the sound each theme word is meant with in a song
OVR={'bass':'B EY1 S','mic':'M AY1 K','live':'L AY1 V','wind':'W IH1 N D','lead':'L IY1 D','read':'R IY1 D','close':'K L OW1 Z','tear':'T IH1 R','bow':'B AW1','row':'R OW1','wound':'W UW1 N D','wine':'W AY1 N','record':'R EH1 K ER0 D','present':'P R EH1 Z AH0 N T'}
def norm(ph): return re.sub(r'[12]','1',ph)
def rpart(ph):
    p=ph.split(); i=max(j for j,x in enumerate(p) if x.endswith('1')) if any(x.endswith('1') for x in p) else 0
    return re.sub(r'[02]','',' '.join(p[i:])).replace('1','')+'|'+re.sub(r'[012]','',' '.join(p[i+1:]))
def real(w):
    if not (w.isalpha() and w.islower() and 3<=len(w)<=10): return False
    if w in BAD or w in REJ or (w in NAMES and w not in KEEP): return False
    if w in SLANG: return True
    return Z(w,'en')>=3.4 and bool(wn.synsets(w))
KEEP=set(w for t in T.values() for w in t.split())
pronouncing.init_cmu()
idx={}
for w in {w for w,_ in pronouncing.pronunciations}:
    if not real(w): continue
    parts={rpart(p) for p in pronouncing.phones_for_word(w)}
    if len({x.split()[0] for x in parts})!=1: continue   # heteronyms (bass, live, wind...) are too ambiguous as answers
    for x in parts: idx.setdefault(x,set()).add(w)
def same_root(a,b):
    for x,y in ((a,b),(b,a)):
        if y.startswith(x) or y.endswith(x): return True
    return False
out={}; stats={}; allw=set()
for th,txt in T.items():
    fam={}
    for w in sorted({w for w in txt.split() if w.isalpha()}):
        ph=OVR.get(w) or (pronouncing.phones_for_word(w) or [None])[0]
        if not ph: continue
        key_ph=norm(ph); v=rpart(ph).split()[0]
        kps={rpart(p) for p in ([ph] if w in OVR else pronouncing.phones_for_word(w)) if rpart(p).split()[0]==v}
        rs=[x for x in set().union(*(idx.get(k,set()) for k in kps)) if x!=w and not same_root(w,x) and norm(pronouncing.phones_for_word(x)[0])!=key_ph]
        rs=sorted(rs,key=lambda x:-Z(x,'en'))[:40]
        if len(rs)>=2: fam[w]=rs; allw|=set(rs)
    out[th]=fam; stats[th]=(len(fam),sum(len(v) for v in fam.values()))
print(stats, len(allw))
json.dump(out,open('../rhymes.json','w'),separators=(',',':'))
open('words_used.txt','w').write(' '.join(sorted(allw)))
