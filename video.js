/* Pull Up! video takes: a 9:16 clip drawn live (camera or MC, rhyme captions), mixed with voice + beat.
   Loaded after index.html's main script, and shares its globals (S, seq, ctx, MIC, T…). Everything is drawn in 1080x1920. */
const VID=(()=>{
  const ok=!!(HTMLCanvasElement.prototype.captureStream&&window.MediaRecorder);
  const cv=document.createElement('canvas'), small=matchMedia('(pointer:coarse)').matches, K=small?720/1080:1;
  cv.width=1080*K; cv.height=1920*K; cv.id='vc'; const g=cv.getContext('2d',{alpha:false});
  const SPOT=1470, NEXT=1606, DOTS=1340, shot=document.createElement('canvas'); shot.width=360; shot.height=640; let snapped=null;   // shot: cover picture, taken on a landed rhyme
  const INK='#17100b', CREAM='#fff4e0', PAL=['#ffc93c','#ff4f7b','#20c77a','#3ec5ff'], F="'Fredoka','Arial Rounded MT Bold',sans-serif";
  const TYPES=['video/mp4;codecs=avc1.640028,mp4a.40.2','video/mp4;codecs=avc1.42E01F,mp4a.40.2','video/webm;codecs=vp9,opus','video/webm;codecs=vp8,opus','video/webm','video/mp4'];
  let cam=null, vid=null, on=false, taking=false,   // taking: from the first recorded frame to the last
     tok=0, raf=0, last=0, marks={}, pulls=0, streak=0, best=0, camErr=false, poster='';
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

  /* ---- ears: the browser's speech recognition hears which words were said ---- */
  const LOC={us:'en-US',gb:'en-GB',fr:'fr-FR',es:'es-ES',pt:'pt-BR'};
  let ear=null, heard=[], earOn=false, earWords=0;   // heard: {w,t}; earWords: words heard this take (0 = recognition isn't working here)
  const norm=w=>w.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]/g,'').replace(/(?<=..)(es|s|x)$/,'');
  function lev(a,b){ const d=[...Array(b.length+1).keys()]; for(let i=1;i<=a.length;i++){ let p=d[0]; d[0]=i; for(let j=1;j<=b.length;j++){ const t=d[j]; d[j]=Math.min(d[j]+1,d[j-1]+1,p+(a[i-1]===b[j-1]?0:1)); p=t; } } return d[b.length]; }
  const same=(h,w)=>{ h=norm(h); w=norm(w); return !!h&&!!w&&(h===w||(w.length>=4&&lev(h,w)<=(w.length>=7?2:1))); };
  const rhymes=(h,w)=>{ h=norm(h); w=norm(w); return h.length>1&&w.length>1&&h!==w&&h.slice(-2)===w.slice(-2); };
  function earStart(track){ earStop(); heard=[]; earWords=0; const SR=window.SpeechRecognition||window.webkitSpeechRecognition; if(!SR) return; earOn=true;
    const go=()=>{ if(!earOn) return; const e=new SR(); ear=e; e.lang=LOC[LANG]||'en-US'; e.continuous=true; e.interimResults=true; e.maxAlternatives=3; const seen=[];
      e.onresult=ev=>{ const t=performance.now(); for(let i=ev.resultIndex;i<ev.results.length;i++){ const res=ev.results[i], ws=[...new Set([...res].flatMap(a=>a.transcript.split(/\s+/)).filter(Boolean))];
          ws.forEach(w=>{ if(!(seen[i]||(seen[i]=new Set)).has(w)){ seen[i].add(w); heard.push({w,t}); earWords++; } }); } if(heard.length>400) heard.splice(0,200); };
      e.onerror=ev=>{ if(/not-allowed|service-not-allowed|language-not-supported/.test(ev.error)) earOn=false; };
      e.onend=()=>{ if(earOn&&ear===e) setTimeout(go,60); };
      try{ e.start(track); }catch(x){ try{ e.start(); }catch(y){ earOn=false; } } };
    go(); }
  function earStop(){ earOn=false; if(ear){ const e=ear; ear=null; try{ e.abort(); }catch(x){} } }

  /* ---- where are we in the round ---- */
  const live=()=>S&&!$('game').hidden&&seq&&S.boards;
  const posNow=()=>(ctx.currentTime-lat()-seq.start)/S.beatDur;
  const key=bar=>S.round+':'+bar;
  function track(pos){   // ✓ when the word was heard around its beat, ✗ when it wasn't (voice on the beat, when speech recognition isn't available)
    if(S.pulls!==pulls){ pulls=S.pulls; for(const k in marks){ const [r,b]=k.split(':').map(Number); if(r===S.round&&sideOf(b)===S.turn) delete marks[k]; } streak=0; }
    if(S.pulling) return;
    const now=performance.now(), bd=S.beatDur*1000, WAIT=2400;   // WAIT: how long recognition gets to report a word
    for(let bar=Math.max(0,Math.floor(pos/4)-2);bar<=Math.floor(pos/4)+1&&bar<S.totalBars;bar++){
      const i=localOf(bar)-S.countIn, row=i>=0&&S.grids[sideOf(bar)].rows[i]; if(!row||!row[3]||bar*4<S.minB) continue;
      const cell=row[3], d=pos-(bar*4+3), k=key(bar); if(d<-.35||d>8) continue;
      const m=marks[k]||(marks[k]={side:sideOf(bar),hit:0,land:0,miss:0,voice:false});
      if(d>=0&&!m.hit) m.hit=now-d*bd;
      if(m.land||m.miss) continue;
      if(d>-.35&&d<.95&&MIC&&MIC.v>Math.max(.006,MIC.env*.3,MIC.floor*2.5)) m.voice=true;
      if(!m.hit) continue;
      const pair=cell.end?S.grids[sideOf(bar)].rows[i-1]:S.grids[sideOf(bar)].rows[i+1], other=pair&&pair[3]&&pair[3].w;
      const got=heard.some(h=>h.t>m.hit-Math.max(450,bd)&&h.t<m.hit+WAIT&&(cell.q?other&&rhymes(h.w,other):same(h.w,cell.w)));
      const sure=earWords>0;   // until recognition has heard something, judge by the voice on the beat
      if(got){ m.land=Math.max(now,m.hit); streak++; best=Math.max(best,streak); }
      else if(sure?now-m.hit>WAIT:d>=.95){ if(!sure&&m.voice){ m.land=now; streak++; best=Math.max(best,streak); } else { m.miss=now; streak=0; } }
    } }
  const pending=()=>Object.values(marks).some(m=>m.hit&&!m.land&&!m.miss);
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
    const t='♪ '+r.name+(r.file&&r.file.by?' · '+r.file.by:''); txt(t,540,318,34,CREAM,{line:.2,max:760}); }
  function cross(x,y,s){ g.beginPath(); g.arc(x,y,s,0,7); g.fillStyle='#e0263f'; g.fill(); g.lineWidth=s*.22; g.strokeStyle=INK; g.stroke(); g.beginPath(); g.moveTo(x-s*.36,y-s*.36); g.lineTo(x+s*.36,y+s*.36); g.moveTo(x+s*.36,y-s*.36); g.lineTo(x-s*.36,y+s*.36); g.lineWidth=s*.26; g.lineCap='round'; g.strokeStyle='#fff'; g.stroke(); }
  function badge(x,y,s){ g.beginPath(); g.arc(x,y,s,0,7); g.fillStyle='#20c77a'; g.fill(); g.lineWidth=s*.22; g.strokeStyle=INK; g.stroke(); g.beginPath(); g.moveTo(x-s*.42,y+s*.02); g.lineTo(x-s*.1,y+s*.36); g.lineTo(x+s*.46,y-s*.34); g.lineWidth=s*.26; g.lineCap='round'; g.strokeStyle='#fff'; g.stroke(); }
  function word(cell,m,y,now,cur){ if(!cell) return; const hit=m&&m.hit, t=hit?(now-m.hit)/320:-1, label=cell.q?(m&&m.land?'🔥':m&&m.miss?'✗':hit?'…':'? ? ?'):cell.w.toUpperCase();
    if(!hit){ g.save(); g.globalAlpha=cur?1:.62; txt(label,540,y,cur?128:96,cell.q?cell.c:CREAM,{max:800}); g.restore(); return; }
    const s=pop(t), size=fit(label,760,150), w=g.measureText(label).width+90, h=size*1.32; g.save(); g.translate(540,y); g.scale(s,s); g.rotate(m.land?Math.sin(clamp(t)*9)*.03*(1-clamp(t)):0); if(m.miss&&now>m.miss){ const q=clamp((now-m.miss)/350); g.translate(Math.sin(q*Math.PI*6)*16*(1-q),0); }
    rr(-w/2,-h/2+12,w,h,38); g.fillStyle=INK; g.fill(); rr(-w/2,-h/2,w,h,38); g.fillStyle=m.miss?'#8a8079':cell.c; g.fill(); g.lineWidth=9; g.strokeStyle=INK; g.stroke();
    font(size); g.textAlign='center'; g.textBaseline='middle'; g.fillStyle=INK; g.fillText(label,0,size*.05); g.globalAlpha=1;
    if(m.land&&now>m.land){ const q=pop((now-m.land)/280); badge(w/2-8,-h/2+6,44*q); } if(m.miss&&now>m.miss) cross(w/2-8,-h/2+6,44*pop((now-m.miss)/280)); g.restore();
    if(m.land&&now>m.land){ const p=(now-m.land)/750; if(p<1) for(let i=0;i<22;i++){ const an=i/22*Math.PI*2+i, d=w*.42+out(p)*(170+(i*53%130)); g.save(); g.globalAlpha=1-p; g.translate(540+Math.cos(an)*d,y+Math.sin(an)*d*.62+p*p*120); g.rotate(an+p*6); g.fillStyle=i%5?PAL[i%4]:cell.c; g.fillRect(-11,-17,22,34); g.restore(); } } }
  function play(now){ const pos=posNow(), p=Math.max(S.minB,pos), bar=Math.floor(p/4), side=sideOf(Math.min(bar,S.totalBars-1)), i=localOf(bar)-S.countIn, beat=clamp(p-Math.floor(p)), rows=S.grids[side].rows;
    const near=rows[clamp(i,0,S.bars-1)], col=near&&near[3]?near[3].c:PAL[0];
    backdrop(now,beat,col); track(pos); head(S.r);
    if(S.battle) txt(S.battle.names[side],540,410,88,side?'#ff4f7b':'#ffc93c',{max:820});
    if(S.pulling){ g.fillStyle='rgba(23,16,11,.45)'; g.fillRect(0,0,1080,1920); g.save(); g.translate(540,960); g.save(); g.rotate(-now/160); g.strokeStyle='#ffc93c'; g.lineWidth=26; g.lineCap='round'; for(let k=0;k<3;k++){ g.beginPath(); g.arc(0,0,430,k*2.1,k*2.1+1.3); g.stroke(); } g.restore(); g.rotate(Math.sin(now/90)*.06-.07); txt('PULL',0,-110,270,'#ffc93c',{line:.2}); txt('UP!',0,130,270,'#ff4f7b',{line:.2}); g.restore(); bars(now,beat); return; }
    if(i<0){ const left=4-Math.floor(p-(side*S.L+S.countIn-1)*4);
      if(left<=4&&left>0){ const s=pop(beat*1.6); g.save(); g.translate(540,SPOT); g.scale(s,s); txt(String(left),0,0,280,PAL[left%4]); g.restore(); } else txt(T('{n} bars. Land every rhyme.',{n:S.bars}),540,SPOT,74,CREAM,{max:860}); }
    else{ const into=p-bar*4, pm=i>0&&marks[key(side*S.L+S.countIn+i-1)], pmv=pm&&(pm.land||pm.miss);
      const hold=i>0&&(into<.8||(into<2&&(!pmv||now-pmv<500)));   // keep the last word up until its ✓ / ✗ shows, but never later than 1 beat before the next rhyme
      const n=Math.min(S.bars-1,hold?i-1:i), cell=rows[n]&&rows[n][3], m=marks[key(side*S.L+S.countIn+n)];   // one word at a time, in the same low spot
      word(cell,m,SPOT,now,true);
      const nx=rows[n+1]&&rows[n+1][3]; if(nx){ font(44); const a=T('Next')+'  ', b=nx.q?'? ? ?':nx.w.toUpperCase(); g.font=`700 44px ${F}`; const wa=g.measureText(a).width; font(60); const wb=Math.min(g.measureText(b).width,700), x=540-(wa+wb)/2;
        g.save(); g.globalAlpha=.85; txt(a,x,NEXT,44,'rgba(255,244,224,.75)',{align:'left',line:.2}); txt(b,x+wa,NEXT,60,nx.q?nx.c:CREAM,{align:'left',max:700,line:.2}); g.restore(); }
      const pv=marks[key(side*S.L+S.countIn+n-1)], pc=rows[n-1]&&rows[n-1][3], vt=pv&&(pv.land||pv.miss);   // a verdict that came in after its word left the spot
      if(pc&&vt&&now-vt<1300&&vt>pv.hit+S.beatDur*1000*1.7){ const q=clamp((now-vt)/1300), s=pop((now-vt)/260); g.save(); g.globalAlpha=1-q*q; g.translate(540,DOTS-q*40); g.scale(s*.8,s*.8);
        const lb=pc.q?'':pc.w.toUpperCase(); font(64); const w=g.measureText(lb).width+130; rr(-w/2,-46,w,92,46); g.fillStyle=INK; g.fill(); (pv.land?badge:cross)(-w/2+50,0,30); g.fillStyle=CREAM; g.textAlign='left'; g.textBaseline='middle'; g.fillText(lb,-w/2+96,4); g.restore(); }
      else for(let k=0;k<4;k++){ const q=k===Math.floor(p)%4; g.beginPath(); g.arc(540+(k-1.5)*60,DOTS,q?18+(1-beat)*7:10,0,7); g.fillStyle=q?col:'rgba(255,244,224,.4)'; g.fill(); }
      if(m&&m.land&&now>m.land+260&&snapped!==m){ snapped=m; shot.getContext('2d').drawImage(cv,0,0,360,640); }
      const f=m&&m.land&&now>m.land?1-(now-m.land)/500:0; if(f>0){ g.save(); g.globalAlpha=f; g.lineWidth=30; g.strokeStyle=cell.c; g.strokeRect(15,15,1050,1890); g.restore(); }
      if(streak>=3){ g.save(); g.translate(170,DOTS); g.rotate(-.12); const s=1+(1-beat)*.08; g.scale(s,s); txt('🔥 x'+streak,0,0,80,'#ffc93c',{max:280}); g.restore(); } }
    bars(now,beat); }
  function idle(now){ const b=(now/600)%1, c={w:T('your words'),c:PAL[1]}; backdrop(now,b,PAL[0]); logo(540,200,130); const ph=now%2600; word(c,ph>900?{hit:now-(ph-900),land:now-(ph-900)}:null,SPOT,now,true); bars(now,b); }
  function draw(now){ g.setTransform(K,0,0,K,0,0); g.globalAlpha=1; try{ if(!taking) idle(now); else if(live()) play(now); else { backdrop(now,0,PAL[0]); logo(540,178,104); } }catch(e){ console.warn('video frame',e); } }
  function loop(now){ if(!on) return; raf=requestAnimationFrame(loop); if(now-last<31) return; last=now; draw(performance.now()); }

  const self={ ok, cv, draw, score, get marks(){return marks}, get best(){return best}, get poster(){return poster}, get ear(){return {on:earOn,words:earWords,heard}}, get hasCam(){return !!cam}, get camErr(){return camErr},
    async open(){ if(on){ self.place(); return; } on=true; const t=++tok; self.place(); last=0; raf=requestAnimationFrame(loop); if(SEL.cam!==false) await self.camera(true); if(t!==tok) return; },
    async camera(want){ if(!want){ if(cam) cam.getTracks().forEach(x=>x.stop()); cam=null; vid=null; camErr=false; return; } if(cam) return; const t=tok; camErr=false;
      try{ const s=await navigator.mediaDevices.getUserMedia({video:{facingMode:'user',width:{ideal:small?1280:1920},height:{ideal:small?720:1080},frameRate:{ideal:30}}}); if(t!==tok||!on||SEL.cam===false){ s.getTracks().forEach(x=>x.stop()); return; }
        cam=s; vid=document.createElement('video'); vid.muted=true; vid.playsInline=true; vid.srcObject=s; await vid.play().catch(()=>{}); }catch(e){ camErr=true; } },
    close(){ taking=false; earStop(); if(!on) return; on=false; tok++; cancelAnimationFrame(raf); self.camera(false); cv.remove(); },
    place(){ const el=$('game').hidden?$('vidPrev'):$('vidGame'); if(cv.parentNode!==el) el.append(cv); },
    start(track){ taking=true; earStart(track); marks={}; streak=0; best=0; pulls=0; snapped=null; },
    recorder(audio){ const st=new MediaStream([...cv.captureStream(30).getVideoTracks(),...audio.getAudioTracks()]), mimeType=TYPES.find(t=>MediaRecorder.isTypeSupported(t)); draw(performance.now());
      return new MediaRecorder(st,{mimeType,videoBitsPerSecond:small?4500000:8000000,audioBitsPerSecond:192000}); },
    async settle(){ const t=performance.now(); while(pending()&&performance.now()-t<2600){ if(live()) track(posNow()); await new Promise(r=>setTimeout(r,50)); } await new Promise(r=>setTimeout(r,450)); },   // let the last ✓ / ✗ show
    async end(){ await self.settle(); if(!snapped) shot.getContext('2d').drawImage(cv,0,0,360,640); poster=shot.toDataURL('image/jpeg',.85); } };
  return self;
})();

