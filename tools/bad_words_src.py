import pronouncing, json, re, sys
from wordfreq import zipf_frequency as Z
sys.path.insert(0,sys.argv[1]); from themes import T
BAD=set("""deceased funeral grave postwar kinase sex sexy porn nude naked rape kill killed killer murder suicide drug drugs cocaine crack heroin meth nazi hitler slave slaves whore slut bitch bitches hoe hoes fuck shit damn dick cock pussy ass arse cunt nigga nigger fag faggot retard gay lesbian jew jews muslim christian islam terror terrorist bomb bombs isis cancer aids hiv dead die died dying death corpse abuse molest negro coon spic chink kike tranny dyke penis vagina boob boobs tit tits anal orgasm horny bastard prick wank piss crap hell god jesus allah""".split())
DICT=set(l.strip() for l in open('/usr/share/dict/words') if l.strip().islower())
STOP=set('the a an and or but for nor so yet to of in on at by as is am are was were be been being it its he she they them we us you your yours our ours his her hers their theirs my mine me i this that these those there here who whom whose which what when where why how not no yes ok de re la le du el los da di von van mr mrs ms st etc vs via per than then thus also just very too into onto upon unto off out over under again once more most such only own same few each both any all some can will would could should shall may might must do does did done has have had having get got gets'.split())
NAMES=set(l.strip().lower() for l in open('/usr/share/dict/propernames'))|set(l.strip().lower() for l in open('/usr/share/dict/words') if l[:1].isupper())
KEEP=set(w for t in T.values() for w in t.split())|set('rose grace faith hope joy bill mark will may june jack sunny summer dawn crystal ruby pearl amber honey'.split())
def indict(w):
    if w in NAMES and w not in KEEP: return False
    if w in DICT: return True
    for suf,rep in (('ies','y'),('es',''),('s',''),('ed',''),('ed','e'),('ing',''),('ing','e'),('er',''),('ers','')):
        if w.endswith(suf) and (w[:-len(suf)]+rep) in DICT: return True
    return False
def ok(w): return w.isalpha() and w.islower() and 2<=len(w)<=10 and w not in BAD and Z(w,'en')>=3.25 and w not in STOP and len(w)>=3 and indict(w)
pron={}
def rp(w):
    p=pronouncing.phones_for_word(w)
    return {pronouncing.rhyming_part(x) for x in p} if p else set()
# common rhyme candidates index
pronouncing.init_cmu()
idx={}
for w,ph in pronouncing.pronunciations:
    if not ok(w): continue
    idx.setdefault(pronouncing.rhyming_part(ph),set()).add(w)
out={}; stats={}
for th,txt in T.items():
    words=sorted({w for w in txt.split() if w.isalpha()})
    fam={}
    for w in words:
        rs=set()
        for r in rp(w): rs|=idx.get(r,set())
        PW=set(pronouncing.phones_for_word(w)); rs={x for x in rs if x!=w and not (PW&set(pronouncing.phones_for_word(x))) and not (x.startswith(w) or w.startswith(x)) and not x.endswith(w)}
        rs=sorted(rs,key=lambda x:-Z(x,'en'))[:70]
        if len(rs)>=2: fam[w]=rs
    out[th]=fam; stats[th]=(len(fam),sum(len(v) for v in fam.values()))
print(stats)
json.dump(out,open(sys.argv[1]+'/rhymes.json','w'),separators=(',',':'))
