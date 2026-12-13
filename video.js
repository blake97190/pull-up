/* Pull Up! video takes: a 9:16 clip drawn live (camera or MC, rhyme captions, score card), mixed with voice + beat.
   Loaded after index.html's main script, and shares its globals (S, seq, ctx, MIC, T…). Everything is drawn in 1080x1920. */
const VID=(()=>{
  const ok=!!(HTMLCanvasElement.prototype.captureStream&&window.MediaRecorder);
  const cv=document.createElement('canvas'), small=matchMedia('(pointer:coarse)').matches, K=small?720/1080:1;
  cv.width=1080*K; cv.height=1920*K; cv.id='vc'; const g=cv.getContext('2d',{alpha:false});
  const INK='#17100b', CREAM='#fff4e0', PAL=['#ffc93c','#ff4f7b','#20c77a','#3ec5ff'], F="'Fredoka','Arial Rounded MT Bold',sans-serif";
  const TYPES=['video/mp4;codecs=avc1.640028,mp4a.40.2','video/mp4;codecs=avc1.42E01F,mp4a.40.2','video/webm;codecs=vp9,opus','video/webm;codecs=vp8,opus','video/webm','video/mp4'];
  let cam=null, vid=null, on=false, tok=0, raf=0, last=0, marks={}, pulls=0, streak=0, best=0, outro=0, camErr=false, poster='';
  const masImg=new Image();
  { const svg=mascot().replace('<svg ','<svg xmlns="http://www.w3.org/2000/svg" width="880" height="880" ').replace(/<g class="m-idle">[\s\S]*?<\/g>/,'').replace(/<g class="m-sad">[\s\S]*?<\/g>/,'').replace(/<svg([^>]*)viewBox="0 0 220 220"/,'<svg$1viewBox="0 0 220 220" fill-rule="nonzero"');
    masImg.src='data:image/svg+xml,'+encodeURIComponent(svg); }
  if(document.fonts) document.fonts.load(`700 80px ${F}`);

  const clamp=(v,a=0,b=1)=>Math.min(b,Math.max(a,v)), out=t=>1-Math.pow(1-clamp(t),3);
  const pop=t=>t<0?0:t>=1?1:1+Math.sin(t*Math.PI)*.2*(1-t)+(t<.25?-(1-t/.25)*.35:0);
  const font=(s,f)=>{ g.font=`700 ${s}px ${f||F}`; };
  function fit(t,max,size){ font(size); const w=g.measureText(t).width; if(w>max){ size*=max/w; font(size); } return size; }
  function rr(x,y,w,h,r){ g.beginPath(); g.moveTo(x+r,y); g.arcTo(x+w,y,x+w,y+h,r); g.arcTo(x+w,y+h,x,y+h,r); g.arcTo(x,y+h,x,y,r); g.arcTo(x,y,x+w,y,r); g.closePath(); }
  function txt(t,x,y,size,col,{max=860,line=.17,align='center'}={}){ size=fit(t,max,size); g.textAlign=align; g.textBaseline='middle'; g.lineJoin='round'; if(line){ g.lineWidth=size*line; g.strokeStyle=INK; g.strokeText(t,x,y+size*.04); } g.fillStyle=col; g.fillText(t,x,y); return size; }
  function logo(x,y,size){ font(size); g.textBaseline='middle'; g.textAlign='left'; g.lineJoin='round'; const s='Pull Up!', w=g.measureText(s).width; let px=x-w/2, k=0; const at=[...s].map(c=>{ const o=[c,px,c===' '?null:PAL[k++%4]]; px+=g.measureText(c).width; return o; });
    g.lineWidth=size*.22; g.strokeStyle=INK; at.forEach(a=>a[2]&&g.strokeText(a[0],a[1],y+size*.05)); at.forEach(a=>{ if(a[2]){ g.fillStyle=a[2]; g.fillText(a[0],a[1],y); } }); }

  /* ---- where are we in the round ---- */
  const live=()=>S&&!$('game').hidden&&seq&&S.boards;
  const posNow=()=>(ctx.currentTime-lat()-seq.start)/S.beatDur;
  const key=bar=>S.round+':'+bar;
  function track(pos){   // a rhyme counts as landed when the voice is there on its beat
    if(S.pulls!==pulls){ pulls=S.pulls; for(const k in marks){ const [r,b]=k.split(':').map(Number); if(r===S.round&&sideOf(b)===S.turn) delete marks[k]; } streak=0; }
    if(S.voting||S.over||S.pulling) return;
    for(let bar=Math.max(0,Math.floor(pos/4)-1);bar<=Math.floor(pos/4)+1&&bar<S.totalBars;bar++){
      const i=localOf(bar)-S.countIn, cell=i>=0&&S.grids[sideOf(bar)].rows[i]; if(!cell||!cell[3]||bar*4<S.minB) continue;
      const d=pos-(bar*4+3), k=key(bar); if(d<-.35||d>3) continue;
      const m=marks[k]||(marks[k]={side:sideOf(bar),hit:0,land:0,miss:false});
      if(d>=0&&!m.hit) m.hit=performance.now();
      if(!m.land&&!m.miss&&d<.95&&MIC&&MIC.v>Math.max(.006,MIC.env*.3,MIC.floor*2.5)){ m.land=performance.now()+(d<0?-d*S.beatDur*1000:0); streak++; best=Math.max(best,streak); }
      if(d>=.95&&!m.land&&!m.miss){ m.miss=true; streak=0; }
    } }
  const score=side=>{ const a=Object.values(marks).filter(m=>side==null||m.side===side); return [a.filter(m=>m.land).length,a.length]; };

  /* ---- picture ---- */
  function backdrop(now,beat,col){
    if(vid&&vid.readyState>=2&&vid.videoWidth){ const s=Math.max(1080/vid.videoWidth,1920/vid.videoHeight)*(1+.012*(1-beat)), w=vid.videoWidth*s, h=vid.videoHeight*s;
      g.save(); g.translate(1080,0); g.scale(-1,1); g.drawImage(vid,(1080-w)/2,(1920-h)/2,w,h); g.restore();
    }else{ g.fillStyle='#261a11'; g.fillRect(0,0,1080,1920); g.save(); g.translate(540,760); g.rotate(now/9000); g.fillStyle=col; g.globalAlpha=.16; for(let i=0;i<12;i++){ g.beginPath(); g.moveTo(0,0); g.arc(0,0,1600,i*Math.PI/6,i*Math.PI/6+Math.PI/12); g.closePath(); g.fill(); } g.restore();
      if(masImg.complete&&masImg.naturalWidth){ const b=(1-beat)*.05, w=880*(1+b), h=880*(1-b*.6); g.drawImage(masImg,540-w/2,1100-h,w,h); } }
    let a=g.createLinearGradient(0,0,0,420); a.addColorStop(0,'rgba(23,16,11,.78)'); a.addColorStop(1,'rgba(23,16,11,0)'); g.fillStyle=a; g.fillRect(0,0,1080,420);
    a=g.createLinearGradient(0,880,0,1920); a.addColorStop(0,'rgba(23,16,11,0)'); a.addColorStop(.45,'rgba(23,16,11,.62)'); a.addColorStop(1,'rgba(23,16,11,.95)'); g.fillStyle=a; g.fillRect(0,880,1080,1040); }
  function bars(now,beat){ const n=30, w=1080/n, v=MIC?Math.min(1,Math.sqrt(MIC.v)*2.2):.2; for(let i=0;i<n;i++){ const h=24+150*(.25*(1-beat)+.75*v)*(.35+.65*Math.abs(Math.sin(i*1.7+now/170)*Math.cos(i*.6-now/310))); g.fillStyle=PAL[i%4]; rr(i*w+5,1920-h,w-10,h+20,9); g.fill(); } }
  function head(r){ logo(540,178,104); txt('pulluprhymes.com',540,262,36,CREAM,{line:.2}); 
    const t='♪ '+r.name+(r.file&&r.file.by?' · '+r.file.by:''); txt(t,540,1552,36,CREAM,{line:.2,max:760}); }
  function badge(x,y,s){ g.beginPath(); g.arc(x,y,s,0,7); g.fillStyle='#20c77a'; g.fill(); g.lineWidth=s*.22; g.strokeStyle=INK; g.stroke(); g.beginPath(); g.moveTo(x-s*.42,y+s*.02); g.lineTo(x-s*.1,y+s*.36); g.lineTo(x+s*.46,y-s*.34); g.lineWidth=s*.26; g.lineCap='round'; g.strokeStyle='#fff'; g.stroke(); }
  function word(cell,m,y,now,cur){ if(!cell) return; const hit=m&&m.hit, t=hit?(now-m.hit)/320:-1, label=cell.q?(m&&m.land?'🔥':hit?'…':'? ? ?'):cell.w.toUpperCase();
    if(!hit){ g.save(); g.globalAlpha=cur?1:.62; txt(label,540,y,cur?128:96,cell.q?cell.c:CREAM,{max:800}); g.restore(); return; }
    const s=pop(t), size=fit(label,760,150), w=g.measureText(label).width+90, h=size*1.32; g.save(); g.translate(540,y); g.scale(s,s); g.rotate(m.land?Math.sin(clamp(t)*9)*.03*(1-clamp(t)):0);
    g.globalAlpha=m.miss?.5:1; rr(-w/2,-h/2+12,w,h,38); g.fillStyle=INK; g.fill(); rr(-w/2,-h/2,w,h,38); g.fillStyle=cell.c; g.fill(); g.lineWidth=9; g.strokeStyle=INK; g.stroke();
    font(size); g.textAlign='center'; g.textBaseline='middle'; g.fillStyle=INK; g.fillText(label,0,size*.05); g.globalAlpha=1;
    if(m.land&&now>m.land){ const q=pop((now-m.land)/280); badge(w/2-8,-h/2+6,44*q); } g.restore();
    if(m.land&&now>m.land){ const p=(now-m.land)/750; if(p<1) for(let i=0;i<22;i++){ const an=i/22*Math.PI*2+i, d=w*.42+out(p)*(170+(i*53%130)); g.save(); g.globalAlpha=1-p; g.translate(540+Math.cos(an)*d,y+Math.sin(an)*d*.62+p*p*120); g.rotate(an+p*6); g.fillStyle=i%5?PAL[i%4]:cell.c; g.fillRect(-11,-17,22,34); g.restore(); } } }
  function play(now){ const pos=posNow(), p=Math.max(S.minB,pos), bar=Math.floor(p/4), side=sideOf(Math.min(bar,S.totalBars-1)), i=localOf(bar)-S.countIn, beat=clamp(p-Math.floor(p)), rows=S.grids[side].rows;
    const base=i<0?0:i-i%2, A=rows[base]&&rows[base][3], B=rows[base+1]&&rows[base+1][3], col=A?A.c:PAL[0];
    backdrop(now,beat,col); track(pos); head(S.r);
    if(S.battle) txt(S.battle.names[side],540,372,92,side?'#ff4f7b':'#ffc93c',{max:820});
    if(S.pulling){ g.fillStyle='rgba(23,16,11,.45)'; g.fillRect(0,0,1080,1920); g.save(); g.translate(540,960); g.save(); g.rotate(-now/160); g.strokeStyle='#ffc93c'; g.lineWidth=26; g.lineCap='round'; for(let k=0;k<3;k++){ g.beginPath(); g.arc(0,0,430,k*2.1,k*2.1+1.3); g.stroke(); } g.restore(); g.rotate(Math.sin(now/90)*.06-.07); txt('PULL',0,-110,270,'#ffc93c',{line:.2}); txt('UP!',0,130,270,'#ff4f7b',{line:.2}); g.restore(); bars(now,beat); return; }
    if(i<0){ const left=4-Math.floor(p-(side*S.L+S.countIn-1)*4); txt(T('{n} bars. Land every rhyme.',{n:S.bars}),540,1130,74,CREAM,{max:860});
      if(left<=4&&left>0){ const s=pop(beat*1.6); g.save(); g.translate(540,1340); g.scale(s,s); txt(String(left),0,0,300,PAL[left%4]); g.restore(); } else if(A) word(A,null,1340,now,false); }
    else{ const ma=marks[key(side*S.L+S.countIn+base)], mb=marks[key(side*S.L+S.countIn+base+1)]; word(A,ma,1112,now,i%2===0); word(B,mb,1340,now,i%2===1);
      const f=[ma,mb].reduce((v,m)=>m&&m.land&&now>m.land?Math.max(v,1-(now-m.land)/500):v,0); if(f>0){ g.save(); g.globalAlpha=f; g.lineWidth=30; g.strokeStyle=col; g.strokeRect(15,15,1050,1890); g.restore(); }
      for(let k=0;k<4;k++){ const at=k===Math.floor(p)%4; g.beginPath(); g.arc(540+(k-1.5)*74,1476,at?21+(1-beat)*8:12,0,7); g.fillStyle=at?col:'rgba(255,244,224,.4)'; g.fill(); }
      if(streak>=3){ g.save(); g.translate(190,930); g.rotate(-.12); const s=1+(1-beat)*.08; g.scale(s,s); txt('🔥 x'+streak,0,0,92,'#ffc93c',{max:300}); g.restore(); } }
    bars(now,beat); }
  function finale(now){ const t=(now-outro)/1000, bt=S.battle, [l,n]=score(bt&&S.result!=='draw'?S.result:null); backdrop(now,(now/500)%1,PAL[0]); g.fillStyle=`rgba(23,16,11,${.72*out(t*3)})`; g.fillRect(0,0,1080,1920); logo(540,330,170);
    g.save(); g.translate(540,820); const s=pop(t/.45); g.scale(s,s);
    if(bt){ txt(S.result==='draw'?T('It’s a draw!'):T('{name} wins!',{name:bt.names[S.result]}),0,-60,190,'#ffc93c',{max:900}); txt(`${bt.names[0]} ${S.score[0]} – ${S.score[1]} ${bt.names[1]}`,0,120,84,CREAM,{max:860}); }
    else{ const c=Math.round(l*out(t/1.1)); txt(`${c}/${n}`,0,-40,330,'#ffc93c'); txt(T('rhymes landed'),0,190,92,CREAM); } g.restore();
    if(t>.7){ const q=pop((t-.7)/.4); g.save(); g.translate(540,1260); g.scale(q,q); txt(T('Your turn!'),0,-20,120,'#ff4f7b'); font(64); const w=g.measureText('pulluprhymes.com').width+90; rr(-w/2,90,w,116,58); g.fillStyle='#ffc93c'; g.fill(); g.lineWidth=9; g.strokeStyle=INK; g.stroke(); g.fillStyle=INK; g.textAlign='center'; g.textBaseline='middle'; g.fillText('pulluprhymes.com',0,150); g.restore(); }
    txt('♪ '+S.r.name+(S.r.file&&S.r.file.by?' · '+S.r.file.by:''),540,1552,36,CREAM,{line:.2,max:760}); bars(now,(now/500)%1); }
  function idle(now){ const b=(now/600)%1, c={w:T('your words'),c:PAL[1]}; backdrop(now,b,PAL[0]); logo(540,200,130); const ph=now%2600; word(c,ph>900?{hit:now-(ph-900),land:now-(ph-900)}:null,1270,now,true); bars(now,b); }
  function draw(now){ g.setTransform(K,0,0,K,0,0); g.globalAlpha=1; try{ if(outro) finale(now); else if(live()&&REC) play(now); else idle(now); }catch(e){ console.warn('video frame',e); } }
  function loop(now){ if(!on) return; raf=requestAnimationFrame(loop); if(now-last<31) return; last=now; draw(performance.now()); }

  const self={ ok, cv, draw, score, get marks(){return marks}, get best(){return best}, get poster(){return poster}, get hasCam(){return !!cam}, get camErr(){return camErr},
    async open(){ if(on){ self.place(); return; } on=true; outro=0; const t=++tok; self.place(); last=0; raf=requestAnimationFrame(loop); if(SEL.cam!==false) await self.camera(true); if(t!==tok) return; },
    async camera(want){ if(!want){ if(cam) cam.getTracks().forEach(x=>x.stop()); cam=null; vid=null; camErr=false; return; } if(cam) return; const t=tok; camErr=false;
      try{ const s=await navigator.mediaDevices.getUserMedia({video:{facingMode:'user',width:{ideal:small?1280:1920},height:{ideal:small?720:1080},frameRate:{ideal:30}}}); if(t!==tok||!on||SEL.cam===false){ s.getTracks().forEach(x=>x.stop()); return; }
        cam=s; vid=document.createElement('video'); vid.muted=true; vid.playsInline=true; vid.srcObject=s; await vid.play().catch(()=>{}); }catch(e){ camErr=true; } },
    close(){ if(!on) return; on=false; tok++; cancelAnimationFrame(raf); self.camera(false); cv.remove(); },
    place(){ const el=$('game').hidden?$('vidPrev'):$('vidGame'); if(cv.parentNode!==el) el.append(cv); },
    start(){ marks={}; streak=0; best=0; pulls=0; outro=0; },
    recorder(audio){ const st=new MediaStream([...cv.captureStream(30).getVideoTracks(),...audio.getAudioTracks()]), mimeType=TYPES.find(t=>MediaRecorder.isTypeSupported(t)); draw(performance.now());
      return new MediaRecorder(st,{mimeType,videoBitsPerSecond:small?4500000:8000000,audioBitsPerSecond:192000}); },
    async end(){ outro=performance.now(); await new Promise(r=>setTimeout(r,2600)); poster=cv.toDataURL('image/jpeg',.8); await new Promise(r=>setTimeout(r,400)); } };
  return self;
})();

