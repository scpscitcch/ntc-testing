/* NTC 1.0 v2 — Events page: search, track filter and quick filters */
document.addEventListener("ntc:route",()=>{const root=document.querySelector(".evp");if(!root)return;
 const q=root.querySelector("#evp-q"),cards=[...root.querySelectorAll(".evc")],secs=[...root.querySelectorAll(".evp-cat")],count=root.querySelector("#evp-count"),empty=root.querySelector("#evp-empty"),bar=root.querySelector("#evp-bar");
 const st={cat:"all",q:"",quick:new Set()};
 const apply=()=>{let n=0;const words=st.q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  cards.forEach(c=>{const ok=(st.cat==="all"||c.dataset.category===st.cat)&&words.every(w=>c.dataset.q.includes(w))&&[...st.quick].every(k=>c.dataset[k]==="true");c.hidden=!ok;if(ok)n++});
  secs.forEach(s=>{const vis=s.querySelectorAll(".evc:not([hidden])").length,total=s.querySelectorAll(".evc").length;s.hidden=total>0&&!vis||(st.cat!=="all"&&s.dataset.eventSection!==st.cat);const nb=s.querySelector(".evp-n");if(nb)nb.textContent=vis+(vis===1?" event":" events")});
  const filtered=st.cat!=="all"||words.length||st.quick.size;count.textContent=filtered?`${n} of ${cards.length} events match`:`Showing all ${n} events`;
  empty.hidden=n>0;
  root.querySelectorAll("[data-f-cat]").forEach(b=>{const on=b.dataset.fCat===st.cat;b.classList.toggle("on",on);b.setAttribute("aria-pressed",String(on))});
  root.querySelectorAll("[data-f-q]").forEach(b=>{const on=st.quick.has(b.dataset.fQ);b.classList.toggle("on",on);b.setAttribute("aria-pressed",String(on))})};
 const toTop=()=>{const y=root.getBoundingClientRect().top+scrollY-90;if(scrollY>y+10)scrollTo({top:y,behavior:matchMedia("(prefers-reduced-motion:reduce)").matches?"auto":"smooth"})};
 q.addEventListener("input",()=>{st.q=q.value;apply()});
 root.addEventListener("click",e=>{const c=e.target.closest("[data-f-cat]"),k=e.target.closest("[data-f-q]"),x=e.target.closest("[data-f-clear]");
  if(c){st.cat=c.dataset.fCat;apply();toTop();c.scrollIntoView({block:"nearest",inline:"center"})}
  if(k){const v=k.dataset.fQ;if(st.quick.has(v))st.quick.delete(v);else{st.quick.add(v);if(v==="solo")st.quick.delete("team");if(v==="team")st.quick.delete("solo")}apply();toTop()}
  if(x){st.cat="all";st.q="";q.value="";st.quick.clear();apply()}});
 const stick=()=>{if(!bar.isConnected){removeEventListener("scroll",stick);return}bar.classList.toggle("stuck",bar.getBoundingClientRect().top<=parseFloat(getComputedStyle(bar).top)+1&&scrollY>100)};addEventListener("scroll",stick,{passive:true});stick();
 apply()});