/* results: preview, share sheet (TikTok, Instagram, WhatsApp… on phones), download, caption */
const APPS=[   // on phones each opens the share sheet (pick the app there); on computers: download + that app's upload page
  {id:'tiktok',n:'TikTok',c:'#111',u:'https://www.tiktok.com/tiktokstudio/upload',i:'<path d="M14 3v11.5a3.5 3.5 0 1 1-3-3.46" fill="none" stroke="#25f4ee" stroke-width="2.6" stroke-linecap="round"/><path d="M14 3c.4 2.6 2.2 4.3 5 4.6" fill="none" stroke="#fe2c55" stroke-width="2.6" stroke-linecap="round"/>'},
  {id:'instagram',n:'Instagram',c:'linear-gradient(45deg,#f9a825,#e1306c 50%,#833ab4)',u:'https://www.instagram.com/',i:'<rect x="4" y="4" width="16" height="16" rx="5" fill="none" stroke="#fff" stroke-width="2.2"/><circle cx="12" cy="12" r="3.8" fill="none" stroke="#fff" stroke-width="2.2"/><circle cx="17" cy="7" r="1.3" fill="#fff"/>'},
  {id:'youtube',n:'YouTube',c:'#ff0033',u:'https://www.youtube.com/upload',i:'<path d="M9.5 7.5v9l7.5-4.5z" fill="#fff"/>'},
  {id:'whatsapp',n:'WhatsApp',c:'#25d366',u:'https://web.whatsapp.com/',i:'<path d="M5 19l1.2-3.6A7.5 7.5 0 1 1 9 18.3z" fill="none" stroke="#fff" stroke-width="2.2" stroke-linejoin="round"/>'},
  {id:'send',n:'Send',c:'#ffc93c',i:'<path d="M3.5 11.5L20 4l-6 16-2.6-6.6z" fill="none" stroke="#17100b" stroke-width="2.2" stroke-linejoin="round"/>'}];
