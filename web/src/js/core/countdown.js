function parts(t){const d=t-Date.now();if(d<=0)return null;const r=Math.floor(d/1e3);return[Math.floor(r/86400),Math.floor(r%86400/3600),Math.floor(r%3600/60),r%60]}
function cd(){
 clearInterval(timer);
 const U=["Days","Hours","Minutes","Seconds"],clk=$("#tiles");
 if(!clk)return;
 const digit=c=>`<span class="dg"><s aria-hidden="true">8</s><i>${c}</i></span>`;
 clk.innerHTML=U.map((u,i)=>`${i?'<b class="clk-sep" aria-hidden="true"><i></i><i></i></b>':""}<div class="clk-u" data-u="${i}"><div class="clk-d" aria-hidden="true">${digit("0")+digit("0")}</div><small>${u}</small></div>`).join("");
 const units=[...clk.querySelectorAll(".clk-d")];
 const setDigit=(span,ch)=>{
  const cur=span.querySelector("i:not(.out)");
  if(cur&&cur.textContent===ch)return;
  const n=document.createElement("i");n.textContent=ch;
  if(cur){n.className="in";cur.classList.add("out");setTimeout(()=>cur.remove(),420)}
  span.append(n);
 };
 const setUnit=(box,str)=>{
  let spans=[...box.children];
  while(spans.length<str.length){box.insertAdjacentHTML("afterbegin",digit("0"));spans=[...box.children]}
  while(spans.length>str.length){spans[0].remove();spans=[...box.children]}
  spans.forEach((sp,j)=>setDigit(sp,str[j]));
 };
 const sr=document.getElementById("cd-sr");
 const DEFAULT_END=new Date("2027-02-06T20:00:00+06:00");
 let lastSr="";
 const tick=()=>{
  if(!clk.isConnected){clearInterval(timer);return}
  const cfg=window.SITE_CONFIG||{},now=Date.now();
  const opens=typeof REG!=="undefined"?REG:new Date("2026-12-15T00:00:00+06:00");
  const start=cfg.event_start?new Date(cfg.event_start):(typeof START!=="undefined"?START:new Date("2027-02-04T09:00:00+06:00"));
  const closes=cfg.registration_deadline?new Date(cfg.registration_deadline):null;
  const end=DEFAULT_END.getTime()>start.getTime()?DEFAULT_END:new Date(start.getTime()+3*86400e3);
  let target=start;
  if(now>end.getTime())target=null;
  else if(now>=start.getTime())target=end;
  else if(cfg.registrations_open)target=(closes&&closes.getTime()>now)?closes:start;
  else if(now<opens.getTime())target=opens;
  const v=target?parts(target):null;
  const vals=v||[0,0,0,0];
  units.forEach((box,i)=>setUnit(box,String(vals[i]).padStart(2,"0")));
  clk.classList.toggle("urgent",!!v&&vals[0]===0);
  const s=v?`${vals[0]} days, ${vals[1]} hours and ${vals[2]} minutes left`:"";
  if(sr&&s!==lastSr){lastSr=s;sr.textContent=s}
 };
 tick();
 timer=setInterval(tick,1000);
}
