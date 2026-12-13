/* ===== liquid glass lens (SVG displacement map used as a backdrop filter) ===== */
const LGON=/Chrome\/|Chromium\//.test(navigator.userAgent)&&!/CriOS|FxiOS|EdgiOS/.test(navigator.userAgent);
if(!LGON)document.documentElement.classList.add("nolg");
const LGSEL=".bar,.box,.info,.card.flat,.soon,.gl,.ig,.btn,.strip,.strip button,.tip,.ct,.host,.mapbox,.teaser-stage,.schedule-tabs,.organizer-card,.join-card,.admin-top,.admin-sidebar,.pf-card,.pf-ticket,.pf-row-card,.pf-apply-card,.pf-empty,.pf-tabs,.pf-btn";
const lgDefs=(()=>{if(!LGON)return null;const s=document.createElementNS("http://www.w3.org/2000/svg","svg");s.setAttribute("width","0");s.setAttribute("height","0");s.setAttribute("style","position:absolute;pointer-events:none");s.setAttribute("aria-hidden","true");const d=document.createElementNS("http://www.w3.org/2000/svg","defs");s.appendChild(d);document.body.appendChild(s);return d})();
const lgCache=new Map();
function lgId(w,h,r){const k=w+"x"+h+"x"+r;let id=lgCache.get(k);if(id)return id;id="lg"+lgCache.size;lgCache.set(k,id);
 const hw=w/2,hh=h/2,rr=Math.min(r,hw,hh),bz=Math.max(5,Math.min(rr,28)),c=document.createElement("canvas");c.width=w;c.height=h;
 const x=c.getContext("2d"),im=x.createImageData(w,h),d=im.data;
 for(let j=0;j<h;j++)for(let i=0;i<w;i++){
  const px=i+.5-hw,py=j+.5-hh,qx=Math.abs(px)-(hw-rr),qy=Math.abs(py)-(hh-rr);let sd,gx,gy;
  if(qx>0&&qy>0){const l=Math.hypot(qx,qy);sd=l-rr;gx=Math.sign(px)*qx/l;gy=Math.sign(py)*qy/l}
  else if(qx>qy){sd=qx-rr;gx=Math.sign(px);gy=0}else{sd=qy-rr;gx=0;gy=Math.sign(py)}
  const dist=-sd;let a=128,b=128;
  if(dist>=0&&dist<bz){const t=1-dist/bz,m=Math.pow(t,1.6);a=128-127*gx*m;b=128-127*gy*m}
  const o=(j*w+i)*4;d[o]=a;d[o+1]=b;d[o+2]=128;d[o+3]=255}
 x.putImageData(im,0,0);
 const f=document.createElementNS("http://www.w3.org/2000/svg","filter");f.setAttribute("id",id);f.setAttribute("filterUnits","userSpaceOnUse");f.setAttribute("primitiveUnits","userSpaceOnUse");
 f.setAttribute("x","0");f.setAttribute("y","0");f.setAttribute("width",w);f.setAttribute("height",h);f.setAttribute("color-interpolation-filters","sRGB");
 f.innerHTML='<feImage href="'+c.toDataURL()+'" x="0" y="0" width="'+w+'" height="'+h+'" preserveAspectRatio="none" result="m"/><feDisplacementMap in="SourceGraphic" in2="m" scale="'+(bz*1.9).toFixed(1)+'" xChannelSelector="R" yChannelSelector="G"/>';
 lgDefs.appendChild(f);return id}
function lgApply(el){if(!LGON||el.closest(".event-actions,.evh-btns"))return;const w=Math.round(el.offsetWidth),h=Math.round(el.offsetHeight);
 if(!w||!h||w>1000||h>520||w*h>420000){el.style.removeProperty("--lf");return}
 let r=parseFloat(getComputedStyle(el).borderTopLeftRadius)||0;if(r<10)r=16;
 el.style.setProperty("--lf","url(#"+lgId(w,h,Math.round(Math.min(r,w/2,h/2)))+")")}
const lgRO=typeof ResizeObserver==="function"?new ResizeObserver(es=>es.forEach(e=>lgApply(e.target))):null;
function lgScan(){if(!LGON||!lgRO)return;lgRO.disconnect();document.querySelectorAll(LGSEL).forEach(e=>lgRO.observe(e))}