/* results: preview, share sheet (TikTok, Instagram, WhatsApp… on phones), download, caption */
function videoCard(tk,blob,url,r){
  const mp4=blob.type.includes('mp4'), name=`pull-up-${r.id}.${mp4?'mp4':'webm'}`, file=new File([blob],name,{type:mp4?'video/mp4':'video/webm'});
  const [l,n]=VID.score(), cap=`${S.battle?T('Rap battle on Pull Up!'):T('I landed {l}/{n} rhymes on Pull Up!',{l,n})} ${T('Your turn:')} pulluprhymes.com 🎤 #pullup #rap #freestyle #rhymechallenge`;
  const can=(()=>{try{return !!(navigator.canShare&&navigator.canShare({files:[file]}))}catch(e){return false}})();
  tk.classList.add('vt'); tk.innerHTML=`<video controls playsinline loop poster="${VID.poster}" src="${url}"></video><div><b>${T('Your video is ready')}</b><p>${T('It stays on your device until you share it.')}</p>
    <div class="vbtns">${can?`<button class="cta sm pink" type="button" data-v="share">${T('Share video')}</button>`:''}<a class="cta sm${can?' ghost':''}" href="${url}" download="${name}">${T('Download video')}</a><button class="cta sm ghost" type="button" data-v="copy">${T('Copy caption')}</button></div>
    <p class="vcap">${esc(cap)}</p>${mp4?'':`<p>${T('Saved as WebM. If an app refuses it, record in Safari or an up-to-date Chrome to get an MP4.')}</p>`}${blob.silent?`<p class="tkw">${T('We didn’t hear your mic in this take. Go to Change setup, switch on REC and pick another mic.')}</p>`:''}</div>`;
  tk.onclick=async e=>{ const b=e.target.closest('[data-v]'); if(!b) return;
    if(b.dataset.v==='share'){ try{ await navigator.share({files:[file],text:cap}); }catch(x){ if(x.name!=='AbortError') tk.querySelector('a[download]').click(); } }
    else { try{ await navigator.clipboard.writeText(cap); b.textContent=T('Copied!'); }catch(x){ getSelection().selectAllChildren(tk.querySelector('.vcap')); } setTimeout(()=>{ b.textContent=T('Copy caption'); },1800); } };
}
if(!VID.ok) $('suVid').hidden=true;
