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
function mountRoute(html,h,r,cfg){
 const isAuth=!cfg.maintenance_mode&&(h==="login"||h==="register");
 document.body.classList.toggle("is-auth",isAuth);
 const app=document.getElementById("app"),foot=document.getElementById("foot");app.innerHTML=html;clearInterval(timer);
 if(window.SITE_DATA_OFFLINE){const n=document.createElement("p");n.className="site-data-warning";n.setAttribute("role","status");n.textContent="Live event settings are unavailable. Registration and account actions are paused until the database connection returns.";app.prepend(n)}
 const authBar=document.getElementById("auth-bar"),login=document.getElementById("login");if(authBar)authBar.hidden=!!cfg.maintenance_mode;else if(login)login.hidden=!!cfg.maintenance_mode;
 renderNav(r,cfg);
 if(cfg.maintenance_mode){const p=app.querySelector(".maintenance p");if(p)p.textContent=cfg.maintenance_message||"We will be back shortly."}
 else if(cfg.announcement_enabled&&cfg.announcement_text){const b=document.createElement("div");b.className="site-announcement";b.textContent=cfg.announcement_text;if(cfg.announcement_url&&/^https?:\/\//i.test(cfg.announcement_url)){const a=document.createElement("a");a.href=cfg.announcement_url;a.rel="noopener noreferrer";a.textContent="Details";b.append(" ",a)}app.prepend(b)}
 if(!cfg.maintenance_mode){for(const section of app.querySelectorAll("section")){const h2=section.querySelector("h2");if(!h2)continue;const text=h2.textContent.toLowerCase();if((!cfg.show_sponsors&&text.includes("partners and sponsors"))||(!cfg.show_faqs&&text==="faq")||(!cfg.show_notices&&text.includes("notices")))section.hidden=true}}
 if(typeof renderPublicCMS==="function")renderPublicCMS();if(typeof window.mountPublicFeatures==="function")window.mountPublicFeatures();
 foot.hidden=!!cfg.maintenance_mode;
 const pageTitles={login:"Log in",register:"Register",my:"Profile",cyberpass:"Cyber Pass",faq:"FAQ",developers:"Developers",privacy:"Privacy policy","typing-exam":"Fast Typing Exam"};
 document.title=(h==="home"?"":(pageTitles[h]||(NAV.find(n=>n[0]===r)||[0,h])[1])+" · ")+"SCPSC NATIONAL TECH CARNIVAL 1.0";
 if(app.querySelector("#tiles"))cd();mountHomeMotion();lgScan();dock();reveal();
 window.Loader?.endFirstLoad?.();
 if(pend){const target=pend;pend=null;scrollTo_(target)}else window.scrollTo({top:0,behavior:"instant"})
}
function route(){if(window.SITE_CONFIG_READY!==true)return;const h=location.hash.slice(1)||"home";let r=h,html;const cfg=window.SITE_CONFIG||{};
 if(cfg.maintenance_mode){html=`<div class="wrap pg pre"><div class="box maintenance"><h1>We’ll be back soon</h1><p></p></div></div>`;r="home"}
 else if(h.startsWith("ev-")){const slug=h.slice(3);html=P.detail(slug);r=slug.startsWith("quiz-")||slug==="it-olympiad"?"events":"events"}else{html=(P[h]||P.home)();if(!P[h])r="home"}
 if(!cfg.maintenance_mode&&((h==="schedule"&&!cfg.show_schedule)||(h==="gallery"&&!cfg.show_gallery)))html=`<div class="wrap pg"><h1>${h==="schedule"?"Schedule":"Gallery"}</h1><p class="lead">This section is temporarily unavailable.</p></div>`;
 const isAuth=!cfg.maintenance_mode&&(h==="login"||h==="register");
 const update=()=>mountRoute(html,h,r,cfg);if(!isAuth&&document.startViewTransition){try{const vt=document.startViewTransition(update);vt.ready?.catch(()=>{});vt.finished?.catch(()=>{});vt.updateCallbackDone?.catch(()=>{})}catch{update()}}else update()
}
document.addEventListener("click",e=>{const go=e.target.closest("[data-go]"),dock=e.target.closest(".strip [data-cat]");if(go){const cur=location.hash.slice(1);if(cur==="events"||cur==="faq"){e.preventDefault();scrollTo_(go.dataset.go)}else pend=go.dataset.go}if(dock){const strip=dock.closest(".strip");strip.querySelectorAll("button[data-cat]").forEach(b=>{const active=b===dock;b.classList.toggle("on",active);b.setAttribute("aria-current",active?"true":"false")});scrollTo_("cat-"+dock.dataset.cat)}});
addEventListener("hashchange",route);route();
(()=>{const header=document.querySelector("header"),button=document.createElement("button");button.type="button";button.id="menu";button.className="btn o sm";button.textContent="Menu";button.setAttribute("aria-controls","nav");let raf=0;const syncScroll=()=>{raf=0;const p=header.classList.contains("open")?0:Math.min(1,Math.max(0,scrollY/120));header.style.setProperty("--sp",p.toFixed(3));header.classList.toggle("scrolled",p>.15)};const onScroll=()=>{if(!raf)raf=requestAnimationFrame(syncScroll)};const set=open=>{header.classList.toggle("open",open);button.setAttribute("aria-expanded",String(open));syncScroll()};button.onclick=()=>set(!header.classList.contains("open"));set(false);header.querySelector(".bar").prepend(button);addEventListener("scroll",onScroll,{passive:true});addEventListener("hashchange",()=>set(false));document.getElementById("nav").addEventListener("click",e=>{if(e.target.closest("a"))set(false)});addEventListener("keydown",e=>{if(e.key==="Escape")set(false)});document.addEventListener("click",e=>{if(!header.contains(e.target))set(false)})})();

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
