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
let busy=false;const run=()=>{busy=false;const side=out.querySelector(".admin-sidebar");if(side){brand(side);search(side);side._v2apply?.()}const c=out.querySelector(".admin-content");if(c)labelTables(c);const lg=out.querySelector(".admin-login");if(lg&&!lg.dataset.v2){lg.dataset.v2="1";const eb=lg.querySelector(".eyebrow");if(eb)eb.textContent="SCPSC National Tech Carnival 1.0"}if(lg){const n=lg.querySelector(".notice");if(n&&/invalid input syntax for type uuid|session expired/i.test(n.textContent))n.textContent="Your admin session ended. Please sign in again."}};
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
