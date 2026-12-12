// v2 admin polish (additive only): brand, menu search, phone-friendly tables. Removes nothing.
(()=>{
const out=document.getElementById("out");if(!out)return;
document.title="Admin · NTC 1.0";
const KEYS={overview:"dashboard home stats overview",participants:"participants students people profiles search directory",controls:"ban suspend team roster leader controls",duplicates:"duplicate merge schools institutions",payments:"payment queue bkash nagad rocket trx transaction money fee verify",promos:"promo code discount coupon",refunds:"refund money back",cyberpass:"cyber pass quiz",["event-setup"]:"segments events fees teams rules add competition setup",segments:"marks scores ranking winners results",judging:"lock marks tiebreak judging",["typing-rankings"]:"typing exam speed rankings",certificates:"certificate issue verify",volunteers:"volunteers applications shifts kit",cas:"ca campus ambassadors referral codes",["gate-pass"]:"qr scan scanner entry gate pass",checkin:"attendance check-in checkin desk",walkins:"walk-in walkin offline cash roster",site:"site controls switches maintenance registration dates opens deadline announcement payment numbers teaser video",cms:"website cms content pages faq sponsors notices gallery schedule",notifications:"notify message push alert notifications",support:"help tickets messages contact support inbox",bulk:"export csv backup bulk import",trash:"deleted restore trash",security:"sessions logout revoke security",admins:"accounts roles users organizers admin access",audit:"history log changes audit"};
const norm=s=>String(s||"").toLowerCase().replace(/\s+/g," ").trim();
function installBtn(side){const f=side.querySelector(".acct-menu")||side.querySelector(".sidebar-foot");if(!f||f.querySelector("[data-install-app]"))return;const b=Object.assign(document.createElement("button"),{type:"button",className:"btn secondary sidebar-install",textContent:"Install admin app",hidden:true});b.setAttribute("data-install-app","");f.prepend(b)}
function brand(side){const b=side.querySelector(".admin-brand");if(!b||b.dataset.v2)return;b.dataset.v2="1";
 b.replaceChildren(Object.assign(document.createElement("img"),{className:"brand-logo",src:"/public/icons/mark-transparent.webp",alt:"",width:36,height:36}),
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
// Sign in with an NTC account listed in public.admins (needs DB function admin_login_with_account). The username login above stays.
function accountLogin(form){if(form.querySelector(".acct-login"))return;let client=null;const sbc=()=>client||(client=window.supabase.createClient(CFG.url,CFG.key));
 const msg=Object.assign(document.createElement("p"),{className:"notice acct-msg"});
 const slot=form.querySelector(".acct-slot");
 const btn=Object.assign(document.createElement("button"),{type:"button",className:(slot?"btn":"btn secondary")+" acct-btn",textContent:"Continue with my NTC account"});
 const hint=Object.assign(document.createElement("small"),{className:"acct-hint",textContent:"You'll sign in on the main site, then come straight back here."});
 const box=document.createElement("div");box.className="acct-login";
 if(slot){box.append(btn,hint,msg,Object.assign(document.createElement("div"),{className:"acct-or",textContent:"or organizer username"}));slot.append(box)}else{box.append(Object.assign(document.createElement("div"),{className:"acct-or",textContent:"or"}),btn,msg);form.append(box)}
 sbc().auth.getSession().then(({data})=>{const em=data?.session?.user?.email;if(em){btn.textContent="Continue as "+em;hint.textContent="Signed in on this browser. Admin access is checked on the server."}}).catch(()=>{});
 btn.onclick=async()=>{btn.disabled=true;msg.textContent="";try{const {data}=await sbc().auth.getSession();if(!data?.session){sessionStorage.setItem("ntc_after_login","/admin.html");location.href="/#login";return}
  const {data:tok,error}=await sbc().rpc("admin_login_with_account");if(error)throw error;if(!tok)throw new Error("This NTC account is not an admin.");
  sessionStorage.setItem("adm",tok);sessionStorage.setItem("adm_name",data.session.user.email||"Admin");location.reload()}
 catch(e){msg.textContent=/admin_login_with_account|function|schema cache/i.test(e.message||"")?"Account sign-in isn't switched on yet. Use your organizer username for now.":(e.message||"Could not sign in.")}finally{btn.disabled=false}}}
let busy=false;const run=()=>{busy=false;const side=out.querySelector(".admin-sidebar");if(side){brand(side);search(side);installBtn(side);side._v2apply?.()}const c=out.querySelector(".admin-content");if(c)labelTables(c);const lg=out.querySelector(".admin-login");if(lg&&!lg.dataset.v2){lg.dataset.v2="1";const eb=lg.querySelector(".eyebrow");if(eb)eb.textContent="SCPSC National Tech Carnival 1.0";accountLogin(lg)}if(lg){const n=lg.querySelector(".notice");if(n&&/invalid input syntax for type uuid|session expired/i.test(n.textContent))n.textContent="Your admin session ended. Please sign in again."}};
new MutationObserver(()=>{if(!busy){busy=true;requestAnimationFrame(run)}}).observe(out,{childList:true,subtree:true});run();
})();
