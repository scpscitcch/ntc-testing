/* NTC 1.0 v2 — home page behaviour: living circuit background, animated hero title
   (glitch, 3D tilt, roaming cursor), hero-to-content scroll transition, segment explorer.
   mountHome() runs after every route change; it cleans up after itself. */
let HOME_OFF=null;
function mountHome(app){
 if(HOME_OFF){HOME_OFF();HOME_OFF=null}
 const banner=app.querySelector(".banner");if(!banner)return;
 const offs=[],on=(t,ev,fn,o)=>{t.addEventListener(ev,fn,o);offs.push(()=>t.removeEventListener(ev,fn,o))};
 const reduce=matchMedia("(prefers-reduced-motion:reduce)").matches,fine=matchMedia("(hover:hover) and (pointer:fine)").matches;
 let alive=true;offs.push(()=>{alive=false});
 HOME_OFF=()=>offs.forEach(f=>f());

 /* ---------- Living circuit board ---------- */
 const cv=banner.querySelector(".circuit");
 if(cv&&cv.getContext){
  const ctx=cv.getContext("2d"),G=34;let W=0,H=0,dpr=1,traces=[],pulses=[],bg=null,raf=0,last=0,visible=true,lastSpawn=0;
  const rng=s=>()=>{s|=0;s=s+0x6D2B79F5|0;let t=Math.imul(s^s>>>15,1|s);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296};
  const DIRS=[[1,0],[1,1],[0,1],[-1,1],[-1,0],[-1,-1],[0,-1],[1,-1]];
  const build=()=>{dpr=Math.min(devicePixelRatio||1,2);W=cv.clientWidth;H=cv.clientHeight;if(!W||!H)return;cv.width=W*dpr|0;cv.height=H*dpr|0;
   const cols=Math.ceil(W/G)+1,rows=Math.ceil(H/G)+1,occ=new Uint8Array(cols*rows),r=rng(20270204);traces=[];pulses=[];
   for(let k=0,N=Math.round(cols*rows/7);k<N;k++){let x=r()*cols|0,y=r()*rows|0;if(occ[y*cols+x])continue;occ[y*cols+x]=1;const pts=[[x,y]];let di=(r()*4|0)*2;const len=3+(r()*10|0);
    for(let s=0;s<len;s++){if(s&&r()<.28)di=(di+(r()<.5?1:7))%8;const nx=x+DIRS[di][0],ny=y+DIRS[di][1];if(nx<0||ny<0||nx>=cols||ny>=rows||occ[ny*cols+nx])break;x=nx;y=ny;occ[y*cols+x]=1;pts.push([x,y])}
    if(pts.length>2){const t=pts.map(p=>[p[0]*G,p[1]*G]);t.seg=[];t.len=0;for(let i=1;i<t.length;i++){const l=Math.hypot(t[i][0]-t[i-1][0],t[i][1]-t[i-1][1]);t.seg.push(l);t.len+=l}traces.push(t)}}
   bg=document.createElement("canvas");bg.width=cv.width;bg.height=cv.height;const b=bg.getContext("2d");b.scale(dpr,dpr);b.lineCap="round";b.lineJoin="round";
   for(const t of traces){b.strokeStyle="rgba(110,255,100,.17)";b.lineWidth=1.3;b.beginPath();t.forEach((p,i)=>i?b.lineTo(p[0],p[1]):b.moveTo(p[0],p[1]));b.stroke();
    for(const p of [t[0],t[t.length-1]]){b.fillStyle="rgba(140,255,120,.34)";b.beginPath();b.arc(p[0],p[1],2.4,0,7);b.fill();b.strokeStyle="rgba(110,255,100,.22)";b.beginPath();b.arc(p[0],p[1],5,0,7);b.stroke()}}
   draw(0)};
  const at=(t,d)=>{if(d<=0)return t[0];for(let i=0;i<t.seg.length;i++){if(d<=t.seg[i]){const k=d/t.seg[i];return[t[i][0]+(t[i+1][0]-t[i][0])*k,t[i][1]+(t[i+1][1]-t[i][1])*k]}d-=t.seg[i]}return t[t.length-1]};
  const spawn=t=>{t=t||traces[Math.random()*traces.length|0];if(t)pulses.push({t,d:0,v:70+Math.random()*110,flash:0})};
  const draw=dt=>{ctx.setTransform(1,0,0,1,0,0);ctx.clearRect(0,0,cv.width,cv.height);if(bg)ctx.drawImage(bg,0,0);ctx.setTransform(dpr,0,0,dpr,0,0);ctx.lineCap="round";
   for(let i=pulses.length-1;i>=0;i--){const P=pulses[i];P.d+=P.v*dt;const tail=56;
    for(let k=0;k<8;k++){const a=at(P.t,Math.min(P.d,P.t.len)-k*tail/8),b2=at(P.t,Math.min(P.d,P.t.len)-(k+1)*tail/8);ctx.strokeStyle=`rgba(57,255,20,${.75*(1-k/8)})`;ctx.lineWidth=2.2-k*.18;ctx.beginPath();ctx.moveTo(a[0],a[1]);ctx.lineTo(b2[0],b2[1]);ctx.stroke()}
    const h=at(P.t,Math.min(P.d,P.t.len)),g=ctx.createRadialGradient(h[0],h[1],0,h[0],h[1],12);g.addColorStop(0,"rgba(200,255,190,.95)");g.addColorStop(.35,"rgba(57,255,20,.45)");g.addColorStop(1,"rgba(57,255,20,0)");ctx.fillStyle=g;ctx.beginPath();ctx.arc(h[0],h[1],12,0,7);ctx.fill();
    if(P.d>=P.t.len){P.flash+=dt;const e=P.t[P.t.length-1],a=Math.max(0,1-P.flash/.5);ctx.strokeStyle=`rgba(57,255,20,${a})`;ctx.lineWidth=1.5;ctx.beginPath();ctx.arc(e[0],e[1],5+P.flash*26,0,7);ctx.stroke();if(P.flash>.5)pulses.splice(i,1)}}};
  const loop=ts=>{if(!alive)return;raf=requestAnimationFrame(loop);if(!visible||document.hidden){last=ts;return}const dt=Math.min(.05,(ts-(last||ts))/1e3);last=ts;
   const want=Math.min(22,Math.max(6,traces.length/6|0));if(pulses.length<want&&Math.random()<.12)spawn();draw(dt)};
  build();
  const ro=new ResizeObserver(()=>build());ro.observe(cv);offs.push(()=>ro.disconnect());
  const io=new IntersectionObserver(es=>{visible=es[0].isIntersecting});io.observe(banner);offs.push(()=>io.disconnect());
  if(!reduce){raf=requestAnimationFrame(loop);offs.push(()=>cancelAnimationFrame(raf));
   on(banner,"pointermove",e=>{const now=performance.now();if(now-lastSpawn<140)return;lastSpawn=now;const r=cv.getBoundingClientRect(),x=e.clientX-r.left,y=e.clientY-r.top;let best=null,bd=130;for(const t of traces){const d=Math.hypot(t[0][0]-x,t[0][1]-y);if(d<bd){bd=d;best=t}}if(best)spawn(best)},{passive:true})}
 }

 /* ---------- Hero title: tilt, glitch bursts, roaming cursor ---------- */
 const ht=banner.querySelector(".ht"),inner=ht?.querySelector(".ht-in"),cur=ht?.querySelector(".ht-cursor");
 if(ht&&inner&&!reduce){
  if(fine){on(banner,"pointermove",e=>{const r=banner.getBoundingClientRect(),x=(e.clientX-r.left)/r.width-.5,y=(e.clientY-r.top)/r.height-.5;inner.style.setProperty("--ry",(x*14).toFixed(2)+"deg");inner.style.setProperty("--rx",(-y*10).toFixed(2)+"deg")},{passive:true});
   on(banner,"pointerleave",()=>{inner.style.setProperty("--ry","0deg");inner.style.setProperty("--rx","0deg")})}
  const burst=()=>{ht.classList.remove("burst");void ht.offsetWidth;ht.classList.add("burst");setTimeout(()=>ht.classList.remove("burst"),480)};
  const ping=c=>{const el=ht.querySelector(".ht-ping."+c);if(!el)return;el.classList.remove("go");void el.offsetWidth;el.classList.add("go")};
  /* Cursor stops, as fractions of the title artwork: the two arrow-shaped "A"s in CARNIVAL and the gear "C" in TECH */
  const SPOT={start:[-.04,.48],a1:[.165,.80],a2:[.648,.80],gear:[.85,.47],out:[1.06,.06]};
  const pos=k=>{const w=inner.clientWidth,h=inner.clientHeight;return`translate(${SPOT[k][0]*w-5}px,${SPOT[k][1]*h-3}px)`};
  const move=(a,b,ms)=>cur.animate([{transform:pos(a)},{transform:pos(b)}],{duration:ms,easing:"cubic-bezier(.45,0,.2,1)",fill:"forwards"}).finished;
  const click=()=>cur.animate([{scale:1},{scale:.8},{scale:1}],{duration:260,easing:"ease-out"}).finished;
  const wait=ms=>new Promise(r=>setTimeout(r,ms));
  (async()=>{try{
   ht.classList.add("intro");cur.style.opacity="1";
   await Promise.all([move("start","gear",1500),wait(1500)]);ht.classList.remove("intro");ht.classList.add("ready");
   let from="gear";
   while(alive){
    for(const [k,c] of [["a1","a1"],["a2","a2"],["gear",""]]){if(!alive)return;await move(from,k,950);from=k;await click();if(c)ping(c);burst();await wait(650)}
    if(!alive)return;await move(from,"out",900);cur.style.opacity="0";from="out";await wait(5200);if(!alive)return;cur.style.opacity="1"}
  }catch{}})();
  /* random ambient glitch between cursor clicks via requestAnimationFrame */
  let glRaf=0,glLast=0;
  const glLoop=ts=>{if(!alive)return;glRaf=requestAnimationFrame(glLoop);if(!glLast)glLast=ts;if(!document.hidden&&ts-glLast>=3800){glLast=ts;if(Math.random()<.5)burst()}};
  glRaf=requestAnimationFrame(glLoop);offs.push(()=>cancelAnimationFrame(glRaf));
 }else if(ht){ht.classList.add("ready")}

 /* ---------- Hero → content scroll transition ---------- */
 let tk=false;const sync=()=>{tk=false;const p=Math.max(0,Math.min(1,scrollY/Math.max(1,banner.offsetHeight*.85)));banner.style.setProperty("--hp",p.toFixed(3))};
 on(window,"scroll",()=>{if(!tk){tk=true;requestAnimationFrame(sync)}},{passive:true});sync();

 /* ---------- Segment explorer (single active card at every size and zoom level) ---------- */
 const syncHdr=()=>window.syncHdr?.();
 syncHdr();

 const sx=app.querySelector(".segx"),sec=app.querySelector(".segx-sec"),pin=sec?.querySelector(".segx-pin"),stage=sec?.querySelector(".segx-stage"),cnt=sec?.querySelector(".segx-count b"),prev=sec?.querySelector("[data-sx-prev]"),next=sec?.querySelector("[data-sx-next]");
 if(sx&&sec){
  const clearLive=()=>document.body.classList.remove("segx-live");
  const n=typeof CATS!=="undefined"?CATS.length:0;
  if(reduce){
   if(typeof segAllCards==="function")sx.innerHTML=segAllCards().join("");
   sec.classList.remove("pinned");
   clearLive();
  }else if(n>0){
   let cur=-1,pinned=false,raf=0,stageH=0;
   const pinTop=()=>stage?(parseFloat(getComputedStyle(stage).top)||90):90;
   const syncStageH=()=>{if(!stage||typeof segCard!=="function")return;sec.style.removeProperty("--segx-stage-h");const keep=Math.max(0,cur);let maxH=stage.offsetHeight;for(let k=0;k<n;k++){sx.innerHTML=segCard(CATS[k],k);maxH=Math.max(maxH,stage.offsetHeight)}sx.innerHTML=segCard(CATS[keep],keep);stageH=maxH;sec.style.setProperty("--segx-stage-h",maxH+"px")};
   const fits=()=>{syncHdr();return innerHeight>=520&&!!pin&&!!stage};
   const renderTrack=(idx,animate=true)=>{
    const i=Math.max(0,Math.min(n-1,idx));
    if(i!==cur){
     cur=i;
     if(typeof segCard==="function")sx.innerHTML=segCard(CATS[i],i);
     const panel=sx.querySelector(".segx-panel");
     if(animate&&panel){void panel.offsetWidth;panel.classList.add("is-fading")}
    }
    if(cnt)cnt.textContent=String(i+1).padStart(2,"0");
    if(prev)prev.disabled=i===0;
    if(next)next.disabled=i===n-1;
   };
   const update=()=>{
    raf=0;
    if(!sec.isConnected){clearLive();return}
    if(!pinned||!pin||!stage){clearLive();return}
    const t=pinTop(),sh=stageH||stage.offsetHeight,total=Math.max(1,pin.offsetHeight-sh),r=pin.getBoundingClientRect(),scrolled=Math.max(0,t-r.top),p=Math.min(1,scrolled/total),i=Math.min(n-1,Math.floor(p*n));
    const live=r.top<=t+1&&r.bottom>=t+sh-1;
    document.body.classList.toggle("segx-live",live);
    sec.style.setProperty("--sp",p.toFixed(4));
    if(i!==cur)renderTrack(i,cur>=0);
   };
   const stepTo=target=>{
    const i=Math.max(0,Math.min(n-1,target));
    cancelAnimationFrame(raf);raf=0;
    if(pinned&&pin&&stage){
     const pt=pinTop(),sh=stageH||stage.offsetHeight,total=Math.max(1,pin.offsetHeight-sh),top=pin.getBoundingClientRect().top+scrollY-pt+(i+0.5)*(total/n);
     scrollTo({top,behavior:"instant"});
     sec.style.setProperty("--sp",((i+0.5)/n).toFixed(4));
     renderTrack(i,true);
     const r=pin.getBoundingClientRect();
     document.body.classList.toggle("segx-live",r.top<=pt+1&&r.bottom>=pt+sh-1);
    }else{
     renderTrack(i,true);
     sec.style.setProperty("--sp",(i/Math.max(1,n-1)).toFixed(4));
    }
   };
   const setup=()=>{
    pinned=fits();
    sec.classList.toggle("pinned",pinned);
    if(!pinned){
     clearLive();
     sec.style.removeProperty("--segx-stage-h");stageH=0;
     renderTrack(Math.max(0,cur),false);
     sec.style.setProperty("--sp",(Math.max(0,cur)/Math.max(1,n-1)).toFixed(4));
    }else{
     syncStageH();
     if(cur<0)renderTrack(0,false);
     update();
    }
   };
   if(prev)on(prev,"click",()=>stepTo(Math.max(0,cur)-1));
   if(next)on(next,"click",()=>stepTo(Math.max(0,cur)+1));
   on(document,"keydown",e=>{
    if(e.ctrlKey||e.metaKey||e.altKey)return;
    const tag=(e.target&&e.target.tagName)||"";
    if(/^(INPUT|TEXTAREA|SELECT)$/.test(tag)||e.target?.isContentEditable||document.querySelector("dialog[open]"))return;
    if(!document.body.classList.contains("segx-live")&&!sec.contains(document.activeElement))return;
    if(e.key==="ArrowLeft"&&cur>0){e.preventDefault();stepTo(cur-1)}
    else if(e.key==="ArrowRight"&&cur<n-1){e.preventDefault();stepTo(cur+1)}
   });
   on(window,"scroll",()=>{if(!raf)raf=requestAnimationFrame(update)},{passive:true});
   on(window,"hashchange",clearLive);
   on(window,"pagehide",clearLive);
   if(typeof IntersectionObserver==="function"){const io=new IntersectionObserver(es=>{if(es.some(e=>!e.isIntersecting))clearLive()},{threshold:0});io.observe(sec);offs.push(()=>io.disconnect())}
   let rt=0;const resched=()=>{clearTimeout(rt);rt=setTimeout(setup,120)};
   on(window,"resize",resched,{passive:true});
   if(window.visualViewport)on(window.visualViewport,"resize",resched,{passive:true});
   offs.push(()=>{cancelAnimationFrame(raf);clearTimeout(rt);clearLive()});
   setup();
   (document.fonts?.ready||Promise.resolve()).then(()=>{if(alive)setup()});
  }
 }
}

/* Club Partner button: the application form arrives in Phase 4 */
document.addEventListener("click",e=>{if(!e.target.closest("[data-club-apply]"))return;if(typeof P!=="undefined"&&P.club){location.hash="#club";return}window.GlassUI?.toast?.("Club Partner applications open soon. Watch this space!",{duration:3200})});
