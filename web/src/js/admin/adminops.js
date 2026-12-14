(()=>{
const sb=supabase.createClient(CFG.url,CFG.key),out=document.getElementById("out"),el=(t,p={},...kids)=>{const n=Object.assign(document.createElement(t),p);n.append(...kids.filter(x=>x!==null&&x!==undefined&&x!==false));return n};
let loadedAt=0,navScrollPosition=0,token=sessionStorage.getItem("adm"),people=[],walkins=[],events=[],volunteers=[],cas=[],promos=[],accounts=[],siteConfig={},payments={rows:[],revenue:[]},role="",currentAdmin=sessionStorage.getItem("adm_name")||"",tab="overview",query="",sessionName=sessionStorage.getItem("adm_name")||"Organizer",supportOpenCount=0;
const rpc=async(name,args)=>{const {data,error}=await sb.rpc(name,args);if(error)throw error;return data};
const withLoader=(p,l,o)=>window.Loader?window.Loader.wrap(p,l,o):(typeof p==="function"?p():p);
const adminToast=(message,kind="success")=>{let host=document.getElementById("admin-toast-stack");if(!host){host=el("div",{id:"admin-toast-stack",className:"admin-toast-stack","aria-live":"polite","aria-relevant":"additions text"});document.body.append(host)}const item=el("div",{className:"admin-toast "+kind,role:kind==="error"?"alert":"status",textContent:message});host.append(item);setTimeout(()=>item.remove(),4600)};
const tableSkeleton=(headers,rows=5)=>{const t=el("div",{className:"table-wrap","aria-busy":"true"}),tbl=el("table",{className:"admin-table"}),head=el("tr");headers.forEach(h=>head.append(el("th",{textContent:h})));const thead=el("thead",{},head),tbody=el("tbody");for(let i=0;i<rows;i++){const tr=el("tr");headers.forEach(()=>tr.append(el("td",{},el("span",{className:"sk sk-cell"}))));tbody.append(tr)}tbl.append(thead,tbody);t.append(tbl);return t};
function adminClickBtn(username,fallback="Not provided"){if(!username)return document.createTextNode(fallback);if(role==="super_admin"||username===currentAdmin){return el("button",{type:"button",className:"admin-link-btn",title:"View admin details",textContent:username,onclick:()=>openAdminDetail(username)})}return document.createTextNode(username)}
async function compressImageFile(file,maxSide=320,maxChars=160000){if(!file)throw new Error("Choose an image file.");const okTypes=["image/png","image/jpeg","image/webp"];const extOk=/\.(png|jpe?g|webp)$/i.test(file.name||"");if(!okTypes.includes(file.type)&&!(file.type===""&&extOk)||/svg/i.test(file.type||file.name||""))throw new Error("Only PNG, JPG, and WebP images are allowed (SVG is not allowed).");const url=URL.createObjectURL(file);try{const img=await new Promise((res,rej)=>{const im=new Image();im.onload=()=>res(im);im.onerror=()=>rej(new Error("Could not read image."));im.src=url});let w=img.naturalWidth||img.width,h=img.naturalHeight||img.height;if(!w||!h)throw new Error("Invalid image dimensions.");const scale=Math.min(1,maxSide/Math.max(w,h));let cw=Math.max(1,Math.round(w*scale)),ch=Math.max(1,Math.round(h*scale));const canvas=document.createElement("canvas"),ctx=canvas.getContext("2d");const tries=[["image/webp",0.82],["image/webp",0.68],["image/webp",0.52],["image/jpeg",0.76],["image/jpeg",0.58],["image/png",1]];for(let pass=0;pass<3;pass++){canvas.width=cw;canvas.height=ch;ctx.clearRect(0,0,cw,ch);ctx.drawImage(img,0,0,cw,ch);for(const [mime,q] of tries){const out=canvas.toDataURL(mime,q);if(out.length<=maxChars&&/^data:image\/(webp|jpeg|png);base64,/.test(out))return out}cw=Math.max(48,Math.round(cw*0.72));ch=Math.max(48,Math.round(ch*0.72))}throw new Error("Image is too large even after compression. Try a smaller PNG, JPG, or WebP.")}finally{URL.revokeObjectURL(url)}}
function deskAttribNode(r){const regAdmin=r?.registered_by_admin||r?.admin_id||null,cashAdmin=r?.collected_by_admin||r?.admin_id||null,amt=r?.payment_amount_bdt??r?.amount??r?.net_total_bdt,when=r?.collected_at||r?.created_at;const wrap=el("div",{className:"desk-attrib"});wrap.append(el("div",{className:"desk-attrib-line"},el("span",{className:"muted",textContent:"Registered by: "}),adminClickBtn(regAdmin,"Not provided")));wrap.append(el("div",{className:"desk-attrib-line"},el("span",{className:"muted",textContent:"Cash received by: "}),adminClickBtn(cashAdmin,"Not provided")));wrap.append(el("div",{className:"desk-attrib-line"},el("span",{className:"muted",textContent:"Amount: "}),el("span",{textContent:amt!=null&&amt!==""?`৳${amt}`:"Not provided"})));wrap.append(el("div",{className:"desk-attrib-line"},el("span",{className:"muted",textContent:"Time: "}),el("span",{textContent:when?new Date(when).toLocaleString():"Not provided"})));return wrap}
async function openAdminDetail(username){document.querySelectorAll(".admin-detail-dialog").forEach(x=>x.remove());const dlg=el("dialog",{className:"admin-dialog admin-detail-dialog"}),body=el("div",{className:"admin-detail-body"},el("p",{className:"muted",textContent:"Loading admin details…"})),head=el("div",{className:"person-view-head"},el("div",{},el("div",{className:"eyebrow",textContent:"ADMIN PROFILE"}),el("h2",{style:"margin:2px 0;font:700 18px Sora,sans-serif",textContent:username})),el("button",{type:"button",className:"btn secondary sm",textContent:"Close",onclick:()=>dlg.close()}));dlg.append(head,body);dlg.addEventListener("click",e=>{if(e.target===dlg)dlg.close()});dlg.addEventListener("close",()=>dlg.remove());document.body.append(dlg);dlg.showModal();try{const d=await rpc("admin_get_admin_detail",{t:token,p_username:username});if(!d?.found){body.replaceChildren(el("p",{className:"muted",textContent:`No admin account found for "${username}". Historical username only.`}));return}const roleLabel=(ROLE_NAMES[d.role]||String(d.role||"").replaceAll("_"," ")).replace(/ \(.*\)$/,"")||"Not provided";const photo=d.photo_data?el("img",{src:d.photo_data,alt:d.full_name||d.username,className:"adm-detail-photo"}):el("div",{className:"adm-detail-photo is-empty",textContent:"Not provided"});const clubLabel=d.club==="ITC"?"ITC (SCPSC IT Club)":d.club==="CH"?"CH (SCPSC Cyber Hub)":(d.club||"Not provided");body.replaceChildren(el("div",{className:"adm-detail-top"},photo,el("div",{className:"adm-detail-id"},el("h3",{textContent:d.full_name||"Not provided"}),el("div",{className:"person-view-chips"},el("span",{className:"id-chip",textContent:"@"+d.username}),el("span",{className:"pill info",textContent:roleLabel}),el("span",{className:"pill "+(d.active?"ok":"bad"),textContent:d.active?"Active":"Inactive"})))),el("dl",{className:"person-view-dl"},el("dt",{textContent:"Name"}),el("dd",{textContent:d.full_name||"Not provided"}),el("dt",{textContent:"Email"}),el("dd",{textContent:d.email||"Not provided"}),el("dt",{textContent:"Phone"}),el("dd",{textContent:d.phone||"Not provided"}),el("dt",{textContent:"Club"}),el("dd",{textContent:clubLabel}),el("dt",{textContent:"School / College ID"}),el("dd",{textContent:d.school_college_id||"Not provided"}),el("dt",{textContent:"Photo"}),el("dd",{textContent:d.photo_data?"Uploaded":"Not provided"})))}catch(x){body.replaceChildren(el("p",{className:"notice",textContent:x.message||"Could not load admin details."}))}}
window.AdminUI={toast:adminToast,tableSkeleton,adminCell:adminClickBtn,deskAttrib:deskAttribNode,openAdminDetail,compressImage:compressImageFile};
const noticeSeen=new WeakMap();new MutationObserver(records=>{for(const record of records){const node=record.target.nodeType===1?record.target:record.target.parentElement,notice=node?.matches?.(".notice,.save-note,.extra-message")?node:node?.closest?.(".notice,.save-note,.extra-message");if(!notice)continue;const message=notice.textContent.trim();if(!message||noticeSeen.get(notice)===message||/^(marks are|loading|searching|saved\s*)$/i.test(message))continue;noticeSeen.set(notice,message);if(/invalid|not found|failed|unavailable|required|denied|could not|error|must be|select at least/i.test(message))adminToast(message,"error");else if(/saved|updated|issued|restored|revoked|normalized|registered|success|sent|copied/i.test(message))adminToast(message,"success")}}).observe(document.body,{subtree:true,childList:true,characterData:true});
document.addEventListener("click",e=>{if(!e.target.closest?.(".sidebar-foot"))document.querySelectorAll(".acct-menu").forEach(m=>{m.hidden=true;m.nextElementSibling?.setAttribute("aria-expanded","false")})});
function login(note=""){
 window.Loader?.endFirstLoad?.();
 const username=el("input",{id:"adm-user",autocomplete:"username",placeholder:"organizer.name",required:true,autocapitalize:"off",spellcheck:false}),pw=el("input",{id:"adm-pass",type:"password",placeholder:"Your admin password",autocomplete:"current-password",required:true}),msg=el("p",{className:"notice",textContent:note});
 const submitBtn=el("button",{className:"btn login-submit",textContent:"Sign in"});
 const eye=el("button",{type:"button",className:"pw-eye",textContent:"Show",onclick:()=>{const on=pw.type==="password";pw.type=on?"text":"password";eye.textContent=on?"Hide":"Show";eye.setAttribute("aria-pressed",String(on));pw.focus()}});eye.setAttribute("aria-label","Show password");eye.setAttribute("aria-pressed","false");
 const caps=el("small",{className:"caps-hint",textContent:"Caps Lock is on",hidden:true});pw.addEventListener("keyup",e=>{caps.hidden=!e.getModifierState?.("CapsLock")});pw.addEventListener("blur",()=>caps.hidden=true);
 const f=el("form",{className:"admin-login"},el("div",{className:"eyebrow",textContent:"SCPSC NATIONAL TECH CARNIVAL 1.0"}),el("h1",{textContent:"Sign in"}),el("p",{className:"login-sub",textContent:"Sign in with your organizer username and admin password."}),el("label",{className:"field",htmlFor:"adm-user"},el("span",{textContent:"Organizer username"}),username),el("label",{className:"field",htmlFor:"adm-pass"},el("span",{textContent:"Password"}),el("span",{className:"pw-wrap"},pw,eye),caps),submitBtn,msg);
 const brandSide=el("aside",{className:"login-brand"},el("div",{className:"login-mark"},el("span",{},el("b",{textContent:"NTC 1.0"}),el("small",{textContent:"Admin console"}))),el("div",{className:"login-copy"},el("h2",{textContent:"Run the carnival from one place."}),el("p",{textContent:"Registrations, payments, results and event-day check-in for SCPSC National Tech Carnival 1.0."})),el("ul",{className:"login-facts"},el("li",{},el("b",{textContent:"4–6 Feb 2027"}),el("span",{textContent:"Event days"})),el("li",{},el("b",{textContent:"SCPSC, Savar"}),el("span",{textContent:"Venue"}))),el("div",{className:"login-logos"},el("img",{src:"/public/images/logos/ex-cap.webp",alt:"Ex-Cap",height:30}),el("img",{src:"/public/images/logos/scpsc-it-club.webp",alt:"SCPSC IT Club",height:30}),el("img",{src:"/public/images/logos/cyber-hub.webp",alt:"SCPSC Cyber Hub",height:30})));
 const page=el("div",{className:"login-page"},brandSide,el("main",{className:"login-panel"},f,el("p",{className:"login-foot"},el("a",{href:"/",textContent:"← Back to the public site"}),versionButton("login"))));
 f.onsubmit=async e=>{e.preventDefault();submitBtn.disabled=true;try{await withLoader(async()=>{const t=await rpc("admin_login",{p_username:username.value,p_password:pw.value});if(!t){msg.textContent="Invalid username or password.";return}token=t;sessionName=username.value.trim()||"Organizer";sessionStorage.setItem("adm",t);sessionStorage.setItem("adm_name",sessionName);await load()},"Signing in…")}catch(x){msg.textContent=x.message;f.classList.remove("shake-error");void f.offsetWidth;f.classList.add("shake-error");setTimeout(()=>f.classList.remove("shake-error"),500)}finally{submitBtn.disabled=false}};out.replaceChildren(page)}
const leave=note=>{sessionStorage.removeItem("adm");sessionStorage.removeItem("adm_name");token=null;people=[];events=[];volunteers=[];login(note)};
async function load(){try{await withLoader(async()=>{const d=await rpc("admin_data",{t:token});role=d.role;currentAdmin=d.current_admin||sessionName||"";people=Array.isArray(d.people)?d.people:[];events=Array.isArray(d.events)?d.events:[];volunteers=Array.isArray(d.volunteers)?d.volunteers:[];cas=Array.isArray(d.cas)?d.cas:[];promos=Array.isArray(d.promos)?d.promos:[];accounts=Array.isArray(d.accounts)?d.accounts:[];siteConfig=d.site_config||{};people.forEach(p=>{if(!Array.isArray(p.regs))p.regs=[]});loadedAt=Date.now();walkins=[];payments={rows:[],revenue:[]};supportOpenCount=0;if(["super_admin","finance_admin","segment_judge"].includes(role)){walkins=await rpc("admin_walkin_data",{t:token});walkins=Array.isArray(walkins)?walkins:[];walkins.forEach(p=>{if(!Array.isArray(p.regs))p.regs=[]});people.push(...walkins)}if(["finance_admin","super_admin"].includes(role)){try{payments=await rpc("admin_payment_queue",{t:token})||payments}catch(e){if(role==="finance_admin")throw e}}if(["cms_editor","super_admin"].includes(role)){try{const tickets=await rpc("admin_support_data",{t:token});supportOpenCount=(tickets||[]).filter(x=>x.status==="open").length}catch{supportOpenCount=0}}panel();freshness()},"Loading records…",{onRetry:()=>load()})}catch(x){leave(x.message)}finally{window.Loader?.endFirstLoad?.()}}
/* Phase 4: top bar shows how fresh the data is (was a static "Live data" label) */
function freshness(){const m=loadedAt?Math.floor((Date.now()-loadedAt)/60000):0,txt=!loadedAt||m<1?"Updated just now":m<60?`Updated ${m} min ago`:`Updated ${Math.floor(m/60)} h ago`;document.querySelectorAll(".top-status").forEach(x=>{x.textContent=txt;x.title=loadedAt?"Data loaded "+new Date(loadedAt).toLocaleTimeString():"";x.classList.toggle("stale",m>=10)})}
setInterval(freshness,30000);
const saveReg=async(r,next)=>{await withLoader(async()=>{if(role==="checkin_desk")await rpc("admin_set_attendance",{t:token,p_registration:r.id,p_attended:next.attended});else await rpc("admin_update",{t:token,reg:r.id,p_status:next.status,p_score:next.score,p_attended:next.attended});Object.assign(r,next)},"Saving result…")};
/* Version label: one shared history (core/changelog.js) for the public site and admin */
function versionInfo(){const v=window.NTC_VERSION;return v?{version:v.version,updated:v.updated,time:v.time,log:v.log,notes:v.notes||{}}:null}
function versionButton(where){const v=versionInfo();if(!v)return null;const b=el("button",{type:"button",className:"version-line"+(where==="login"?" on-login":""),onclick:()=>whatsNew()},el("span",{className:"version-dot"}),el("span",{textContent:`Version ${v.version}`}),el("small",{textContent:`Updated ${v.updated}${v.time?", "+v.time:""}`}));b.title="What's new";b.setAttribute("aria-label",`Version ${v.version}, updated ${v.updated}. Show what's new`);return b}
function whatsNew(){const v=versionInfo();if(!v)return;let d=document.getElementById("adm-whatsnew");if(d)d.remove();d=el("dialog",{id:"adm-whatsnew",className:"admin-dialog wn-admin"});const close=el("button",{type:"button",className:"btn secondary sm",textContent:"Close",onclick:()=>d.close()});d.append(el("div",{className:"wn-admin-head"},el("div",{},el("small",{textContent:"NTC 1.0 updates"}),el("h2",{textContent:"What's new"}),el("p",{className:"wn-admin-sub",textContent:"Every update, newest first, with what changed and where to find it."})),close),el("ol",{className:"wn-admin-list"},...v.log.map((c,i)=>el("li",{className:i===0?"now":""},el("div",{className:"wn-admin-h"},el("b",{textContent:"v"+c[0]}),i===0?el("em",{textContent:"Latest"}):null,el("time",{textContent:c[1]+(c[3]?", "+c[3]:"")})),...(v.notes&&v.notes[c[0]]?Object.entries(v.notes[c[0]]).map(([g,items])=>el("div",{className:"wn-group"},el("h4",{textContent:g}),el("ul",{},...items.map(x=>el("li",{textContent:x}))))):[el("ul",{},...c[2].map(x=>el("li",{textContent:x})))])))));d.addEventListener("click",e=>{if(e.target===d)d.close()});d.addEventListener("close",()=>d.remove());document.body.append(d);d.showModal()}
/* Tell people with the admin open when a newer version goes live */
(()=>{let shown=false;const check=async()=>{const cur=versionInfo();if(!cur||shown||document.hidden)return;try{const t=await (await fetch("/src/js/core/changelog.js",{cache:"no-store"})).text();const m=t.match(/CHANGELOG=\[\s*\["([^"]+)","([^"]+)"/);if(m&&m[1]!==cur.version){shown=true;const bar=el("div",{className:"update-bar",role:"status"},el("span",{textContent:`New version ${m[1]} is live (updated ${m[2]}).`}),el("button",{type:"button",className:"btn sm",textContent:"Reload now",onclick:()=>location.reload()}),el("button",{type:"button",className:"btn secondary sm",textContent:"Later",onclick:()=>bar.remove()}));document.body.append(bar)}}catch{}};setInterval(check,5*60000);document.addEventListener("visibilitychange",()=>{if(!document.hidden)check()})})();
function emptyState(title,line,action){return el("div",{className:"admin-empty"},el("b",{textContent:title}),line?el("p",{textContent:line}):null,action||null)}
function badge(v){return el("span",{className:"badge "+String(v||"pending").toLowerCase(),textContent:v||"pending"})}
function field(label,value,type="text"){return el("label",{className:"field"+(type==="textarea"?" full":"")},el("span",{textContent:label}),type==="textarea"?el("textarea",{name:label,value:value??"",rows:4}):el("input",{name:label,value:value??"",type}))}
function download(name,rows){const cell=v=>{v=String(v??"");if(/^[=+\-@\t\r]/.test(v))v="'"+v;return '"'+v.replace(/"/g,'""')+'"'};const a=el("a",{href:URL.createObjectURL(new Blob(["\ufeff"+rows.map(r=>r.map(cell).join(",")).join("\n")],{type:"text/csv"})),download:name});a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)}
function panel(){
 const restoreNavScroll=out.querySelector(".admin-nav")?.scrollTop??navScrollPosition;
 const sections=[
  ["dashboard","Dashboard","M4 4h7v7H4zM13 4h7v4h-7zM13 10h7v10h-7zM4 13h7v7H4z",[["overview","Overview",true]]],
  ["people","Participants","M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM2 21c0-4 3-6 7-6s7 2 7 6M16 3.5a4 4 0 0 1 0 7M18 15c2.4.6 4 2.5 4 6",[["participants","Directory",["finance_admin","segment_judge","checkin_desk"]],["controls","Teams & bans",["super_admin"]],["duplicates","Duplicates & schools",["super_admin"]],["archived","Archived",["super_admin"]]]],
  ["payments","Payments","M3 6h18v12H3zM3 10h18M7 15h3",[["payments","Payment queue",["finance_admin"]],["promos","Club Partner codes",["finance_admin"]],["code-usage","Code usage",["super_admin","finance_admin"]],["refunds","Refunds",["finance_admin"]],["cyberpass","Cyber Pass",["finance_admin"]]]],
  ["competitions","Competitions","M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0zM7 6H4a3 3 0 0 0 3 4M17 6h3a3 3 0 0 1-3 4",[["event-setup","Segments",["cms_editor"]],["segments","Marks & results",["segment_judge","finance_admin"]],["judging","Judging locks",["super_admin","segment_judge"]],["typing-rankings","Typing rankings",["segment_judge"]],["certificates","Certificates",["super_admin"]]]],
  ["applications","Applications","M9 3h6v3H9zM7 4.5H5V21h14V4.5h-2M9 11h6M9 15h4",[["volunteers","Volunteers",["volunteer_ca_lead"]],["cas","Campus Ambassadors",["volunteer_ca_lead"]]]],
  ["booth","Booth desk","M3 6h18v12H3zM3 10h18M8 15h4",[["booth","Booth desk",["booth_desk"]]]],
  ["eventday","Event day","M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2.5v2.5H14zM17.5 17.5H20V20h-2.5zM14 20h2M20 14v1.5",[["gate-pass","QR scanner",["checkin_desk"]],["checkin","Check-in desk",["checkin_desk"]],["walkins","Walk-ins",["super_admin","finance_admin","segment_judge"]]]],
  ["website","Website","M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM3.5 9h17M3.5 15h17M12 3c2.3 2.4 3.4 5.4 3.4 9s-1.1 6.6-3.4 9c-2.3-2.4-3.4-5.4-3.4-9S9.7 5.4 12 3z",[["site","Switches & dates",["super_admin"]],["sponsors","Sponsors",["cms_editor"]],["cms","Page content",["cms_editor"]],["notifications","Notifications",["cms_editor"]]]],
  ["support","Support inbox","M4 5h16v11H9l-5 4z",[["support","Support inbox",["cms_editor"]]]],
  ["system","System","M4 7h10M18 7h2M4 17h4M12 17h8M16 5v4M10 15v4",[["admins","Admin access",["super_admin"]],["security","Security",["super_admin"]],["audit","Audit log",["super_admin"]],["trash","Trash",["super_admin"]],["bulk","Bulk tools & backup",["super_admin","finance_admin","segment_judge"]]]]];
 const allowed=x=>role==="booth_desk"?x[0]==="booth":((x[0]!=="booth"||role==="super_admin")&&(x[2]===true||role==="super_admin"||x[2].includes(role))),visible=sections.map(([id,label,icon,items])=>[id,label,icon,items.filter(allowed)]).filter(x=>x[3].length),flat=visible.flatMap(x=>x[3]);if(!flat.some(x=>x[0]===tab))tab=flat[0]?.[0]||(role==="booth_desk"?"booth":"overview");
 const cur=visible.find(x=>x[3].some(y=>y[0]===tab))||visible[0];
 const lastTabs=()=>{try{return JSON.parse(localStorage.getItem("adm_last"))||{}}catch{return{}}};try{localStorage.setItem("adm_last",JSON.stringify({...lastTabs(),[cur[0]]:tab}))}catch{}
 const countOf=id=>id==="payments"?(payments.rows||[]).filter(x=>x.status==="pending").length:id==="volunteers"?volunteers.filter(x=>x.status==="pending").length:id==="cas"?cas.filter(x=>x.status==="pending").length:id==="support"?supportOpenCount:0;
 window.AdminNav={sections:visible,tab,open:id=>{tab=id;panel()}};
 const title={overview:"Event overview",booth:"Booth desk",archived:"Archived records",promos:"Club Partner codes","code-usage":"Code usage",refunds:"Refund log",participants:"Participant directory",payments:"Payment verification",segments:"Marks and results",volunteers:"Volunteer queue",cas:"Campus Ambassador queue","event-setup":"Segment setup",site:"Site switches and dates",sponsors:"Sponsors",cms:"Page content",notifications:"In-app notifications",support:"Support inbox","gate-pass":"Gate pass QR scanner",checkin:"Event-day check-in",walkins:"Walk-in roster",bulk:"Bulk tools and backup",duplicates:"Duplicate accounts",controls:"Teams, suspensions and bans",judging:"Judging controls","typing-rankings":"Fast typing rankings",certificates:"Certificates",trash:"Deleted records",security:"Security settings",cyberpass:"Cyber Pass",admins:"Admin accounts",audit:"Audit history"};
 const shell=el("div",{className:"admin-shell"}),side=el("aside",{className:"admin-sidebar","aria-label":"Admin navigation"}),brand=el("div",{className:"admin-brand"},el("span",{className:"brand-mark",textContent:"C","aria-hidden":"true"}),el("span",{},el("b",{textContent:"CARNIVAL"}),el("small",{textContent:"ADMIN CONSOLE"}))),nav=el("nav",{className:"admin-nav","aria-label":"Operations sections"});
 visible.forEach(([sid,label,icon,items])=>{const count=items.reduce((n,x)=>n+countOf(x[0]),0),on=sid===cur[0],b=el("button",{type:"button",className:"nav-item"+(on?" active":""),onclick:()=>{tab=items[0][0];panel()}}),ic=el("span",{className:"nav-ic"});ic.innerHTML=`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${icon}"/></svg>`;if(on)b.setAttribute("aria-current","page");b.dataset.section=sid;b.append(ic,el("span",{className:"nav-text",textContent:label}));if(count)b.append(el("span",{className:"nav-badge",title:`${count} waiting`,textContent:String(count)}));nav.append(b)});
 const tabsBar=cur[3].length>1?el("div",{className:"page-tabs",role:"tablist"}):null;if(tabsBar){tabsBar.setAttribute("aria-label",cur[1]);cur[3].forEach(([id,label])=>{const n=countOf(id),b=el("button",{type:"button",className:"page-tab"+(id===tab?" active":""),textContent:label,onclick:()=>{tab=id;panel()}});b.setAttribute("role","tab");b.setAttribute("aria-selected",String(id===tab));if(n)b.append(el("span",{className:"nav-badge",textContent:String(n)}));tabsBar.append(b)})}
 const lock=el("button",{type:"button",className:"btn secondary sidebar-lock",textContent:"Lock panel",onclick:async e=>{e.currentTarget.disabled=true;try{await withLoader(rpc("admin_logout",{t:token}),"Locking panel…")}finally{leave()}}}),acctMenu=el("div",{className:"acct-menu",hidden:true},lock),acctRow=el("button",{type:"button",className:"acct-row",onclick:()=>{acctMenu.hidden=!acctMenu.hidden;acctRow.setAttribute("aria-expanded",String(!acctMenu.hidden))}},el("span",{className:"acct-av",textContent:initialsOf(sessionName.split("@")[0].replace(/[._\-+0-9]+/g," "))}),el("span",{className:"acct-id"},el("b",{textContent:sessionName}),el("small",{textContent:role.replaceAll("_"," ")})),el("span",{className:"acct-more","aria-hidden":"true",textContent:"•••"})),footer=el("div",{className:"sidebar-foot"},acctMenu,versionButton(),acctRow);acctRow.setAttribute("aria-expanded","false");acctRow.setAttribute("aria-label","Account options");side.append(brand,nav,footer);
 const closeDrawer=()=>{shell.classList.remove("sidebar-open");menu.setAttribute("aria-expanded","false");menu.setAttribute("aria-label","Open navigation")};
 const backdrop=el("button",{type:"button",className:"sidebar-backdrop","aria-label":"Close navigation",tabIndex:-1,onclick:closeDrawer});
 const menu=el("button",{type:"button",className:"btn secondary menu-toggle","aria-label":"Open navigation","aria-expanded":"false",textContent:"Menu",onclick:e=>{const open=!shell.classList.contains("sidebar-open");shell.classList.toggle("sidebar-open",open);e.currentTarget.setAttribute("aria-expanded",String(open));e.currentTarget.setAttribute("aria-label",open?"Close navigation":"Open navigation");if(open)nav.querySelector(".nav-item")?.focus()}});
 const actions=el("div",{className:"top-actions"},el("span",{className:"top-status",textContent:"Updated just now"}),el("button",{type:"button",className:"btn secondary",textContent:"Refresh",onclick:async e=>{const b=e.currentTarget;b.disabled=true;try{await load()}finally{if(b.isConnected)b.disabled=false}}}));
 const top=el("header",{className:"admin-top"},el("div",{className:"top-title"},menu,el("div",{},el("div",{className:"eyebrow",textContent:cur[1]}),el("h1",{textContent:title[tab]}))),actions,tabsBar);
 const content=el("section",{className:"admin-content"}),workspace=el("div",{className:"admin-workspace"},top,content);
 const old=out.querySelector(".admin-shell");
 if(old){const n=old.querySelector(".admin-nav"),y=n.scrollTop;n.replaceChildren(...nav.children);n.scrollTop=y;old.querySelector(".admin-top h1").textContent=title[tab];old.querySelector(".admin-top .top-title .eyebrow").textContent=cur[1];old.querySelector(".admin-top .page-tabs")?.remove();if(tabsBar)old.querySelector(".admin-top").append(tabsBar);old.querySelector(".admin-content").replaceWith(content);old.classList.remove("sidebar-open");old.querySelector(".menu-toggle").setAttribute("aria-expanded","false");if(old.dataset.tab!==tab){old.querySelector(".admin-workspace").scrollTop=0;window.scrollTo(0,0)}old.dataset.tab=tab}
 else{shell.append(side,backdrop,workspace);shell.dataset.tab=tab;out.replaceChildren(shell);shell.addEventListener("keydown",e=>{if(e.key==="Escape"&&shell.classList.contains("sidebar-open")){closeDrawer();menu.focus()}})}
 freshness();if(tab==="booth")boothDesk(content);if(tab==="archived")archivedDesk(content);if(tab==="cyberpass")cyberPassDesk(content);if(tab==="overview")overview(content);if(tab==="participants")participants(content);if(tab==="payments")paymentDesk(content,"queue");if(tab==="promos")paymentDesk(content,"promos");if(tab==="code-usage")codeUsageDesk(content);if(tab==="refunds")paymentDesk(content,"refunds");if(tab==="segments")segments(content);if(tab==="volunteers")volunteerDesk(content);if(tab==="cas")caDesk(content);if(tab==="event-setup")eventSetup(content);if(tab==="site")siteControls(content);if(tab==="sponsors")sponsorsDesk(content);if(tab==="admins")adminAccounts(content);if(tab==="audit")auditDesk(content);if(["cms","notifications","support","gate-pass","checkin","walkins","bulk","duplicates","controls","judging","certificates","trash","security","typing-rankings"].includes(tab)){const api={token,role,events,people,walkins,reload:load,rpc};window.AdminExtras.render(tab,content,api)}
}
async function boothDesk(c){
 const sk=tableSkeleton(["Field","Value"],4);
 c.append(
  el("div",{className:"section-heading"},
   el("div",{},el("h2",{textContent:"Offline Booth Desk"}),el("p",{textContent:"Cash registration at the desk. Works even when online registration is closed; refuses hidden or closed events."})),
   el("span",{className:"booth-no-send",textContent:"No email or SMS is sent"})
  ),
  sk
 );
 let boot=null;
 try{
  boot=await rpc("admin_booth_bootstrap",{t:token});
 }catch(x){
  sk.replaceWith(el("p",{className:"notice",textContent:x.message||"Could not load booth desk."}));
  return;
 }
 sk.remove();

 const evList=Array.isArray(boot?.events)?boot.events:[];
 const cpCfg=boot?.cyber_pass||{active:false,price:250,quiz_slugs:["it-olympiad","quiz-marvel-dc","quiz-anime","quiz-gaming"]};
 const quizSlugs=new Set(cpCfg.quiz_slugs||["it-olympiad","quiz-marvel-dc","quiz-anime","quiz-gaming"]);
 const promoMap=new Map((Array.isArray(boot?.promos)?boot.promos:[]).map(p=>[String(p.code||"").toUpperCase(),p]));
 const normPhone=v=>String(v||"").replace(/\D/g,"").replace(/^88(01\d{9})$/,"$1");

 const receiptHost=el("div");
 const regPanel=el("section",{className:"panel-card",id:"booth-reg-panel"});
 const reportPanel=el("section",{className:"panel-card",id:"booth-report-panel"});
 c.append(el("div",{className:"booth-grid"},receiptHost,regPanel,reportPanel));

 // --- State for registration form ---
 let lookedUp=null;
 const selectedSlugs=new Map(); // slug -> { team_name, member_names[] }
 let lastNetTotal=0;

 // 1. Phone search first
 const phoneSearch=el("input",{type:"tel",className:"search",id:"booth-phone-search",placeholder:"01XXXXXXXXX — search by phone first to prevent duplicates",autocomplete:"off"});
 const findBtn=el("button",{type:"button",className:"btn sm",textContent:"Search phone"});
 const clearBtn=el("button",{type:"button",className:"btn secondary sm",textContent:"Clear form"});
 const lookupBox=el("div",{className:"booth-lookup-status",hidden:true});

 // 2. Student details
 const nameIn=el("input",{id:"booth-full-name",required:true,maxLength:100,placeholder:"Student full name"});
 const schoolIn=el("input",{id:"booth-school",required:true,maxLength:150,placeholder:"School or college"});
 const classIn=el("select",{id:"booth-class",className:"search"},new Option("Select class (5–12)",""),...[5,6,7,8,9,10,11,12].map(n=>new Option(`Class ${n}`,String(n))));
 classIn.classList.remove("search");
 const phoneIn=el("input",{id:"booth-phone",type:"tel",required:true,maxLength:20,placeholder:"01XXXXXXXXX"});
 const emailIn=el("input",{id:"booth-email",type:"email",maxLength:200,placeholder:"Optional (used to claim account online)"});

 // 3. Cyber Pass + Segments + Promo + Cash
 const cpIn=el("input",{type:"checkbox",id:"booth-cyber-pass",disabled:!cpCfg.active});
 const cpHint=el("small",{textContent:cpCfg.active?`৳${cpCfg.price} cash · immediately approved & registers 4 quizzes at ৳0`:"Currently paused in Cyber Pass settings"});
 const segListEl=el("div",{className:"booth-seg-list"});
 const promoIn=el("input",{id:"booth-promo",maxLength:32,placeholder:"Optional Club Partner code or CA code"});
 const cashIn=el("input",{id:"booth-cash",type:"number",min:0,step:"1",required:true,placeholder:"0"});
 const summaryBox=el("div",{className:"booth-summary"});
 const formMsg=el("p",{className:"notice",role:"alert"});
 const saveBtn=el("button",{type:"submit",className:"btn",textContent:"Confirm & Save Cash Registration"});

 function existingSlugs(){return new Set(lookedUp?.registered_slugs||[])}
 function hasCpAlready(){return !!lookedUp?.cyber_pass_active}
 function isBlockedPerson(){return !!(lookedUp&&(lookedUp.archived||lookedUp.banned||lookedUp.approved_volunteer))}

 function computeTotals(){
  const cpOn=cpIn.checked&&!hasCpAlready()&&cpCfg.active;
  const cpPrice=cpOn?Number(cpCfg.price||0):0;
  let evGross=0,paidFees=[];
  for(const slug of selectedSlugs.keys()){
   const ev=evList.find(x=>x.slug===slug);
   if(!ev)continue;
   const f=(quizSlugs.has(slug)&&(cpOn||hasCpAlready()))?0:Number(ev.fee||0);
   evGross+=f;
   if(f>0)paidFees.push(f);
  }
  const code=promoIn.value.trim().toUpperCase();
  const pr=code?promoMap.get(code):null;
  let evDisc=0;
  if(pr&&evGross>0){
   if(pr.discount_type==="percent"){
    evDisc=paidFees.reduce((s,f)=>s+Math.min(f,Math.round(f*Number(pr.discount_value||0))/100),0);
   }else{
    evDisc=Math.min(evGross,Number(pr.discount_value||0));
   }
  }
  const subtotal=evGross+cpPrice;
  const net=Math.max(0,evGross-evDisc)+cpPrice;
  lastNetTotal=net;
  const cashVal=cashIn.value===""?NaN:Number(cashIn.value);
  const change=Number.isFinite(cashVal)?cashVal-net:null;
  const promoNote=!code?"":pr?(pr.no_discount?`${code} — Code applied. No discount; full payment due.`:evGross>0?`${code} (${pr.scope==="ca"?"CA":"Club Partner code"}: ${pr.discount_type==="percent"?pr.discount_value+"% off paid events":"৳"+pr.discount_value+" off total"})`:`${code} valid (Cyber Pass has no Club Partner code discount, mirrors online)`):`${code} not in active list (server verifies on save)`;

  summaryBox.replaceChildren(
   el("div",{className:"booth-summary-row"},el("span",{textContent:"Selected segments"}),el("b",{textContent:`${selectedSlugs.size} segment(s)${cpOn?" + Cyber Pass":""}`})),
   el("div",{className:"booth-summary-row"},el("span",{textContent:"Subtotal"}),el("span",{textContent:`৳${subtotal}`})),
   evDisc>0?el("div",{className:"booth-summary-row"},el("span",{textContent:"Club Partner code / CA discount"}),el("span",{textContent:`−৳${evDisc}`})):null,
   promoNote?el("small",{className:"muted",textContent:promoNote}):null,
   el("div",{className:"booth-summary-row total"},el("span",{textContent:"Net cash due"}),el("b",{textContent:`৳${net}`})),
   change!==null?el("div",{className:"booth-summary-row"},el("span",{textContent:change>=0?"Change due":"Short by"}),el("b",{style:change<0?"color:#ff7b7b":"",textContent:`৳${Math.abs(change)}` })):null
  );
  saveBtn.disabled=isBlockedPerson();
 }

 function drawSegments(){
  const taken=existingSlugs(),cpCovered=cpIn.checked||hasCpAlready(),cls=Number(classIn.value||0);
  segListEl.replaceChildren(...evList.map(ev=>{
   const already=taken.has(ev.slug),isQuiz=quizSlugs.has(ev.slug),autoQuiz=isQuiz&&cpIn.checked&&!hasCpAlready(),needsCp=isQuiz&&!cpCovered;
   const classBad=cls>0&&((ev.min_class!=null&&cls<ev.min_class)||(ev.max_class!=null&&cls>ev.max_class));
   if((already||autoQuiz||classBad||needsCp)&&selectedSlugs.has(ev.slug))selectedSlugs.delete(ev.slug);

   const picked=selectedSlugs.has(ev.slug);
   const wrap=el("div",{className:"booth-seg-item"+(picked?" is-picked":"")+((already||needsCp||classBad||autoQuiz)?" is-locked":"")});
   const cb=el("input",{type:"checkbox",checked:picked||autoQuiz,disabled:already||needsCp||classBad||autoQuiz});
   cb.dataset.slug=ev.slug;
   const feeText=autoQuiz?"Included with Cyber Pass (৳0)":ev.fee===null?"Cyber Pass quiz":ev.fee===0?"Free":`৳${ev.fee}`;
   const teamMeta=ev.team_max>1?(ev.team_min===ev.team_max?`Team of ${ev.team_max}`:`Team ${ev.team_min}–${ev.team_max}`):"Solo";
   const statusNote=already?"Already registered":classBad?`Class ${ev.min_class||5}–${ev.max_class||12} only`:needsCp?"Select Cyber Pass above first":"";
   const top=el("label",{className:"booth-seg-top"},
    el("span",{className:"booth-seg-left"},cb,el("span",{className:"booth-seg-meta"},el("b",{textContent:ev.name}),el("small",{textContent:`${teamMeta} · ${feeText}${statusNote?" · "+statusNote:""}`}))),
    picked?el("span",{className:"pill ok",textContent:"In cart"}):already?el("span",{className:"pill",textContent:"Registered"}):null
   );
   wrap.append(top);
   if(picked&&ev.team_max>1){
    const state=selectedSlugs.get(ev.slug);
    const tBox=el("div",{className:"booth-team-box"});
    const tName=el("input",{placeholder:"Team name (2–80 chars)",maxLength:80,required:true,value:state.team_name||""});
    tName.oninput=()=>{state.team_name=tName.value};
    tBox.append(tName);
    for(let i=0;i<ev.team_max-1;i++){
     const req=i<(ev.team_min-1);
     const mIn=el("input",{placeholder:`Teammate ${i+1} name${req?" (required)":" (optional)"}`,maxLength:120,required:req,value:state.member_names?.[i]||""});
     mIn.oninput=()=>{state.member_names[i]=mIn.value};
     tBox.append(mIn);
    }
    wrap.append(tBox);
   }
   cb.onchange=()=>{
    if(cb.checked)selectedSlugs.set(ev.slug,{team_name:"",member_names:Array(Math.max(0,ev.team_max-1)).fill("")});
    else selectedSlugs.delete(ev.slug);
    drawSegments();
    computeTotals();
   };
   return wrap;
  }));
 }

 function applyLookup(res,typedPhone){
  lookedUp=res?.found?res.profile:null;
  if(!lookedUp){
   lookupBox.hidden=false;
   lookupBox.className="booth-lookup-status";
   lookupBox.textContent="No existing account found for this phone — a new booth participant profile will be created with a personal Gate Pass and Claim Code.";
   if(typedPhone)phoneIn.value=typedPhone;
   cpIn.disabled=!cpCfg.active;
   drawSegments();
   computeTotals();
   return;
  }
  nameIn.value=lookedUp.full_name||"";
  schoolIn.value=lookedUp.school||"";
  if(Number(lookedUp.class)>=5&&Number(lookedUp.class)<=12)classIn.value=String(lookedUp.class);
  phoneIn.value=lookedUp.phone||typedPhone||"";
  if(lookedUp.email&&!emailIn.value)emailIn.value=lookedUp.email;
  if(hasCpAlready()){cpIn.checked=false;cpIn.disabled=true}else cpIn.disabled=!cpCfg.active;

  lookupBox.hidden=false;
  if(isBlockedPerson()){
   const reason=lookedUp.archived?"Archived participant — ask Super Admin to restore first.":lookedUp.banned?"Suspended participant — cannot register.":"Approved volunteer — cannot register for competition segments or Cyber Pass.";
   lookupBox.className="booth-lookup-status is-warn";
   lookupBox.textContent=`Blocked: ${lookedUp.full_name} (${lookedUp.exam_code||"No ID"}) — ${reason}`;
  }else{
   lookupBox.className="booth-lookup-status";
   lookupBox.textContent=`Found existing ${lookedUp.source||"online"} profile: ${lookedUp.full_name} · ID ${lookedUp.exam_code||"—"} · Gate Pass ${lookedUp.gate_pass_code||"—"}${lookedUp.cyber_pass_active?" · Cyber Pass active":""}. Already-registered segments are locked below.`;
  }
  drawSegments();
  computeTotals();
 }

 async function doLookup(){
  const raw=phoneSearch.value.trim()||phoneIn.value.trim();
  if(normPhone(raw).length<7){formMsg.textContent="Enter at least 7 digits to search by phone.";return}
  formMsg.textContent="";
  findBtn.disabled=true;
  try{
   const res=await rpc("admin_booth_lookup_phone",{t:token,p_phone:raw});
   applyLookup(res,raw);
  }catch(x){
   formMsg.textContent=x.message||"Phone search failed.";
  }finally{
   if(findBtn.isConnected)findBtn.disabled=false;
  }
 }

 function resetForm(keepReceipt=false){
  lookedUp=null;selectedSlugs.clear();
  phoneSearch.value="";nameIn.value="";schoolIn.value="";classIn.value="";
  phoneIn.value="";emailIn.value="";
  cpIn.checked=false;cpIn.disabled=!cpCfg.active;
  promoIn.value="";cashIn.value="";
  lookupBox.hidden=true;formMsg.textContent="";
  if(!keepReceipt)receiptHost.replaceChildren();
  drawSegments();computeTotals();
 }

 async function showReceiptCard(res){
  const p=res?.pass||{};
  const passData={
   gate_pass_code:p.gate_pass_code,
   participant_name:p.participant_name||p.full_name,
   exam_code:p.exam_code,
   school:p.school,
   class:p.class,
   segments:Array.isArray(p.segments)?p.segments:[]
  };
  const qrBox=el("div",{className:"booth-qr-preview"},el("small",{className:"muted",textContent:"Personal Daily Gate Pass"}),el("strong",{textContent:p.gate_pass_code||"—"}),el("small",{className:"muted",textContent:"1 scan/day · Personal pass for all registered segments"}));
  const dlBtn=el("button",{type:"button",className:"btn sm",textContent:"Download Pass PNG",disabled:!window.PassCard||!p.gate_pass_code,onclick:async()=>{
   dlBtn.disabled=true;
   try{await window.PassCard.downloadParticipantPassPng(passData,m=>adminToast(m,"error"))}
   finally{if(dlBtn.isConnected)dlBtn.disabled=false}
  }});
  const prBtn=el("button",{type:"button",className:"btn secondary sm",textContent:"Print receipt & pass",onclick:()=>{
   document.body.classList.add("printing-booth-receipt");
   window.print();
   setTimeout(()=>document.body.classList.remove("printing-booth-receipt"),300);
  }});
  const nextBtn=el("button",{type:"button",className:"btn secondary sm",textContent:"New registration",onclick:()=>resetForm(false)});

  const itemsList=el("ul",{style:"margin:0;padding-left:18px;display:grid;gap:4px"},...(res.items||[]).map(it=>el("li",{textContent:`${it.name}${it.team_name?" ("+it.team_name+")":""} — ৳${it.net_bdt}`})));
  const claimBox=res.claim_code
   ?el("div",{className:"booth-claim-box"},
     el("small",{className:"muted",textContent:"Online claim code (print/give to student — shown once): "}),
     el("code",{textContent:res.claim_code}),
     el("div",{style:"margin-top:4px;font-size:12px",className:"muted",textContent:"Student claims in Profile → 'I registered at the booth' using this phone + claim code (or confirmed email)."})
    )
   :el("p",{className:"muted",textContent:"Participant already has an online login or active claim — passes updated automatically."});

  receiptHost.replaceChildren(el("article",{className:"booth-receipt-card"},
   el("div",{className:"toolbar"},
    el("div",{},el("div",{className:"eyebrow",textContent:"BOOTH CASH RECEIPT"}),el("h3",{style:"margin:2px 0",textContent:`${res.receipt_no} · ${p.full_name} (ID ${p.exam_code||"—"})`})),
    el("span",{className:"booth-no-send",textContent:"Approved · Cash received · No email/SMS sent"})
   ),
   el("div",{className:"booth-receipt-cols"},
    el("div",{style:"display:grid;gap:10px"},
     el("div",{},document.createTextNode(`School: ${p.school||"—"} · Class ${p.class||"—"} · Phone: ${p.phone||"—"}`)),
     el("div",{className:"desk-attrib-inline"},
      el("span",{className:"muted",textContent:"Registered by: "}),adminClickBtn(res.registered_by||res.collected_by),
      el("span",{className:"muted",textContent:" · Cash received by: "}),adminClickBtn(res.collected_by),
      el("span",{className:"muted",textContent:` · Amount: ৳${res.net_total_bdt??0} · Time: ${res.collected_at?new Date(res.collected_at).toLocaleString():"Not provided"}`})
     ),
     itemsList,
     el("div",{textContent:`Subtotal: ৳${res.subtotal_bdt} · Discount: −৳${res.discount_bdt} · Net paid: ৳${res.net_total_bdt} · Cash received: ৳${res.cash_received_bdt} · Change: ৳${res.change_bdt}`}),
     claimBox,
     el("div",{className:"inline-actions"},dlBtn,prBtn,nextBtn)
    ),
    qrBox
   )
  ));

  if(window.PassCard&&p.gate_pass_code){
   try{
    await window.PassCard.ensureQrCode();
    const cv=window.PassCard.buildQrCanvas(p.gate_pass_code,190,2);
    if(cv)qrBox.prepend(cv);
   }catch{}
  }
 }

 async function loadReport(filterDate=null){
  if(!repHost)return;
  repHost.replaceChildren(el("p",{className:"muted",textContent:"Loading daily cash report…"}));
  try{
   const d=await rpc("admin_booth_daily_report",{t:token,p_date:filterDate||null});
   if(d?.current_admin)currentAdmin=d.current_admin;
   const sum=Array.isArray(d?.by_admin_day)?d.by_admin_day:[];
   const rows=Array.isArray(d?.receipts)?d.receipts:[];
   const totals=sum.reduce((a,x)=>({people:a.people+Number(x.people_count||0),regs:a.regs+Number(x.registrations_count||0),cp:a.cp+Number(x.cyber_pass_count||0),cash:a.cash+Number(x.total_cash||0)}),{people:0,regs:0,cp:0,cash:0});

   repHost.replaceChildren(
    el("div",{className:"stat-grid"},
     el("article",{className:"stat-card"},el("span",{textContent:"People"}),el("b",{textContent:String(totals.people)}),el("small",{textContent:d.role==="super_admin"?"Across shown days":"Your booth entries"})),
     el("article",{className:"stat-card"},el("span",{textContent:"Registrations"}),el("b",{textContent:String(totals.regs)}),el("small",{textContent:"Segments issued"})),
     el("article",{className:"stat-card"},el("span",{textContent:"Cyber Passes"}),el("b",{textContent:String(totals.cp)}),el("small",{textContent:"Cash bundles"})),
     el("article",{className:"stat-card"},el("span",{textContent:"Total cash"}),el("b",{textContent:`৳${totals.cash}`}),el("small",{textContent:"Net cash collected"}))
    ),
    el("h4",{className:"list-title",textContent:d.role==="super_admin"?"Daily summary by booth admin":"Your daily cash summary"}),
    sum.length?table(["Date","Booth admin","People","Registrations","Cyber Passes","Total cash"],sum.map(x=>[x.collected_date,adminClickBtn(x.admin_id),String(x.people_count),String(x.registrations_count),String(x.cyber_pass_count),`৳${x.total_cash}`])):emptyState("No booth cash receipts yet","Completed cash registrations appear here immediately."),
    el("h4",{className:"list-title",textContent:`Receipts (${rows.length})`}),
    rows.length?table(["Receipt #","Time","Registered by","Cash received by","Participant","Items","Amount","Change"],rows.map(r=>[
     el("code",{textContent:r.receipt_no}),
     r.collected_at?new Date(r.collected_at).toLocaleString():(r.collected_date||"Not provided"),
     adminClickBtn(r.registered_by_admin||r.admin_id),
     adminClickBtn(r.collected_by_admin||r.admin_id),
     `${r.full_name} (${r.exam_code||"—"})`,
     `${r.registrations_count} seg${r.includes_cyber_pass?" + Cyber Pass":""}`,
     r.net_total_bdt!=null?`৳${r.net_total_bdt}`:"Not provided",
     `৳${r.change_bdt||0}`
    ])):null
   );
  }catch(x){
   repHost.replaceChildren(el("p",{className:"notice",textContent:x.message||"Could not load cash report."}));
  }
 }

 const form=el("form",{noValidate:true});
 form.append(
  el("header",{className:"panel-card-head"},
   el("h3",{textContent:"1. Search by phone first"}),
   el("p",{textContent:"Check whether this participant already signed up online or at the booth so we attach segments to the same person."})
  ),
  el("div",{className:"search-row"},phoneSearch,findBtn,clearBtn),
  lookupBox,
  el("hr",{style:"border:none;border-top:1px solid var(--l);margin:14px 0"}),
  el("header",{className:"panel-card-head"},
   el("h3",{textContent:"2. Participant details (Classes 5–12)"}),
   el("p",{textContent:"Email is optional at the booth."})
  ),
  el("div",{className:"form-grid"},
   el("label",{className:"field",htmlFor:"booth-full-name"},el("span",{textContent:"Full name *"}),nameIn),
   el("label",{className:"field",htmlFor:"booth-school"},el("span",{textContent:"School / College *"}),schoolIn),
   el("label",{className:"field",htmlFor:"booth-class"},el("span",{textContent:"Class (5–12) *"}),classIn),
   el("label",{className:"field",htmlFor:"booth-phone"},el("span",{textContent:"Mobile number *"}),phoneIn),
   el("label",{className:"field",htmlFor:"booth-email"},el("span",{textContent:"Email (optional)"}),emailIn),
  ),
  el("hr",{style:"border:none;border-top:1px solid var(--l);margin:14px 0"}),
  el("header",{className:"panel-card-head"},
   el("h3",{textContent:"3. Select segments & Cyber Pass"}),
   el("p",{textContent:"Hidden and closed segments are excluded. Duplicate registrations on the same person are blocked."})
  ),
  el("div",{className:"booth-cp-card"},
   el("label",{className:"check-field",htmlFor:"booth-cyber-pass"},cpIn,el("span",{},el("strong",{textContent:"Include Cyber Pass "}),el("br"),cpHint)),
   el("strong",{style:"color:var(--g)",textContent:cpCfg.active?`৳${cpCfg.price}`:"Paused"})
  ),
  el("div",{style:"margin-top:10px"},segListEl),
  el("hr",{style:"border:none;border-top:1px solid var(--l);margin:14px 0"}),
  el("header",{className:"panel-card-head"},
   el("h3",{textContent:"4. Cash payment & save"}),
   el("p",{textContent:"Cash only — no bKash/Nagad transaction ID is stored. No email or SMS is sent."})
  ),
  el("div",{className:"form-grid"},
   el("label",{className:"field",htmlFor:"booth-promo"},el("span",{textContent:"Club Partner code (optional)"}),promoIn),
   el("label",{className:"field",htmlFor:"booth-cash"},el("span",{textContent:"Cash received (BDT) *"}),cashIn)
  ),
  el("div",{style:"margin-top:10px"},summaryBox),
  el("div",{className:"card-actions"},saveBtn),
  formMsg
 );
 regPanel.append(form);

 const repDate=el("input",{type:"date",className:"search",value:boot?.today_dhaka||""});
 repDate.classList.remove("search");
 const repTodayBtn=el("button",{type:"button",className:"btn secondary sm",textContent:"Today",onclick:()=>{repDate.value=boot?.today_dhaka||"";loadReport(repDate.value)}});
 const repAllBtn=el("button",{type:"button",className:"btn secondary sm",textContent:"All days",onclick:()=>{repDate.value="";loadReport(null)}});
 const repHost=el("div",{className:"booth-rep-host"});
 reportPanel.append(
  el("div",{className:"section-heading"},
   el("div",{},el("h3",{textContent:"Daily cash report"}),el("p",{textContent:boot.role==="super_admin"?"Totals per booth admin and day.":"Your desk cash totals only."})),
   el("div",{className:"inline-actions"},repDate,repTodayBtn,repAllBtn)
  ),
  repHost
 );

 phoneSearch.onkeydown=e=>{if(e.key==="Enter"){e.preventDefault();doLookup()}};
 findBtn.onclick=doLookup;
 clearBtn.onclick=()=>resetForm(true);
 classIn.onchange=()=>{drawSegments();computeTotals()};
 cpIn.onchange=()=>{drawSegments();computeTotals()};
 promoIn.oninput=computeTotals;
 cashIn.oninput=computeTotals;
 repDate.onchange=()=>loadReport(repDate.value||null);

 form.onsubmit=async e=>{
  e.preventDefault();
  formMsg.textContent="";
  if(isBlockedPerson()){formMsg.textContent="Blocked participant cannot be registered.";return}
  const fullName=nameIn.value.trim(),school=schoolIn.value.trim(),cls=Number(classIn.value||0),phone=phoneIn.value.trim(),email=emailIn.value.trim();
  if(fullName.length<2||fullName.length>100){formMsg.textContent="Enter participant full name (2–100 characters).";nameIn.focus();return}
  if(school.length<2||school.length>150){formMsg.textContent="Enter school or college name (2–150 characters).";schoolIn.focus();return}
  if(!Number.isInteger(cls)||cls<5||cls>12){formMsg.textContent="Select a valid class (5 to 12 only).";classIn.focus();return}
  if(normPhone(phone).length<7){formMsg.textContent="Enter a valid mobile number.";phoneIn.focus();return}
  if(email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)){formMsg.textContent="Enter a valid email address or leave blank.";emailIn.focus();return}
  const eventsPayload=[];
  for(const [slug,st] of selectedSlugs.entries()){
   const ev=evList.find(x=>x.slug===slug);
   if(!ev)continue;
   const mates=(st.member_names||[]).map(x=>x.trim()).filter(Boolean);
   if(ev.team_max>1&&(String(st.team_name||"").trim().length<2||String(st.team_name||"").trim().length>80)){formMsg.textContent=`Enter team name for ${ev.name}.`;return}
   if(1+mates.length<ev.team_min||1+mates.length>ev.team_max){formMsg.textContent=`${ev.name} needs ${ev.team_min}–${ev.team_max} team members (including student).`;return}
   eventsPayload.push({event_slug:slug,team_name:st.team_name?.trim()||null,member_names:mates});
  }
  const incCp=cpIn.checked&&!hasCpAlready();
  if(!eventsPayload.length&&!incCp){formMsg.textContent="Select at least one segment or Cyber Pass.";return}
  computeTotals();
  const cashVal=cashIn.value===""?NaN:Number(cashIn.value);
  if(!Number.isFinite(cashVal)||cashVal<lastNetTotal){formMsg.textContent=`Cash received must be at least ৳${lastNetTotal}.`;cashIn.focus();return}

  saveBtn.disabled=true;
  try{
   const res=await withLoader(rpc("admin_booth_register",{t:token,p_payload:{
    full_name:fullName,school,class:cls,phone,email:email||null,
    include_cyber_pass:incCp,promo_code:promoIn.value.trim().toUpperCase()||null,
    cash_received:cashVal,events:eventsPayload
   }}),"Saving cash registration…");
   adminToast(`${promoIn.value.trim()?"Code applied. ":""}Saved receipt ${res.receipt_no}.`);
   resetForm(true);
   await showReceiptCard(res);
   await loadReport(repDate.value||null);
  }catch(x){
   formMsg.textContent=x.message||"Could not save booth registration.";
  }finally{
   if(saveBtn.isConnected)saveBtn.disabled=false;
  }
 };

 drawSegments();
 computeTotals();
 await loadReport(repDate.value||null);
}
async function cyberPassDesk(c){
 const price=el("input",{type:"number",min:1,max:10000,value:"250",className:"search"}),active=el("input",{type:"checkbox",checked:true}),instructions=el("textarea",{className:"search",rows:4,placeholder:"Payment method, account number and exact payment steps shown to participants."}),heading=el("h2",{textContent:"Cyber Pass"}),save=el("button",{className:"btn",textContent:"Save Cyber Pass settings"}),notice=el("p",{className:"notice"}),list=el("div",{className:"table-wrap"});
 const draw=rows=>{const t=el("table",{className:"admin-table"}),head=el("tr");["Participant","Email","Transaction / Receipt","Desk details","Status","Submitted","Action"].forEach(x=>head.append(el("th",{textContent:x})));const body=el("tbody");(rows||[]).forEach(r=>{const tr=el("tr"),action=el("div",{className:"inline-actions"});const approve=el("button",{className:"btn sm",textContent:"Approve",disabled:r.status==="approved",onclick:()=>update(r,"approved")}),reject=el("button",{className:"btn secondary sm",textContent:"Reject",disabled:r.status==="rejected",onclick:()=>update(r,"rejected")});action.append(approve,reject);const isDesk=r.source==="booth"||!!r.receipt_no||!!r.registered_by_admin||!!r.collected_by_admin;const deskCell=isDesk?deskAttribNode(r):el("span",{className:"muted",textContent:`Online${r.amount!=null?" · ৳"+r.amount:""}${r.payer_phone?" · "+r.payer_phone:""}${r.promo_code?" · "+r.promo_code:""}`});[r.full_name||"—",r.email||"—",r.receipt_no?`${r.receipt_no} (Cash)`:(r.txn_id||"—"),deskCell,badge(r.status),new Date(r.created_at).toLocaleString(),action].forEach(v=>tr.append(el("td",{},v instanceof Node?v:el("span",{textContent:String(v)}))));body.append(tr)});t.append(el("thead",{},head),body);list.replaceChildren(t)};
 const update=async(r,status)=>{try{await rpc("admin_cyber_pass_update",{t:token,p_order:r.id,p_status:status});adminToast("Cyber Pass order updated.");await refresh()}catch(e){adminToast(e.message,"error")}};
 const refresh=async()=>{try{const d=await rpc("admin_cyber_pass_data",{t:token});price.value=d.settings?.price??250;heading.textContent=`Cyber Pass · ৳${price.value} one-time`;active.checked=d.settings?.active!==false;instructions.value=d.settings?.payment_instructions||"";draw(d.orders||[])}catch(e){notice.textContent=e.message}};
 save.onclick=async()=>{save.disabled=true;try{await rpc("admin_cyber_pass_settings_update",{t:token,p_price:Number(price.value),p_active:active.checked,p_instructions:instructions.value});notice.textContent="Cyber Pass settings saved.";heading.textContent=`Cyber Pass · ৳${Number(price.value)} one-time`;adminToast("Cyber Pass settings saved.")}catch(e){notice.textContent=e.message;adminToast(e.message,"error")}finally{save.disabled=false}};
 c.append(el("div",{className:"section-heading"},el("div",{},heading,el("p",{textContent:"Set the public price and payment instructions. Review one-time pass orders and approve access to all four quizzes."}))),el("section",{className:"panel-card"},el("header",{className:"panel-card-head"},el("h3",{textContent:"Pass settings"}),el("p",{textContent:"What participants see on the Cyber Pass page."})),el("div",{className:"form-grid"},el("label",{className:"field"},el("span",{textContent:"Price (BDT)"}),price),el("label",{className:"check-field"},active," Cyber Pass available"),el("label",{className:"field full"},el("span",{textContent:"Payment instructions"}),instructions)),el("div",{className:"card-actions"},save),notice),el("h3",{className:"list-title",textContent:"Purchase requests"}),list);price.classList.remove("search");instructions.classList.remove("search");await refresh();
}
function overview(c){const regs=[...new Map(people.flatMap(p=>p.regs).map(r=>[r.id,r])).values()],approved=regs.filter(r=>r.status==="approved").length,attended=regs.filter(r=>r.attended).length;
 /* Phase 3 dashboard: only offers what this admin's role can open */
 const canOpen=id=>(window.AdminNav?.sections||[]).some(s=>s[3].some(x=>x[0]===id)),go=id=>{tab=id;panel()};
 const cfg=siteConfig||{},DHAKA="Asia/Dhaka",start=new Date(cfg.event_start||"2027-02-04T09:00:00+06:00"),end=new Date(cfg.event_end||"2027-02-06T20:00:00+06:00"),now=new Date();
 const hour=Number(new Intl.DateTimeFormat("en-GB",{hour:"numeric",hourCycle:"h23",timeZone:DHAKA}).format(now)),greet=hour<5?"Working late":hour<12?"Good morning":hour<17?"Good afternoon":"Good evening";
 const day=d=>new Intl.DateTimeFormat("en-GB",{day:"numeric",month:"short",year:"numeric",timeZone:DHAKA}).format(d);
 const days=Math.ceil((start-now)/864e5),cd=now>end?{big:"Done",small:"The carnival has finished"}:now>=start?{big:"Live",small:"The carnival is happening now"}:{big:String(days),small:days===1?"day to go":"days to go"};
 /* T14: Master registration switch at the top of Overview (super_admin switch + confirm; others read-only badge) */
 const regOpen=cfg.registrations_open!==false;
 const regPill=el("span",{className:"pill "+(regOpen?"ok":"bad"),textContent:regOpen?"Open":"Closed"});
 const regRow=el("section",{className:"panel-card",id:"reg-master-card"});
 if(role==="super_admin"){
  const sw=el("input",{type:"checkbox",checked:regOpen,id:"master-reg-switch"});
  const swLabel=el("label",{className:"check-field",htmlFor:"master-reg-switch"},sw,el("span",{textContent:regOpen?"Accepting new online registrations":"Online registrations closed"}));
  sw.onchange=async()=>{
   const next=sw.checked;
   sw.checked=!next;
   const ok=window.openGlassDialog
    ?await openGlassDialog({title:next?"Open online registrations?":"Close online registrations?",message:next?"Participants will be able to submit new online event and Cyber Pass registrations (within active dates).":"New online event and Cyber Pass registrations will be refused immediately. Existing registrations and payments are unaffected.",confirmLabel:next?"Open registrations":"Close registrations",danger:!next})
    :confirm(next?"Open online registrations?":"Close online registrations?");
   if(!ok)return;
   sw.disabled=true;
   try{
    await withLoader(rpc("admin_set_registrations_open",{t:token,p_open:next}),next?"Opening registrations…":"Closing registrations…");
    siteConfig={...siteConfig,registrations_open:next};
    showToast(next?"Registrations opened.":"Registrations closed.");
    panel();
   }catch(x){showToast(x.message||"Could not update registration status.",{type:"error"});sw.disabled=false}
  };
  regRow.append(el("header",{className:"panel-card-head"},el("div",{className:"toolbar"},el("h3",{textContent:"Master registration switch"}),regPill),el("p",{textContent:"Turns new online event and Cyber Pass registrations on or off. Existing registrations and payments stay intact."})),el("div",{className:"toolbar"},swLabel));
 }else{
  regRow.append(el("header",{className:"panel-card-head"},el("div",{className:"toolbar"},el("h3",{textContent:"Registration status"}),regPill),el("p",{textContent:regOpen?"Online registrations are currently open.":"Online registrations are currently closed."})));
 }
 c.append(regRow);
 const chip=(label,on,warn)=>el("span",{className:"dash-chip"+(on?" on":"")+(warn?" warn":""),textContent:label});
 const chips=el("div",{className:"dash-chips"},cfg.maintenance_mode?chip("Maintenance mode is ON",true,true):null,chip(cfg.registrations_open?"Registration open":"Registration closed",!!cfg.registrations_open),chip(cfg.volunteer_apps_open?"Volunteer applications open":"Volunteer applications closed",!!cfg.volunteer_apps_open),chip(cfg.ca_apps_open?"CA applications open":"CA applications closed",!!cfg.ca_apps_open),chip(cfg.results_public?"Results public":"Results hidden",!!cfg.results_public));
 const chipsWrap=canOpen("site")?el("button",{type:"button",className:"dash-chips-btn",title:"Open site switches",onclick:()=>go("site")},chips):chips;
 c.append(el("div",{className:"welcome-card dash-hero"},el("div",{className:"dash-hero-main"},el("div",{className:"eyebrow",textContent:"LIVE OPERATIONS"}),el("h2",{textContent:`${greet}. Your carnival, in one place.`}),el("p",{textContent:"Review every participant record, manage each segment, and keep check-in and results moving."}),chipsWrap),el("div",{className:"dash-count"},el("b",{textContent:cd.big}),el("span",{textContent:cd.small}),el("small",{textContent:`${day(start)} – ${day(end)} · SCPSC, Savar`}))));
 /* 3.1 Needs attention */
 const queues=[["payments","Payments to verify",(payments.rows||[]).filter(x=>x.status==="pending").length,"bKash / Nagad references waiting"],["volunteers","Volunteer applications",volunteers.filter(x=>x.status==="pending").length,"Waiting for a decision"],["cas","Campus Ambassador applications",cas.filter(x=>x.status==="pending").length,"Waiting for a decision"],["support","Open support tickets",supportOpenCount,"Messages from participants"]].filter(q=>canOpen(q[0]));
 if(queues.length){const waiting=queues.reduce((n,q)=>n+q[2],0);
  c.append(el("div",{className:"section-heading dash-head"},el("div",{},el("h2",{textContent:"Needs attention"}),el("p",{textContent:waiting?`${waiting} item${waiting===1?"":"s"} waiting for you.`:"Nothing is waiting. All clear."}))),
   el("div",{className:"dash-queue"},...queues.map(([id,label,n,line])=>{const b=el("button",{type:"button",className:"dash-q"+(n?" hot":""),onclick:()=>go(id)},el("b",{textContent:String(n)}),el("span",{textContent:label}),el("small",{textContent:n?line:"All clear"}),el("i",{className:"dash-arrow",textContent:"→"}));b.setAttribute("aria-label",`${label}: ${n}. Open`);return b})));}
 /* 3.2 Quick actions */
 const acts=[["gate-pass","Open gate pass scanner","Scan participant QR passes at the gate"],["checkin","Check-in desk","Mark attendance by Participant ID"],["event-setup","Add segment","Create a new competition",()=>eventForm({slug:"",name:"",category:"prog",team_min:1,team_max:1,fee:0,min_class:null,max_class:null,is_open:false},true)],["site","Site switches","Registration, results, maintenance"],["notifications","Send notification","Message participants in the app"],["walkins","Walk-in roster","Add people who register on the day"]].filter(a=>canOpen(a[0]));
 if(acts.length)c.append(el("div",{className:"section-heading dash-head"},el("div",{},el("h2",{textContent:"Quick actions"}),el("p",{textContent:"The things you reach for most."}))),el("div",{className:"dash-acts"},...acts.map(([id,label,line,fn])=>el("button",{type:"button",className:"dash-act",onclick:fn||(()=>go(id))},el("b",{textContent:label}),el("small",{textContent:line})))));
 /* Numbers (same six as before; each opens its page) */
 c.append(el("div",{className:"section-heading dash-head"},el("div",{},el("h2",{textContent:"At a glance"}),el("p",{textContent:"Live numbers from the database."}))),el("div",{className:"stat-grid dash-stats"},...[["Participants",people.filter(p=>p.regs.length).length,`${people.length} account${people.length===1?"":"s"} signed up`,"participants"],["Registrations",regs.length,"Across all segments","participants"],["Approved",approved,"Confirmed entries","participants"],["Checked in",attended,"Attendance recorded","checkin"],["Segments",events.length,"Configured competitions","event-setup"],["Volunteers",volunteers.length,"Volunteer applications","volunteers"]].map(([a,b,d,id])=>{const kids=[el("span",{textContent:a}),el("b",{textContent:b}),el("small",{textContent:d})];return canOpen(id)?el("button",{type:"button",className:"stat-card stat-link",title:"Open",onclick:()=>go(id)},...kids):el("article",{className:"stat-card"},...kids)})));
 /* 3.3 Recent registrations: heading left, button right */
 const recent=regs.slice().sort((a,b)=>String(b.created_at).localeCompare(String(a.created_at))).slice(0,8);c.append(el("div",{className:"section-heading dash-head"},el("div",{},el("h2",{textContent:"Recent registrations"}),el("p",{textContent:"Latest entries across the event."})),canOpen("participants")?el("button",{className:"btn secondary",textContent:"View participants",onclick:()=>go("participants")}):null),recent.length?table(["Participant","Segment","Team","Payment ref","Status"],recent.map(r=>[r.person.exam_code+" · "+r.person.full_name,r.event,r.team_name||"Individual",r.txn_id||"—",badge(r.status)])):emptyState("No registrations yet","New segment registrations will show up here as soon as people sign up."));
}
const safeMedia=u=>/^(https?:\/\/|data:image\/(png|jpeg|webp);base64,)/i.test(u||"")?u:"";
const safeHttp=u=>/^https?:\/\//i.test(u||"")?u:"";
const initialsOf=n=>String(n||"?").trim().split(/\s+/).filter(Boolean).slice(0,2).map(w=>w[0].toUpperCase()).join("")||"?";
function avatarNode(p,cls="admin-avatar-thumb"){const src=safeMedia(p?.avatar_url);if(!src)return el("span",{className:cls+" fallback",textContent:initialsOf(p?.full_name)});const img=el("img",{className:cls+" sk",src,alt:p?.full_name||"Avatar"});const clear=()=>img.classList.remove("sk");img.onload=clear;img.onerror=()=>{clear();img.replaceWith(el("span",{className:cls+" fallback",textContent:initialsOf(p?.full_name)}))};if(img.complete&&img.naturalWidth>0)clear();return img}
const CAN_PERSON_VIEW=new Set(["super_admin","finance_admin","checkin_desk","segment_judge","volunteer_ca_lead"]);
async function openPersonView(p){
 const modal=el("dialog",{className:"admin-dialog person-view-dialog"});
 const head=el("div",{className:"person-view-head"},
  el("div",{className:"person-view-ident"},avatarNode(p,"admin-profile-photo"),el("div",{},el("span",{className:"eyebrow",textContent:"FULL PARTICIPANT RECORD"}),el("h2",{textContent:p.full_name||"Participant"}),el("p",{className:"muted",textContent:`${p.exam_code||"No ID"} · ${p.school||"—"}${p.class===13?" · University":p.class?" · Class "+p.class:""}`}))),
  el("button",{type:"button",className:"btn secondary sm",textContent:"Close",onclick:()=>modal.close()})
 );
 const body=el("div",{className:"person-view-body"},el("p",{className:"muted",textContent:"Loading full record…"}));
 modal.append(head,body);
 document.body.append(modal);
 modal.onclose=()=>modal.remove();
 modal.showModal();
 try{
  const data=await rpc("admin_person_view",{t:token,p_user_id:p.id});
  const prof=data?.profile||p;
  const gp=data?.gate_pass;
  const regs=Array.isArray(data?.registrations)?data.registrations:[];
  const vol=data?.volunteer_application;
  const ca=data?.ca_application;
  const cp=data?.cyber_pass;
  const certs=Array.isArray(data?.certificates)?data.certificates:[];
  const refunds=Array.isArray(data?.refunds)?data.refunds:[];
  const notifs=Array.isArray(data?.notifications)?data.notifications:[];
  const chips=el("div",{className:"person-view-chips"},
   el("span",{className:"id-chip",textContent:`Viewer: ${data.viewer_role||role}`}),
   prof.source==="booth"?el("span",{className:"pill ok",textContent:prof.claimed_at?"Booth (Claimed)":"Booth (Unclaimed)"}):null,
   prof.archived_at?el("span",{className:"badge rejected",textContent:`Archived${prof.archive_reason?": "+prof.archive_reason:""}`}):null,
   prof.banned_at?el("span",{className:"badge rejected",textContent:`Banned${prof.ban_reason?": "+prof.ban_reason:""}`}):null
  );
  const actBar=el("div",{className:"toolbar person-view-actions"});
  const activeSegs=regs.filter(r=>!r.archived_at&&r.status!=="rejected").map(r=>({event_slug:r.event_slug,event_name:r.event_name,status:r.status}));
  if(gp?.gate_pass_code&&activeSegs.length&&window.PassCard){
   const dlBtn=el("button",{type:"button",className:"btn sm",textContent:"Download Pass PNG",onclick:async()=>{
    dlBtn.disabled=true;
    try{await window.PassCard.downloadParticipantPassPng({gate_pass_code:gp.gate_pass_code,participant_name:prof.full_name,exam_code:prof.exam_code,school:prof.school,class:prof.class,segments:activeSegs},m=>showToast(m,{type:"error"}))}
    finally{if(dlBtn.isConnected)dlBtn.disabled=false}
   }});
   actBar.append(dlBtn);
  }
  if(vol?.status==="approved"&&vol?.pass_id&&window.PassCard){
   const volDl=el("button",{type:"button",className:"btn secondary sm",textContent:"Download Volunteer Pass PNG",onclick:async()=>{
    volDl.disabled=true;
    try{await window.PassCard.downloadVolunteerPassPng({...vol,full_name:prof.full_name},undefined,m=>showToast(m,{type:"error"}))}
    finally{if(volDl.isConnected)volDl.disabled=false}
   }});
   actBar.append(volDl);
  }
  const kvRows=[
   ["Exam ID",prof.exam_code||"—"],
   ["School",prof.school||"—"],
   ["Class",prof.class===13?"University":prof.class?`Class ${prof.class}`:"—"],
   prof.email!==null?["Email",prof.email||"—"]:null,
   prof.phone!==null?["Phone",prof.phone||"—"]:null,
   prof.address?["Address",prof.address]:null,
   prof.referred_by_ca?["Referred by CA",prof.referred_by_ca]:null
  ].filter(Boolean);
  const profSec=el("section",{className:"person-view-sec"},el("h3",{textContent:"Profile"}),el("dl",{className:"person-view-dl"},...kvRows.flatMap(([k,v])=>[el("dt",{textContent:k}),el("dd",{textContent:String(v)})])));
  const parts=[chips,actBar.childElementCount?actBar:null,profSec];
  if(gp){
   const scans=Array.isArray(gp.scans)?gp.scans:[];
   parts.push(el("section",{className:"person-view-sec"},
    el("h3",{textContent:"Personal Gate Pass"}),
    el("p",{className:"muted",textContent:`Code: ${gp.gate_pass_code||"—"} · ${gp.scanned_today?"Scanned today":"Not scanned today"} · Total scans: ${gp.total_scans||0}`}),
    scans.length?table(["Scan Date","Scanned At","Scanned By"],scans.map(s=>[s.scan_date||"—",s.scanned_at?new Date(s.scanned_at).toLocaleString():"—",s.scanned_by||"—"])):el("p",{className:"muted",textContent:"No gate pass scans recorded yet."})
   ));
  }
  parts.push(el("section",{className:"person-view-sec"},
   el("h3",{textContent:`Registrations (${regs.length})`}),
   regs.length?table(["Segment","Role","Team","Status","Attended","Payment / Desk / Score"],regs.map(r=>{
    const main=[r.payment_amount_bdt!=null?`৳${r.payment_amount_bdt}`:"",r.receipt_no?`${r.receipt_no} (Cash)`:(r.txn_id||""),r.score!=null?`Score ${r.score}`:""].filter(Boolean).join(" · ")||"—";
    const isDesk=r.source==="booth"||!!r.receipt_no||!!r.registered_by_admin||!!r.collected_by_admin;
    if(!isDesk)return[`${r.event_name||r.event_slug}${r.archived_at?" (Archived)":""}`,r.is_leader?"Leader":"Member",r.team_name||"Solo",badge(r.status),r.attended?"Yes":"No",main];
    return[`${r.event_name||r.event_slug}${r.archived_at?" (Archived)":""}`,r.is_leader?"Leader":"Member",r.team_name||"Solo",badge(r.status),r.attended?"Yes":"No",el("div",{className:"desk-cell-stack"},main!=="—"?el("div",{textContent:main}):null,deskAttribNode(r))];
   })):el("p",{className:"muted",textContent:"No registrations."})
  ));
  if(cp){
   const cpIsDesk=cp.source==="booth"||!!cp.receipt_no||!!cp.registered_by_admin||!!cp.collected_by_admin;
   parts.push(el("section",{className:"person-view-sec"},
    el("h3",{textContent:"Cyber Pass"}),
    el("p",{className:"muted",textContent:`Status: ${cp.status} · Amount: ৳${cp.amount}${cp.receipt_no?" · Receipt "+cp.receipt_no+" (Cash)":cp.txn_id?" · TrxID "+cp.txn_id:""}${cp.archive_reason?" · "+cp.archive_reason:""}`}),
    cpIsDesk?deskAttribNode(cp):null
   ));
  }
  if(vol){
   const vScans=Array.isArray(vol.scans)?vol.scans:[];
   parts.push(el("section",{className:"person-view-sec"},
    el("h3",{textContent:"Volunteer Application"}),
    el("p",{className:"muted",textContent:`Status: ${vol.status}${vol.pass_id?" · Pass "+vol.pass_id:""}${vol.assigned_department?" · "+vol.assigned_department:""}${vol.assigned_shift?" · "+vol.assigned_shift:""} · Scans: ${vol.total_scans||0}/${vol.max_scans||3}`}),
    vScans.length?table(["Scan Date","Scanned At","Scanned By"],vScans.map(s=>[s.scan_date||"—",s.scanned_at?new Date(s.scanned_at).toLocaleString():"—",s.scanned_by||"—"])):null
   ));
  }
  if(ca){
   parts.push(el("section",{className:"person-view-sec"},
    el("h3",{textContent:"Campus Ambassador"}),
    el("p",{className:"muted",textContent:`Status: ${ca.status}${ca.ca_code?" · Code "+ca.ca_code:""} · Referrals: ${ca.referrals_total||0} total (${ca.referrals_confirmed||0} confirmed)`})
   ));
  }
  if(certs.length){
   parts.push(el("section",{className:"person-view-sec"},
    el("h3",{textContent:`Certificates (${certs.length})`}),
    table(["Code","Type","Segment","Status"],certs.map(c=>[c.code,c.recipient_type,c.event_slug||"—",c.revoked?"Revoked":"Valid"]))
   ));
  }
  if(refunds.length){
   parts.push(el("section",{className:"person-view-sec"},
    el("h3",{textContent:`Refunds (${refunds.length})`}),
    table(["Item","Amount","Method","Status","Reason"],refunds.map(r=>[r.item_label,`৳${r.amount_bdt}`,r.payment_method,badge(r.status==="refunded"?"approved":r.status==="pending"?"pending":"rejected"),r.reason||"—"]))
   ));
  }
  if(notifs.length){
   parts.push(el("section",{className:"person-view-sec"},
    el("h3",{textContent:`Notifications (${notifs.length})`}),
    table(["Title","Sent","Read"],notifs.map(n=>[n.title,n.created_at?new Date(n.created_at).toLocaleString():"—",n.read_at?"Yes":"No"]))
   ));
  }
  body.replaceChildren(...parts.filter(Boolean));
 }catch(x){
  body.replaceChildren(el("p",{className:"notice",textContent:x.message||"Could not load full participant record. Run supabase/v2-29-t13-person-view.sql first."}));
 }
}
function profileEditor(d,p){
 const form=el("div",{className:"profile-edit"}),grid=el("div",{className:"field-grid"}),
 inputs=[field("Full name",p.full_name),field("Email (read only)",p.email),field("Phone",p.phone),field("Address",p.address||""),field("School",p.school),field("Class",p.class,"number"),field("Volunteer status",p.volunteer||"not applied"),field("Facebook profile",p.facebook_url||""),field("Instagram profile",p.instagram_url||""),field("Picture URL",p.avatar_url||"")];
 inputs[1].querySelector("input").disabled=true;inputs[6].querySelector("input").disabled=true;
 if(role!=="super_admin")inputs.forEach(x=>{const i=x.querySelector("input");if(i)i.disabled=true});
 grid.append(...inputs);
 const photoWrap=el("div",{className:"admin-profile-head"});let photoEl=avatarNode(p,"admin-profile-photo");
 const socialRow=el("div",{className:"admin-social-row"});
 const renderSocials=()=>{
  socialRow.replaceChildren();
  const fb=safeHttp(p.facebook_url),ig=safeHttp(p.instagram_url);
  if(fb)socialRow.append(el("a",{className:"admin-social-pill",href:fb,target:"_blank",rel:"noopener noreferrer",textContent:"Facebook"}));
  if(ig)socialRow.append(el("a",{className:"admin-social-pill",href:ig,target:"_blank",rel:"noopener noreferrer",textContent:"Instagram"}));
 };
 renderSocials();
 photoWrap.append(photoEl,el("div",{},el("h3",{textContent:p.full_name}),el("p",{className:"muted",textContent:`${p.exam_code||"No ID"} · ${p.email||"Walk-in"} · ${p.phone||"No phone"}`}),socialRow));
 const msg=el("span",{className:"save-note"}),save=el("button",{className:"btn",textContent:"Save participant details",onclick:async()=>{
  save.disabled=true;
  try{
   const next={
    full_name:inputs[0].querySelector("input").value,
    phone:inputs[2].querySelector("input").value,
    address:inputs[3].querySelector("input").value.trim(),
    school:inputs[4].querySelector("input").value,
    class:Number(inputs[5].querySelector("input").value),
    facebook_url:inputs[7].querySelector("input").value.trim(),
    instagram_url:inputs[8].querySelector("input").value.trim(),
    avatar_url:inputs[9].querySelector("input").value.trim()
   };
   await withLoader(rpc("admin_update_profile",{t:token,p_id:p.id,p_name:next.full_name,p_phone:next.phone,p_school:next.school,p_class:next.class,p_avatar:next.avatar_url,p_facebook:next.facebook_url,p_instagram:next.instagram_url,p_address:next.address}),"Saving participant…");
   Object.assign(p,next);
   const nextPhoto=avatarNode(p,"admin-profile-photo");
   photoEl.replaceWith(nextPhoto);photoEl=nextPhoto;
   renderSocials();
   msg.textContent="Saved";
  }catch(x){msg.textContent=x.message}
  save.disabled=false;
 }});
 form.append(photoWrap,el("h3",{textContent:"Participant details"}),grid,el("p",{className:"muted",textContent:`Volunteer: ${p.volunteer||"none"}${p.volunteer_department?" · "+p.volunteer_department:""}${p.volunteer_shift?" · "+p.volunteer_shift:""}${p.volunteer_kit_issued?" · kit issued":""} · CA: ${p.ca_status||"none"}${p.ca_code?" · "+p.ca_code:""}`}));
 const pvBtn=CAN_PERSON_VIEW.has(role)?el("button",{type:"button",className:"btn secondary sm",textContent:"View full record",onclick:()=>openPersonView(p)}):null;
 if(role==="super_admin"){
  const arch=el("button",{type:"button",className:"btn danger sm",textContent:"Archive person",onclick:async()=>{
   const why=window.openGlassDialog
    ?await openGlassDialog({title:"Archive participant?",message:`${p.full_name} (${p.exam_code||"No ID"}) and their registrations will be hidden everywhere and blocked from signing in or scanning in. Nothing is deleted and you can restore them anytime from Archived.`,optionalInput:true,inputLabel:"Reason (optional)",inputPlaceholder:"Optional reason for archiving",confirmLabel:"Archive",danger:true})
    :prompt("Optional reason for archiving "+p.full_name+" (Cancel to abort):");
   if(why===null)return;
   arch.disabled=true;
   try{
    await withLoader(rpc("admin_archive_person",{t:token,p_user_id:p.id,p_reason:why||""}),"Archiving participant…");
    showToast("Participant archived.");
    await load();
   }catch(x){showToast(x.message||"Could not archive participant.",{type:"error"});if(arch.isConnected)arch.disabled=false}
  }});
  form.append(el("div",{className:"toolbar"},save,pvBtn,arch,msg));
 }else if(pvBtn){
  form.append(el("div",{className:"toolbar"},pvBtn));
 }
 form.append(el("h3",{textContent:"Registered segments and participation"}));
 if(!p.regs.length)form.append(el("p",{className:"muted",textContent:"No registrations on this profile."}));
 p.regs.forEach(r=>form.append(registrationCard(p,r)));
 d.append(form);
}
function registrationCard(p,r,onSaved){const status=el("select");["pending","approved","rejected"].forEach(v=>status.append(new Option(v,v,false,v===r.status)));const score=el("input",{type:"number",min:0,step:"0.01",placeholder:"Marks",value:r.score??""}),att=el("input",{type:"checkbox",checked:r.attended}),note=el("span",{className:"save-note"}),pill=badge(r.status),locked=events.some(e=>e.slug===r.event_slug&&e.scores_locked),canEdit=role==="super_admin"||role==="checkin_desk"||role==="segment_judge"&&!locked;status.disabled=role!=="super_admin";score.disabled=!(role==="super_admin"||role==="segment_judge"&&!locked);att.disabled=!(role==="super_admin"||role==="checkin_desk");const save=el("button",{className:"btn sm",textContent:"Save result",disabled:!canEdit,onclick:async()=>{save.disabled=true;try{await saveReg(r,{status:status.value,score:score.value===""?null:Number(score.value),attended:att.checked});pill.textContent=r.status;pill.className="badge "+r.status;note.textContent="Saved";if(onSaved)onSaved()}catch(x){note.textContent=x.message}save.disabled=!canEdit}});const archReg=role==="super_admin"?el("button",{type:"button",className:"btn secondary sm",textContent:"Archive",onclick:async()=>{const why=window.openGlassDialog?await openGlassDialog({title:"Archive this registration?",message:`${p.full_name} — ${r.event}. Hidden from active counts, rosters, and gate pass scans until restored.`,optionalInput:true,inputLabel:"Reason (optional)",inputPlaceholder:"Optional reason for archiving",confirmLabel:"Archive entry",danger:true}):prompt("Optional reason to archive this registration:");if(why===null)return;archReg.disabled=true;try{await withLoader(rpc("admin_archive_registration",{t:token,p_registration:r.id,p_reason:why||""}),"Archiving registration…");showToast("Registration archived.");await load()}catch(x){note.textContent=x.message;if(archReg.isConnected)archReg.disabled=false}}}):null;const namesText=(r.member_names&&r.member_names.length)?r.member_names.join(", "):(r.team||[]).join(", ");const metaEl=el("div",{className:"registration-meta"},document.createTextNode(`${r.team_name?"Team: "+r.team_name+" · ":""}Payment ref: ${r.receipt_no?r.receipt_no+" (Cash)":(r.txn_id||"none")} · Members: ${namesText||p.email||"—"}${r.leader_email||r.leader_phone?` · Leader: ${r.leader_email||""}${r.leader_phone?` · ${r.leader_phone}`:""}`:""}`));if(r.source==="booth"||r.receipt_no||r.registered_by_admin||r.collected_by_admin){metaEl.append(deskAttribNode(r))}if(r.entry_path)metaEl.append(el("span",{textContent:" · "}),el("a",{href:`${CFG.url}/storage/v1/object/public/entries/${String(r.entry_path).split("/").map(encodeURIComponent).join("/")}`,target:"_blank",rel:"noopener noreferrer",textContent:"View entry"+(r.entry_name?` (${r.entry_name})`:"")}));return el("article",{className:"registration-card"},el("div",{className:"registration-head"},el("b",{textContent:r.event}),pill),metaEl,el("div",{className:"result-controls"},el("label",{},el("span",{textContent:"Status"}),status),el("label",{},el("span",{textContent:"Score"}),score),el("label",{className:"check-field"},att," Participated / checked in"),save,archReg,note))}
function segments(c){const select=el("select",{className:"search"},new Option("Choose a segment",""),...events.map(e=>new Option(e.name,e.slug)));const host=el("div",{className:"segment-results"});select.onchange=()=>draw();function draw(){host.replaceChildren();if(!select.value)return;const e=events.find(x=>x.slug===select.value),byId=new Map();people.forEach(p=>p.regs.forEach(r=>{if(r.event_slug===e.slug&&!byId.has(r.id)){const owner=people.find(x=>x.id===r.user_id)||p;byId.set(r.id,{p:owner,r})}}));const entries=[...byId.values()];entries.sort((a,b)=>a.r.score===b.r.score?Number(a.r.tie_breaker_rank??Infinity)-Number(b.r.tie_breaker_rank??Infinity):(b.r.score??-1)-(a.r.score??-1));const ranked=entries.filter(x=>x.r.status!=="rejected"&&x.r.score!=null),best=ranked.length?Math.max(...ranked.map(x=>Number(x.r.score))):null,first=ranked.slice().sort((a,b)=>b.r.score-a.r.score);host.append(el("div",{className:"result-summary"},el("div",{},el("span",{textContent:"LEADING SCORE"}),el("b",{textContent:best===null?"—":String(best)})),el("div",{},el("span",{textContent:"ENTRIES"}),el("b",{textContent:entries.length})),el("div",{},el("span",{textContent:"RANKED"}),el("b",{textContent:ranked.length})),el("p",{textContent:best===null?"Add marks to calculate the live ranking.":"Top: "+first.filter(x=>Number(x.r.score)===best).map(x=>x.p.full_name+" · "+x.p.exam_code).join(" / ")})));host.append(table(["Rank","Participant ID","Participant / team","Status","Marks","Participation"],entries.map(({p,r})=>[r.score==null?"—":String(r.status==="rejected"?"—":(r.tie_breaker_rank??ranked.filter(x=>Number(x.r.score)>Number(r.score)).length+1)),p.exam_code,p.full_name+(r.team_name?" · "+r.team_name:""),badge(r.status),String(r.score??"—"),r.attended?"Checked in":"Not checked in"])),el("div",{className:"segment-editor"},el("h3",{textContent:"Update marks and check-in"}),...entries.map(({p,r})=>registrationCard(p,r,draw))))}const guide=el("div",{className:"empty-guide"},el("b",{textContent:events.length?"Pick a segment to start":"No segments yet"}),el("p",{textContent:events.length?"You will see the leading score, the live ranking, and a card for each entry where you can enter marks and check-in.":"Add a segment in Competitions → Segments first."}));const show=()=>guide.hidden=!!select.value;select.addEventListener("change",show);c.append(el("div",{className:"section-heading"},el("div",{},el("h2",{textContent:"Competition results"}),el("p",{textContent:"Enter marks for each participant. Rankings and highest score update automatically."}))),el("section",{className:"panel-card"},el("label",{className:"field"},el("span",{textContent:"Segment"}),select)),guide,host);show()}
function dropdown(values,selected){const s=el("select",{className:"search"});values.forEach(v=>s.append(new Option(v==="all"?"All statuses":v||"Select…",v,false,v===selected)));return s}
function volunteerDesk(c){const status=dropdown(["all","pending","shortlisted","approved","rejected","revoked"],"all"),q=el("input",{className:"search",placeholder:"Search name, School ID or six-digit ID"}),host=el("div");
 const shirtOf=v=>v.tshirt_size==="2XL"?"XXL":(v.tshirt_size||"—");
 function draw(){const list=volunteers.filter(v=>(status.value==="all"||v.status===status.value)&&[v.full_name,v.exam_code,v.school_id,v.contact_number||v.phone,v.email,v.pass_id].join(" ").toLowerCase().includes(q.value.toLowerCase()));host.replaceChildren(table(["Applicant","Application","Status and assignment"],list.map(v=>[v.full_name+" · "+v.exam_code+" · School ID "+(v.school_id||"—")+" · "+v.email,el("details",{},el("summary",{textContent:"View application"}),el("p",{textContent:`Contact: ${v.contact_number||v.phone||"—"} · School ID: ${v.school_id||"—"} · SCPSC student: ${v.school_id?(v.is_scpsc_student?"Yes":"No"):"— (old application)"} · Shirt: ${shirtOf(v)}${v.pass_id?" · Pass: "+v.pass_id:""}`}),el("p",{textContent:"Experience: "+(v.past_experience||"—")}),el("p",{textContent:"Motivation: "+(v.motivation||"—")})),(()=>{const st=dropdown(["pending","shortlisted","approved","rejected","revoked"],v.status),department=dropdown(["","Logistics","Media","Tech","Hospitality","Registration Desk"],v.assigned_department||v.preferred_department||""),shift=el("input",{className:"search",placeholder:"Assigned shift",value:v.assigned_shift||""}),note=el("textarea",{className:"search",placeholder:"Organizer note",value:v.admin_note||""}),kit=el("input",{type:"checkbox",checked:v.kit_issued}),save=el("button",{className:"btn sm",textContent:"Save decision",onclick:async()=>{save.disabled=true;try{await withLoader(rpc("admin_update_volunteer",{t:token,p_id:v.user_id,p_status:st.value,p_note:note.value,p_department:department.value,p_shift:shift.value,p_kit:kit.checked}),"Saving decision…");Object.assign(v,{status:st.value,admin_note:note.value,assigned_department:department.value,assigned_shift:shift.value,kit_issued:kit.checked});draw()}catch(x){showToast(x.message,{type:"error"})}save.disabled=false}});return el("div",{className:"application-actions"},st,department,shift,note,el("label",{className:"check-field"},kit," Kit issued"),save)})()])))}
 const scanBox=el("div",{className:"toolbar"},el("input",{className:"search",placeholder:"Scan or enter Volunteer Pass ID (VOL-...)"}),el("button",{className:"btn secondary",textContent:"Verify pass"}));
 const scanInput=scanBox.querySelector("input"),scanBtn=scanBox.querySelector("button"),scanOut=el("p",{className:"muted"});
 const doScan=async()=>{const code=scanInput.value.trim();if(!code)return;scanBtn.disabled=true;try{const out=await withLoader(rpc("admin_lookup_volunteer_pass",{t:token,p_pass_id:code}),"Verifying pass…");scanOut.textContent=out?.found?`${out.full_name} — ${out.status} · School ID ${out.school_id||"—"} · Shirt ${out.tshirt_size||"—"} · Scans ${out.total_scans||0}/${out.max_scans||3}${out.scanned_today?" (checked in today)":""} · ${out.contact_number||""}`:(out?.reason||"Pass not found.");}catch(x){scanOut.textContent=x.message}scanBtn.disabled=false};
 scanBtn.onclick=doScan;scanInput.onkeydown=e=>{if(e.key==="Enter"){e.preventDefault();doScan()}};
 const exportBtn=el("button",{className:"btn secondary",textContent:"Export duty roster CSV",onclick:()=>download("volunteer-duty-roster.csv",[["ID","Name","Email","Contact","School ID","SCPSC student","T-shirt","Status","Assigned department","Shift","Kit issued","Pass ID"],...volunteers.map(v=>[v.exam_code||"",v.full_name||"",v.email||"",v.contact_number||v.phone||"",v.school_id||"",v.school_id?(v.is_scpsc_student?"Yes":"No"):"",shirtOf(v)==="—"?"":shirtOf(v),v.status||"",v.assigned_department||"",v.assigned_shift||"",v.kit_issued?"Yes":"No",v.pass_id||""])])});
 c.append(el("div",{className:"section-heading"},el("div",{},el("h2",{textContent:`Volunteer applications · ${volunteers.length}`}),el("p",{textContent:"SCPSC student volunteers only. Review applications, assign departments and shifts, track kit handout — approving a volunteer issues their Volunteer Gate Pass ID."})),exportBtn),el("div",{className:"two-col tight"},el("section",{className:"panel-card"},el("header",{className:"panel-card-head"},el("h3",{textContent:"Find applications"})),el("div",{className:"search-row"},status,q)),el("section",{className:"panel-card"},el("header",{className:"panel-card-head"},el("h3",{textContent:"Check a volunteer pass"})),scanBox,scanOut)),host);scanBox.className="search-row";[status,q].forEach(x=>x.oninput=x.onchange=draw);draw()
}
function caDesk(c){const status=dropdown(["all","pending","shortlisted","approved","rejected","revoked"],"all"),inst=dropdown(["all",...new Set(cas.map(a=>a.institution).filter(Boolean))],"all"),q=el("input",{className:"search",placeholder:"Search name or six-digit ID"}),host=el("div");
 const leaders=[...cas].filter(a=>a.status==="approved").sort((a,b)=>(b.referrals_confirmed||0)-(a.referrals_confirmed||0)||(b.referrals_total||0)-(a.referrals_total||0));
 function draw(){const list=cas.filter(a=>(status.value==="all"||a.status===status.value)&&(inst.value==="all"||a.institution===inst.value)&&[a.full_name,a.exam_code,a.institution,a.email].join(" ").toLowerCase().includes(q.value.toLowerCase()));host.replaceChildren(table(["Applicant","Application","Referrals","Decision"],list.map(a=>[a.full_name+" · "+a.exam_code+" · "+a.institution+" · "+a.email,el("details",{},el("summary",{textContent:"View application"}),el("p",{textContent:`Phone: ${a.phone} · Class: ${a.class_grade} · Social: ${a.social_url}`}),el("p",{textContent:"Club roles: "+(a.club_roles||"—")}),el("p",{textContent:`Expected reach: ${a.expected_reach} · Plan: ${a.outreach_plan}`})),`${a.referrals_total||0} total · ${a.referrals_confirmed||0} confirmed`+(a.ca_code?` · Code ${a.ca_code} · ${a.discount_value>0?a.discount_value+(a.discount_type==="percent"?"% off":" BDT off"):"no discount"}`:""),(()=>{const st=dropdown(["pending","shortlisted","approved","rejected","revoked"],a.status),note=el("textarea",{className:"search",placeholder:"Organizer note",value:a.admin_note||""}),save=el("button",{className:"btn sm",textContent:"Save decision",onclick:async()=>{save.disabled=true;try{await withLoader(rpc("admin_update_ca",{t:token,p_id:a.user_id,p_status:st.value,p_note:note.value}),"Saving decision…");await load()}catch(x){showToast(x.message,{type:"error"})}save.disabled=false}});const parts=[st,note,save];
if(a.status==="approved"&&a.ca_code){const dt=dropdown(["percent","fixed"],a.discount_type||"percent"),dv=el("input",{className:"search",type:"number",min:0,step:"0.01",placeholder:"Discount",value:String(a.discount_value??0)}),ds=el("button",{className:"btn secondary sm",textContent:"Save discount",onclick:async()=>{const n=Number(dv.value);if(!Number.isFinite(n)||n<0)return showToast("Enter a discount of 0 or more.",{type:"error"});if(dt.value==="percent"&&n>100)return showToast("Percent discount cannot exceed 100.",{type:"error"});ds.disabled=true;try{await withLoader(rpc("admin_set_ca_discount",{t:token,p_id:a.user_id,p_type:dt.value,p_value:n}),"Saving discount…");await load()}catch(x){showToast(x.message,{type:"error"})}ds.disabled=false}});parts.push(el("p",{className:"muted",textContent:"Discount for anyone who applies code "+a.ca_code+" (percent or fixed BDT):"}),dt,dv,ds)}
return el("div",{className:"application-actions"},...parts)})()])))}
 const exp=el("button",{className:"btn secondary",textContent:"Export CA report CSV",onclick:()=>download("campus-ambassadors.csv",[["ID","Name","Institution","Phone","Status","CA code","Total referrals","Confirmed referrals","Discount type","Discount value","Note"],...cas.map(a=>[a.exam_code,a.full_name,a.institution,a.phone,a.status,a.ca_code,a.referrals_total,a.referrals_confirmed,a.discount_type,a.discount_value,a.admin_note])])});
 c.append(el("div",{className:"section-heading"},el("div",{},el("h2",{textContent:"Referral leaderboard"}),el("p",{textContent:"Approved Campus Ambassadors · total signups vs. confirmed registrations."}))),table(["Rank","Ambassador","Institution","Total","Confirmed"],leaders.map((a,i)=>[String(i+1),a.full_name+" · "+a.ca_code,a.institution,String(a.referrals_total||0),String(a.referrals_confirmed||0)])),el("div",{className:"section-heading"},el("div",{},el("h2",{textContent:`Applications · ${cas.length}`}),el("p",{textContent:"Review CA applications and export the full report."})),exp),el("div",{className:"toolbar"},status,inst,q),host);[status,inst,q].forEach(x=>x.oninput=x.onchange=draw);draw()
}
function copyBtn(v){const b=el("button",{type:"button",className:"btn secondary sm",textContent:"Copy TrxID",onclick:async()=>{try{await navigator.clipboard.writeText(v);b.textContent="✓ Copied";setTimeout(()=>b.textContent="Copy TrxID",1200)}catch{showToast("Could not copy",{type:"error"})}}});return b}
function paymentDesk(c,part="queue"){const rows=[...(payments.rows||[])].sort((a,b)=>new Date(a.created_at)-new Date(b.created_at)),rev=payments.revenue||[];const revGrid=el("div",{className:"stat-grid"},...rev.map(x=>el("article",{className:"stat-card"},el("span",{textContent:x.name+" · "+x.status}),el("b",{textContent:"৳"+x.amount_bdt}),el("small",{textContent:x.total+" registrations"}))));if(part==="queue"){c.append(revGrid);/* Phase 4: page heading first, revenue cards under it */queueMicrotask(()=>{const h=c.querySelector(".section-heading");if(h)h.after(revGrid)})}const exportBtn=el("button",{className:"btn secondary",textContent:"Export payment queue",onclick:()=>download("payment-queue.csv",[["ID","Participant","ID code","Segment","TrxID","Sender phone","Amount BDT","Duplicate TrxID","Duplicate sender phone","Submitted"],...rows.map(r=>[r.id,r.participant,r.exam_code,r.event_slug,r.txn_id,r.payer_phone,r.payment_amount_bdt,r.duplicate_txn,r.duplicate_phone,r.created_at])])});
 (part==="queue"?c:{append(){}}).append(el("div",{className:"section-heading"},el("div",{},el("h2",{textContent:`Pending payment verification · ${rows.length}`}),el("p",{textContent:"Oldest submissions first. Duplicate transaction references and sender numbers are flagged."})),exportBtn),table(["Participant / segment","Payment details","Risk flags","Review"],rows.map(r=>[r.participant+" · "+r.exam_code+" · "+r.event_slug+" · "+r.email,el("div",{},el("p",{textContent:`TrxID: ${r.txn_id} · Sender: ${r.payer_phone||r.phone} · Amount: ৳${r.payment_amount_bdt??"—"}`}),copyBtn(r.txn_id)),el("div",{},r.duplicate_txn?el("span",{className:"badge warn",textContent:"DUPLICATE TRXID"}):null,r.duplicate_phone?el("span",{className:"badge warn",textContent:"DUPLICATE SENDER"}):null),(()=>{const approve=el("button",{className:"btn sm",textContent:"Approve",onclick:async()=>{approve.disabled=true;try{await reviewPayment(r,"approved","")}finally{if(approve.isConnected)approve.disabled=false}}}),reject=el("button",{className:"btn secondary sm",textContent:"Reject",onclick:async()=>{const why=await openGlassDialog({title:"Reject payment",message:r.participant,requireInput:true,confirmLabel:"Reject"});if(why){reject.disabled=true;try{await reviewPayment(r,"rejected",why)}finally{if(reject.isConnected)reject.disabled=false}}}}),waive=el("button",{className:"btn secondary sm",textContent:"Waive fee",onclick:async()=>{const why=await openGlassDialog({title:"Waive payment",message:r.participant,requireInput:true,confirmLabel:"Waive"});if(why){waive.disabled=true;try{await reviewPayment(r,"waived",why)}finally{if(waive.isConnected)waive.disabled=false}}}});return el("div",{className:"application-actions"},approve,reject,waive)})()])));
 (part==="promos"?c:{append(){}}).append(el("div",{className:"section-heading"},el("div",{},el("h2",{textContent:"Club Partner code manager"}),el("p",{textContent:"Create, edit, deactivate, or cap BDT and percentage Club Partner code discounts."})),promoForm()),table(["Code","Discount","Uses","Expiry","Active","Manage"],promos.map(p=>[p.code,p.no_discount?"No discount":`${p.discount_value}${p.discount_type==="percent"?"%":" BDT"}`,`${p.uses}/${p.max_uses??"∞"}`,p.expires_at||"Never",p.active?"Yes":"No",el("button",{className:"btn secondary sm",textContent:"Edit",onclick:()=>promoForm(p)})])));
 if(part==="refunds"){
  const queueHost=el("div");
  const loadRefundQueue=async()=>{
   const sk=tableSkeleton(["Participant","Item & Method","Amount & Ref","Reason","Status","Action"],6);
   queueHost.replaceChildren(sk);
   try{
    const qrows=await rpc("admin_refund_queue",{t:token});
    if(!Array.isArray(qrows)||!qrows.length){
     queueHost.replaceChildren(el("p",{className:"muted",textContent:"No queued refunds (for approved volunteers or cancelled passes)."}));
     return;
    }
    queueHost.replaceChildren(table(["Participant","Item & Method","Amount & Ref","Reason","Status","Action"],qrows.map(rq=>{
     const act=rq.status==="pending"
      ?(()=>{
        const actBox=el("div",{className:"application-actions"});
        const resolve=(nextStatus,label,cls="btn sm")=>el("button",{type:"button",className:cls,textContent:label,onclick:async()=>{
         const why=window.openGlassDialog
          ?await openGlassDialog({title:`${label}?`,message:`${rq.full_name} · ${rq.item_label} (৳${rq.amount_bdt}, ${rq.payment_method})`,optionalInput:true,inputLabel:"Note / reference (optional)",inputPlaceholder:"Optional payout ref or note",confirmLabel:label})
          :prompt(`Optional note for ${label}:`);
         if(why===null)return;
         try{
          await withLoader(rpc("admin_mark_refund_done",{t:token,p_refund_id:rq.id,p_status:nextStatus,p_note:why||""}),"Updating refund…");
          showToast(`Marked as ${nextStatus}.`);
          await loadRefundQueue();
         }catch(x){showToast(x.message||"Could not update refund.",{type:"error"})}
        }});
        actBox.append(resolve("refunded","Mark Refunded","btn sm"),resolve("waived","Waive","btn secondary sm"),resolve("dismissed","Dismiss","btn secondary sm"));
        return actBox;
       })()
      :el("span",{className:"muted",textContent:`${rq.resolved_by||"admin"}${rq.resolved_at?" · "+new Date(rq.resolved_at).toLocaleDateString():""}${rq.note?" · "+rq.note:""}`});
     return [
      `${rq.full_name} · ${rq.exam_code||"—"}${rq.phone?" · "+rq.phone:""}`,
      el("div",{},el("span",{textContent:rq.item_label+" · "}),el("span",{className:"badge "+(rq.payment_method==="cash"?"pending":"approved"),textContent:rq.payment_method})),
      `৳${rq.amount_bdt}${rq.receipt_or_txn?" · "+rq.receipt_or_txn:""}`,
      rq.reason||"—",
      badge(rq.status==="refunded"?"approved":rq.status==="pending"?"pending":"rejected"),
      act
     ];
    })));
   }catch(x){
    queueHost.replaceChildren(el("p",{className:"notice",textContent:x.message||"Could not load refund queue. Run supabase/v2-28-t11-volunteer-rules.sql first."}));
   }
  };
  c.append(el("div",{className:"section-heading"},el("div",{},el("h2",{textContent:"Volunteer & archived pass refund queue"}),el("p",{textContent:"Automatically populated when a paid participant is approved as a volunteer."})),el("button",{type:"button",className:"btn secondary sm",textContent:"Refresh queue",onclick:loadRefundQueue})),queueHost);
  loadRefundQueue();
 }
 const approved= [...new Map(people.flatMap(p=>p.regs).filter(r=>r.status==="approved").map(r=>[r.id,r])).values()];(part==="refunds"?c:{append(){}}).append(el("div",{className:"section-heading"},el("div",{},el("h2",{textContent:"Refund log"}),el("p",{textContent:"Record refunds with amount and reason for the financial audit trail."}))),table(["Participant","Segment","Refund action"],approved.map(r=>[r.person?.full_name||r.user_id,r.event,(()=>{const amount=el("input",{className:"search",type:"number",min:0.01,step:"0.01",placeholder:"Amount BDT"}),reason=el("input",{className:"search",placeholder:"Refund reason"}),btn=el("button",{className:"btn secondary sm",textContent:"Log refund",onclick:async()=>{if(!amount.value||!reason.value.trim())return showToast("Enter the refund amount and reason.",{type:"error"});try{await rpc("admin_review_payment",{t:token,p_registration:r.id,p_action:"refund_logged",p_reason:reason.value,p_amount:+amount.value});btn.textContent="Logged";btn.disabled=true}catch(x){showToast(x.message,{type:"error"})}}});return el("div",{className:"application-actions"},amount,reason,btn)})()])))}
async function reviewPayment(r,action,reason){if(["rejected","waived"].includes(action)&&reason.trim().length<3)return showToast("Enter a reason for this action.",{type:"error"});try{await withLoader(rpc("admin_review_payment",{t:token,p_registration:r.id,p_action:action,p_reason:reason,p_amount:null}),"Updating payment…");await load()}catch(x){showToast(x.message,{type:"error"})}}
function eventSetup(c){const add=el("button",{className:"btn",textContent:"Add segment",onclick:()=>eventForm({slug:"",name:"",category:"prog",team_min:1,team_max:1,fee:0,min_class:null,max_class:null,is_open:false},true)});c.append(el("div",{className:"section-heading"},el("div",{},el("h2",{textContent:"Segments and registration settings"}),el("p",{textContent:"Maintain the segment directory, eligibility, fees, team limits, and registration availability."})),add),events.length?null:emptyState("No segments yet","Add your first competition. It stays hidden from the public until you open registration.",el("button",{className:"btn",textContent:"Add segment",onclick:()=>add.click()})),el("div",{className:"event-grid"},...events.map(e=>el("article",{className:"event-card"},el("div",{},el("span",{className:"eyebrow",textContent:e.category}),el("h3",{textContent:e.name}),el("p",{textContent:`${e.team_min}–${e.team_max} per team · ${e.fee===null?"No fee set":e.fee===0?"Free":"৳"+e.fee}`})),el("div",{className:"event-card-foot"},badge(e.is_open?"open":"closed"),el("button",{className:"btn secondary sm",textContent:"Edit settings",onclick:()=>eventForm(e,false)}))))))}
function eventForm(e,isNew){const modal=el("dialog",{className:"admin-dialog"}),form=el("form",{className:"dialog-form",method:"dialog"}),slug=field("Segment key",e.slug),name=field("Segment name",e.name),cat=dropdown(["prog","robo","pass","disp","subm","conf","game","spec"],e.category||"prog"),min=field("Minimum team size",e.team_min,"number"),max=field("Maximum team size",e.team_max,"number"),fee=field("Fee (৳, blank = no fee)",e.fee??"","number"),minc=field("Minimum class",e.min_class??"","number"),maxc=field("Maximum class",e.max_class??"","number"),opened=el("label",{className:"check-field"},el("input",{type:"checkbox",checked:e.is_open}),"Registration open"),msg=el("p",{className:"notice"}),save=el("button",{className:"btn",textContent:isNew?"Create segment":"Save segment"});if(!isNew)slug.querySelector("input").readOnly=true;form.append(el("h2",{textContent:isNew?"Create segment":"Edit segment"}),slug,name,cat,min,max,fee,minc,maxc,opened,save,el("button",{className:"btn secondary",type:"button",textContent:"Cancel",onclick:()=>modal.close()}),msg);modal.append(form);document.body.append(modal);modal.showModal();modal.onclose=()=>modal.remove();form.onsubmit=async ev=>{ev.preventDefault();save.disabled=true;try{const obj={slug:slug.querySelector("input").value.trim().toLowerCase(),name:name.querySelector("input").value.trim(),category:cat.value,team_min:+min.querySelector("input").value,team_max:+max.querySelector("input").value,fee:fee.querySelector("input").value===""?null:+fee.querySelector("input").value,min_class:minc.querySelector("input").value===""?null:+minc.querySelector("input").value,max_class:maxc.querySelector("input").value===""?null:+maxc.querySelector("input").value,is_open:opened.querySelector("input").checked};await withLoader(rpc("admin_save_event",{t:token,p_event:obj}),"Saving segment…");if(isNew)events.push(obj);else Object.assign(events.find(x=>x.slug===e.slug),obj);modal.close();panel()}catch(x){msg.textContent=x.message}save.disabled=false}}
async function codeUsageDesk(c){
 c.append(el("div",{className:"section-heading"},el("div",{},el("h2",{textContent:"Code usage"}),el("p",{textContent:"Approved and pending uses from event registrations, Cyber Pass orders, and booth receipts."}))));
 const host=el("div",{});c.append(host);host.append(tableSkeleton(["Code","Kind","Owner","Approved","Pending"],5));
 try{
  const result=await rpc("admin_code_usage",{t:token}),rows=Array.isArray(result)?result:(result?.codes||[]);
  if(!rows.length){host.replaceChildren(el("p",{className:"muted",textContent:"No Club Partner or Campus Ambassador codes yet."}));return}
  host.replaceChildren(table(["Code","Kind","Owner","Approved","Pending"],rows.map(row=>[
   el("button",{type:"button",className:"btn secondary sm",textContent:row.code,onclick:()=>showCodeUsage(row)}),
   row.kind==="campus_ambassador"?"Campus Ambassador":"Club Partner",
   row.owner||"Not recorded",String(row.approved_count||0),String(row.pending_count||0)
  ])));
 }catch(x){host.replaceChildren(el("p",{className:"notice",textContent:x.message||"Could not load code usage."}))}
}
function showCodeUsage(row){
 const dlg=el("dialog",{className:"admin-dialog"}),uses=Array.isArray(row.uses)?row.uses:[],head=el("div",{className:"person-view-head"},el("div",{},el("div",{className:"eyebrow",textContent:row.kind==="campus_ambassador"?"CAMPUS AMBASSADOR CODE":"CLUB PARTNER CODE"}),el("h2",{textContent:row.code})),el("button",{type:"button",className:"btn secondary sm",textContent:"Close",onclick:()=>dlg.close()}));
 const body=el("div",{className:"admin-detail-body"},el("p",{className:"muted",textContent:`Owner: ${row.owner||"Not recorded"} · ${row.approved_count||0} approved · ${row.pending_count||0} pending`}));
 if(!uses.length)body.append(el("p",{className:"muted",textContent:"No approved or pending uses. Rejected and archived records are excluded."}));
 else body.append(table(["Status","Person","What","When"],uses.map(use=>[
  badge(use.status),`${use.full_name||"Unknown"}${use.email?" · "+use.email:""}${use.team_name?" · "+use.team_name:""}`,
  use.used_for||"—",use.used_at?new Date(use.used_at).toLocaleString():"—"
 ])));
 dlg.append(head,body);dlg.addEventListener("click",e=>{if(e.target===dlg)dlg.close()});dlg.addEventListener("close",()=>dlg.remove());document.body.append(dlg);dlg.showModal();
}

function promoForm(existing=null){const trigger=el("button",{className:"btn",textContent:existing?"Edit Club Partner code":"Add Club Partner code",onclick:()=>{const code=field("Code",existing?.code||""),type=dropdown(["percent","flat_bdt"],existing?.discount_type||"percent"),value=field("Discount value",existing?.discount_value??"","number"),noDiscount=el("input",{type:"checkbox",checked:existing?.no_discount===true}),discountFields=el("div",{className:"promo-discount-fields"},type,value),expiry=field("Expiry (optional)",existing?.expires_at?new Date(existing.expires_at).toISOString().slice(0,16):"","datetime-local"),max=field("Maximum uses (optional)",existing?.max_uses??"","number"),active=el("input",{type:"checkbox",checked:existing?.active??true}),modal=el("dialog",{className:"admin-dialog"}),form=el("form",{className:"dialog-form"}),msg=el("p",{className:"notice"}),save=el("button",{className:"btn",textContent:"Save code"}),toggleDiscount=()=>{discountFields.hidden=noDiscount.checked};if(existing)code.querySelector("input").readOnly=true;noDiscount.onchange=toggleDiscount;toggleDiscount();form.append(el("h2",{textContent:existing?"Edit Club Partner code":"Create Club Partner code"}),code,el("label",{className:"check-field"},noDiscount," No discount"),discountFields,expiry,max,el("label",{className:"check-field"},active," Active"),save,msg);modal.append(form);document.body.append(modal);modal.showModal();modal.onclose=()=>modal.remove();form.onsubmit=async e=>{e.preventDefault();save.disabled=true;try{await withLoader(rpc("admin_save_promo",{t:token,p_code:code.querySelector("input").value,p_type:type.value,p_value:noDiscount.checked?0:+value.querySelector("input").value,p_expires:expiry.querySelector("input").value?new Date(expiry.querySelector("input").value).toISOString():null,p_max_uses:max.querySelector("input").value?+max.querySelector("input").value:null,p_active:active.checked,p_no_discount:noDiscount.checked}),"Saving Club Partner code…");modal.close();await load()}catch(x){msg.textContent=x.message}finally{save.disabled=false}}}});return trigger}
function siteControls(c){const cfg=siteConfig,checks=["maintenance_mode","registrations_open","volunteer_apps_open","ca_apps_open","results_public","announcement_enabled","show_schedule","show_sponsors","show_faqs","show_gallery","show_notices","show_certificate_verification","notify_open"],labels={maintenance_mode:"Maintenance mode (blocks public pages)",registrations_open:"Master registrations open",volunteer_apps_open:"Volunteer applications open",ca_apps_open:"Campus Ambassador applications open",results_public:"Public results visible",announcement_enabled:"Announcement banner enabled",show_schedule:"Show schedule page",show_sponsors:"Show sponsors section",show_faqs:"Show FAQs",show_gallery:"Show gallery",show_notices:"Show notices",show_certificate_verification:"Show certificate verification",notify_open:"\"Notify me\" sign-ups open"};
 const hints={maintenance_mode:"Visitors only see the \"We'll be back soon\" page.",registrations_open:"Turns segment registration on or off for everyone.",volunteer_apps_open:"Lets SCPSC students apply as volunteers.",ca_apps_open:"Lets students apply as Campus Ambassadors.",results_public:"Shows published results on the public site.",announcement_enabled:"Shows the banner at the top of every public page.",show_schedule:"Schedule page and menu link.",show_sponsors:"Partners and sponsors section.",show_faqs:"FAQ section.",show_gallery:"Gallery page and menu link.",show_notices:"Notices and downloads section.",show_certificate_verification:"Public certificate check page.",notify_open:"Visitors can leave details to be told when registration opens."};
 const fieldsDef={maintenance_message:["Maintenance message"],announcement_text:["Announcement text"],announcement_url:["Announcement link URL"],registration_opens:["Registration opens (Dhaka time)","datetime-local"],registration_deadline:["Registration deadline (Dhaka time)","datetime-local"],event_start:["Event start (Dhaka time)","datetime-local"],event_end:["Event end (Dhaka time)","datetime-local"],bkash_number:["bKash number"],nagad_number:["Nagad number"],payment_instructions:["Payment instructions","textarea"],teaser_video_url:["Homepage teaser (YouTube playlist or video link)"]};
 /* Phase 4: same 13 switches + 11 fields as before, grouped into sections */
 const groups=[["reg","Registration & dates","When people can register and when the carnival happens.",["registrations_open","volunteer_apps_open","ca_apps_open","notify_open"],["registration_opens","registration_deadline","event_start","event_end"]],["public","What the public sees","Pages and sections shown on the public website.",["results_public","show_schedule","show_sponsors","show_faqs","show_gallery","show_notices","show_certificate_verification"],["teaser_video_url"]],["announce","Announcement","A short banner at the top of every public page.",["announcement_enabled"],["announcement_text","announcement_url"]],["maint","Maintenance","Hide the public site while you fix something.",["maintenance_mode"],["maintenance_message"]],["pay","Payment details","bKash and Nagad numbers shown to participants when they pay.",[],["bkash_number","nagad_number","payment_instructions"]]];
 const form=el("form",{className:"site-config-form site-v4"}),jump=el("nav",{className:"site-jump"});jump.setAttribute("aria-label","Site control sections");
 const sw=k=>{const input=el("input",{type:"checkbox",name:k,checked:k==="notify_open"?cfg[k]!==false:!!cfg[k]});return el("label",{className:"switch-card"+(k==="maintenance_mode"?" danger-switch":"")},input,el("span",{className:"sw-text"},el("span",{textContent:labels[k]}),el("small",{textContent:hints[k]})))};
 const fld=k=>{const [l,t="text"]=fieldsDef[k],val=cfg[k]||"";let inputVal=val;if(t==="datetime-local"&&val){const d=new Date(val);inputVal=isNaN(d)?"":new Date(d.getTime()+6*3600000).toISOString().slice(0,16)}const f=field(l,inputVal,t);f.querySelector("input,textarea").name=k;if(t==="textarea"||k==="teaser_video_url")f.classList.add("span-2");return f};
 const sections=groups.map(([id,title,line,sws,flds])=>{const s=el("section",{className:"site-sec",id:"site-"+id},el("header",{},el("h3",{textContent:title}),el("p",{textContent:line})),sws.length?el("div",{className:"switch-grid"},...sws.map(sw)):null,flds.length?el("div",{className:"field-grid"},...flds.map(fld)):null);jump.append(el("a",{href:"#site-"+id,textContent:title,onclick:e=>{e.preventDefault();s.scrollIntoView({behavior:matchMedia("(prefers-reduced-motion:reduce)").matches?"auto":"smooth",block:"start"})}}));return s});
 const note=el("p",{className:"save-note",role:"status"}),save=el("button",{className:"btn",textContent:"Save global settings"}),discard=el("button",{type:"button",className:"btn secondary",textContent:"Discard changes",hidden:true}),state=el("span",{className:"save-state",textContent:"All changes saved"}),bar=el("div",{className:"save-bar"},state,note,el("div",{className:"save-actions"},discard,save));
 const maintWarn=el("p",{className:"notice warn-notice",textContent:"Maintenance mode is ON: visitors only see the maintenance page.",hidden:!cfg.maintenance_mode});
 form.append(el("div",{className:"section-heading"},el("div",{},el("h2",{textContent:"Global switches and public details"}),el("p",{textContent:"Maintenance, registration windows, applications, results, banner, payments, and section visibility."}))),maintWarn,jump,...sections,bar);
 const snapshot=()=>JSON.stringify([...new FormData(form)].concat(checks.map(k=>[k,form.elements[k].checked])));let saved=snapshot();
 const mark=()=>{const dirty=snapshot()!==saved;bar.classList.toggle("dirty",dirty);state.textContent=dirty?"Unsaved changes":"All changes saved";discard.hidden=!dirty;maintWarn.hidden=!form.elements.maintenance_mode.checked;if(dirty)note.textContent=""};
 form.addEventListener("input",mark);form.addEventListener("change",mark);
 discard.onclick=()=>{c.replaceChildren();siteControls(c)};
 form.onsubmit=async e=>{e.preventDefault();save.disabled=true;const d=Object.fromEntries(new FormData(form));checks.forEach(k=>d[k]=form.elements[k].checked);for(const k of ["registration_opens","registration_deadline","event_start","event_end"])d[k]=d[k]?new Date(d[k]+":00+06:00").toISOString():null;try{await withLoader(rpc("admin_save_site_config",{t:token,p_config:d}),"Saving settings…");siteConfig={...siteConfig,...d};saved=snapshot();mark();note.textContent="Saved. Public pages use the updated settings."}catch(x){note.textContent=x.message}finally{save.disabled=false}};c.append(form)}
const ROLE_NAMES={super_admin:"Super Admin (everything)",finance_admin:"Finance Admin (payments)",volunteer_ca_lead:"Volunteer / CA Lead (applications)",segment_judge:"Segment Judge (marks)",cms_editor:"CMS Editor (site content)",checkin_desk:"Check-in Desk (attendance)",booth_desk:"Booth Desk (offline registration)"};
async function sponsorsDesk(c){
 const sk=tableSkeleton(["Order","Logo","Name","Visible","Reorder","Actions"],4);
 c.append(
  el("div",{className:"section-heading"},
   el("div",{},
    el("h2",{textContent:"Previous Sponsors"}),
    el("p",{textContent:"Upload PNG, JPG, or WebP logos shown in Previous Sponsors above the video section on the homepage. Placeholders (“Sponsor 1” to “Sponsor 8”) disappear once at least one visible sponsor is added."})
   )
  ),
  sk
 );
 let rows=[];
 const loadList=async()=>{
  const data=await rpc("admin_cms_data",{t:token});
  rows=(Array.isArray(data?.sponsors)?data.sponsors:[]).slice().sort((a,b)=>(Number(a.sort_order||0)-Number(b.sort_order||0))||String(a.name||"").localeCompare(String(b.name||"")));
 };
 try{await loadList()}
 catch(x){sk.replaceWith(el("p",{className:"notice",textContent:x.message||"Could not load sponsors."}));return}
 sk.remove();

 let editing=null,pendingLogo="";
 const nameIn=el("input",{name:"sponsor_name",required:true,maxLength:120,placeholder:"e.g. Acme Tech Ltd."});
 const fileIn=el("input",{name:"sponsor_logo",type:"file",accept:"image/png,image/jpeg,image/webp"});
 const prevImg=el("img",{className:"spx-adm-prev",alt:"Sponsor logo preview",hidden:true});
 const logoStatus=el("small",{className:"muted",textContent:"Upload PNG, JPG, or WebP (no SVG). Compressed automatically; never cropped or stretched."});
 const visibleIn=el("input",{name:"sponsor_active",type:"checkbox",checked:true});
 const note=el("p",{className:"save-note"});
 const saveBtn=el("button",{type:"submit",className:"btn",textContent:"Save sponsor"});
 const cancelBtn=el("button",{type:"button",className:"btn secondary",textContent:"Cancel edit",hidden:true});
 const form=el("form",{className:"panel-card sponsor-form"});

 const setEdit=row=>{
  editing=row||null;
  nameIn.value=row?.name||"";
  pendingLogo=row?.logo_url||"";
  fileIn.value="";
  visibleIn.checked=row?row.active!==false:true;
  if(pendingLogo){
   prevImg.src=pendingLogo;prevImg.hidden=false;
   logoStatus.textContent="Current logo loaded. Upload a new PNG, JPG, or WebP to replace it.";
  }else{
   prevImg.removeAttribute("src");prevImg.hidden=true;
   logoStatus.textContent="Upload PNG, JPG, or WebP (no SVG). Compressed automatically; never cropped or stretched.";
  }
  saveBtn.textContent=row?"Update sponsor":"Save sponsor";
  cancelBtn.hidden=!row;
  note.textContent="";
 };
 cancelBtn.onclick=()=>setEdit(null);

 fileIn.onchange=async()=>{
  const file=fileIn.files?.[0];
  if(!file)return;
  try{
   logoStatus.textContent="Compressing logo…";
   const out=await compressImageFile(file,480,180000);
   pendingLogo=out;
   prevImg.src=out;prevImg.hidden=false;
   logoStatus.textContent=`Ready (${Math.round(out.length*0.75/1024)} KB compressed).`;
  }catch(x){
   fileIn.value="";
   logoStatus.textContent=x.message;
   adminToast(x.message,"error");
  }
 };

 form.append(
  el("header",{className:"panel-card-head"},
   el("h3",{textContent:"Add or edit sponsor"}),
   el("p",{textContent:"Changes go live immediately on the homepage."})
  ),
  el("div",{className:"form-grid"},
   el("label",{className:"field"},el("span",{textContent:"Sponsor name *"}),nameIn),
   el("label",{className:"field full"},el("span",{textContent:"Logo image (PNG, JPG, or WebP) *"}),
    el("div",{className:"adm-photo-field"},prevImg,el("div",{style:"display:grid;gap:6px;flex:1;min-width:0"},fileIn,logoStatus))
   ),
   el("label",{className:"check-field"},visibleIn," Show on homepage")
  ),
  el("div",{className:"card-actions"},saveBtn,cancelBtn),
  note
 );

 const listHost=el("div");
 const drawList=()=>{
  if(!rows.length){
   listHost.replaceChildren(emptyState("No real sponsors added yet","The homepage shows 8 placeholders (Sponsor 1–Sponsor 8) until you add at least one visible sponsor."));
   return;
  }
  listHost.replaceChildren(table(["Order","Logo","Name","Visibility","Reorder","Actions"],rows.map((r,idx)=>{
   const upBtn=el("button",{type:"button",className:"btn secondary sm",textContent:"↑",title:"Move up",disabled:idx===0,onclick:()=>move(idx,-1)});
   const downBtn=el("button",{type:"button",className:"btn secondary sm",textContent:"↓",title:"Move down",disabled:idx===rows.length-1,onclick:()=>move(idx,1)});
   const visBtn=el("button",{type:"button",className:"btn secondary sm",textContent:r.active!==false?"Hide":"Show",onclick:()=>toggleActive(r)});
   const editBtn=el("button",{type:"button",className:"btn secondary sm",textContent:"Edit",onclick:()=>{setEdit(r);form.scrollIntoView({behavior:"smooth",block:"nearest"})}});
   const delBtn=el("button",{type:"button",className:"btn danger sm",textContent:"Delete",onclick:()=>removeSponsor(r)});
   return[
    String(idx+1),
    r.logo_url?el("img",{src:r.logo_url,alt:r.name,className:"spx-adm-logo"}):el("span",{className:"muted",textContent:"None"}),
    el("b",{textContent:r.name}),
    el("span",{className:"pill "+(r.active!==false?"ok":"bad"),textContent:r.active!==false?"Shown":"Hidden"}),
    el("div",{className:"inline-actions"},upBtn,downBtn),
    el("div",{className:"inline-actions"},visBtn,editBtn,delBtn)
   ];
  })));
 };

 async function move(idx,delta){
  const target=idx+delta;
  if(target<0||target>=rows.length)return;
  const copy=[...rows];
  [copy[idx],copy[target]]=[copy[target],copy[idx]];
  try{
   await withLoader(rpc("admin_sponsor_reorder",{t:token,p_ids:copy.map(x=>x.id)}),"Reordering sponsors…");
   await loadList();drawList();adminToast("Sponsor order updated.");
  }catch(x){adminToast(x.message||"Could not reorder sponsors.","error")}
 }

 async function toggleActive(r){
  try{
   await withLoader(rpc("admin_cms_save",{t:token,p_kind:"sponsor",p_id:r.id,p_data:{name:r.name,tier:r.tier||"Gold",logo_url:r.logo_url,website_url:r.website_url||"",sort_order:r.sort_order??0,active:!(r.active!==false)}}),"Updating visibility…");
   await loadList();drawList();adminToast(r.active!==false?"Sponsor hidden from homepage.":"Sponsor shown on homepage.");
  }catch(x){adminToast(x.message||"Could not update sponsor.","error")}
 }

 async function removeSponsor(r){
  const ok=window.openGlassDialog
   ?await openGlassDialog({title:"Delete sponsor?",message:`Remove "${r.name}"?`,confirmLabel:"Delete",danger:true})
   :confirm(`Delete "${r.name}"?`);
  if(!ok)return;
  try{
   await withLoader(rpc("admin_cms_delete",{t:token,p_kind:"sponsor",p_id:r.id}),"Deleting sponsor…");
   if(editing?.id===r.id)setEdit(null);
   await loadList();drawList();adminToast("Sponsor deleted.");
  }catch(x){adminToast(x.message||"Could not delete sponsor.","error")}
 }

 form.onsubmit=async e=>{
  e.preventDefault();
  note.textContent="";
  const nm=nameIn.value.trim();
  if(!nm){note.textContent="Enter the sponsor name.";nameIn.focus();return}
  if(!pendingLogo){note.textContent="Upload a PNG, JPG, or WebP logo image.";fileIn.focus();return}
  saveBtn.disabled=true;
  try{
   await withLoader(rpc("admin_cms_save",{
    t:token,
    p_kind:"sponsor",
    p_id:editing?.id||null,
    p_data:{
     name:nm,
     tier:editing?.tier||"Gold",
     logo_url:pendingLogo,
     website_url:editing?.website_url||"",
     sort_order:editing?editing.sort_order:rows.length,
     active:visibleIn.checked
    }
   }),"Saving sponsor…");
   setEdit(null);
   await loadList();
   drawList();
   adminToast("Sponsor saved.");
  }catch(x){note.textContent=x.message||"Could not save sponsor."}
  finally{if(saveBtn.isConnected)saveBtn.disabled=false}
 };

 c.append(form,el("h3",{className:"list-title",textContent:"Saved sponsors"}),listHost);
 drawList();
}
function adminAccounts(c){
 if(role!=="super_admin")return;
 const username=field("Username",""),
  password=field("Password (20+ characters; blank keeps current)","","password"),
  fullName=field("Full name",""),
  email=field("Email","","email"),
  phone=field("Phone",""),
  schoolId=field("School / College ID (not roll)",""),
  roleInput=dropdown(["super_admin","finance_admin","volunteer_ca_lead","segment_judge","cms_editor","checkin_desk","booth_desk"],"cms_editor"),
  clubInput=el("select",{name:"club",className:"field-select"});
 roleInput.name="role";
 [["","Select club (optional)"],["ITC","ITC — SCPSC IT Club"],["CH","CH — SCPSC Cyber Hub"]].forEach(([v,lbl])=>clubInput.append(new Option(lbl,v)));
 [...roleInput.options].forEach(o=>o.textContent=ROLE_NAMES[o.value]||o.textContent);
 roleInput.classList.remove("search");
 const active=el("input",{name:"active",type:"checkbox",checked:true}),
  clearPhoto=el("input",{type:"checkbox",checked:false}),
  clearPhotoWrap=el("label",{className:"check-field",hidden:true},clearPhoto," Remove existing photo"),
  photoInput=el("input",{type:"file",accept:"image/png,image/jpeg,image/webp"}),
  photoPreview=el("img",{className:"adm-photo-prev",alt:"Admin photo preview",hidden:true}),
  photoStatus=el("small",{className:"muted",textContent:"PNG, JPG, or WebP — compressed automatically before upload."}),
  note=el("p",{className:"save-note"}),
  save=el("button",{className:"btn",textContent:"Add / update account"}),
  resetBtn=el("button",{type:"button",className:"btn secondary",textContent:"Clear form",hidden:true}),
  form=el("form",{className:"admin-account-form panel-card"});
 let pendingPhotoData=null;
 const setFormMode=acc=>{
  username.querySelector("input").value=acc?.username||"";
  username.querySelector("input").readOnly=!!acc;
  password.querySelector("input").value="";
  fullName.querySelector("input").value=acc?.full_name||"";
  email.querySelector("input").value=acc?.email||"";
  phone.querySelector("input").value=acc?.phone||"";
  clubInput.value=acc?.club||"";
  schoolId.querySelector("input").value=acc?.school_college_id||"";
  roleInput.value=acc?.role||"cms_editor";
  active.checked=acc?acc.active!==false:true;
  pendingPhotoData=null;
  photoInput.value="";
  clearPhoto.checked=false;
  clearPhotoWrap.hidden=!(acc&&acc.photo_data);
  if(acc?.photo_data){photoPreview.src=acc.photo_data;photoPreview.hidden=false;photoStatus.textContent="Current photo saved. Upload a new one to replace it."}
  else{photoPreview.removeAttribute("src");photoPreview.hidden=true;photoStatus.textContent="PNG, JPG, or WebP — compressed automatically before upload."}
  save.textContent=acc?"Update account":"Add / update account";
  resetBtn.hidden=!acc;
  note.textContent="";
 };
 resetBtn.onclick=()=>setFormMode(null);
 photoInput.onchange=async()=>{
  const file=photoInput.files?.[0];
  if(!file){pendingPhotoData=null;return}
  try{
   photoStatus.textContent="Compressing photo…";
   const dataUrl=await compressImageFile(file,320,160000);
   pendingPhotoData=dataUrl;
   clearPhoto.checked=false;
   photoPreview.src=dataUrl;
   photoPreview.hidden=false;
   photoStatus.textContent=`Ready (${Math.round(dataUrl.length*0.75/1024)} KB compressed).`;
  }catch(x){
   pendingPhotoData=null;
   photoInput.value="";
   photoStatus.textContent=x.message;
   adminToast(x.message,"error");
  }
 };
 clearPhoto.onchange=()=>{if(clearPhoto.checked){pendingPhotoData=null;photoInput.value="";photoPreview.hidden=true}};
 form.append(
  el("header",{className:"panel-card-head"},
   el("h3",{textContent:"Add or update an account"}),
   el("p",{textContent:"Click Edit on any row or enter a username to create or update an admin with personal details and photo. Personal details stay private to Super Admin."})
  ),
  el("div",{className:"form-grid"},
   username,password,fullName,email,phone,
   el("label",{className:"field"},el("span",{textContent:"Club (ITC or CH)"}),clubInput),
   schoolId,
   el("label",{className:"field"},el("span",{textContent:"Role"}),roleInput),
   el("label",{className:"field full"},el("span",{textContent:"Photo (compressed upload)"}),
    el("div",{className:"adm-photo-field"},photoPreview,el("div",{style:"display:grid;gap:6px;flex:1;min-width:0"},photoInput,photoStatus,clearPhotoWrap))
   ),
   el("label",{className:"check-field"},active," Account active")
  ),
  el("div",{className:"card-actions"},save,resetBtn),note
 );
 form.onsubmit=async e=>{
  e.preventDefault();save.disabled=true;note.textContent="";
  try{
   await withLoader(rpc("admin_set_account",{
    t:token,
    p_username:username.querySelector("input").value.trim(),
    p_password:password.querySelector("input").value,
    p_role:roleInput.value,
    p_active:active.checked,
    p_full_name:fullName.querySelector("input").value.trim()||null,
    p_email:email.querySelector("input").value.trim()||null,
    p_phone:phone.querySelector("input").value.trim()||null,
    p_club:clubInput.value||null,
    p_school_college_id:schoolId.querySelector("input").value.trim()||null,
    p_photo_data:pendingPhotoData,
    p_clear_photo:clearPhoto.checked
   }),"Saving account…");
   adminToast("Admin account saved.");
   await load();
  }catch(x){note.textContent=x.message}finally{if(save.isConnected)save.disabled=false}
 };
 const revoke=el("button",{className:"btn danger",textContent:"Hold to revoke all sessions",onclick:async()=>{await withLoader(rpc("admin_revoke_sessions",{t:token}),"Revoking sessions…");leave("All admin sessions were revoked.")}});
 revoke.dataset.holdConfirm="true";
 c.append(
  el("div",{className:"section-heading"},el("div",{},el("h2",{textContent:"Role-based access"}),el("p",{textContent:"Every account has its own password, role, and private organizer profile. Only Super Admin can view other admins' details."})),revoke),
  form,
  table(["Photo","Username","Name & Contact","Club & ID","Role","Active","Created","Action"],accounts.map(a=>[
   a.photo_data?el("img",{src:a.photo_data,alt:a.full_name||a.username,className:"adm-thumb"}):el("span",{className:"muted",textContent:"Not provided"}),
   adminClickBtn(a.username),
   el("div",{className:"desk-cell-stack"},el("b",{textContent:a.full_name||"Not provided"}),el("small",{className:"muted",textContent:`${a.email||"Not provided"} · ${a.phone||"Not provided"}`})),
   el("div",{className:"desk-cell-stack"},el("span",{textContent:a.club||"Not provided"}),el("small",{className:"muted",textContent:a.school_college_id||"Not provided"})),
   (ROLE_NAMES[a.role]||a.role.replaceAll("_"," ")).replace(/ \(.*\)$/,""),
   el("span",{className:"pill "+(a.active?"ok":"bad"),textContent:a.active?"Active":"Off"}),
   new Date(a.created_at).toLocaleString(),
   el("button",{type:"button",className:"btn secondary sm",textContent:"Edit",onclick:()=>{setFormMode(a);form.scrollIntoView({behavior:"smooth",block:"nearest"})}})
  ])),
  el("div",{className:"role-help",textContent:"Roles: Finance Admin (payments), Volunteer/CA Lead (applications), Segment Judge (marks), CMS Editor (site content), Check-In Desk (attendance), Booth Desk (offline registration), Super Admin (all controls)."})
 );
}
/* Phase 4B: audit change shown as "field: before → after" instead of raw JSON; full raw data stays one click away */
function auditAction(x){const t=String(x||"").toUpperCase();return el("span",{className:"pill "+(t==="DELETE"?"bad":t==="INSERT"?"ok":"info"),textContent:t==="INSERT"?"Added":t==="UPDATE"?"Changed":t==="DELETE"?"Deleted":x||"—"})}
function auditDiff(before,after){const show=v=>v==null||v===""?"(empty)":typeof v==="object"?JSON.stringify(v):String(v),cut=v=>{const s=show(v);return s.length>80?s.slice(0,80)+"…":s};const b=before&&typeof before==="object"?before:{},a=after&&typeof after==="object"?after:{},skip=new Set(["updated_at","created_at"]),keys=[...new Set([...Object.keys(b),...Object.keys(a)])].filter(k=>!skip.has(k)&&JSON.stringify(b[k])!==JSON.stringify(a[k]));const wrap=el("div",{className:"audit-diff"});if(!before&&after)wrap.append(el("p",{className:"audit-note",textContent:`New record (${Object.keys(a).length} fields)`}));else if(before&&!after)wrap.append(el("p",{className:"audit-note",textContent:"Record removed"}));if(before&&after){if(!keys.length)wrap.append(el("p",{className:"audit-note",textContent:"Saved with no value changes"}));keys.slice(0,6).forEach(k=>wrap.append(el("div",{className:"audit-row"},el("b",{textContent:k.replaceAll("_"," ")}),el("span",{className:"audit-old",textContent:cut(b[k])}),el("span",{className:"audit-arrow",textContent:"→"}),el("span",{className:"audit-new",textContent:cut(a[k])}))));if(keys.length>6)wrap.append(el("p",{className:"audit-note",textContent:`+ ${keys.length-6} more changes`}))}const raw=el("details",{className:"audit-raw"},el("summary",{textContent:"Show full data"}),el("pre",{textContent:JSON.stringify({before,after},null,2)}));wrap.append(raw);return wrap}
async function auditDesk(c){const sk=tableSkeleton(["When","Admin","Action","Table","Record","Change"],6);c.append(el("div",{className:"section-heading"},el("div",{},el("h2",{textContent:"Append-only admin write history"}),el("p",{textContent:"Latest 250 administrator changes, including before and after values."}))),sk);try{const data=await rpc("admin_audit_data",{t:token,p_limit:250});sk.replaceWith(table(["When","Admin","Action","Table","Record","Change"],data.map(a=>[new Date(a.created_at).toLocaleString(),a.admin_id,auditAction(a.action),a.table_name,a.record_id||"—",auditDiff(a.old_data,a.new_data)])))}catch(x){sk.replaceWith(el("p",{className:"notice",textContent:x.message||"Could not load audit log."}))}}
function table(headers,rows){const t=el("div",{className:"table-wrap"}),tbl=el("table",{className:"admin-table"}),head=el("tr");headers.forEach(h=>head.append(el("th",{textContent:h})));const thead=el("thead",{},head),tbody=el("tbody");rows.forEach(row=>{const tr=el("tr");row.forEach(v=>tr.append(el("td",{},typeof v==="string"?el("span",{textContent:v}):v)));tbody.append(tr)});tbl.append(thead,tbody);t.append(tbl);return t}
function eventForm(e,isNew){const modal=el("dialog",{className:"admin-dialog"}),form=el("form",{className:"dialog-form"}),slug=field("Segment key",e.slug),name=field("Segment name",e.name),cat=dropdown(["prog","robo","pass","disp","subm","conf","game","spec"],e.category||"prog"),min=field("Minimum team size",e.team_min,"number"),max=field("Maximum team size",e.team_max,"number"),fee=field("Fee (৳, blank = no fee)",e.fee??"","number"),minc=field("Minimum class",e.min_class??"","number"),maxc=field("Maximum class",e.max_class??"","number"),open=el("label",{className:"check-field"},el("input",{type:"checkbox",checked:e.is_open}),"Registration open"),results=el("label",{className:"check-field"},el("input",{type:"checkbox",checked:e.results_public}),"Publish results for this segment"),msg=el("p",{className:"notice"}),save=el("button",{className:"btn",textContent:isNew?"Create segment":"Save segment"});if(!isNew)slug.querySelector("input").readOnly=true;form.append(el("h2",{textContent:isNew?"Create segment":"Edit segment"}),slug,name,cat,min,max,fee,minc,maxc,open,results,save,el("button",{className:"btn secondary",type:"button",textContent:"Cancel",onclick:()=>modal.close()}),msg);modal.append(form);document.body.append(modal);modal.showModal();modal.onclose=()=>modal.remove();form.onsubmit=async ev=>{ev.preventDefault();save.disabled=true;try{const obj={slug:slug.querySelector("input").value.trim().toLowerCase(),name:name.querySelector("input").value.trim(),category:cat.value,team_min:+min.querySelector("input").value,team_max:+max.querySelector("input").value,fee:fee.querySelector("input").value===""?null:+fee.querySelector("input").value,min_class:minc.querySelector("input").value===""?null:+minc.querySelector("input").value,max_class:maxc.querySelector("input").value===""?null:+maxc.querySelector("input").value,is_open:open.querySelector("input").checked,results_public:results.querySelector("input").checked};await withLoader(rpc("admin_save_event",{t:token,p_event:obj}),"Saving segment…");if(isNew)events.push(obj);else Object.assign(events.find(x=>x.slug===e.slug),obj);modal.close();panel()}catch(x){msg.textContent=x.message}save.disabled=false}}
function participants(c){let page=0;const q=el("input",{className:"search",placeholder:"Search ID, name, phone, email, institution, social, team, TrxID",value:query}),host=el("div",{className:"participant-list"}),pager=el("div",{className:"pagination"});const matchText=p=>[p.exam_code,p.full_name,p.email,p.phone,p.address,p.school,p.class,p.facebook_url,p.instagram_url,...p.regs.flatMap(r=>[r.team_name,r.txn_id,r.participant_name,r.leader_email,r.leader_phone,...(r.member_names||[])])].join(" ").toLowerCase();const exportBtn=el("button",{className:"btn secondary",textContent:"Export filtered CSV",onclick:()=>{const list=people.filter(p=>matchText(p).includes(query));const rows=list.flatMap(p=>(p.regs.length?p.regs:[{}]).map(r=>[p.exam_code,p.full_name,p.email,p.phone,p.address||"",p.school,p.class,p.facebook_url||"",p.instagram_url||"",safeHttp(p.avatar_url)||"",r.event,r.status,r.score,r.attended,r.leader_email||"",r.leader_phone||"",r.participant_name||"",((r.member_names||[]).join(" | ")),r.entry_name||"",r.entry_path||""]));download("carnival-participants.csv",[["ID","Name","Email","Phone","Address","Institution","Class","Facebook","Instagram","Picture URL","Segment","Status","Marks","Attended","Leader email","Leader phone","Participant name","Member names","Entry file","Entry path"],...rows])}});const draw=()=>{query=q.value.trim().toLowerCase();const filtered=people.filter(p=>matchText(p).includes(query)),pages=Math.max(1,Math.ceil(filtered.length/100));page=Math.min(page,pages-1);host.replaceChildren(...filtered.slice(page*100,(page+1)*100).map(p=>{const pvQuick=CAN_PERSON_VIEW.has(role)?el("button",{type:"button",className:"btn secondary sm",textContent:"View full record",onclick:ev=>{ev.preventDefault();ev.stopPropagation();openPersonView(p)}}):null;const d=el("details",{className:"participant-card"}),summary=el("summary",{},avatarNode(p),el("span",{className:"id-chip",textContent:p.exam_code||"No ID"}),el("span",{className:"participant-title"},el("b",{textContent:p.full_name}),el("small",{textContent:[p.school,p.class===13?"University":"Class "+p.class].filter(Boolean).join(" · ")})),el("span",{className:"summary-count",textContent:`${p.regs.length} segment${p.regs.length===1?"":"s"}`}),pvQuick);d.append(summary);d.addEventListener("toggle",()=>{if(!d.open||d.dataset.loaded)return;d.dataset.loaded="1";profileEditor(d,p)});return d}));pager.replaceChildren(el("span",{className:"muted",textContent:`${filtered.length} participants · Page ${page+1} of ${pages}`}),el("button",{className:"btn secondary sm",textContent:"Previous",disabled:page===0,onclick:()=>{page--;draw()}}),el("button",{className:"btn secondary sm",textContent:"Next",disabled:page>=pages-1,onclick:()=>{page++;draw()}}))};q.oninput=()=>{page=0;draw()};c.append(el("div",{className:"section-heading"},el("div",{},el("h2",{textContent:"Participant directory"}),el("p",{textContent:"Search every profile and segment record. Open a record to view the full profile, picture, and social links."})),exportBtn),el("div",{className:"search-row wide"},q),host,pager);exportBtn.className="btn secondary sm";draw()}
async function archivedDesk(c){
 if(role!=="super_admin"){c.append(el("p",{className:"notice",textContent:"Only Super Admins can manage archived records."}));return}
 const sk=tableSkeleton(["ID","Name","Email / School","Reason","Archived","Action"],6);
 c.append(el("div",{className:"section-heading"},el("div",{},el("h2",{textContent:"Archived records"}),el("p",{textContent:"Archived people and registrations are hidden everywhere and cannot sign in or pass gate scan. Nothing is deleted and Super Admins can restore them."}))),sk);
 try{
  const data=await rpc("admin_archived_list",{t:token}),archPeople=data?.people||[],archRegs=data?.registrations||[];
  const q=el("input",{className:"search",placeholder:"Filter archived by ID, name, email, school or reason"}),pHost=el("div"),rHost=el("div");
  const draw=()=>{
   const f=q.value.trim().toLowerCase();
   const plist=archPeople.filter(p=>!f||[p.exam_code,p.full_name,p.email,p.phone,p.school,p.archive_reason].join(" ").toLowerCase().includes(f));
   const rlist=archRegs.filter(r=>!f||[r.exam_code,r.full_name,r.event_name,r.event_slug,r.archive_reason].join(" ").toLowerCase().includes(f));
   pHost.replaceChildren(plist.length?table(["ID","Participant","Details","Reason","Archived","Restore"],plist.map(p=>[
    el("code",{textContent:p.exam_code||"—"}),
    p.full_name||"—",
    [p.email,p.phone,p.school,`${p.regs_count||0} reg(s)`].filter(Boolean).join(" · "),
    p.archive_reason||"—",
    `${new Date(p.archived_at).toLocaleString()} · ${p.archived_by||"—"}`,
    el("button",{type:"button",className:"btn sm",textContent:"Restore",onclick:async e=>{
     const b=e.currentTarget;
     const note=window.openGlassDialog
      ?await openGlassDialog({title:"Restore participant?",message:`${p.full_name} (${p.exam_code||"—"}) and their associated registrations will be restored across all lists and gate passes.`,optionalInput:true,inputLabel:"Note (optional)",inputPlaceholder:"Optional note for audit log",confirmLabel:"Restore"})
      :prompt("Optional note for restoring "+p.full_name+":");
     if(note===null)return;
     b.disabled=true;
     try{await withLoader(rpc("admin_restore_person",{t:token,p_user_id:p.id,p_reason:note||""}),"Restoring participant…");showToast("Participant restored.");await load()}
     catch(x){showToast(x.message||"Could not restore participant.",{type:"error"});if(b.isConnected)b.disabled=false}
    }})
   ])):emptyState("No archived people","People archived from the Participant directory appear here."));
   rHost.replaceChildren(rlist.length?table(["ID","Participant","Segment","Reason","Archived","Restore"],rlist.map(r=>[
    el("code",{textContent:r.exam_code||"—"}),
    r.full_name||"—",
    `${r.event_name||r.event_slug} (${r.status})`,
    r.archive_reason||"—",
    `${new Date(r.archived_at).toLocaleString()} · ${r.archived_by||"—"}`,
    el("button",{type:"button",className:"btn sm",textContent:"Restore",onclick:async e=>{
     const b=e.currentTarget;
     const note=window.openGlassDialog
      ?await openGlassDialog({title:"Restore registration?",message:`${r.full_name} — ${r.event_name||r.event_slug} will become active again.`,optionalInput:true,inputLabel:"Note (optional)",inputPlaceholder:"Optional note for audit log",confirmLabel:"Restore"})
      :prompt("Optional note for restoring registration:");
     if(note===null)return;
     b.disabled=true;
     try{await withLoader(rpc("admin_restore_registration",{t:token,p_registration:r.id,p_reason:note||""}),"Restoring registration…");showToast("Registration restored.");await load()}
     catch(x){showToast(x.message||"Could not restore registration.",{type:"error"});if(b.isConnected)b.disabled=false}
    }})
   ])):emptyState("No archived registrations","Individually archived registrations appear here."));
  };
  q.oninput=draw;
  sk.replaceWith(el("div",{className:"search-row wide"},q),el("h3",{className:"list-title",textContent:`Archived people · ${archPeople.length}`}),pHost,el("h3",{className:"list-title",textContent:`Archived registrations · ${archRegs.length}`}),rHost);
  draw();
 }catch(x){sk.replaceWith(el("p",{className:"notice",textContent:x.message||"Could not load archived records."}))}
}
token?load():login();
})();
