function parts(t){const d=t-Date.now();if(d<=0)return null;const r=Math.floor(d/1e3);return[Math.floor(r/86400),Math.floor(r%86400/3600),Math.floor(r%3600/60),r%60]}
function cd(){clearInterval(timer);const U=["Days","Hours","Minutes","Seconds"];$("#tiles").innerHTML=U.map(u=>`<div class="tile"><div class="fl"><div class="t"><span>00</span></div><div class="b"><span>00</span></div><div class="f"><div class="ff"><span>00</span></div><div class="fb"><span>00</span></div></div></div><small>${u}</small></div>`).join("");
 const fl=[...document.querySelectorAll(".fl")],old=[];
 const set=(f,s,v)=>{f.querySelector(s).textContent=v},all=(f,v)=>["t","b","ff","fb"].forEach(c=>set(f,"."+c+" span",v));
 const tick=()=>{const cfg=window.SITE_CONFIG||{},start=cfg.event_start?new Date(cfg.event_start):START,v=parts(start);
  $("#cdm").textContent=cfg.registrations_open?(cfg.registration_deadline?"Registration closes "+new Date(cfg.registration_deadline).toLocaleString():"Registration is open"):v?"The carnival starts "+start.toLocaleDateString():"The carnival is live";
  const vals=v||[0,0,0,0];
  fl.forEach((f,i)=>{const s=String(vals[i]).padStart(2,"0"),p=old[i];if(p===s)return;old[i]=s;
   if(p===undefined){all(f,s);return}
   clearTimeout(f._t);set(f,".t span",s);set(f,".b span",p);set(f,".ff span",p);set(f,".fb span",s);
   f.classList.remove("go");void f.offsetWidth;f.classList.add("go");
   f._t=setTimeout(()=>{all(f,s);f.classList.remove("go")},620)})};
 tick();timer=setInterval(tick,1000)}
