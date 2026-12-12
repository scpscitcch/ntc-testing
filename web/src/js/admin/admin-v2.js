// v2 admin polish (additive only): brand, menu search, phone-friendly tables.
(()=>{
const out=document.getElementById("out");if(!out)return;
document.title="Admin · NTC 1.0";
const KEYS={overview:"dashboard home stats overview",participants:"participants students people profiles search directory",controls:"ban suspend team roster leader controls",duplicates:"duplicate merge schools institutions",payments:"payment queue bkash nagad rocket trx transaction money fee verify",promos:"promo code discount coupon",refunds:"refund money back",cyberpass:"cyber pass quiz",["event-setup"]:"segments events fees teams rules add competition setup",segments:"marks scores ranking winners results",judging:"lock marks tiebreak judging",["typing-rankings"]:"typing exam speed rankings",certificates:"certificate issue verify",volunteers:"volunteers applications shifts kit",cas:"ca campus ambassadors referral codes",["gate-pass"]:"qr scan scanner entry gate pass",checkin:"attendance check-in checkin desk",walkins:"walk-in walkin offline cash roster",site:"site controls switches maintenance registration dates opens deadline announcement payment numbers teaser video",cms:"website cms content pages faq sponsors notices gallery schedule",notifications:"notify message push alert notifications",support:"help tickets messages contact support inbox",bulk:"export csv backup bulk import",trash:"deleted restore trash",security:"sessions logout revoke security",admins:"accounts roles users organizers admin access",audit:"history log changes audit"};
const norm=s=>String(s||"").toLowerCase().replace(/\s+/g," ").trim();
function brand(side){const b=side.querySelector(".admin-brand");if(!b||b.dataset.v2)return;b.dataset.v2="1";
 b.replaceChildren(Object.assign(document.createElement("img"),{className:"brand-logo",src:"/public/images/logos/scpsc-it-club.png",alt:"",width:36,height:36}),
  Object.assign(document.createElement("span"),{innerHTML:"<b>NTC 1.0</b><small>Admin console</small>"}))}
function search(side){if(side.querySelector(".nav-search"))return;const nav=side.querySelector(".admin-nav");if(!nav)return;
 const wrap=document.createElement("div");wrap.className="nav-search";
 const inp=Object.assign(document.createElement("input"),{type:"search",placeholder:"Search pages",autocomplete:"off",spellcheck:false});
 inp.setAttribute("aria-label","Search admin pages");
 const kbd=Object.assign(document.createElement("kbd"),{textContent:"/"});kbd.setAttribute("aria-hidden","true");
 const results=Object.assign(document.createElement("div"),{className:"nav-results",hidden:true});
 wrap.append(inp,kbd);nav.before(wrap);nav.after(results);
 const apply=()=>{const q=norm(inp.value),secs=window.AdminNav?.sections||[];wrap.classList.toggle("has-q",!!q);nav.hidden=!!q;results.hidden=!q;if(!q){results.replaceChildren();return}
  const hits=secs.flatMap(([sid,slabel,,items])=>items.filter(([id,label])=>norm(label+" "+slabel).includes(q)||(KEYS[id]||"").includes(q)).map(([id,label])=>({id,label,slabel})));
  results.replaceChildren(...(hits.length?hits.map(h=>{const b=Object.assign(document.createElement("button"),{type:"button",className:"nav-result"});b.append(Object.assign(document.createElement("b"),{textContent:h.label}),Object.assign(document.createElement("small"),{textContent:h.slabel}));b.onclick=()=>{inp.value="";apply();window.AdminNav.open(h.id)};return b}):[Object.assign(document.createElement("p"),{className:"nav-empty",textContent:"No page matches."})]))};
 inp.addEventListener("input",apply);
 inp.addEventListener("keydown",e=>{if(e.key==="Enter"){results.querySelector(".nav-result")?.click()}if(e.key==="Escape"){inp.value="";apply();inp.blur()}if(e.key==="ArrowDown"){e.preventDefault();results.querySelector(".nav-result")?.focus()}});
 results.addEventListener("keydown",e=>{const all=[...results.querySelectorAll(".nav-result")],k=all.indexOf(document.activeElement);if(e.key==="ArrowDown"&&k>-1){e.preventDefault();all[k+1]?.focus()}if(e.key==="ArrowUp"&&k>-1){e.preventDefault();(all[k-1]||inp).focus()}});
 side._v2apply=()=>{}}
function focusSearch(){const shell=document.querySelector(".admin-shell");if(!shell)return;if(matchMedia("(max-width:960px)").matches&&!shell.classList.contains("sidebar-open"))shell.querySelector(".menu-toggle")?.click();setTimeout(()=>shell.querySelector(".nav-search input")?.focus(),60)}
document.addEventListener("keydown",e=>{const t=e.target,typing=t&&(t.isContentEditable||/^(input|textarea|select)$/i.test(t.tagName));
 if((e.key==="k"||e.key==="K")&&(e.metaKey||e.ctrlKey)){e.preventDefault();focusSearch()}else if(e.key==="/"&&!typing){e.preventDefault();focusSearch()}});
function labelTables(root){root.querySelectorAll("table").forEach(t=>{const heads=[...(t.tHead?.rows[0]||t.rows[0]||{cells:[]}).cells].filter(c=>c.tagName==="TH").map(c=>c.textContent.trim());if(!heads.length)return;t.classList.add("v2-stack");
 t.querySelectorAll("tr").forEach(tr=>{[...tr.cells].forEach((td,i)=>{if(td.tagName==="TD"&&heads[i]&&td.dataset.label!==heads[i])td.dataset.label=heads[i]})})})}
function enhanceParticipants(c){
 c.querySelectorAll(".participant-card[data-user-id]").forEach(card=>{
  if(card.dataset.v2pv)return;card.dataset.v2pv="1";
  const uid=card.dataset.userId;if(!uid)return;
  const bar=card.querySelector("summary")||card;
  const btn=Object.assign(document.createElement("button"),{type:"button",className:"btn secondary sm",textContent:"Person view"});
  btn.onclick=e=>{e.preventDefault();e.stopPropagation();openPersonView(uid)};
  bar.append(btn);
 });
}
async function downloadAdminPassPng(d){
 const ps=d.pass,p=d.profile;if(!ps?.pass_code)return;
 const cv=document.createElement("canvas");cv.width=720;cv.height=920;const ctx=cv.getContext("2d");
 ctx.fillStyle="#060b07";ctx.fillRect(0,0,720,920);
 ctx.strokeStyle="#39ff14";ctx.lineWidth=4;ctx.strokeRect(20,20,680,880);
 ctx.fillStyle="#39ff14";ctx.font="bold 26px sans-serif";ctx.fillText("SCPSC NATIONAL TECH CARNIVAL 1.0",48,76);
 ctx.fillStyle="#e8f3ea";ctx.font="bold 22px sans-serif";ctx.fillText((ps.pass_type==="volunteer"?"VOLUNTEER":"PARTICIPANT")+" ENTRY PASS",48,116);
 if(window.QRCode){
  const tmp=document.createElement("div");
  new window.QRCode(tmp,{text:ps.pass_code,width:320,height:320,correctLevel:window.QRCode.CorrectLevel.M});
  const qrCanvas=tmp.querySelector("canvas")||tmp.querySelector("img");
  if(qrCanvas){ctx.fillStyle="#ffffff";ctx.fillRect(190,150,340,340);ctx.drawImage(qrCanvas,200,160,320,320)}
 }
 ctx.fillStyle="#39ff14";ctx.font="bold 28px monospace";ctx.fillText(ps.pass_code,48,545);
 ctx.fillStyle="#ffffff";ctx.font="bold 24px sans-serif";ctx.fillText(p.full_name||"",48,600);
 ctx.fillStyle="#a9b8ac";ctx.font="18px sans-serif";
 ctx.fillText(`ID: ${p.exam_code||"—"} · Class ${p.class||"—"}`,48,636);
 ctx.fillText(p.school||"",48,668);
 const a=document.createElement("a");a.download=`NTC-Pass-${p.exam_code||ps.pass_code}.png`;a.href=cv.toDataURL("image/png");a.click();
}
async function openPersonView(uid){
 const api=window.AdminRPC;if(!api)return;
 try{
  const d=await api.rpc("admin_person_view",{t:api.getToken(),p_user_id:uid});
  const p=d.profile||{},ps=d.pass,regs=d.registrations||[],scans=d.scan_history||[],certs=d.certificates||[],typing=d.typing_score||[],rq=d.refund_queue||[];
  const dlg=document.createElement("dialog");dlg.className="admin-dialog";dlg.style.maxWidth="760px";
  const box=document.createElement("div");box.className="dialog-form";
  const close=Object.assign(document.createElement("button"),{type:"button",className:"btn secondary sm",textContent:"Close",onclick:()=>dlg.close()});
  const head=document.createElement("div");head.style.cssText="display:flex;justify-content:space-between;align-items:center;gap:12px";
  head.append(Object.assign(document.createElement("h2"),{textContent:`${p.full_name||"Person"} (${p.exam_code||"—"})`}),close);
  const meta=Object.assign(document.createElement("p"),{className:"muted",textContent:`${p.email||""} · ${p.phone||""} · ${p.school||""} (Class ${p.class||"—"})`});
  box.append(head,meta);
  if(ps){
   const dlBtn=Object.assign(document.createElement("button"),{type:"button",className:"btn sm",textContent:`Download ${ps.pass_type} pass (${ps.pass_code})`,onclick:()=>downloadAdminPassPng(d)});
   box.append(dlBtn);
  }
  const addSec=(title,lines)=>{const h=document.createElement("h3");h.textContent=title;h.style.margin="14px 0 6px";box.append(h);const ul=document.createElement("ul");ul.style.cssText="margin:0;padding-left:18px;display:grid;gap:6px";lines.forEach(n=>ul.append(n));box.append(ul)};
  addSec(`Registrations (${regs.length})`,regs.length?regs.map(r=>{
   const li=document.createElement("li");
   li.textContent=`${r.event||r.event_slug} · ${r.status}${r.is_archived?" [ARCHIVED]":""}${r.room_number?" · Room "+r.room_number:""} `;
   if(!r.is_archived){
    const ab=Object.assign(document.createElement("button"),{type:"button",className:"btn secondary sm",textContent:"Archive",onclick:async()=>{if(!confirm("Archive this registration?"))return;await api.rpc("admin_archive_registration",{t:api.getToken(),p_reg_id:r.id});dlg.close();api.reload()}});
    li.append(ab);
   }else if(api.getRole()==="super_admin"){
    const rb=Object.assign(document.createElement("button"),{type:"button",className:"btn sm",textContent:"Restore (2FA)",onclick:async()=>{const c=await window.Admin2FA.ensureAAL2("Restore archived registration");if(!c)return;await c.rpc("admin_restore_registration",{t:api.getToken(),p_reg_id:r.id});dlg.close();api.reload()}});
    li.append(rb);
   }
   return li;
  }):[Object.assign(document.createElement("li"),{textContent:"No registrations"})]);
  addSec(`Scan history (${scans.length})`,scans.length?scans.map(s=>Object.assign(document.createElement("li"),{textContent:`${s.event_day} · ${new Date(s.scanned_at).toLocaleString()} (${s.scanner_admin||"scanner"})`})):[Object.assign(document.createElement("li"),{textContent:"No scans yet"})]);
  if(rq.length)addSec("Refund queue",rq.map(x=>Object.assign(document.createElement("li"),{textContent:`৳${x.amount_bdt||0} · ${x.txn_id||"—"} · ${x.status}`})));
  if(certs.length)addSec("Certificates",certs.map(x=>Object.assign(document.createElement("li"),{textContent:`${x.code||x.id} · ${x.title||x.event_slug||""}`})));
  if(typing.length)addSec("Typing attempts",typing.map(x=>Object.assign(document.createElement("li"),{textContent:`${x.wpm||x.net_wpm||0} WPM · ${x.accuracy||0}%`})));
  dlg.append(box);document.body.append(dlg);dlg.showModal();dlg.onclose=()=>dlg.remove();
 }catch(e){api.toast(e.message,"error")}
}
function enhanceGatePass(c){
 const h=c.querySelector(".section-heading h2");
 if(!h||!/gate pass/i.test(h.textContent)||c.querySelector(".v2-daily-scan"))return;
 const card=document.createElement("section");card.className="panel-card v2-daily-scan";card.style.marginBottom="16px";
 const inp=Object.assign(document.createElement("input"),{type:"text",className:"search",placeholder:"Scan or enter per-person pass code (NTC-…)"});
 const btn=Object.assign(document.createElement("button"),{type:"button",className:"btn",textContent:"Daily scan (Dhaka)"});
 const outBox=document.createElement("div");outBox.className="muted";outBox.style.marginTop="10px";
 btn.onclick=async()=>{
  const api=window.AdminRPC,code=inp.value.trim();if(!api||!code)return;
  btn.disabled=true;outBox.textContent="Checking pass…";
  try{
   const r=await api.rpc("admin_scan_pass",{t:api.getToken(),p_code:code});
   const segs=(r.segments||[]).map(s=>`${s.name}${s.room?" (Room "+s.room+")":""}`).join(", ")||"None";
   outBox.innerHTML=`<strong style="color:#39ff14">✓ Accepted (${r.event_day})</strong> · ${r.full_name} (${r.exam_code||"—"}) · <b>${r.pass_type}</b> · Scans: ${r.scans_total}<br>Active segments: ${segs}`;
   inp.value="";
  }catch(e){outBox.innerHTML=`<strong style="color:#ff8a8a">✗ Refused:</strong> ${e.message}`}finally{btn.disabled=false}
 };
 inp.addEventListener("keydown",e=>{if(e.key==="Enter"){e.preventDefault();btn.click()}});
 const row=document.createElement("div");row.style.cssText="display:flex;gap:10px;flex-wrap:wrap;align-items:center";row.append(inp,btn);
 card.append(Object.assign(document.createElement("h3"),{textContent:"Per-person daily pass scan (4–6 Feb 2027, Asia/Dhaka)",style:"margin:0 0 10px"}),row,outBox);
 h.closest(".section-heading").after(card);
}
function enhanceReset(c){
 const api=window.AdminRPC;if(!api||api.getRole()!=="super_admin")return;
 const h=c.querySelector(".section-heading h2");
 if(!h||!/security|bulk/i.test(h.textContent)||c.querySelector(".v2-db-reset"))return;
 const card=document.createElement("section");card.className="panel-card v2-db-reset";card.style.cssText="margin-top:18px;border-color:rgba(255,90,90,.4)";
 const btn=Object.assign(document.createElement("button"),{type:"button",className:"btn",style:"background:#b91c1c;color:#fff",textContent:"Download backup & reset database (2FA)"});
 btn.onclick=async()=>{
  try{
   const backup=await api.rpc("admin_export_backup",{t:api.getToken()}).catch(()=>api.rpc("admin_data",{t:api.getToken()}));
   const a=document.createElement("a");a.href=URL.createObjectURL(new Blob([JSON.stringify(backup,null,2)],{type:"application/json"}));
   a.download=`ntc-backup-before-reset-${new Date().toISOString().slice(0,19).replace(/:/g,"-")}.json`;a.click();
   const phrase=prompt("Backup downloaded.\n\nType RESET NTC DATABASE to permanently clear all people, registrations, payments, passes, scans, and messages (events, schedule, settings, CMS, and admin accounts are kept):");
   if(phrase!=="RESET NTC DATABASE")return;
   const client=await window.Admin2FA.ensureAAL2("Confirm database reset (2FA)");
   if(!client)return;
   const {data,error}=await client.rpc("admin_reset_database",{t:api.getToken(),p_confirm:phrase});
   if(error)throw error;
   api.toast("Database reset complete.");api.reload();
  }catch(e){api.toast(e.message,"error")}
 };
 card.append(Object.assign(document.createElement("h3"),{textContent:"Danger zone: Reset participant database",style:"margin:0 0 6px;color:#fca5a5"}),Object.assign(document.createElement("p"),{className:"muted",style:"margin:0 0 12px",textContent:"Super admin only. Forces a JSON backup download, requires typing RESET NTC DATABASE, and verifies a fresh 2FA code."}),btn);
 c.append(card);
}
let busy=false;const run=()=>{busy=false;const side=out.querySelector(".admin-sidebar");if(side){brand(side);search(side);side._v2apply?.()}const c=out.querySelector(".admin-content");if(c){labelTables(c);enhanceParticipants(c);enhanceGatePass(c);enhanceReset(c)}const lg=out.querySelector(".admin-login");if(lg&&!lg.dataset.v2){lg.dataset.v2="1";const eb=lg.querySelector(".eyebrow");if(eb)eb.textContent="SCPSC National Tech Carnival 1.0"}if(lg){const n=lg.querySelector(".notice");if(n&&/invalid input syntax for type uuid|session expired/i.test(n.textContent))n.textContent="Your admin session ended. Please sign in again."}};
new MutationObserver(()=>{if(!busy){busy=true;requestAnimationFrame(run)}}).observe(out,{childList:true,subtree:true});run();
window.Admin2FA={
 async ensureAAL2(reason="Confirm with 2FA"){
  const client=window.supabase.createClient(CFG.url,CFG.key);
  let {data:{session}}=await client.auth.getSession();
  if(!session){
   const creds=await new Promise(res=>{
    const d=document.createElement("dialog");d.className="admin-dialog";
    const f=document.createElement("form");f.className="dialog-form";
    const em=Object.assign(document.createElement("input"),{type:"email",required:true,placeholder:"Linked Auth email"});
    const pw=Object.assign(document.createElement("input"),{type:"password",required:true,placeholder:"Auth password"});
    const ok=Object.assign(document.createElement("button"),{className:"btn",textContent:"Continue"});
    const cancel=Object.assign(document.createElement("button"),{type:"button",className:"btn secondary",textContent:"Cancel",onclick:()=>{d.close();res(null)}});
    f.append(Object.assign(document.createElement("h2"),{textContent:reason}),Object.assign(document.createElement("p"),{className:"muted",textContent:"Sign in with the Supabase Auth account linked to your super_admin profile."}),em,pw,ok,cancel);
    d.append(f);document.body.append(d);d.showModal();d.onclose=()=>d.remove();
    f.onsubmit=e=>{e.preventDefault();d.close();res({email:em.value.trim(),password:pw.value})};
   });
   if(!creds)return null;
   const {data,error}=await client.auth.signInWithPassword(creds);
   if(error)throw error;
   session=data.session;
  }
  const {data:factors,error:fErr}=await client.auth.mfa.listFactors();
  if(fErr)throw fErr;
  let totp=(factors?.totp||[]).find(x=>x.status==="verified");
  if(!totp){
   const {data:enr,error:eErr}=await client.auth.mfa.enroll({factorType:"totp",friendlyName:"NTC Super Admin"});
   if(eErr)throw eErr;
   const code=await new Promise(res=>{
    const d=document.createElement("dialog");d.className="admin-dialog";
    const f=document.createElement("form");f.className="dialog-form";
    const img=Object.assign(document.createElement("img"),{src:enr.totp.qr_code,alt:"TOTP QR",style:"width:180px;height:180px;background:#fff;padding:8px;border-radius:12px"});
    const c=Object.assign(document.createElement("input"),{type:"text",required:true,inputMode:"numeric",placeholder:"6-digit code"});
    const ok=Object.assign(document.createElement("button"),{className:"btn",textContent:"Verify & enroll"});
    const cancel=Object.assign(document.createElement("button"),{type:"button",className:"btn secondary",textContent:"Cancel",onclick:()=>{d.close();res(null)}});
    f.append(Object.assign(document.createElement("h2"),{textContent:"Enroll Authenticator 2FA"}),img,Object.assign(document.createElement("p"),{className:"muted",textContent:"Scan in your authenticator app, then enter the 6-digit code."}),c,ok,cancel);
    d.append(f);document.body.append(d);d.showModal();d.onclose=()=>d.remove();
    f.onsubmit=e=>{e.preventDefault();d.close();res(c.value.trim())};
   });
   if(!code)return null;
   const {error:vErr}=await client.auth.mfa.challengeAndVerify({factorId:enr.id,code});
   if(vErr)throw vErr;
   return client;
  }
  const code=await new Promise(res=>{
   const d=document.createElement("dialog");d.className="admin-dialog";
   const f=document.createElement("form");f.className="dialog-form";
   const c=Object.assign(document.createElement("input"),{type:"text",required:true,inputMode:"numeric",placeholder:"6-digit authenticator code"});
   const ok=Object.assign(document.createElement("button"),{className:"btn",textContent:"Verify 2FA"});
   const cancel=Object.assign(document.createElement("button"),{type:"button",className:"btn secondary",textContent:"Cancel",onclick:()=>{d.close();res(null)}});
   f.append(Object.assign(document.createElement("h2"),{textContent:reason}),Object.assign(document.createElement("p"),{className:"muted",textContent:"Enter a fresh 6-digit code from your authenticator app."}),c,ok,cancel);
   d.append(f);document.body.append(d);d.showModal();d.onclose=()=>d.remove();
   f.onsubmit=e=>{e.preventDefault();d.close();res(c.value.trim())};
  });
  if(!code)return null;
  const {error:cErr}=await client.auth.mfa.challengeAndVerify({factorId:totp.id,code});
  if(cErr)throw cErr;
  return client;
 }
};
})();
