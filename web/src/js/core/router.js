/* v2.17.1: the browser must not put a visitor back where they were last time (it did this a few seconds after load, so a visit, reload or shared link opened halfway down). Every page opens at the top. */
try{if("scrollRestoration" in history)history.scrollRestoration="manual"}catch{}
let pend=null,timer=null,cleanHomeMotion=null;
function mountHomeMotion(){
 cleanHomeMotion?.();cleanHomeMotion=null;
 const banner=document.querySelector(".banner");if(!banner)return;
 const ht=banner.querySelector("[data-ht]"),reduced=matchMedia("(prefers-reduced-motion:reduce)").matches;
 let tk=false,introT=0;
 const sync=()=>{tk=false;const p=Math.max(0,Math.min(1,scrollY/Math.max(1,banner.offsetHeight*.85)));banner.style.setProperty("--hp",p.toFixed(3))};
 const onScroll=()=>{if(!tk){tk=true;requestAnimationFrame(sync)}};
 addEventListener("scroll",onScroll,{passive:true});sync();
 const ac=new AbortController();
 if(ht){
  if(reduced){ht.classList.remove("intro");ht.classList.add("ready")}
  else{
   introT=setTimeout(()=>{ht.classList.remove("intro");ht.classList.add("ready")},1200);
   if(matchMedia("(hover:hover) and (pointer:fine)").matches){
    const htIn=ht.querySelector(".ht-in");
    banner.addEventListener("pointermove",e=>{
     if(e.pointerType==="touch"||!htIn)return;
     const r=banner.getBoundingClientRect(),x=(e.clientX-r.left)/Math.max(1,r.width)-.5,y=(e.clientY-r.top)/Math.max(1,r.height)-.5;
     htIn.style.setProperty("--ry",(x*14).toFixed(2)+"deg");
     htIn.style.setProperty("--rx",(-y*10).toFixed(2)+"deg");
    },{passive:true,signal:ac.signal});
    banner.addEventListener("pointerleave",()=>{if(!htIn)return;htIn.style.setProperty("--ry","0deg");htIn.style.setProperty("--rx","0deg")},{passive:true,signal:ac.signal});
   }
  }
 }
 cleanHomeMotion=()=>{removeEventListener("scroll",onScroll);clearTimeout(introT);ac.abort()};
}
function scrollTo_(id){const el=document.getElementById(id);if(!el)return;el.scrollIntoView({block:id.startsWith("cat-")?"start":"center",behavior:"smooth"});if(id.startsWith("c-")){el.classList.add("hi");setTimeout(()=>el.classList.remove("hi"),1800)}}
function renderNav(r,cfg){
 const nav=document.getElementById("nav");if(!nav)return;
 const allowed=NAV.filter(n=>!(n[0]==="schedule"&&!cfg.show_schedule)&&!(n[0]==="gallery"&&!cfg.show_gallery));
 nav.innerHTML='<i class="ln"></i>'+allowed.map(n=>`<a href="#${n[0]}" class="${n[0]===r?"on":""}">${n[1]}</a>`).join("")+MORE.map((m,i)=>`<a class="nav-extra${i?"":" first"}" href="${m[1]}">${m[0]}</a>`).join("");
 navLens();
}
window.syncPublicNav=()=>{const h=location.hash.slice(1)||"home",cfg=window.SITE_CONFIG||{};const r=cfg.maintenance_mode?"home":h.startsWith("ev-")?"events":P[h]?h:"home";renderNav(r,cfg)};
let shownHash=null;
function mountRoute(html,h,r,cfg){
 const sameView=shownHash===location.hash,keepY=scrollY;shownHash=location.hash;
 const isAuth=!cfg.maintenance_mode&&(h==="login"||h==="register");
 document.body.classList.toggle("is-auth",isAuth);
 const app=document.getElementById("app"),foot=document.getElementById("foot");app.innerHTML=html;cancelAnimationFrame(timer);clearInterval(timer);
 if(window.SITE_DATA_OFFLINE){const n=document.createElement("p");n.className="site-data-warning";n.setAttribute("role","status");n.textContent="Live event settings are unavailable. Registration and account actions are paused until the database connection returns.";app.prepend(n)}
 const authBar=document.getElementById("auth-bar"),login=document.getElementById("login");if(authBar)authBar.hidden=!!cfg.maintenance_mode;else if(login)login.hidden=!!cfg.maintenance_mode;
 const nav=document.getElementById("nav"),allowed=NAV.filter(n=>!(n[0]==="schedule"&&!cfg.show_schedule)&&!(n[0]==="gallery"&&!cfg.show_gallery));nav.innerHTML='<i class="ln"></i>'+allowed.map(n=>`<a href="#${n[0]}" class="${n[0]===r?"on":""}"${n[0]===r?' aria-current="page"':""}>${n[1]}</a>`).join("")+'<span class="nav-x-h">More</span>'+NAV_MORE.map(m=>`<a class="nav-x" href="${m[0]}"${m[3]?` data-go="${m[3]}"`:""}>${m[1]}</a>`).join("");
 if(cfg.maintenance_mode){const p=app.querySelector(".maintenance .maint-msg");if(p)p.textContent=cfg.maintenance_message||"We will be back shortly."}
 else if(cfg.announcement_enabled&&cfg.announcement_text){const b=document.createElement("div");b.className="site-announcement";b.textContent=cfg.announcement_text;if(cfg.announcement_url&&/^https?:\/\//i.test(cfg.announcement_url)){const a=document.createElement("a");a.href=cfg.announcement_url;a.rel="noopener noreferrer";a.textContent="Details";b.append(" ",a)}app.prepend(b)}
 if(!cfg.maintenance_mode){for(const section of app.querySelectorAll("section")){const h2=section.querySelector("h2");if(!h2)continue;const text=h2.textContent.toLowerCase();if((!cfg.show_sponsors&&text.includes("partners and sponsors"))||(!cfg.show_faqs&&(text==="faq"||section.id==="home-faq"))||(!cfg.show_notices&&text.includes("notices")))section.hidden=true}}
 if(typeof renderPublicCMS==="function")renderPublicCMS();if(typeof window.mountPublicFeatures==="function")window.mountPublicFeatures();
 foot.hidden=!!cfg.maintenance_mode;
 const pageTitles={login:"Log in",register:"Register",my:"My profile",developers:"Developers",privacy:"Privacy policy","typing-exam":"Fast Typing Exam",cyberpass:"Cyber Pass",protocols:"Fest protocols",faq:"FAQ"};
 const evT=h.startsWith("ev-")?(EV.find(x=>x[0]===h.slice(3))||[])[1]:null;
 document.title=(h==="home"?"":(evT||pageTitles[h]||(NAV.find(n=>n[0]===r)||[0,h])[1])+" · ")+"SCPSC National Tech Carnival 1.0";
 if(app.querySelector("#tiles"))cd();if(typeof mountHome==="function")mountHome(app);document.dispatchEvent(new CustomEvent("ntc:route",{detail:{route:location.hash}}));lgScan();navLens();reveal();
 window.Loader?.endFirstLoad?.();
 if(pend){const target=pend;pend=null;scrollTo_(target)}else{window.scrollTo({top:sameView?keepY:0,behavior:"instant"});if(!sameView)requestAnimationFrame(()=>{if(scrollY>1)window.scrollTo({top:0,behavior:"instant"})})/* v2.17.1: a smooth scroll still running when the link was pressed could leave the new page a little way down */}/* a refresh of the same page (new settings, sign-in) keeps the visitor where they are */
}
function route(){if(window.SITE_CONFIG_READY!==true)return;const h=location.hash.slice(1)||"home";let r=h,html;const cfg=window.SITE_CONFIG||{};
 if(cfg.maintenance_mode){html=`<div class="maint"><div class="maint-in maintenance"><div class="boot-ring maint-ring"><img src="/public/icons/mark-transparent.webp" alt=""></div><p class="maint-k">SCPSC National Tech Carnival 1.0</p><h1>We’ll be back soon</h1><p class="maint-msg"></p><div class="maint-logos">${LOGO.map((src,i)=>`<span><img src="${src}" alt=""><small>${LOGOROLES[i]}</small><b>${LOGONAMES[i]}</b></span>`).join("")}</div><div class="maint-c"><a href="tel:${EMERG[0].phone}">Emergency: ${EMERG[0].name} · ${EMERG[0].display}</a><a href="mailto:${MAIL}">${MAIL}</a></div></div></div>`;r="home"}
 else if(h.startsWith("ev-")){html=P.detail(h.slice(3));r="events"}else{html=(P[h]||P.home)();if(!P[h])r="home"}
 if(!cfg.maintenance_mode&&((h==="schedule"&&!cfg.show_schedule)||(h==="gallery"&&!cfg.show_gallery)))html=`<div class="wrap pg"><h1>${h==="schedule"?"Schedule":"Gallery"}</h1><p class="lead">This section is temporarily unavailable.</p></div>`;
 const isAuth=!cfg.maintenance_mode&&(h==="login"||h==="register");
 const update=()=>mountRoute(html,h,r,cfg);if(!isAuth&&document.startViewTransition){try{const vt=document.startViewTransition(update);vt.ready?.catch(()=>{});vt.finished?.catch(()=>{});vt.updateCallbackDone?.catch(()=>{})}catch{update()}}else update()
}
let hdrSearchAC=null,evQuery="",evCat="all",evAttr="all";
function applyEventsFilter(){
 const root=document.querySelector(".events-page");if(!root)return;
 const q=evQuery.toLowerCase().replace(/\s+/g,"");
 const cards=[...root.querySelectorAll(".event-card")];
 let shown=0;
 cards.forEach(c=>{
  let ok=!q||(c.dataset.q||"").includes(q);
  if(ok&&evCat!=="all"&&c.dataset.category!==evCat)ok=false;
  if(ok&&evAttr!=="all"&&c.dataset[evAttr]!=="1")ok=false;
  c.hidden=!ok;if(ok)shown++;
 });
 const hasFilter=!!q||evCat!=="all"||evAttr!=="all";
 root.querySelectorAll("section.cat").forEach(s=>{const vis=s.querySelectorAll(".event-card:not([hidden])").length;s.hidden=hasFilter&&vis===0});
 const empty=document.getElementById("ev-empty");
 if(empty)empty.hidden=!hasFilter||shown>0;
}
function syncEvFilterUI(){
 const box=document.getElementById("ev-filters");if(!box)return;
 box.querySelectorAll("[data-ev-attr]").forEach(b=>{const on=(b.dataset.evAttr||"all")===evAttr;b.classList.toggle("active",on);b.setAttribute("aria-pressed",String(on))});
 const opts=[...box.querySelectorAll(".ev-cat-opt[data-ev-cat]")];
 let activeOpt=opts[0]||null;
 opts.forEach(o=>{const on=o.dataset.evCat===evCat;o.classList.toggle("active",on);o.setAttribute("aria-selected",String(on));if(on)activeOpt=o});
 const lbl=document.getElementById("ev-cat-cur-lbl"),ic=document.getElementById("ev-cat-cur-ic"),cnt=document.getElementById("ev-cat-cur-cnt");
 if(activeOpt&&lbl){
  const isAll=activeOpt.dataset.evCat==="all";
  lbl.textContent=isAll?"All categories":(activeOpt.dataset.name||"Category");
  if(cnt)cnt.textContent=isAll?String(EV.length):(activeOpt.dataset.count||"");
  if(ic){if(!isAll&&activeOpt.dataset.icon){ic.innerHTML=`<img src="${activeOpt.dataset.icon}" alt="" width="16" height="16">`;ic.hidden=false}else{ic.innerHTML="";ic.hidden=true}}
 }
}
function mountEventsNavSearch(onEvents){
 hdrSearchAC?.abort();hdrSearchAC=null;
 document.getElementById("hdr-search")?.remove();
 document.getElementById("hdr-sdrop")?.remove();
 evQuery="";evCat="all";evAttr="all";
 if(!onEvents){window.syncHdr?.();return}
 const hdr=document.querySelector("body>header"),wrap=hdr?.querySelector(".wrap"),bar=hdr?.querySelector(".bar"),authBar=document.getElementById("auth-bar");
 if(!hdr||!wrap||!bar||!authBar)return;
 const ac=new AbortController();hdrSearchAC=ac;const sig={signal:ac.signal};
 const iconSvg='<svg class="hdr-sic" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>';
 const host=document.createElement("div");host.className="hdr-search";host.id="hdr-search";
 host.innerHTML=`<div class="hdr-spill">${iconSvg}<input type="search" id="hdr-sq" placeholder="Search events" aria-label="Search events" autocomplete="off"><button type="button" class="hdr-sclr" id="hdr-sclr" aria-label="Clear search" hidden>×</button></div><button type="button" class="hdr-sbtn" id="hdr-sbtn" aria-label="Search events" aria-expanded="false" aria-controls="hdr-sdrop">${iconSvg}</button>`;
 bar.insertBefore(host,authBar);
 const drop=document.createElement("div");drop.className="hdr-sdrop";drop.id="hdr-sdrop";drop.hidden=true;
 drop.innerHTML=`<div class="hdr-sdpill">${iconSvg}<input type="search" id="hdr-msq" placeholder="Search events" aria-label="Search events" autocomplete="off"><button type="button" class="hdr-sclr" id="hdr-mclr" aria-label="Clear search" hidden>×</button><button type="button" class="hdr-sclose" id="hdr-sclose" aria-label="Close search">Close</button></div>`;
 wrap.append(drop);
 const sq=host.querySelector("#hdr-sq"),clr=host.querySelector("#hdr-sclr"),btn=host.querySelector("#hdr-sbtn");
 const msq=drop.querySelector("#hdr-msq"),mclr=drop.querySelector("#hdr-mclr"),mclose=drop.querySelector("#hdr-sclose");
 const evBox=document.getElementById("ev-filters"),evReset=document.getElementById("ev-reset");
 const catBtn=document.getElementById("ev-cat-btn"),catMenu=document.getElementById("ev-cat-menu"),catWrap=document.getElementById("ev-cat-dd");
 const setCatOpen=open=>{
  if(!catBtn||!catMenu)return;
  catMenu.hidden=!open;
  catBtn.setAttribute("aria-expanded",String(open));
  if(open){const cur=catMenu.querySelector('.ev-cat-opt[aria-selected="true"]')||catMenu.querySelector('.ev-cat-opt');cur?.focus()}
 };
 const selectCat=val=>{evCat=val||"all";syncEvFilterUI();applyEventsFilter();setCatOpen(false);catBtn?.focus()};
 const setVal=(v,src)=>{
  evQuery=v;
  if(sq&&src!==sq)sq.value=v;
  if(msq&&src!==msq)msq.value=v;
  const has=v.length>0;
  if(clr)clr.hidden=!has;
  if(mclr)mclr.hidden=!has;
  applyEventsFilter();
 };
 const resetAll=()=>{evCat="all";evAttr="all";setCatOpen(false);setVal("",null);syncEvFilterUI()};
 if(evBox){
  const segBtns=[...evBox.querySelectorAll(".ev-seg-btn[data-ev-attr]")];
  evBox.addEventListener("click",e=>{
   const attrBtn=e.target.closest("[data-ev-attr]");
   if(attrBtn){
    const k=attrBtn.dataset.evAttr||"all";
    evAttr=(k!=="all"&&evAttr===k)?"all":k;
    syncEvFilterUI();applyEventsFilter();return;
   }
   const opt=e.target.closest(".ev-cat-opt[data-ev-cat]");
   if(opt){selectCat(opt.dataset.evCat);return}
  },sig);
  evBox.addEventListener("keydown",e=>{
   const segBtn=e.target.closest(".ev-seg-btn[data-ev-attr]");
   if(segBtn&&["ArrowLeft","ArrowRight","Home","End"].includes(e.key)){
    e.preventDefault();
    const idx=segBtns.indexOf(segBtn);
    const next=e.key==="Home"?0:e.key==="End"?segBtns.length-1:e.key==="ArrowRight"?(idx+1)%segBtns.length:(idx-1+segBtns.length)%segBtns.length;
    segBtns[next]?.focus();
   }
  },sig);
 }
 if(catBtn&&catMenu&&catWrap){
  const opts=[...catMenu.querySelectorAll(".ev-cat-opt")];
  catBtn.addEventListener("click",e=>{e.stopPropagation();setCatOpen(catMenu.hidden)},sig);
  catBtn.addEventListener("keydown",e=>{
   if(["ArrowDown","ArrowUp","Enter"," "].includes(e.key)){e.preventDefault();setCatOpen(true)}
  },sig);
  catMenu.addEventListener("keydown",e=>{
   const idx=opts.indexOf(document.activeElement);
   if(e.key==="Escape"){e.preventDefault();setCatOpen(false);catBtn.focus()}
   else if(e.key==="ArrowDown"){e.preventDefault();opts[(idx+1)%opts.length]?.focus()}
   else if(e.key==="ArrowUp"){e.preventDefault();opts[(idx-1+opts.length)%opts.length]?.focus()}
   else if(e.key==="Home"){e.preventDefault();opts[0]?.focus()}
   else if(e.key==="End"){e.preventDefault();opts[opts.length-1]?.focus()}
   else if(e.key==="Enter"||e.key===" "){e.preventDefault();const cur=opts[idx>=0?idx:0];if(cur)selectCat(cur.dataset.evCat)}
   else if(e.key==="Tab"){setCatOpen(false)}
  },sig);
  document.addEventListener("click",e=>{if(!catMenu.hidden&&!catWrap.contains(e.target))setCatOpen(false)},sig);
 }
 if(evReset)evReset.addEventListener("click",resetAll,sig);
 const setDrop=open=>{
  if(open&&hdr.classList.contains("open")){hdr.classList.remove("open");document.getElementById("menu")?.setAttribute("aria-expanded","false")}
  drop.hidden=!open;
  btn.setAttribute("aria-expanded",String(open));
  window.syncHdr?.();
  if(open)requestAnimationFrame(()=>msq.focus());
 };
 sq.addEventListener("input",()=>setVal(sq.value,sq),sig);
 msq.addEventListener("input",()=>setVal(msq.value,msq),sig);
 clr.addEventListener("click",()=>{setVal("",null);sq.focus()},sig);
 mclr.addEventListener("click",()=>{setVal("",null);msq.focus()},sig);
 sq.addEventListener("keydown",e=>{if(e.key==="Escape"&&evQuery){e.preventDefault();setVal("",null)}},sig);
 msq.addEventListener("keydown",e=>{if(e.key==="Escape"){e.preventDefault();if(evQuery)setVal("",null);setDrop(false);btn.focus()}},sig);
 btn.addEventListener("click",e=>{e.stopPropagation();setDrop(drop.hidden)},sig);
 mclose.addEventListener("click",()=>{setDrop(false);btn.focus()},sig);
 document.addEventListener("click",e=>{if(!drop.hidden&&!drop.contains(e.target)&&!btn.contains(e.target))setDrop(false)},sig);
 syncEvFilterUI();
 window.syncHdr?.();
}
function mountGallery(){
 const pg=document.querySelector(".gal-pg");if(!pg)return;
 pg.querySelectorAll(".gi img").forEach(im=>{
  const fig=im.closest(".gi");
  const done=()=>{fig?.classList.remove("sk");fig?.removeAttribute("aria-busy")};
  if(im.complete)done();
  else{im.addEventListener("load",done,{once:true});im.addEventListener("error",done,{once:true})}
 });
 if(pg.dataset.lbBound)return;pg.dataset.lbBound="1";
 const btns=[...pg.querySelectorAll(".gi[data-gal-full]")];
 pg.addEventListener("click",e=>{
  const b=e.target.closest(".gi[data-gal-full]");if(!b)return;
  let idx=btns.indexOf(b);if(idx<0)return;
  document.getElementById("gal-lb")?.remove();
  const d=document.createElement("dialog");d.id="gal-lb";d.className="gal-lb";
  d.innerHTML='<button type="button" class="gal-lb-x" aria-label="Close">×</button><button type="button" class="gal-lb-nav prev" aria-label="Previous photo">‹</button><figure class="gal-lb-fig"><img alt=""><figcaption></figcaption></figure><button type="button" class="gal-lb-nav next" aria-label="Next photo">›</button>';
  const im=d.querySelector("img"),cap=d.querySelector("figcaption"),pv=d.querySelector(".prev"),nx=d.querySelector(".next");
  const show=i=>{idx=(i+btns.length)%btns.length;const t=btns[idx];im.src=t.dataset.galFull;im.alt=t.dataset.galAlt||"";cap.textContent=`${idx+1} / ${btns.length} · ${t.dataset.galAlt||""}`};
  d.querySelector(".gal-lb-x").onclick=()=>d.close();
  pv.onclick=()=>show(idx-1);nx.onclick=()=>show(idx+1);
  d.addEventListener("click",ev=>{if(ev.target===d)d.close()});
  d.addEventListener("keydown",ev=>{if(ev.key==="ArrowLeft")show(idx-1);else if(ev.key==="ArrowRight")show(idx+1)});
  d.addEventListener("close",()=>d.remove());
  document.body.append(d);show(idx);d.showModal();
 });
}
document.addEventListener("ntc:route",e=>{
 const h=String(e.detail?.route||location.hash).replace(/^#/,"")||"home";
 const cfg=window.SITE_CONFIG||{};
 mountEventsNavSearch(!cfg.maintenance_mode&&h==="events");
 applyEventsFilter();
 if(!cfg.maintenance_mode&&h==="gallery")mountGallery();
});
document.addEventListener("click",e=>{const go=e.target.closest("[data-go]");if(go){if(location.hash.slice(1)==="events"){e.preventDefault();scrollTo_(go.dataset.go)}else pend=go.dataset.go}});
addEventListener("hashchange",route);route();
/* Global --hdr-h tracker so pinned sections and sticky bars never sit under the navbar */
(()=>{const hdr=document.querySelector("body>header");if(!hdr)return;const syncHdr=()=>{const b=hdr.getBoundingClientRect().bottom;document.documentElement.style.setProperty("--hdr-h",Math.max(48,Math.ceil(b))+"px")};window.syncHdr=syncHdr;syncHdr();if(typeof ResizeObserver==="function"){const hro=new ResizeObserver(syncHdr);hro.observe(hdr);const bar=hdr.querySelector(".bar");if(bar)hro.observe(bar)}addEventListener("resize",syncHdr,{passive:true});if(window.visualViewport)window.visualViewport.addEventListener("resize",syncHdr,{passive:true})})();
(()=>{const header=document.querySelector("header"),button=document.createElement("button");button.type="button";button.id="menu";button.className="btn o sm";button.textContent="Menu";button.setAttribute("aria-controls","nav");let raf=0;const syncScroll=()=>{raf=0;const p=header.classList.contains("open")?0:Math.min(1,Math.max(0,scrollY/120));header.style.setProperty("--sp",p.toFixed(3));header.classList.toggle("scrolled",p>.15);window.syncHdr?.()};const onScroll=()=>{if(!raf)raf=requestAnimationFrame(syncScroll)};const set=open=>{header.classList.toggle("open",open);button.setAttribute("aria-expanded",String(open));syncScroll()};button.onclick=()=>set(!header.classList.contains("open"));set(false);header.querySelector(".bar").prepend(button);addEventListener("scroll",onScroll,{passive:true});addEventListener("hashchange",()=>set(false));document.getElementById("nav").addEventListener("click",e=>{if(e.target.closest("a"))set(false)});addEventListener("keydown",e=>{if(e.key==="Escape")set(false)});document.addEventListener("click",e=>{if(!header.contains(e.target))set(false)})})();

document.addEventListener("click",e=>{if(e.target.closest("[data-rules]"))document.getElementById("event-rules")?.scrollIntoView({block:"start",behavior:matchMedia("(prefers-reduced-motion:reduce)").matches?"auto":"smooth"})});
(()=>{let spotRaf=0,spotTarget=null,spotX=0,spotY=0;document.addEventListener("pointermove",e=>{if(e.pointerType==="touch")return;const c=e.target.closest?.(".spot");if(!c)return;spotTarget=c;spotX=e.clientX;spotY=e.clientY;if(!spotRaf)spotRaf=requestAnimationFrame(()=>{spotRaf=0;if(!spotTarget?.isConnected)return;const r=spotTarget.getBoundingClientRect();spotTarget.style.setProperty("--mx",spotX-r.left+"px");spotTarget.style.setProperty("--my",spotY-r.top+"px")})},{passive:true})})();
document.addEventListener("click",e=>{if(e.target.closest("[data-account]")){const chip=document.getElementById("profile-chip");location.hash=chip&&!chip.hidden?"#my":"#register"}if(e.target.closest("[data-club-apply]")){if(P.club)location.hash="#club";else{location.hash="#contact";window.GlassUI?.toast?.("Send your club details via the Contact page to apply as a partner club.",{duration:3600})}}});
/* "More" dropdown (desktop) – a disclosure button; links come from MORE in pages.js */
(()=>{const wrap=document.getElementById("more"),btn=document.getElementById("more-btn"),menu=document.getElementById("more-menu");if(!wrap||!btn||!menu)return;
 menu.innerHTML=MORE.map(m=>`<a href="${m[1]}">${m[0]}</a>`).join("");
 const set=o=>{menu.hidden=!o;btn.setAttribute("aria-expanded",String(o))};set(false);
 btn.addEventListener("click",()=>set(menu.hidden));
 menu.addEventListener("click",e=>{if(e.target.closest("a"))set(false)});
 document.addEventListener("click",e=>{if(!wrap.contains(e.target))set(false)});
 wrap.addEventListener("focusout",e=>{if(e.relatedTarget&&!wrap.contains(e.relatedTarget))set(false)});
 addEventListener("keydown",e=>{if(e.key==="Escape"&&!menu.hidden){set(false);btn.focus()}});
 addEventListener("hashchange",()=>set(false))})();
/* Back-to-top button: appears after scrolling, scrolls smoothly unless reduced motion is requested */
(()=>{const b=document.getElementById("totop");if(!b)return;let raf=0;const sync=()=>{raf=0;const max=Math.max(1,document.documentElement.scrollHeight-innerHeight);b.hidden=scrollY<400;b.style.setProperty("--p",Math.min(100,Math.max(0,scrollY/max*100)).toFixed(1))};const onScroll=()=>{if(!raf)raf=requestAnimationFrame(sync)};
 addEventListener("scroll",onScroll,{passive:true});sync();
 b.addEventListener("click",()=>scrollTo({top:0,behavior:matchMedia("(prefers-reduced-motion:reduce)").matches?"auto":"smooth"}))})();
/* Fail-safe: if live settings (Supabase) never arrive, render the site anyway with safe defaults */
window.bootOffline=function(){if(window.SITE_CONFIG_READY===true)return;window.SITE_CONFIG={maintenance_mode:false,registrations_open:true,volunteer_apps_open:true,ca_apps_open:true,results_public:false,show_schedule:true,show_gallery:true,show_sponsors:true,show_faqs:true,show_notices:true,show_certificate_verification:false};window.PUBLIC_CMS=window.PUBLIC_CMS||{};window.SITE_DATA_OFFLINE=true;window.SITE_CONFIG_READY=true;route()};