/* ===== nav: glass indicator that glides between links ===== */
let LNP=null;
function navLens(){const n=document.getElementById("nav"),ln=n.querySelector(".ln");if(!ln)return;const ls=[...n.querySelectorAll("a")],on=ls.find(a=>a.classList.contains("on"));
 const to=a=>{LNP={x:a.offsetLeft,w:a.offsetWidth};ln.style.width=LNP.w+"px";ln.style.transform="translateX("+LNP.x+"px)"};
 const rest=()=>{if(on)to(on);else ln.style.width="0px"};
 if(LNP){ln.style.transition="none";ln.style.width=LNP.w+"px";ln.style.transform="translateX("+LNP.x+"px)";void ln.offsetWidth;ln.style.transition=""}
 else if(on){ln.style.transition="none";to(on);void ln.offsetWidth;ln.style.transition=""}
 rest();ls.forEach(a=>{a.addEventListener("pointerenter",()=>to(a));a.addEventListener("focus",()=>to(a));a.addEventListener("blur",rest)});n.onpointerleave=rest}

/* ===== Dock-style magnification for the segment icons ===== */
function dock(){const s=document.querySelector(".strip");if(!s)return;
 const bs=[...s.querySelectorAll("button")];if(!bs.length)return;const tip=s.querySelector(".tip"),fine=matchMedia("(hover:hover) and (pointer:fine)").matches&&!matchMedia("(prefers-reduced-motion:reduce)").matches;
 let mx=null;
 function lay(){const one=new Set(bs.map(b=>b.offsetTop)).size===1,on=fine&&one,sl=s.getBoundingClientRect().left+s.clientLeft,w=bs[0].offsetWidth,
  c=bs.map(b=>b.offsetLeft+b.offsetWidth/2),
  sc=bs.map((b,i)=>{const base=b.classList.contains("on")?1.2:1;if(!on||mx===null)return base;const t=Math.min(1,Math.abs(mx-(sl+c[i]))/120);return Math.max(base,1+.7*Math.pow(Math.cos(t*Math.PI/2),2))}),
  e=sc.map(v=>(v-1)*w),E=e.reduce((a,b)=>a+b,0);let acc=0,hi=-1;
  bs.forEach((b,i)=>{const tx=acc+e[i]/2-E/2;acc+=e[i];b.style.setProperty("--s",sc[i].toFixed(3));b.style.setProperty("--x",on?tx.toFixed(1)+"px":"0px");b.style.setProperty("--y",on?(-(sc[i]-1)*7).toFixed(1)+"px":"0px");
   if(mx!==null&&on&&sc[i]>1.08&&(hi<0||sc[i]>sc[hi]))hi=i;
   b._tx=tx});
  if(hi<0&&mx===null)hi=bs.findIndex(b=>b.classList.contains("on"));
  if(tip){if(hi<0||!on)tip.classList.remove("on");else{const b=bs[hi];tip.textContent=b.title;tip.style.left=(c[hi]+(on?b._tx:0))+"px";tip.style.top=(b.offsetTop+w*(1-sc[hi])-(sc[hi]-1)*7-38)+"px";tip.classList.add("on")}}}
 s.addEventListener("pointermove",e=>{if(e.pointerType!=="mouse")return;mx=e.clientX;s.classList.remove("rest");lay()});
 s.addEventListener("pointerleave",()=>{mx=null;s.classList.add("rest");lay()});
 s.addEventListener("click",()=>setTimeout(lay,0));
 s.classList.add("rest");lay()}


let revealIO=null;
function reveal(){revealIO?.disconnect();revealIO=null;
 if(!("IntersectionObserver" in window)||matchMedia("(prefers-reduced-motion:reduce)").matches)return;
 const els=[...document.querySelectorAll(".card:not(.flat),.cat h2,.sec:not(.segx-sec) h2,.steps .card,.join-card,.cdx,.sponsor-card,.notice-card,.faq details,.ab .st,.ab .sx,.handbook li,.sday,.organizer-card,.teaser-stage,.home-map .mapbox")];
 let remaining=0;
 revealIO=new IntersectionObserver(es=>{
  for(const e of es){
   if(!e.isIntersecting)continue;
   const t=e.target;t.classList.remove("rv");revealIO.unobserve(t);remaining--;
   setTimeout(()=>{t.style.transitionDelay=""},600);
  }
  if(remaining<=0){revealIO?.disconnect();revealIO=null}
 },{rootMargin:"0px 0px -6% 0px",threshold:.05});
 els.forEach((el,i)=>{if(el.getBoundingClientRect().top>innerHeight*.94){el.classList.add("rv");el.style.transitionDelay=(i%4)*50+"ms";revealIO.observe(el);remaining++}});
 if(!remaining){revealIO.disconnect();revealIO=null}}