function videoCard(tk,blob,url,r){
  const mp4=blob.type.includes('mp4'), name=`pull-up-${r.id}.${mp4?'mp4':'webm'}`, file=new File([blob],name,{type:mp4?'video/mp4':'video/webm'});
  const [l,n]=VID.score(), cap=`${S.battle?T('Rap battle on Pull Up!'):T('I landed {l}/{n} rhymes on Pull Up!',{l,n})} ${T('Your turn:')} pulluprhymes.com 🎤 #pullup #rap #freestyle #rhymechallenge`;
  const can=(()=>{try{return !!(navigator.canShare&&navigator.canShare({files:[file]}))}catch(e){return false}})();
  tk.classList.add('vt'); tk.innerHTML=`<video controls playsinline loop poster="${VID.poster}" src="${url}"></video><div><b>${T('Your video is ready')}</b><p>${T('It stays on your device until you share it.')}</p>
    <p class="vk">${T('Share it on')}</p><div class="apps">${APPS.map(a=>`<button type="button" data-app="${a.id}"><i style="background:${a.c}"><svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true">${a.i}</svg></i><span>${a.id==='send'?T('Send'):a.n}</span></button>`).join('')}</div>
    <p class="vtip" role="status" hidden></p>
    <div class="vbtns"><a class="cta sm" href="${url}" download="${name}">${T('Download video')}</a><button class="cta sm ghost" type="button" data-v="copy">${T('Copy caption')}</button></div>
    <p class="vcap">${esc(cap)}</p>${mp4?'':`<p>${T('Saved as WebM. If an app refuses it, record in Safari or an up-to-date Chrome to get an MP4.')}</p>`}${blob.silent?`<p class="tkw">${T('We didn’t hear your mic in this take. Go to Change setup, switch on REC and pick another mic.')}</p>`:''}</div>`;
  const tip=t=>{ const p=tk.querySelector('.vtip'); p.textContent=t; p.hidden=false; }, copy=()=>navigator.clipboard&&navigator.clipboard.writeText(cap).catch(()=>{});
  tk.onclick=async e=>{ const a=e.target.closest('[data-app]'), b=e.target.closest('[data-v]'); if(!a&&!b) return;
    if(b){ try{ await navigator.clipboard.writeText(cap); b.textContent=T('Copied!'); }catch(x){ getSelection().selectAllChildren(tk.querySelector('.vcap')); } setTimeout(()=>{ b.textContent=T('Copy caption'); },1800); return; }
    const app=APPS.find(x=>x.id===a.dataset.app);
    if(can){ copy(); if(app.u) tip(T('Pick {app} in the list that opens. The caption is copied, paste it there.',{app:app.n}));
      try{ await navigator.share({files:[file],text:cap}); }catch(x){ if(x.name!=='AbortError'){ tk.querySelector('a[download]').click(); tip(T('Sharing didn’t open here, so the video is downloading instead.')); } } return; }
    const w=app.u?window.open(app.u,'_blank','noopener'):null; tk.querySelector('a[download]').click(); copy();
    tip(app.u?T('Your video is downloading. Upload it on the {app} page that just opened. The caption is copied, paste it there.',{app:app.n}):T('Your video is downloading. Send it from your downloads to anyone you like.')); };
}
if(!VID.ok) $('suVid').hidden=true;
