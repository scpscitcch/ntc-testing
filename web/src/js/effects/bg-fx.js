/* ===== ambient background: floating spores + soft glow orbs (canvas 2d) ===== */
(()=>{if(matchMedia("(prefers-reduced-motion:reduce)").matches||matchMedia("(pointer:coarse)").matches)return;
const cv=document.getElementById("bgfx");if(!cv)return;
const ctx=cv.getContext("2d",{alpha:true});if(!ctx)return;
const coarse=matchMedia("(pointer:coarse)").matches;
const COLORS=["190,255,170","57,255,20","130,255,203","220,255,190"];
let W=0,H=0,parts=[],orbs=[];
let tx=0,ty=0,cx=0,cy=0,lastMx="",lastMy="";
const R=(a,b)=>a+Math.random()*(b-a);
function resize(){
 const dpr=Math.min(window.devicePixelRatio||1,1.5);
 W=window.innerWidth;H=window.innerHeight;
 cv.width=Math.round(W*dpr);cv.height=Math.round(H*dpr);
 ctx.setTransform(dpr,0,0,dpr,0,0);
 const area=W*H;
 const n=coarse?Math.min(52,Math.round(area/26000)):Math.min(115,Math.round(area/14000));
 parts=Array.from({length:n},()=>({
  x:R(0,W),y:R(0,H),r:R(.8,2.4),
  vx:R(-.045,.045),vy:R(-.18,-.04),
  phase:R(0,Math.PI*2),freq:R(.0006,.0018),sway:R(.008,.03),
  base:R(.22,.68),depth:R(.25,1),
  col:COLORS[(Math.random()*COLORS.length)|0]
 }));
 orbs=Array.from({length:coarse?4:7},(_,i)=>({
  x:R(0,W),y:R(0,H),r:R(55,135),
  phase:R(0,Math.PI*2),speed:R(.00012,.0003),depth:R(.15,.5),
  col:i%3===0?"0,255,180":i%3===1?"57,255,20":"165,255,92",a:R(.025,.05)
 }));
}
let raf=0;
function frame(t){
 raf=0;
 if(document.hidden)return;
 ctx.clearRect(0,0,W,H);
 cx+=(tx-cx)*.04;cy+=(ty-cy)*.04;
 const mx=(cx*14).toFixed(1)+"px",my=(Math.min(window.scrollY*.06,60)+cy*10).toFixed(1)+"px";
 if(mx!==lastMx){document.documentElement.style.setProperty("--bgmx",mx);lastMx=mx}
 if(my!==lastMy){document.documentElement.style.setProperty("--bgpy",my);lastMy=my}
 for(const o of orbs){
  const x=o.x+Math.sin(t*o.speed+o.phase)*26+cx*20*o.depth;
  const y=o.y+Math.cos(t*o.speed*.8+o.phase)*20+cy*14*o.depth;
  const g=ctx.createRadialGradient(x,y,0,x,y,o.r);
  g.addColorStop(0,`rgba(${o.col},${o.a})`);g.addColorStop(1,`rgba(${o.col},0)`);
  ctx.fillStyle=g;ctx.beginPath();ctx.arc(x,y,o.r,0,7);ctx.fill();
 }
 for(const p of parts){
  p.y+=p.vy;p.x+=p.vx+Math.sin(t*p.freq*4+p.phase)*p.sway;
  if(p.y<-6){p.y=H+6;p.x=R(0,W)}
  if(p.x<-6)p.x=W+6;else if(p.x>W+6)p.x=-6;
  const tw=.65+.35*Math.sin(t*p.freq*8+p.phase);
  const a=p.base*tw;
  const x=p.x+cx*18*p.depth,y=p.y+cy*12*p.depth;
  ctx.fillStyle=`rgba(${p.col},${a*.16})`;
  ctx.beginPath();ctx.arc(x,y,p.r*2.7,0,7);ctx.fill();
  ctx.fillStyle=`rgba(${p.col},${a})`;
  ctx.beginPath();ctx.arc(x,y,p.r,0,7);ctx.fill();
  if(a>.42){
   ctx.strokeStyle=`rgba(${p.col},${(a-.42)*1.4})`;ctx.lineWidth=1;
   const s=p.r*4;
   ctx.beginPath();ctx.moveTo(x-s,y);ctx.lineTo(x+s,y);ctx.moveTo(x,y-s);ctx.lineTo(x,y+s);ctx.stroke();
  }
 }
 raf=requestAnimationFrame(frame);
}
addEventListener("pointermove",e=>{
 if(e.pointerType==="touch")return;
 tx=(e.clientX/window.innerWidth-.5)*2;
 ty=(e.clientY/window.innerHeight-.5)*2;
},{passive:true});
document.addEventListener("visibilitychange",()=>{if(!document.hidden&&!raf)raf=requestAnimationFrame(frame)});
let rt;addEventListener("resize",()=>{clearTimeout(rt);rt=setTimeout(resize,200)});
resize();
raf=requestAnimationFrame(frame);
})();