/* Shared, accessible interaction helpers for the public and admin surfaces. */
(()=>{
 const pending=new WeakMap(), holdTimers=new WeakMap(), holdReady=new WeakSet(), holding=new WeakSet(), switched=new WeakSet();
 const haptic=kind=>{if(!navigator.vibrate)return;try{navigator.vibrate(kind==="error"?[20,40,20]:[12])}catch{}};
 const labelOf=b=>b.dataset.idleLabel||b.textContent.trim();
 function shake(node){if(!node)return;node.classList.remove("shake-error");void node.offsetWidth;node.classList.add("shake-error");setTimeout(()=>node.classList.remove("shake-error"),650);haptic("error")}
 function toast(message,{undo,onUndo,duration=5000}={}){const host=document.getElementById("glass-toasts")||document.body.appendChild(Object.assign(document.createElement("div"),{id:"glass-toasts",className:"glass-toasts","aria-live":"polite"})),item=document.createElement("div");item.className="glass-toast";const text=document.createElement("span");text.textContent=message;item.append(text);if(undo&&onUndo){const b=document.createElement("button");b.type="button";b.className="btn o sm";b.textContent="Undo";b.onclick=async()=>{b.disabled=true;try{await onUndo();item.remove()}catch(e){text.textContent=e.message||"Undo failed"}};item.append(b)}const ring=document.createElement("i");ring.className="toast-countdown";ring.style.setProperty("--toast-duration",duration+"ms");item.append(ring);host.append(item);setTimeout(()=>item.remove(),duration);return item}
 async function copy(value,button){try{await navigator.clipboard.writeText(value)}catch{const temp=document.createElement("textarea");temp.value=value;temp.style.position="fixed";temp.style.opacity="0";document.body.append(temp);temp.select();const ok=document.execCommand("copy");temp.remove();if(!ok)throw new Error("Clipboard access is unavailable")};if(button){button.dataset.idleLabel=button.textContent;button.textContent="✓ Copied";setTimeout(()=>{if(button.isConnected)button.textContent=button.dataset.idleLabel},1600)}haptic("success");toast("Copied to clipboard",{duration:1600})}
 function switchify(root=document){root.querySelectorAll('input[type="checkbox"]').forEach(input=>{if(switched.has(input)||input.dataset.noSwitch||input.closest("[data-auth-ui]")||input.nextElementSibling?.classList.contains("switch-track"))return;switched.add(input);input.classList.add("glass-switch-input");const track=document.createElement("span");track.className="switch-track";track.setAttribute("aria-hidden","true");input.after(track);input.addEventListener("change",()=>haptic("success"))})}
 function savedIds(){try{return new Set(JSON.parse(localStorage.getItem("carnival:saved-events")||"[]"))}catch{return new Set()}}
 function persistSaved(ids){localStorage.setItem("carnival:saved-events",JSON.stringify([...ids]))}
 function mount(root=document){switchify(root);const ids=savedIds();root.querySelectorAll("[data-favorite]").forEach(b=>{const saved=ids.has(b.dataset.favorite);b.setAttribute("aria-pressed",String(saved));b.setAttribute("aria-label",(saved?"Remove saved event ":"Save ")+b.closest(".event-card")?.querySelector("h3")?.textContent);b.classList.toggle("is-saved",saved);const icon=b.querySelector("span"),glyph=saved?"♥":"♡";if(icon&&icon.textContent!==glyph)icon.textContent=glyph})}
 document.addEventListener("click",e=>{
  const copyButton=e.target.closest("[data-copy]");if(copyButton){e.preventDefault();copy(copyButton.dataset.copy,copyButton).catch(x=>toast(x.message||"Copy failed"));return}
  const favorite=e.target.closest("[data-favorite]");if(favorite){const id=favorite.dataset.favorite,ids=savedIds(),remove=ids.has(id);remove?ids.delete(id):ids.add(id);persistSaved(ids);favorite.classList.toggle("is-saved",!remove);favorite.setAttribute("aria-pressed",String(!remove));favorite.querySelector("span").textContent=remove?"♡":"♥";favorite.setAttribute("aria-label",(remove?"Save ":"Remove saved event ")+favorite.closest(".event-card")?.querySelector("h3")?.textContent);favorite.classList.remove("heart-pop-active");void favorite.offsetWidth;favorite.classList.add("heart-pop-active");haptic("success");if(remove)toast("Removed saved event",{undo:true,onUndo:()=>{const restored=savedIds();restored.add(id);persistSaved(restored);mount(document)}});return}
  const b=e.target.closest("button");if(b&&!b.disabled&&!b.classList.contains("heart-pop")&&!b.dataset.noBusy&&!b.dataset.authControl&&!b.closest("[data-auth-ui]")){pending.set(b,{html:b.innerHTML,label:labelOf(b),started:false});queueMicrotask(()=>{const state=pending.get(b);if(!state||!b.isConnected||!b.disabled)return;state.started=true;b.setAttribute("aria-busy","true");b.innerHTML='<span class="glass-spinner" aria-hidden="true"></span><span>Working…</span>'})}
 },true);
 document.addEventListener("pointerdown",e=>{const b=e.target.closest("[data-hold-confirm]");if(!b||b.disabled)return;holding.add(b);b.classList.add("holding");const start=performance.now(),duration=900;const tick=()=>{if(!b.isConnected||!holding.has(b))return;const progress=Math.min(1,(performance.now()-start)/duration);b.style.setProperty("--hold-progress",(progress*100)+"%");if(progress>=1){holdReady.add(b);b.classList.remove("holding");b.style.setProperty("--hold-progress","100%");return}holdTimers.set(b,requestAnimationFrame(tick))};holdTimers.set(b,requestAnimationFrame(tick))},true);
 document.addEventListener("pointerup",e=>{const b=e.target.closest("[data-hold-confirm]");if(!b)return;holding.delete(b);cancelAnimationFrame(holdTimers.get(b));if(!holdReady.has(b)){b.classList.remove("holding");b.style.setProperty("--hold-progress","0%")}else{setTimeout(()=>{holdReady.delete(b);b.style.setProperty("--hold-progress","0%")},200)}},true);
 document.addEventListener("click",e=>{const b=e.target.closest("[data-hold-confirm]");if(b&&!holdReady.has(b)){e.preventDefault();e.stopImmediatePropagation();b.classList.add("hold-cancel");setTimeout(()=>b.classList.remove("hold-cancel"),350);return}if(b)holdReady.delete(b)},true);
 document.addEventListener("submit",e=>{if(e.target.closest("[data-auth-ui]"))return;if(!e.target.checkValidity()){shake(e.target);return}const b=e.target.querySelector('button[type="submit"]:not([hidden])')||e.target.querySelector("button[type=submit]");if(b){pending.set(b,{html:b.innerHTML,label:labelOf(b),started:false});queueMicrotask(()=>{const state=pending.get(b);if(!state||!b.isConnected||!b.disabled)return;state.started=true;b.setAttribute("aria-busy","true");b.innerHTML='<span class="glass-spinner" aria-hidden="true"></span><span>Working…</span>'})}},true);
 document.addEventListener("invalid",e=>{if(!e.target.closest("[data-auth-ui]"))shake(e.target.form||e.target)},true);
 let mountRaf=0;
 const observer=new MutationObserver(records=>{let changed=false;for(const r of records){if(r.type==="attributes"&&r.attributeName==="disabled"){const b=r.target,state=pending.get(b);if(state?.started&&!b.disabled){pending.delete(b);b.removeAttribute("aria-busy");b.innerHTML='<span class="glass-check" aria-hidden="true">✓</span><span>Done</span>';haptic("success");setTimeout(()=>{if(b.isConnected){b.innerHTML=state.html;b.disabled=false}},1400)}}if(r.type==="childList"){changed=true;const n=r.target.nodeType===1?r.target:r.target.parentElement;if(n?.matches?.(".notice,[role=status],[role=alert]")&&!n.closest("[data-auth-ui]")){const text=n.textContent||"";if(/error|invalid|could not|unavailable|failed|not found/i.test(text))shake(n.closest("form")||n.closest(".admin-dialog")||n);else if(/saved|sent|registered|success|copied/i.test(text))haptic("success")}}}if(changed&&!mountRaf)mountRaf=requestAnimationFrame(()=>{mountRaf=0;mount(document)})});observer.observe(document.body,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:["disabled"]});
 window.GlassUI={haptic,shake,toast,copy,mount};mount(document);window.addEventListener("hashchange",()=>{setTimeout(()=>{mount(document)},0)});
})();
