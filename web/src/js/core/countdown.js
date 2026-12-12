/* NTC 1.0 v2 — multi-milestone countdown.
   Three milestones are always shown (registration opens, registration closes, carnival begins);
   the big flip clock follows whichever one matters right now. */
function parts(t){const d=t-nowMs();if(d<=0)return null;const r=Math.floor(d/1e3);return[Math.floor(r/86400),Math.floor(r%86400/3600),Math.floor(r%3600/60),r%60]}
function cd(){cancelAnimationFrame(timer);const U=["Days","Hours","Minutes","Seconds"],clk=$("#tiles");if(!clk)return;
 const digit=c=>`<span class="dg"><s aria-hidden="true">8</s><i>${c}</i></span>`;
 clk.innerHTML=U.map((u,i)=>`${i?'<b class="clk-sep" aria-hidden="true"><i></i><i></i></b>':""}<div class="clk-u" data-u="${i}"><div class="clk-d" aria-hidden="true">${digit("0")+digit("0")}</div><small>${u}</small></div>`).join("");
 const units=[...clk.querySelectorAll(".clk-d")];
 const setDigit=(span,ch)=>{const cur=span.querySelector("i:not(.out)");if(cur&&cur.textContent===ch)return;const n=document.createElement("i");n.textContent=ch;if(cur){n.className="in";cur.classList.add("out");setTimeout(()=>cur.remove(),420)}span.append(n)};
 const setUnit=(box,str)=>{let spans=[...box.children];while(spans.length<str.length){box.insertAdjacentHTML("afterbegin",digit("0"));spans=[...box.children]}while(spans.length>str.length){spans[0].remove();spans=[...box.children]}spans.forEach((sp,j)=>setDigit(sp,str[j]))};
 const MS=[["opens","Registration opens","Opened"],["closes","Registration closes","Closed"],["start","Carnival begins","Started"]];
 const msBox=document.getElementById("cd-ms"),cta=document.getElementById("cd-cta"),ph=document.getElementById("cd-phase"),sr=document.getElementById("cd-sr");
 if(msBox)msBox.innerHTML=MS.map((m,i)=>`<div class="ms" data-ms="${m[0]}"><div class="ms-top"><span class="ms-n">0${i+1}</span><small>${m[1]}</small></div><b class="ms-date"></b><span class="ms-left"></span><span class="ms-bar" aria-hidden="true"><i></i></span></div>`).join("");
 const short=t=>{const v=parts(t);if(!v)return"";return v[0]>0?`in ${v[0]}d ${v[1]}h`:v[1]>0?`in ${v[1]}h ${v[2]}m`:`in ${v[2]}m ${v[3]}s`};
 const COPY={
  pre:["Registration opens in",w=>`Registration opens on ${fmtDhaka(w.opens)}. Create your account now so you're ready.`],
  open:["Registration closes in",w=>`Registration is open until ${fmtDhaka(w.closes)}.`],
  closed:["The carnival starts in",w=>`Online registration has closed. See you on campus on ${fmtDhaka(w.start,{day:"numeric",month:"long"})}.`],
  live:["The carnival is live · ends in",()=>"Happening now at SCPSC, Savar Cantonment."],
  over:["NTC 1.0 has wrapped up",()=>"Thank you to every participant, volunteer, partner and guest."]};
 const CTA={
  pre:()=>`${(window.SITE_CONFIG||{}).notify_open===false?"":`<form class="notify" id="notify-form" novalidate><label class="sr-only" for="notify-email">Email address</label><input id="notify-email" name="email" type="email" inputmode="email" autocomplete="email" maxlength="200" placeholder="Your email address" required><button class="btn" type="submit">Notify me</button><p class="notify-msg" role="status" aria-live="polite"></p></form>`}<p class="cta-alt">or <a href="#register">create your account now</a> — registration for events opens on ${fmtDhaka(when().opens,{day:"numeric",month:"short"})}.</p>`,
  open:()=>`<div class="row"><a class="btn" href="#events">Register for an event</a><a class="btn o" href="#register">Create an account</a></div>`,
  closed:()=>`<div class="row"><a class="btn" href="#schedule">See the schedule</a><a class="btn o" href="#events">Explore events</a></div>`,
  live:()=>`<div class="row"><a class="btn" href="#schedule">Today's schedule</a><a class="btn o" href="#events">Results by event</a></div>`,
  over:()=>`<div class="row"><a class="btn" href="#gallery">See the gallery</a><a class="btn o" href="/verify/">Verify a certificate</a></div>`};
 const FOCUS={pre:"opens",open:"closes",closed:"start",live:"start",over:""};
 let lastPhase=null,lastSr="",lastSec=-1;
 const tick=()=>{if(!clk.isConnected){cancelAnimationFrame(timer);return}const w=when(),p=phase(),now=nowMs(),target=p==="pre"?w.opens:p==="open"?w.closes:p==="closed"?w.start:p==="live"?w.end:null,v=target?parts(target):null;
  if(p!==lastPhase){lastPhase=p;if(ph)ph.textContent=COPY[p][0];const cdm=$("#cdm");if(cdm)cdm.textContent=COPY[p][1](w);if(cta)cta.innerHTML=CTA[p]();clk.hidden=p==="over";const sec=document.getElementById("countdown");if(sec)sec.dataset.phase=p}
  const base={opens:new Date(DATES.launch),closes:w.opens,start:w.closes};
  msBox?.querySelectorAll(".ms").forEach(el=>{const k=el.dataset.ms,t=w[k],done=now>=t.getTime(),m=MS.find(x=>x[0]===k),b0=+base[k],pct=done?100:Math.max(0,Math.min(100,(now-b0)/(t-b0)*100));
   el.classList.toggle("is-now",FOCUS[p]===k);el.classList.toggle("is-done",done);
   el.querySelector(".ms-date").textContent=fmtDhaka(t);el.querySelector(".ms-left").textContent=done?"✓ "+m[2]:short(t);el.style.setProperty("--pct",pct.toFixed(2)+"%")});
  const vals=v||[0,0,0,0];
  units.forEach((box,i)=>setUnit(box,String(vals[i]).padStart(2,"0")));
  clk.classList.toggle("urgent",!!v&&vals[0]===0);
  const s=v?`${vals[0]} days, ${vals[1]} hours and ${vals[2]} minutes left`:"";if(sr&&s!==lastSr){lastSr=s;sr.textContent=s}};
 const loop=()=>{if(!clk.isConnected){timer=0;return}const sec=Math.floor(nowMs()/1e3);if(sec!==lastSec){lastSec=sec;tick()}timer=requestAnimationFrame(loop)};
 tick();lastSec=Math.floor(nowMs()/1e3);timer=requestAnimationFrame(loop)}

/* "Notify me" sign-up (works on any page that renders #notify-form) */
document.addEventListener("submit",async e=>{const f=e.target.closest("#notify-form");if(!f)return;e.preventDefault();
 const msg=f.querySelector(".notify-msg"),btn=f.querySelector("button"),email=f.email.value.trim();
 if(!/^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/.test(email)){msg.textContent="Enter a valid email address.";msg.dataset.state="bad";f.email.focus();return}
 const sb=window.NTC_SB;if(!sb){msg.textContent="Can't reach the server right now. Please try again shortly.";msg.dataset.state="bad";return}
 btn.disabled=true;msg.textContent="Adding you to the list…";msg.dataset.state="";
 const {error}=await sb.rpc("subscribe_notify",{p_email:email,p_name:""});
 btn.disabled=false;
 if(error){msg.textContent=(error.message||"Something went wrong").replace(/^.*?: /,"");msg.dataset.state="bad";return}
 f.reset();msg.textContent="You're on the list. We'll email you when registration opens.";msg.dataset.state="ok"});
