/* NTC 1.0 v2 — site shell: "More" menu, scroll buttons, click ripple, header state.
   Loaded after router.js. Adds behaviour only; it removes nothing from the page. */
(()=>{
const reduce=matchMedia("(prefers-reduced-motion:reduce)").matches;
const svg=(d,s=18)=>`<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
/* ---- More menu (desktop) ---- */
const bar=document.querySelector("header .bar"),nav=document.getElementById("nav");
if(bar&&nav&&typeof NAV_MORE!=="undefined"){
 const wrap=document.createElement("div");wrap.className="more";
 wrap.innerHTML=`<button type="button" class="more-btn" aria-expanded="false" aria-controls="more-pop" aria-haspopup="true">More${svg("M6 9l6 6 6-6",14)}</button><div class="more-pop" id="more-pop" hidden>${NAV_MORE.map(m=>`<a href="${m[0]}"${m[3]?` data-go="${m[3]}"`:""}>${m[1]}</a>`).join("")}</div>`;
 nav.after(wrap);
 const btn=wrap.querySelector("button"),pop=wrap.querySelector(".more-pop");
 const set=o=>{pop.hidden=!o;btn.setAttribute("aria-expanded",String(o))};
 btn.addEventListener("click",e=>{e.stopPropagation();set(pop.hidden)});
 pop.addEventListener("click",e=>{if(e.target.closest("a"))set(false)});
 document.addEventListener("click",e=>{if(!wrap.contains(e.target))set(false)});
 wrap.addEventListener("focusout",e=>{if(e.relatedTarget&&!wrap.contains(e.relatedTarget))set(false)});
 addEventListener("keydown",e=>{if(e.key==="Escape"&&!pop.hidden){set(false);btn.focus()}});
 addEventListener("hashchange",()=>set(false));
}

/* ---- In-page jump when the target section is already on screen (e.g. Emergency contact while on Contact) ---- */
document.addEventListener("click",e=>{const a=e.target.closest("a[data-go]");if(!a)return;const href=a.getAttribute("href")||"";if(!href.startsWith("#")||href!==(location.hash||"#home"))return;const t=document.getElementById(a.dataset.go);if(!t)return;e.preventDefault();try{pend=null}catch{}t.scrollIntoView({block:"start",behavior:reduce?"auto":"smooth"})});

/* ---- Go to top / bottom ---- */
const fab=document.createElement("div");fab.className="scroll-fab";
fab.innerHTML=`<button type="button" id="to-top" aria-label="Go to top" title="Go to top">${svg("M12 19V5M5 12l7-7 7 7")}</button><button type="button" id="to-bottom" aria-label="Go to bottom" title="Go to bottom">${svg("M12 5v14M19 12l-7 7-7-7")}</button>`;
document.body.append(fab);
const up=fab.querySelector("#to-top"),down=fab.querySelector("#to-bottom"),header=document.querySelector("header");
const go=top=>scrollTo({top,behavior:reduce?"auto":"smooth"});
up.onclick=()=>go(0);down.onclick=()=>go(document.documentElement.scrollHeight);
let ticking=false;
const sync=()=>{ticking=false;const y=scrollY,max=document.documentElement.scrollHeight-innerHeight;
 up.classList.toggle("show",y>400);down.classList.toggle("show",max>innerHeight*.6&&y<max-400);
 up.style.setProperty("--p",max>0?Math.min(100,Math.round(y/max*100)):0);
 header?.classList.toggle("scrolled",y>24)};
addEventListener("scroll",()=>{if(!ticking){ticking=true;requestAnimationFrame(sync)}},{passive:true});
addEventListener("resize",sync,{passive:true});addEventListener("hashchange",()=>setTimeout(sync,450));
new ResizeObserver(()=>sync()).observe(document.getElementById("app")||document.body);sync();

/* ---- Click ripple on nav links and buttons ---- */
if(!reduce)document.addEventListener("pointerdown",e=>{const t=e.target.closest("header .pill a,.btn:not([disabled]),.more-btn,.scroll-fab button");if(!t)return;const r=t.getBoundingClientRect(),d=Math.max(r.width,r.height)*2.2,s=document.createElement("span");s.className="rip";s.style.cssText=`width:${d}px;height:${d}px;left:${e.clientX-r.left}px;top:${e.clientY-r.top}px`;if(getComputedStyle(t).position==="static")t.style.position="relative";t.append(s);setTimeout(()=>s.remove(),650)},{passive:true});
})();

/* v2 Phase 3 + Phase F: copy an event's share preview link */
document.addEventListener("click",async e=>{const b=e.target.closest("[data-share]");if(!b)return;const url=window.NTC_SHARE?window.NTC_SHARE.eventUrl(b.dataset.share):`${location.origin}/share/${encodeURIComponent(b.dataset.share)}`,label=b.innerHTML;try{if(navigator.share&&matchMedia("(hover:none)").matches){await navigator.share({title:document.title,url});return}await navigator.clipboard.writeText(url);b.textContent="Share link copied ✓"}catch{b.textContent="Copy failed"}setTimeout(()=>{b.innerHTML=label},1800)});

/* ---- v2.6: "What's new" (site version history from CHANGELOG) ---- */
document.addEventListener("click",e=>{const b=e.target.closest("[data-whatsnew]");if(!b)return;e.preventDefault();
 let d=document.getElementById("whatsnew");
 if(!d){d=document.createElement("dialog");d.id="whatsnew";d.className="wn";d.setAttribute("aria-labelledby","wn-t");
  const esc=t=>String(t).replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
  d.innerHTML=`<div class="wn-in"><div class="wn-head"><div><small>Website updates</small><h2 id="wn-t">What’s new</h2></div><button type="button" class="wn-x" aria-label="Close" data-wn-close>×</button></div><ol class="wn-list">${CHANGELOG.map((c,i)=>`<li${i===0?' class="now"':""}><div class="wn-h"><b>v${esc(c[0])}</b>${i===0?'<em>Latest</em>':""}<time>${esc(c[1])}</time></div><ul>${c[2].map(x=>`<li>${esc(x)}</li>`).join("")}</ul></li>`).join("")}</ol></div>`;
  d.addEventListener("click",ev=>{if(ev.target===d||ev.target.closest("[data-wn-close]"))d.close()});
  document.body.append(d)}
 d.showModal()});
