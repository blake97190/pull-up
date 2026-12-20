import numpy as np, json, re, subprocess
src=open('index.html').read(); bf=src[src.index('const BEAT_FILES={'):src.index('\n};',src.index('const BEAT_FILES={'))]
items=re.findall(r"src:'([^']+)',bpm:([\d.]+),offset:([\d.]+)",bf)
sr=22050; hop=32; fps=sr/hop
def env(path):
    x=np.frombuffer(subprocess.run(['ffmpeg','-v','error','-i',path,'-ac','1','-ar',str(sr),'-f','f32le','-'],capture_output=True).stdout,dtype=np.float32)
    n=512; fr=(len(x)-n)//hop; w=np.hanning(n); idx=np.arange(n)[None,:]+hop*np.arange(fr)[:,None]
    S=np.abs(np.fft.rfft(x[idx]*w,axis=1)); lo=np.log1p(20*S[:,1:12]).sum(1); al=np.log1p(10*S).sum(1)
    o=np.maximum(0,np.diff(lo))*2+np.maximum(0,np.diff(al)); o=np.maximum(o-np.convolve(o,np.ones(64)/64,'same'),0)
    o=np.convolve(o,np.hanning(9)/np.hanning(9).sum(),'same')   # tolerate a few ms
    return o,len(x)/sr
def fit(o,dur,lo,hi,step):
    best=(0,0,0)
    for b in np.arange(lo,hi,step):
        bd=60/b; tt=np.arange(0,dur-0.05,bd)
        for ph in np.arange(0,bd,0.002):
            t=tt+ph; t=t[t<dur-0.05]; s=o[(t*fps).astype(int)].mean()
            if s>best[0]: best=(s,b,ph)
    return best
res={}
for path,bpm,off in items:
    bpm=float(bpm); off=float(off); o,dur=env(path)
    s,b,ph=fit(o,dur,bpm*0.99,bpm*1.01,bpm*0.0004)
    r=round(b); b2=r if abs(b-r)<0.08 else round(b,2)
    s,_,ph=fit(o,dur,b2,b2+1e-9,1)
    res[path]=dict(old_bpm=bpm,old_off=off,bpm=b2,ph=ph,dur=dur)
ref=[p for p in res if not p.split('/')[-1].startswith('px-') and 'to-the-moon' not in p]
bias=np.mean([((res[p]['ph']-res[p]['old_off'])/(60/res[p]['bpm'])+.5)%1-.5 for p in ref])*1.0
print('reference bias (beats):',round(bias,3),{p.split('/')[-1]:round(((res[p]['ph']-res[p]['old_off'])/(60/res[p]['bpm'])+.5)%1-.5,3) for p in ref})
json.dump({'bias':bias,'res':res},open('/private/tmp/claude-501/-Users-davy-Downloads/60748cf3-2ed7-4b79-a859-b2fa229fe56c/scratchpad/emb/grid2.json','w'))
