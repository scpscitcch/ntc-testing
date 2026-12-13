(()=>{
const el=(tag,props={},...children)=>{const n=Object.assign(document.createElement(tag),props);n.append(...children.filter(x=>x!==null&&x!==undefined&&x!==false));return n};
const text=(value,tag="span",cls="")=>el(tag,{textContent:value??"",className:cls});
const button=(label,run,cls="btn secondary sm")=>el("button",{type:"button",className:cls,textContent:label,onclick:run});
const field=(label,value="",type="text")=>el("label",{className:"field"},text(label,"span"),el("input",{value:value??"",type}));
const area=(label,value="")=>el("label",{className:"field"},text(label,"span"),el("textarea",{value:value??"",rows:3}));
const check=(label,value=false)=>el("label",{className:"check-field"},el("input",{type:"checkbox",checked:!!value}),text(label));
const table=(headers,rows)=>{const wrap=el("div",{className:"table-wrap"}),t=el("table",{className:"admin-table"}),h=el("tr");headers.forEach(x=>h.append(text(x,"th")));const body=el("tbody");rows.forEach(row=>{const tr=el("tr");row.forEach(x=>tr.append(el("td",{},typeof x==="string"?text(x):x)));body.append(tr)});t.append(el("thead",{},h),body);wrap.append(t);return wrap};
/* Phase 4B: labelled fields and cards */
const lab=(label,node,hint)=>el("label",{className:"field"},text(label,"span"),node,hint?text(hint,"small","field-hint"):null);
const card=(title,line,...kids)=>el("section",{className:"panel-card"},el("header",{className:"panel-card-head"},el("h3",{textContent:title}),line?el("p",{textContent:line}):null),...kids);
const actions=(...kids)=>el("div",{className:"card-actions"},...kids);
const say=(c,message,cls="notice")=>{let n=c.querySelector(".extra-message");if(!n){n=el("p",{className:`extra-message ${cls}`,role:"status"});c.prepend(n)}n.textContent=message};
const csvParse=source=>{const rows=[];let row=[],cell="",quoted=false;for(let i=0;i<source.length;i++){const ch=source[i];if(quoted){if(ch==='"'&&source[i+1]==='"'){cell+='"';i++}else if(ch==='"')quoted=false;else cell+=ch}else if(ch==='"')quoted=true;else if(ch===","){row.push(cell);cell=""}else if(ch==="\n"){row.push(cell.replace(/\r$/,""));rows.push(row);row=[];cell=""}else cell+=ch}if(cell.length||row.length){row.push(cell.replace(/\r$/,""));rows.push(row)}if(quoted)throw Error("CSV has an unmatched quote");const headers=(rows.shift()||[]).map(x=>x.trim().toLowerCase());if(!headers.length)throw Error("CSV needs a header row");return rows.filter(r=>r.some(v=>v.trim())).map(r=>Object.fromEntries(headers.map((h,i)=>[h,(r[i]||"").trim()]))) };
const fileJson=(name,obj)=>{const a=document.createElement("a"),url=URL.createObjectURL(new Blob([JSON.stringify(obj,null,2)],{type:"application/json"}));a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)};
const safeLink=value=>/^https:\/\//i.test(value||"")?value:"";
const safePic=u=>/^(https?:\/\/|data:image\/(png|jpeg|webp);base64,)/i.test(u||"")?u:"";
function playScanTone(ok){
 try{
  const Ctx=window.AudioContext||window.webkitAudioContext;
  if(!Ctx)return;
  const ctx=new Ctx(),now=ctx.currentTime,osc=ctx.createOscillator(),gain=ctx.createGain();
  osc.connect(gain);gain.connect(ctx.destination);
  if(ok){
   osc.type="sine";osc.frequency.setValueAtTime(660,now);osc.frequency.setValueAtTime(880,now+0.09);
   gain.gain.setValueAtTime(0.08,now);gain.gain.exponentialRampToValueAtTime(0.001,now+0.25);
   osc.start(now);osc.stop(now+0.26);
  }else{
   osc.type="sawtooth";osc.frequency.setValueAtTime(220,now);osc.frequency.setValueAtTime(170,now+0.12);
   gain.gain.setValueAtTime(0.08,now);gain.gain.exponentialRampToValueAtTime(0.001,now+0.32);
   osc.start(now);osc.stop(now+0.33);
  }
  setTimeout(()=>ctx.close().catch(()=>{}),500);
 }catch{}
}
async function gatePass(c,api){
 const statsHost=el("div",{className:"stat-grid"}),
  codeInput=el("input",{className:"search gp-code-input",placeholder:"Scan or type Gate Pass code (e.g. GP-XXXXXXXXXXXX)",autocomplete:"off"}),
  autoConfirm=el("input",{type:"checkbox",checked:true}),
  readerBox=el("div",{id:"gate-pass-qr-reader",className:"gp-qr-reader",hidden:true}),
  fileInput=el("input",{type:"file",accept:"image/*",hidden:true}),
  fileTmp=el("div",{id:"gate-pass-qr-file-tmp",hidden:true}),
  statusMsg=el("p",{className:"notice"}),
  resultHost=el("div"),
  filterInput=el("input",{className:"search",placeholder:"Filter passes by code, name, ID, competition…"}),
  statusFilter=el("select",{className:"search"},new Option("All records","all"),new Option("Not scanned today","active"),new Option("Scanned today","used")),
  historyHost=el("div");

 let scanner=null,cameraRunning=false,busy=false,historyRows=[];

 const stopCamera=async()=>{
  if(scanner&&cameraRunning){
   try{await scanner.stop()}catch{}
   try{scanner.clear()}catch{}
  }
  scanner=null;
  cameraRunning=false;
  readerBox.hidden=true;
  camBtn.textContent="Start Camera Scanner";
 };

 const renderParticipantHead=p=>{
  if(!p)return null;
  const pic=safePic(p.avatar_url);
  let picEl=null;
  if(pic){
   picEl=el("img",{className:"admin-profile-photo sk",src:pic,alt:p.full_name||"Participant"});
   const clear=()=>picEl.classList.remove("sk");
   picEl.onload=clear;picEl.onerror=()=>{clear();picEl.remove()};
   if(picEl.complete&&picEl.naturalWidth>0)clear();
  }
  return el("div",{className:"admin-profile-head"},
   picEl,
   el("div",{},
    el("h3",{textContent:`${p.full_name||"Participant"} · ID ${p.exam_code||"—"}`}),
    el("p",{className:"muted",textContent:[p.school,p.class===13?"University":p.class?`Class ${p.class}`:""].filter(Boolean).join(" · ")})
   )
  );
 };

 const showConfirmResult=res=>{
  const ok=!!res?.ok;
  playScanTone(ok);
  const banner=el("article",{className:"gp-scan-banner "+(ok?"is-confirmed":"is-denied")});
  const isVol=res?.pass_kind==="volunteer";
  const titleText=ok
   ?(isVol?`✓ VOLUNTEER ENTRY CONFIRMED (${res.total_scans||1}/${res.max_scans||3})`:`✓ ENTRY CONFIRMED FOR TODAY (${res.today_dhaka||"Dhaka"})`)
   :res?.code==="ARCHIVED"?"✕ ENTRY DENIED — ARCHIVED"
   :res?.code==="TODAY_ALREADY_SCANNED"?"✕ ENTRY DENIED — ALREADY SCANNED TODAY"
   :res?.code==="VOLUNTEER_LIMIT_REACHED"?"✕ ENTRY DENIED — 3/3 SCANS USED"
   :res?.code==="VOLUNTEER_NOT_APPROVED"?"✕ ENTRY DENIED — NOT APPROVED"
   :res?.code==="NO_ACTIVE_REG"?"✕ ENTRY DENIED — NO ACTIVE REGISTRATION"
   :res?.code==="ALREADY_USED"?"✕ ENTRY DENIED — PASS ALREADY USED"
   :res?.code==="REJECTED"?"✕ ENTRY DENIED — REGISTRATION REJECTED"
   :res?.code==="BLOCKED"?"✕ ENTRY DENIED — ACCOUNT SUSPENDED"
   :"✕ INVALID GATE PASS";
  banner.append(el("div",{className:"gp-scan-title"},text(titleText,"strong"),res?.gate_pass_code?el("span",{className:"id-chip",textContent:res.gate_pass_code}):null));
  banner.append(el("p",{className:"gp-scan-msg",textContent:res?.message||"Could not process gate pass."}));
  if(res?.legacy_reissued)banner.append(el("p",{className:"gp-warn-note",textContent:`Legacy pass code (${res.legacy_code||"old"}) resolved to this participant's unified daily pass.`}));
  if(res?.participant)banner.append(renderParticipantHead(res.participant));
  if(Array.isArray(res?.segments)&&res.segments.length){
   banner.append(el("p",{className:"gp-scan-meta",textContent:`Registered segments (${res.segments.length}): `+res.segments.map(s=>`${s.event_name}${s.team_name?` [${s.team_name}]`:""}${s.room_number?` · Room ${s.room_number}`:""} (${s.status})`).join(" · ")}));
  }else if(res?.event_name){
   banner.append(el("p",{className:"gp-scan-meta",textContent:[`Competition: ${res.event_name}`,res.team_name?`Team: ${res.team_name}`:"Solo",res.room_number?`Room: ${res.room_number}`:"",res.status?`Registration: ${res.status}`:""].filter(Boolean).join(" · ")}));
  }
  if(res?.status==="pending"&&ok){
   banner.append(el("p",{className:"gp-warn-note",textContent:"Note: One or more registrations are marked Pending Review in Finance/Registrations."}));
  }
  if(res?.gate_pass_used_at){
   banner.append(el("p",{className:"gp-scan-audit",textContent:`Scanned at ${new Date(res.gate_pass_used_at).toLocaleString()}${res.gate_pass_used_by?` · Confirmed by ${res.gate_pass_used_by}`:""}${res.total_scans!=null?` · Total scans: ${res.total_scans}`:""}`}));
  }
  const nextRow=el("div",{className:"toolbar"});
  nextRow.append(button("Scan Next Pass (Camera)",()=>{startCamera()},"btn sm"));
  banner.append(nextRow);
  resultHost.replaceChildren(banner);
 };

 const showLookupPreview=res=>{
  if(!res?.found){
   playScanTone(false);
   resultHost.replaceChildren(el("article",{className:"gp-scan-banner is-denied"},
    el("div",{className:"gp-scan-title"},text("✕ INVALID GATE PASS","strong")),
    el("p",{className:"gp-scan-msg",textContent:res?.reason||"No matching gate pass found."})
   ));
   return;
  }
  if(res.already_used||!res.can_confirm){
   const isVol=res?.pass_kind==="volunteer";
   showConfirmResult({
    ok:false,
    pass_kind:res.pass_kind,
    code:res.archived?"ARCHIVED":res.volunteer_limit_reached?"VOLUNTEER_LIMIT_REACHED":res.already_used?(res.kind==="walkin"?"ALREADY_USED":"TODAY_ALREADY_SCANNED"):res.no_active_registrations?"NO_ACTIVE_REG":(isVol&&res.status!=="approved")?"VOLUNTEER_NOT_APPROVED":res.status==="rejected"?"REJECTED":res.participant?.blocked?"BLOCKED":"INVALID",
    message:res.archived?"This participant or registration is archived. Entry denied.":res.volunteer_limit_reached?"All 3 volunteer entry scans (3/3) have already been used.":res.already_used?(res.kind==="walkin"?"Walk-in pass already used!":`Already scanned today (${res.today_dhaka||"Dhaka"}). 1 scan per day is allowed.`):res.no_active_registrations?"No active (non-rejected, non-archived) competition registration found.":(isVol&&res.status!=="approved")?`Volunteer pass is ${res.status||"not approved"}.`:res.status==="rejected"?"This registration was rejected and cannot be used for entry.":res.participant?.blocked?"Participant account is suspended or deleted.":"Pass cannot be confirmed.",
    gate_pass_code:res.gate_pass_code,
    gate_pass_used_at:res.gate_pass_used_at,
    gate_pass_used_by:res.gate_pass_used_by,
    legacy_reissued:res.legacy_reissued,
    legacy_code:res.legacy_code,
    today_dhaka:res.today_dhaka,
    total_scans:res.total_scans,
    max_scans:res.max_scans,
    status:res.status,
    segments:res.segments,
    event_name:res.event_name,
    team_name:res.team_name,
    room_number:res.room_number,
    participant:res.participant
   });
   return;
  }
  playScanTone(true);
  const banner=el("article",{className:"gp-scan-banner is-ready"});
  const isVol=res?.pass_kind==="volunteer";
  banner.append(
   el("div",{className:"gp-scan-title"},text(isVol?`VALID VOLUNTEER PASS — SCAN ${(res.total_scans||0)+1}/${res.max_scans||3} READY`:"VALID DAILY GATE PASS — READY FOR TODAY","strong"),el("span",{className:"id-chip",textContent:res.gate_pass_code})),
   res.legacy_reissued?el("p",{className:"gp-warn-note",textContent:`Legacy code (${res.legacy_code||"old"}) resolved to unified personal pass.`}):null,
   renderParticipantHead(res.participant),
   Array.isArray(res.segments)&&res.segments.length
    ?el("p",{className:"gp-scan-meta",textContent:`Active segments (${res.segments.length}): `+res.segments.map(s=>`${s.event_name}${s.team_name?` [${s.team_name}]`:""}${s.room_number?` · Room ${s.room_number}`:""} (${s.status})`).join(" · ")})
    :el("p",{className:"gp-scan-meta",textContent:[isVol?`Volunteer${res.department?` · ${res.department}`:""}`:`Competition: ${res.event_name}`,res.team_name?`Team: ${res.team_name}`:"",res.room_number?`Room: ${res.room_number}`:"",isVol?`Total scans: ${res.total_scans||0}/${res.max_scans||3}`:`Total scans: ${res.total_scans||0}`].filter(Boolean).join(" · ")})
  );
  if(res.status==="pending"){
   banner.append(el("p",{className:"gp-warn-note",textContent:"Note: Registration status is still Pending Review."}));
  }
  const confirmBtn=button(isVol?"Confirm Volunteer Entry":"Confirm Entry for Today",async()=>{
   confirmBtn.disabled=true;
   try{
    const withLoader=(p,l)=>window.Loader?window.Loader.wrap(p,l):(typeof p==="function"?p():p);
    const out=await withLoader(api.rpc("admin_confirm_gate_pass",{t:api.token,p_code:res.gate_pass_code}),"Confirming entry…");
    showConfirmResult(out);
    await loadHistory();
   }catch(x){statusMsg.textContent=x.message}
   confirmBtn.disabled=false;
  },"btn sm");
  banner.append(el("div",{className:"toolbar"},confirmBtn,button("Scan Next (Camera)",()=>startCamera(),"btn secondary sm")));
  resultHost.replaceChildren(banner);
 };

 const processCode=async(raw,forceLookup=false)=>{
  const val=String(raw||"").trim();
  if(!val||busy)return;
  busy=true;
  statusMsg.textContent="Checking gate pass…";
  try{
   codeInput.value=val;
   if(!forceLookup&&autoConfirm.checked){
    const out=await (window.Loader?window.Loader.wrap(api.rpc("admin_confirm_gate_pass",{t:api.token,p_code:val}),"Confirming entry…"):api.rpc("admin_confirm_gate_pass",{t:api.token,p_code:val}));
    showConfirmResult(out);
    await loadHistory();
   }else{
    const out=await api.rpc("admin_lookup_gate_pass",{t:api.token,p_code:val});
    showLookupPreview(out);
   }
   statusMsg.textContent="";
  }catch(x){
   statusMsg.textContent=x.message||"Failed to verify gate pass.";
  }finally{
   busy=false;
  }
 };

 const startCamera=async()=>{
  if(!window.Html5Qrcode){statusMsg.textContent="QR scanner library did not load.";return}
  if(cameraRunning){await stopCamera();return}
  statusMsg.textContent="";
  readerBox.hidden=false;
  try{
   scanner=new Html5Qrcode("gate-pass-qr-reader");
   cameraRunning=true;
   camBtn.textContent="Stop Camera";
   await scanner.start(
    {facingMode:"environment"},
    {fps:10,qrbox:{width:250,height:250}},
    async decodedText=>{
     if(busy)return;
     await stopCamera();
     await processCode(decodedText,false);
    }
   );
  }catch(x){
   cameraRunning=false;
   readerBox.hidden=true;
   camBtn.textContent="Start Camera Scanner";
   statusMsg.textContent=x?.message||"Camera permission is required to scan QR codes.";
  }
 };

 const camBtn=button("Start Camera Scanner",startCamera,"btn sm");
 const scanBtn=button("Scan & Confirm",()=>processCode(codeInput.value,false),"btn sm");
 const lookupBtn=button("Lookup Only",()=>processCode(codeInput.value,true),"btn secondary sm");
 const uploadBtn=button("Scan QR Image",()=>fileInput.click(),"btn secondary sm");

 fileInput.onchange=async()=>{
  const file=fileInput.files?.[0];
  fileInput.value="";
  if(!file)return;
  if(!window.Html5Qrcode){statusMsg.textContent="QR scanner library did not load.";return}
  statusMsg.textContent="Reading QR image…";
  try{
   const qrFile=new Html5Qrcode("gate-pass-qr-file-tmp");
   const decoded=await qrFile.scanFile(file,false);
   qrFile.clear();
   await processCode(decoded,false);
  }catch(x){
   statusMsg.textContent="No readable QR code found in that image.";
  }
 };

 const drawHistory=()=>{
  const q=filterInput.value.trim().toLowerCase(),sf=statusFilter.value;
  const rows=historyRows.filter(r=>{
   const isToday=r.scanned_today!==undefined?!!r.scanned_today:!!r.gate_pass_used_at;
   if(sf==="active"&&isToday)return false;
   if(sf==="used"&&!isToday)return false;
   if(q){
    const hay=[r.gate_pass_code,r.exam_code,r.full_name,r.event_name,r.team_name,r.school,r.scan_date,r.pass_kind].join(" ").toLowerCase();
    if(!hay.includes(q))return false;
   }
   return true;
  });
  historyHost.replaceChildren(table(
   ["Pass Code","Type","Participant","Segments / Role","Today Status","Scan Date","Scanned At","Scanned By","Action"],
   rows.map(r=>{
    const isToday=r.scanned_today!==undefined?!!r.scanned_today:(!!r.gate_pass_used_at||Number(r.gate_pass_scan_count||0)>=1);
    const hasScanTs=!!r.gate_pass_used_at;
    const passBadge=el("span",{className:"badge "+(isToday?"approved":hasScanTs?"muted":"pending"),textContent:isToday?"Scanned today":hasScanTs?"Past day":"Not scanned today"});
    const act=isToday
     ?text("Scanned today","span","muted")
     :(r.kind==="walkin"&&hasScanTs)
      ?text("Locked","span","muted")
      :button("Confirm Entry",async e=>{
        const b=e.currentTarget;b.disabled=true;
        try{const out=await (window.Loader?window.Loader.wrap(api.rpc("admin_confirm_gate_pass",{t:api.token,p_code:r.gate_pass_code}),"Confirming entry…"):api.rpc("admin_confirm_gate_pass",{t:api.token,p_code:r.gate_pass_code}));
        showConfirmResult(out);
        await loadHistory();}catch(x){statusMsg.textContent=x.message||"Could not confirm entry. Try again."}finally{if(b.isConnected)b.disabled=false}
       },"btn sm");
    return [
     el("code",{textContent:r.gate_pass_code||"—"}),
     r.pass_kind==="volunteer"?"Volunteer":r.kind==="walkin"?"Walk-in":"Participant",
     `${r.full_name} · ${r.exam_code}`,
     r.event_name+(r.team_name?` (${r.team_name})`:""),
     passBadge,
     r.scan_date||"—",
     r.gate_pass_used_at?new Date(r.gate_pass_used_at).toLocaleString():"—",
     r.gate_pass_used_by||"—",
     act
    ];
   })
  ));
 };

 const loadHistory=async()=>{
  const sk=window.AdminUI?.tableSkeleton?.(["Pass Code","Type","Participant","Segments / Role","Today Status","Scan Date","Scanned At","Scanned By","Action"],4);
  if(sk&&!historyHost.childElementCount)historyHost.replaceChildren(sk);
  try{
   const data=await api.rpc("admin_gate_pass_history",{t:api.token,p_limit:200});
   const st=data?.stats||{total:0,used:0,active:0,total_scans:0};
   statsHost.replaceChildren(
    el("article",{className:"stat-card"},text("Personal Passes","span"),text(String(st.total||0),"b"),text("People with active registrations","small")),
    el("article",{className:"stat-card"},text("Scanned Today","span"),text(String(st.used||0),"b"),text(data?.today_dhaka?`Dhaka date ${data.today_dhaka}`:"Checked in today","small")),
    el("article",{className:"stat-card"},text("Not Scanned Today","span"),text(String(st.active||0),"b"),text(`Total all-day scans: ${st.total_scans||0}`,"small"))
   );
   historyRows=Array.isArray(data?.rows)?data.rows:[];
   drawHistory();
  }catch(x){
   statusMsg.textContent=x.message||"Could not load gate pass records. Run supabase/v2-27-t10-per-person-passes.sql first.";
  }
 };

 codeInput.onkeydown=e=>{if(e.key==="Enter"){e.preventDefault();processCode(codeInput.value,false)}};
 filterInput.oninput=drawHistory;
 statusFilter.onchange=drawHistory;

 c.append(
  el("div",{className:"section-heading"},
   el("div",{},
    el("h2",{textContent:"Gate Pass QR Scanner"}),
    el("p",{textContent:"Scan a participant's personal daily Gate Pass (GP-...) or an approved volunteer pass (VOL-...). Participant passes allow 1 scan per Dhaka day across all active segments."})
   )
  ),
  statsHost,
  el("div",{className:"cms-form"},
   el("div",{className:"toolbar"},codeInput,scanBtn,lookupBtn,camBtn,uploadBtn,fileInput,fileTmp),
   el("label",{className:"check-field"},autoConfirm," Auto-confirm valid passes immediately on scan (1 scan per day)"),
   readerBox,
   statusMsg
  ),
  resultHost,
  el("div",{className:"section-heading"},
   el("div",{},el("h2",{textContent:"Gate Pass Log"}),el("p",{textContent:"Live status of issued and scanned competition gate passes."}))
  ),
  el("div",{className:"toolbar"},filterInput,statusFilter),
  historyHost
 );

 const guard=setInterval(()=>{
  if(!c.isConnected){
   clearInterval(guard);
   stopCamera();
  }
 },1000);

 await loadHistory();
}
async function cms(c,api){return window.AdminCMS.render(c,api)}
async function checkin(c,api){const q=el("input",{className:"search",placeholder:"Six-digit ID, email, phone, or GP- pass code"}),result=el("div"),counts=el("div"),reader=el("div",{id:"admin-qr-reader"}),message=el("p",{className:"notice"});let kind="",scanner=null;
 const lookup=async()=>{message.textContent="Searching…";try{let queryVal=q.value.trim();if(/^gp-[a-z0-9]+$/i.test(queryVal)){const gp=await api.rpc("admin_lookup_gate_pass",{t:api.token,p_code:queryVal});if(gp?.found&&gp.participant?.exam_code){queryVal=gp.participant.exam_code;q.value=queryVal}}const data=await api.rpc("admin_checkin_lookup",{t:api.token,p_query:queryVal}),records=(data||[]).filter(Boolean);result.replaceChildren();if(!records.length){message.textContent="No participant found";return}message.textContent="";records.forEach(p=>{kind=p.kind;const pic=safePic(p.avatar_url),card=el("article",{className:"profile-edit"},el("div",{className:"admin-profile-head"},pic?el("img",{className:"admin-profile-photo",src:pic,alt:p.name}):null,el("div",{},el("h3",{textContent:`${p.name} · ${p.exam_code}`}),el("p",{textContent:`${p.school||""} · ${p.phone||""}`}))));(p.registrations||[]).forEach(r=>{const attended=check("Checked in",r.attended),id=check("ID card picked up",r.id_card_picked),kit=check("Kit / goodie bag picked up",r.kit_picked),shirt=check("T-shirt picked up",r.tshirt_picked),food=check("Food token picked up",r.food_token_picked),save=button("Save check-in",async()=>{save.disabled=true;try{await (window.Loader?window.Loader.wrap(api.rpc("admin_checkin_save",{t:api.token,p_kind:p.kind,p_registration:r.id,p_attended:attended.querySelector("input").checked,p_id_card:id.querySelector("input").checked,p_kit:kit.querySelector("input").checked,p_tshirt:shirt.querySelector("input").checked,p_food:food.querySelector("input").checked}),"Saving check-in…"):api.rpc("admin_checkin_save",{t:api.token,p_kind:p.kind,p_registration:r.id,p_attended:attended.querySelector("input").checked,p_id_card:id.querySelector("input").checked,p_kit:kit.querySelector("input").checked,p_tshirt:shirt.querySelector("input").checked,p_food:food.querySelector("input").checked}));say(card,"Check-in saved") }catch(x){say(card,x.message)}save.disabled=false},"btn sm");card.append(el("h4",{textContent:`${r.event} · ${r.team||"Individual"} · ${r.status}`}),el("div",{className:"switch-grid"},attended,id,kit,shirt,food),save)});result.append(card)})}catch(x){message.textContent=x.message}};
 const refreshCounts=async()=>{try{const data=await api.rpc("admin_checkin_counts",{t:api.token});counts.replaceChildren(...data.map(x=>el("article",{className:"stat-card"},text(x.name,"span"),text(`${x.checked_in} / ${x.expected}`,"b"),text("checked in","small"))))}catch(x){counts.textContent=x.message}};
 const start=button("Start QR scanner",async()=>{if(!window.Html5Qrcode)return message.textContent="QR scanner library did not load";try{scanner=new Html5Qrcode("admin-qr-reader");await scanner.start({facingMode:"environment"},{fps:8,qrbox:{width:240,height:240}},async value=>{q.value=value.replace(/.*(?:id|code)[=:]/i,"").trim();await lookup();await scanner.stop();scanner=null})}catch(x){message.textContent=x.message||"Camera permission is required"}},"btn sm");
 const walk=button("Add walk-in",()=>walkinForm(),"btn secondary sm");function walkinForm(){const form=el("form",{className:"cms-form"}),name=field("Full name"),email=field("Email (optional)","","email"),phone=field("Phone"),school=field("Institution"),klass=field("Class (5–13)","13","number"),student=field("Student ID (optional)"),team=field("Team name (optional)"),event=el("select",{className:"search"},...api.events.map(e=>new Option(e.name,e.slug))),txn=["super_admin","finance_admin"].includes(api.role)?field("Payment transaction ID"):null,amount=["super_admin","finance_admin"].includes(api.role)?field("Amount collected (BDT)","","number"):null,save=el("button",{className:"btn",textContent:"Create walk-in registration"});form.append(name,email,phone,school,klass,student,team,event,txn,amount,save);form.onsubmit=async e=>{e.preventDefault();save.disabled=true;try{const out=await (window.Loader?window.Loader.wrap(api.rpc("admin_create_walkin",{t:api.token,p_data:{full_name:name.querySelector("input").value,email:email.querySelector("input").value,phone:phone.querySelector("input").value,school:school.querySelector("input").value,class:klass.querySelector("input").value,student_id:student.querySelector("input").value,team_name:team.querySelector("input").value,event_slug:event.value,txn_id:txn?.querySelector("input").value||"",payment_amount_bdt:amount?.querySelector("input").value||0}}),"Creating walk-in…"):api.rpc("admin_create_walkin",{t:api.token,p_data:{full_name:name.querySelector("input").value,email:email.querySelector("input").value,phone:phone.querySelector("input").value,school:school.querySelector("input").value,class:klass.querySelector("input").value,student_id:student.querySelector("input").value,team_name:team.querySelector("input").value,event_slug:event.value,txn_id:txn?.querySelector("input").value||"",payment_amount_bdt:amount?.querySelector("input").value||0}}));q.value=out.exam_code;await lookup();await refreshCounts()}catch(x){say(c,x.message)}save.disabled=false};result.prepend(form)}
 c.append(el("div",{className:"section-heading"},el("div",{},el("h2",{textContent:"Check-in desk"}),el("p",{textContent:"Look up a participant by six-digit code, email or phone. Check-in roles cannot view payment or marks."})),walk),card("Find a participant","Type or scan their six-digit ID, email, phone or gate-pass code, then press Find.",el("div",{className:"search-row"},q,button("Find",lookup,"btn sm"),start),reader,message),counts,result);counts.className="stat-grid";q.onkeydown=e=>{if(e.key==="Enter")lookup()};await refreshCounts();const poll=setInterval(()=>{if(!c.isConnected)clearInterval(poll);else refreshCounts()},10000)}
async function bulk(c,api){const importer=el("input",{type:"file",accept:".csv,text/csv"}),type=el("select",{className:"search"},new Option("Participants","participants"),new Option("Marks","marks")),preview=el("div"),save=button("Save validated rows",runImport,"btn sm"),status=el("p",{className:"notice"});let rows=[];
 function validate(){const isMarks=type.value==="marks";return rows.map((r,i)=>({r,i,error:isMarks?(!/^\d{6}$/.test(r.exam_code||"")||!r.event_slug||!Number.isFinite(Number(r.score))||Number(r.score)<0?"Requires six-digit ID, segment key, and nonnegative score":""):(String(r.full_name||"").length<2||r.class&&(!Number.isInteger(+r.class)||+r.class<5||+r.class>13)?"Invalid participant name or class":"")}))}
 importer.onchange=async()=>{try{rows=csvParse(await importer.files[0].text());draw()}catch(x){status.textContent=x.message}};type.onchange=draw;
 function draw(){const v=validate(),bad=v.filter(x=>x.error);status.textContent=`${rows.length} rows · ${bad.length} validation errors`;save.disabled=!rows.length||!!bad.length;preview.replaceChildren(table([...Object.keys(rows[0]||{}),"Preview"],v.slice(0,200).map(x=>[...Object.values(x.r),x.error?`ERROR: ${x.error}`:"Valid"]))) }
 async function runImport(){try{const v=validate();if(v.some(x=>x.error))throw Error("Fix every row marked ERROR before saving");const result=await api.rpc(type.value==="marks"?"admin_import_marks":"admin_import_participants",{t:api.token,p_rows:rows});status.textContent=`Saved ${result.updated||result.imported} rows`;rows=[];preview.replaceChildren()}catch(x){status.textContent=x.message}}
 const bulkStatus=el("select",{className:"search"},new Option("Choose segment",""),...api.events.map(e=>new Option(e.name,e.slug))),choice=el("select",{className:"search"},new Option("Approve selected","approved"),new Option("Reject selected","rejected")),list=el("div"),all=el("input",{type:"checkbox"});function drawRegs(){const slug=bulkStatus.value,regs=api.people.flatMap(p=>p.regs.map(r=>({p,r}))).filter(x=>x.r.event_slug===slug&&x.r.status==="pending");list.replaceChildren(table(["Select","ID","Name","Team","Status"],regs.map(({p,r})=>{const cb=el("input",{type:"checkbox",value:r.id});return [cb,p.exam_code,p.full_name,r.team_name||"Individual",r.status]})))}
 const apply=button("Apply to selected",async()=>{const ids=[...list.querySelectorAll("input[type=checkbox]:checked")].map(x=>x.value);if(!ids.length)return say(c,"Select at least one registration");try{const n=await api.rpc("admin_bulk_registration_status",{t:api.token,p_ids:ids,p_status:choice.value});say(c,`Updated ${n} registrations`);await api.reload()}catch(x){say(c,x.message)}},"btn sm");bulkStatus.onchange=drawRegs;all.onchange=()=>list.querySelectorAll("input[type=checkbox]").forEach(x=>x.checked=all.checked);
 const backup=api.role==="super_admin"?button("Download full JSON backup",async()=>{try{const d=await api.rpc("admin_backup",{t:api.token});fileJson("scpsc-carnival-backup.json",d)}catch(x){say(c,x.message)}},"btn sm"):null,canImportPeople=api.role==="super_admin",canImportMarks=["super_admin","segment_judge"].includes(api.role),canBulkReview=["super_admin","finance_admin"].includes(api.role);if(!canImportPeople&&!canImportMarks)importer.disabled=true;if(!canImportPeople)type.querySelector('option[value="participants"]').disabled=true;if(!canImportMarks)type.querySelector('option[value="marks"]').disabled=true;if(type.value==="participants"&&!canImportPeople)type.value="marks";c.append(el("div",{className:"section-heading"},el("h2",{textContent:"Bulk tools and data safety"}),el("p",{textContent:"Import marks or records from CSV and download a full backup."}),backup),card("CSV import preview","Choose what you are importing and pick the file. Check the preview: every row must say Valid before you can save.",el("div",{className:"form-grid"},lab("What are you importing?",type),lab("CSV file",importer)),preview,status,actions(save)),canBulkReview?card("Bulk registration review","Pick a segment to list its pending registrations, tick the ones you want, then apply.",el("div",{className:"form-grid"},lab("Segment",bulkStatus),lab("Action",choice)),el("label",{className:"check-field"},all,text("Select all pending in segment")),list,actions(apply)):null);if(canBulkReview)drawRegs()}
async function duplicates(c,api){const sk=window.AdminUI?.tableSkeleton?.(["Match field","Matched value","Records"],4);if(sk)c.append(sk);const data=await api.rpc("admin_duplicates",{t:api.token});sk?.remove();c.append(el("div",{className:"section-heading"},el("h2",{textContent:"Duplicate account finder"}),el("p",{textContent:"Groups with repeated phone numbers, emails or student IDs. Review and correct records before taking action."})),table(["Match field","Matched value","Records"],data.map(x=>[x.field,x.value,(x.records||[]).map(r=>`${r.exam_code} ${r.name} (${r.email})`).join(" · ")])));const from=field("Institution name to normalize"),to=field("Canonical institution name"),save=button("Normalize exact matches",async()=>{try{const n=await api.rpc("admin_normalize_institutions",{t:api.token,p_from:from.querySelector("input").value,p_to:to.querySelector("input").value});say(c,`Normalized ${n} participant records`)}catch(x){say(c,x.message)}},"btn sm");c.append(card("Institution name normalizer","Replace one exact spelling of a school name with the correct one on every participant record.",el("div",{className:"form-grid"},from,to),actions(save)))}
async function judging(c,api){const select=el("select",{className:"search"},...api.events.map(e=>new Option(e.name,e.slug,false,e.scores_locked))),state=el("p",{className:"notice"}),toggle=api.role==="super_admin"?button("Hold to toggle marks lock",async()=>{try{await api.rpc("admin_score_lock",{t:api.token,p_event:select.value,p_locked:!api.events.find(e=>e.slug===select.value).scores_locked});await api.reload()}catch(x){state.textContent=x.message}},"btn sm"):null,list=el("div");if(toggle)toggle.dataset.holdConfirm="true";function draw(){const matches=api.people.flatMap(p=>p.regs.filter(r=>r.event_slug===select.value).map(r=>({p,r})));list.replaceChildren(table(["ID","Participant","Score","Tie-break rank","Action"],matches.map(({p,r})=>{const rank=field("Rank override",r.tie_breaker_rank??"","number"),save=api.role==="super_admin"?button("Save",async()=>{try{await api.rpc("admin_tiebreak",{t:api.token,p_registration:r.id,p_rank:rank.querySelector("input").value?+rank.querySelector("input").value:null});say(c,"Tie-break order saved")}catch(x){say(c,x.message)}}):text(r.tie_breaker_rank??"Automatic");if(api.role!=="super_admin")rank.querySelector("input").disabled=true;return [p.exam_code,p.full_name,String(r.score??"—"),rank,save]})))}
 state.className="lock-state";const paint=()=>{const ev=api.events.find(e=>e.slug===select.value);state.classList.toggle("locked",!!ev?.scores_locked);state.title=ev?.scores_locked?"Judges can no longer change marks":"Judges can still enter and change marks"};select.onchange=()=>{state.textContent=`Marks are ${api.events.find(e=>e.slug===select.value)?.scores_locked?"frozen":"open"}`;paint();draw()};state.textContent=`Marks are ${api.events.find(e=>e.slug===select.value)?.scores_locked?"frozen":"open"}`;paint();draw();c.append(el("div",{className:"section-heading"},el("h2",{textContent:"Judging locks and tie-break order"}),el("p",{textContent:"Lock a segment's marks when judging is final, and set how ties are broken."})),card("Choose a segment",api.events.length?"Freeze marks when judging is final. Frozen marks cannot be changed until you unfreeze them.":"No segments yet. Add one in Competitions → Segments first.",el("div",{className:"card-row"},lab("Segment",select),state,toggle?actions(toggle):null)),list)}
async function certificates(c,api){const sk=window.AdminUI?.tableSkeleton?.(["Code","Recipient","Type","Event","Issued","Status","Action"],5);if(sk)c.append(sk);const rows=await api.rpc("admin_certificates",{t:api.token}),id=field("Participant six-digit ID"),kind=el("select",{className:"search"},...[["account","Account"],["walkin","Walk-in"]].map(([v,l])=>new Option(l,v))),type=el("select",{className:"search"},...[["participant","Participant"],["volunteer","Volunteer"],["ca","Campus Ambassador"],["winner","Winner"]].map(([v,l])=>new Option(l,v))),event=el("select",{className:"search"},new Option("No segment",""),...api.events.map(e=>new Option(e.name,e.slug))),msg=el("p",{className:"notice"}),issue=button("Issue certificate",async()=>{const person=[...api.people,...api.walkins].find(p=>p.exam_code===id.querySelector("input").value);if(!person)return msg.textContent="Participant ID not found";try{const code=await (window.Loader?window.Loader.wrap(api.rpc("admin_issue_certificate",{t:api.token,p_recipient:person.id,p_kind:person.id_kind||kind.value,p_type:type.value,p_event:event.value}),"Issuing certificate…"):api.rpc("admin_issue_certificate",{t:api.token,p_recipient:person.id,p_kind:person.id_kind||kind.value,p_type:type.value,p_event:event.value}));c.replaceChildren();await certificates(c,api);const nextMsg=c.querySelector(".notice");if(nextMsg)nextMsg.textContent=`Issued verifiable code ${code}`;window.showToast?.(`Issued verifiable code ${code}`)}catch(x){msg.textContent=x.message}},"btn sm");sk?.remove();c.append(el("div",{className:"section-heading"},el("h2",{textContent:"Certificates"}),el("p",{textContent:"Issue certificates only to eligible checked-in participants and approved volunteers or Campus Ambassadors. Winner certificates require a scored result."})),card("Issue a certificate","Find the person by their six-digit ID, then choose the certificate type and segment.",el("div",{className:"form-grid"},id,lab("Record type",kind,"Account = signed up online. Walk-in = registered at the venue."),lab("Certificate type",type),lab("Segment",event,"Needed for winner certificates.")),actions(issue),msg),el("h3",{className:"list-title",textContent:`Issued certificates · ${rows.length}`}),table(["Code","Recipient","Type","Event","Issued","Status","Action"],rows.map(r=>[r.code,r.recipient_name,r.recipient_type,r.event_slug||"—",new Date(r.issued_at).toLocaleString(),r.revoked?"Revoked":"Valid",button(r.revoked?"Restore":"Revoke",async()=>{await api.rpc("admin_revoke_certificate",{t:api.token,p_id:r.id,p_revoked:!r.revoked});c.replaceChildren();await certificates(c,api)})])))}
async function notifications(c,api){const who=field("Send to participant ID (blank applies filters)"),class_=field("Class filter"),school=field("Institution filter"),event=el("select",{className:"search"},new Option("Any registered segment",""),...api.events.map(e=>new Option(e.name,e.slug))),status=el("select",{className:"search"},...[["","Any status"],["pending","Pending"],["approved","Approved"],["rejected","Rejected"]].map(([v,l])=>new Option(l,v))),title=field("Title"),body=area("Message"),link=field("Link URL (optional)"),msg=el("p",{className:"notice"}),send=button("Send notification",async()=>{send.disabled=true;try{const code=who.querySelector("input").value.trim(),person=code?api.people.find(p=>p.exam_code===code):null,filters={};if(code&&!person)throw Error("Participant ID not found");if(class_.querySelector("input").value)filters.class=class_.querySelector("input").value;if(school.querySelector("input").value)filters.school=school.querySelector("input").value;if(event.value)filters.event_slug=event.value;if(status.value)filters.status=status.value;if(!person&&!Object.keys(filters).length&&!(await openGlassDialog({title:"Broadcast",message:"Send this notification to every active participant account?",confirmLabel:"Send to all"}))){send.disabled=false;return}const n=await (window.Loader?window.Loader.wrap(api.rpc("admin_send_notification",{t:api.token,p_user:person?.id||null,p_filters:filters,p_title:title.querySelector("input").value,p_body:body.querySelector("textarea").value,p_link:link.querySelector("input").value}),"Sending notification…"):api.rpc("admin_send_notification",{t:api.token,p_user:person?.id||null,p_filters:filters,p_title:title.querySelector("input").value,p_body:body.querySelector("textarea").value,p_link:link.querySelector("input").value}));msg.textContent=`Sent to ${n} accounts`}catch(x){msg.textContent=x.message}finally{send.disabled=false}},"btn sm");const aud=el("p",{className:"audience"}),upd=()=>{const code=who.querySelector("input").value.trim(),parts=[];if(class_.querySelector("input").value.trim())parts.push("class "+class_.querySelector("input").value.trim());if(school.querySelector("input").value.trim())parts.push(school.querySelector("input").value.trim());if(event.value)parts.push(event.selectedOptions[0].textContent);if(status.value)parts.push(status.selectedOptions[0].textContent.toLowerCase()+" registrations");aud.textContent=code?`Goes to participant ${code} only.`:parts.length?`Goes to everyone who matches: ${parts.join(" · ")}.`:"Goes to every participant (you will be asked to confirm)."};[who,class_,school].forEach(x=>x.addEventListener("input",upd));[event,status].forEach(x=>x.addEventListener("change",upd));upd();c.append(el("div",{className:"section-heading"},el("h2",{textContent:"In-app notifications"}),el("p",{textContent:"Send a message to one participant or filter by segment, registration status, class, and institution."})),el("div",{className:"two-col"},card("Who gets it","Type one participant ID, or leave it blank and use the filters.",who,el("div",{className:"form-grid"},class_,school),lab("Registered segment",event),lab("Registration status",status),aud),card("Message","What people will see in their notifications.",title,body,link,actions(send),msg)))}
/* v2.16: Support inbox — message list + inbox dialog with replies by email (Brevo) or SMS (SMSQ).
   Kept from before: status (open / in progress / resolved) and the organizer note, saved with admin_support_update. */
const SUPPORT_FN=()=>`${window.CFG?.url||""}/functions/v1/support-send`;
async function supportFn(body){const r=await fetch(SUPPORT_FN(),{method:"POST",headers:{"content-type":"application/json",apikey:window.CFG?.key||""},body:JSON.stringify(body)});const d=await r.json().catch(()=>({}));if(!r.ok)throw new Error(d.error||`Send failed (${r.status})`);return d}
const SUP_STATUS={open:["Open","st-open"],in_progress:["In progress","st-prog"],replied:["Replied","st-replied"],resolved:["Resolved","st-done"]};
const SUP_CH={email:"Email (Brevo)",sms:"SMS (SMSQ)",email_app:"Email app",sms_app:"SMS app",whatsapp:"WhatsApp"};
const ago=d=>{const s=(Date.now()-new Date(d))/1000;return s<60?"just now":s<3600?`${Math.floor(s/60)} min ago`:s<86400?`${Math.floor(s/3600)} h ago`:new Date(d).toLocaleDateString(undefined,{day:"numeric",month:"short"})};
const bdIntl=p=>{const d=String(p||"").replace(/\D/g,"");return /^01\d{9}$/.test(d)?"880"+d.slice(1):d};
/* v2.17: see the reply email exactly as it will arrive, on a computer or a phone, in light or dark mode. */
function emailPreview(html,subject,topic){
 document.getElementById("sup-prev")?.remove();
 const d=el("dialog",{id:"sup-prev",className:"sup-prev"}),frame=el("iframe",{title:"Email preview",sandbox:"allow-popups allow-popups-to-escape-sandbox"});
 let size="desktop",mode="light";
 const draw=()=>{frame.srcdoc=mode==="dark"?html.replace("<html ",'<html class="force-dark" '):html;frame.className="sp-"+size;frame.style.colorScheme=mode;bar.querySelectorAll("[data-k]").forEach(b=>b.classList.toggle("on",b.dataset.v===(b.dataset.k==="size"?size:mode)))};
 const tb=(k,v,l)=>el("button",{type:"button",className:"sup-tab",textContent:l,onclick:()=>{if(k==="size")size=v;else mode=v;draw()}},);
 const bar=el("div",{className:"sup-prev-bar"},el("div",{className:"sup-ch"},...[["size","desktop","Computer"],["size","phone","Phone"]].map(([k,v,l])=>{const b=tb(k,v,l);b.dataset.k=k;b.dataset.v=v;return b})),el("div",{className:"sup-ch"},...[["mode","light","Light"],["mode","dark","Dark"]].map(([k,v,l])=>{const b=tb(k,v,l);b.dataset.k=k;b.dataset.v=v;return b})));
 d.append(el("header",{className:"sup-dhead"},el("div",{},text(`Email preview · ${topic||"General"}`,"small","eyebrow"),text(subject||"(no subject)","h3"),text("Nothing is sent from here. Links open in a new tab.","span","muted")),el("button",{type:"button",className:"dialog-close",textContent:"×",ariaLabel:"Close",onclick:()=>d.close()})),bar,el("div",{className:"sup-prev-stage"},frame));
 d.addEventListener("close",()=>d.remove());document.body.append(d);draw();d.showModal();
}
async function support(c,api){
 const sk=window.AdminUI?.tableSkeleton?.(["Received","From","Topic","Message","Status"],5);if(sk)c.append(sk);
 let tickets=[],svc={email:false,sms:false};
 try{[tickets,svc]=await Promise.all([api.rpc("admin_support_data",{t:api.token}),supportFn({action:"status"}).catch(()=>({email:false,sms:false}))])}
 catch(x){sk?.remove();c.append(el("p",{className:"notice",textContent:x.message||"Could not load the inbox."}));return}
 sk?.remove();
 let filter="needs",q="";
 const openCount=()=>tickets.filter(x=>x.status==="open"||x.status==="in_progress").length;
 const head=el("h2"),svcLine=el("div",{className:"sup-svc"},
  text(svc.email?"Email: Brevo connected":"Email: Brevo not connected yet","span",svc.email?"chip ok":"chip warn"),
  text(svc.sms?"SMS: SMSQ connected":"SMS: SMSQ not connected yet","span",svc.sms?"chip ok":"chip warn"),
  (!svc.email||!svc.sms)?text("Until connected, replies open in your own email or SMS app and are still saved here.","small","muted"):null);
 const tabs=el("div",{className:"sup-tabs",role:"tablist"}),search=el("input",{className:"search",type:"search",placeholder:"Search name, email, phone or message…"}),list=el("div",{className:"sup-list"});
 const FILTERS=[["needs","Needs reply"],["replied","Replied"],["resolved","Resolved"],["all","All"]];
 function drawTabs(){tabs.replaceChildren(...FILTERS.map(([k,l])=>{const n=k==="needs"?openCount():k==="all"?tickets.length:tickets.filter(x=>x.status===k).length;return el("button",{type:"button",className:"sup-tab"+(filter===k?" on":""),role:"tab",ariaSelected:String(filter===k),onclick:()=>{filter=k;drawTabs();drawList()}},text(l,"span"),text(String(n),"b"))}))}
 function drawList(){
  head.textContent=`Support inbox · ${openCount()} need a reply`;
  const rows=tickets.filter(x=>(filter==="all"||(filter==="needs"?(x.status==="open"||x.status==="in_progress"):x.status===filter))&&(!q||[x.name,x.email,x.phone,x.topic,x.subject,x.message].join(" ").toLowerCase().includes(q)));
  list.replaceChildren(...rows.map(x=>{const st=SUP_STATUS[x.status]||[x.status,""],n=(x.replies||[]).filter(r=>r.status!=="failed").length;
   return el("button",{type:"button",className:"sup-row "+st[1],onclick:()=>openTicket(x.id)},
    el("i",{className:"sup-av",textContent:(x.name||"?").trim()[0]?.toUpperCase()||"?"}),
    el("div",{className:"sup-main"},
     el("div",{className:"sup-top"},text(x.name||"—","b"),x.topic?text(x.topic,"span","chip"):null,text(ago(x.created_at),"time")),
     text(x.message,"p","sup-snip"),
     el("div",{className:"sup-meta"},text(st[0],"span","sup-st"),text([x.email,x.phone].filter(Boolean).join(" · "),"span"),n?text(`${n} repl${n>1?"ies":"y"}`,"span"):null)))}));
  if(!rows.length)list.append(el("div",{className:"table-empty"},text(q?"Nothing matches":filter==="needs"?"Inbox is clear":"No messages here","b"),text(q?"Try another search.":"New messages from the Home and Contact pages appear here.","span")));
 }
 async function reload(id){tickets=await api.rpc("admin_support_data",{t:api.token});drawTabs();drawList();if(id)openTicket(id)}
 function openTicket(id){
  const x=tickets.find(t=>t.id===id);if(!x)return;
  document.getElementById("sup-dlg")?.remove();
  const d=el("dialog",{id:"sup-dlg",className:"sup-dlg"}),first=(x.name||"").trim().split(/\s+/)[0]||"there";
  const copyBtn=v=>button("Copy",async()=>{try{await navigator.clipboard.writeText(v)}catch{}},"btn secondary sm");
  const thread=el("div",{className:"sup-thread"},
   el("article",{className:"sup-msg in"},el("header",{},text(x.name,"b"),text(new Date(x.created_at).toLocaleString(),"time")),text(x.message,"p")),
   ...(x.replies||[]).map(r=>el("article",{className:"sup-msg out"+(r.status==="failed"?" failed":"")},
     el("header",{},text(`${SUP_CH[r.channel]||r.channel} → ${r.to_address||"—"}`,"b"),text(new Date(r.created_at).toLocaleString(),"time")),
     r.subject?text(r.subject,"strong","sup-subj"):null,text(r.body,"p"),
     text(r.status==="failed"?`Not sent: ${r.error}`:r.status==="opened"?"Opened in the admin's own app (sending is confirmed there)":"Sent","small","sup-rs"))));
  let ch=x.email?"email":"sms";
  const subj=el("input",{className:"search",value:`Re: ${x.topic||"Your"} question — NTC 1.0`,maxLength:200});
  const body=el("textarea",{className:"sup-body",rows:7,maxLength:5000,value:`Hi ${first},\n\n\n\n— NTC 1.0 organising team`});
  const cnt=text("","small","muted"),note=el("p",{className:"save-note",role:"status"});
  const smsInfo=()=>{const v=body.value,uni=/[^\x00-\x7F]/.test(v),per=uni?70:160,parts=Math.max(1,Math.ceil(v.length/(v.length>per?(uni?67:153):per)));cnt.textContent=ch==="sms"?`${v.length} characters · ${parts} SMS${uni?" (Bangla/emoji: 70 per SMS)":""}`:`${v.length} / 5000`};
  body.oninput=smsInfo;
  const chTabs=el("div",{className:"sup-ch"});
  const prevBtn=el("button",{type:"button",className:"btn secondary",textContent:"Preview email"}),sendBtn=el("button",{type:"button",className:"btn"}),appBtn=el("button",{type:"button",className:"btn secondary"}),waBtn=el("button",{type:"button",className:"btn secondary",textContent:"WhatsApp"});
  const subjWrap=el("label",{className:"field"},text("Subject","span"),subj);
  function drawCh(){
   chTabs.replaceChildren(...[["email","Email",x.email],["sms","SMS",x.phone]].map(([k,l,to])=>el("button",{type:"button",className:"sup-tab"+(ch===k?" on":""),disabled:!to,title:to?"":"No "+l.toLowerCase()+" given",onclick:()=>{ch=k;drawCh()}},text(l,"span"),text(to||"none","small"))));
   subjWrap.hidden=ch!=="email";
   if(ch==="sms"&&/\n\n\n\n— NTC 1.0 organising team$/.test(body.value))body.value=body.value.replace(/\n\n\n\n— NTC 1.0 organising team$/,"\n\n— NTC 1.0");
   sendBtn.textContent=ch==="email"?(svc.email?"Send email":"Send email (Brevo not connected)"):(svc.sms?"Send SMS":"Send SMS (SMSQ not connected)");
   appBtn.textContent=ch==="email"?"Open in my email app":"Open in my SMS app";waBtn.hidden=ch!=="sms";prevBtn.hidden=ch!=="email";smsInfo();
  }
  const logApp=async channel=>{await api.rpc("admin_support_reply_log",{t:api.token,p_id:x.id,p_channel:channel,p_subject:ch==="email"?subj.value:"",p_body:body.value,p_status:"opened",p_error:""})};
  const openApp=async(channel=ch==="email"?"email_app":"sms_app")=>{
   if(!body.value.trim()){note.textContent="Write a reply first.";return}
   const url=channel==="email_app"?`mailto:${encodeURIComponent(x.email)}?subject=${encodeURIComponent(subj.value)}&body=${encodeURIComponent(body.value)}`:channel==="whatsapp"?`https://wa.me/${bdIntl(x.phone)}?text=${encodeURIComponent(body.value)}`:`sms:${x.phone}?&body=${encodeURIComponent(body.value)}`;
   window.open(url,channel==="whatsapp"?"_blank":"_self");
   try{await logApp(channel);d.close();await reload(x.id)}catch(e){note.textContent=e.message}};
  prevBtn.onclick=async()=>{
   if(!body.value.trim()){note.textContent="Write a reply first.";return}
   prevBtn.disabled=true;note.textContent="Building the preview…";
   try{const r=await supportFn({action:"preview",token:api.token,ticket_id:x.id,subject:subj.value,message:body.value});note.textContent="";emailPreview(r.html,subj.value,r.topic)}
   catch(e){note.textContent=e.message}finally{prevBtn.disabled=false}};
  appBtn.onclick=()=>openApp();waBtn.onclick=()=>openApp("whatsapp");
  sendBtn.onclick=async()=>{
   if(!body.value.trim()){note.textContent="Write a reply first.";return}
   sendBtn.disabled=true;note.textContent="Sending…";
   try{const r=await supportFn({token:api.token,ticket_id:x.id,channel:ch,subject:subj.value,message:body.value});
    if(r.configured===false){note.textContent="";const svcName=ch==="email"?"Brevo (email)":"SMSQ (SMS)";const ok=window.openGlassDialog?await openGlassDialog({title:`${svcName} is not connected yet`,message:`Open your own ${ch==="email"?"email":"SMS"} app with this reply instead? It will be saved here as a reply.`,confirmLabel:"Open my app"}):confirm("Service not connected. Open your own app instead?");if(ok)await openApp();return}
    if(!r.ok){note.textContent="Not sent: "+(r.error||"unknown error")+" (saved as failed).";await reload(x.id);return}
    d.close();await reload(x.id);say(c,ch==="email"?"Email sent":"SMS sent")}
   catch(e){note.textContent=e.message}finally{sendBtn.disabled=false}};
  const status=el("select",{className:"search"},...Object.entries(SUP_STATUS).map(([v,[l]])=>new Option(l,v,false,x.status===v)));
  const orgNote=el("textarea",{rows:2,value:x.admin_note||"",placeholder:"Only admins see this"});
  const saveBtn=button("Save status and note",async()=>{saveBtn.disabled=true;try{await api.rpc("admin_support_update",{t:api.token,p_id:x.id,p_status:status.value,p_note:orgNote.value});d.close();await reload()}catch(e){note.textContent=e.message}finally{saveBtn.disabled=false}},"btn secondary");
  d.append(
   el("header",{className:"sup-dhead"},el("div",{},text(x.topic||"Message","small","eyebrow"),text(x.name||"—","h3"),text(`Received ${new Date(x.created_at).toLocaleString()}`,"span","muted")),el("button",{type:"button",className:"dialog-close",textContent:"×",ariaLabel:"Close",onclick:()=>d.close()})),
   el("div",{className:"sup-contact"},
    x.email?el("div",{},text("Email","small"),el("a",{href:"mailto:"+x.email,textContent:x.email}),copyBtn(x.email)):null,
    x.phone?el("div",{},text("Phone","small"),el("a",{href:"tel:"+x.phone,textContent:x.phone}),copyBtn(x.phone)):null,
    x.user_id?el("div",{},text("Account","small"),text("Has an NTC account: replies also show in their profile Alerts","span")):null),
   thread,
   el("section",{className:"sup-compose"},el("h4",{textContent:"Reply"}),chTabs,subjWrap,el("label",{className:"field"},text("Message","span"),body),cnt,el("div",{className:"card-actions"},prevBtn,sendBtn,appBtn,waBtn),note),
   el("details",{className:"sup-admin"},el("summary",{textContent:"Status and organizer note"}),el("div",{className:"form-grid"},el("label",{className:"field"},text("Status","span"),status),el("label",{className:"field"},text("Organizer note","span"),orgNote)),el("div",{className:"card-actions"},saveBtn)));
  d.addEventListener("close",()=>d.remove());
  document.body.append(d);drawCh();d.showModal();thread.lastElementChild?.scrollIntoView({block:"nearest"});
 }
 search.oninput=()=>{q=search.value.trim().toLowerCase();drawList()};
 c.append(el("div",{className:"section-heading"},el("div",{},head,el("p",{textContent:"Messages from the Home and Contact pages. Open one to read it and reply by email or SMS."}))),svcLine,el("div",{className:"sup-bar"},tabs,search),list);
 drawTabs();drawList();
}
async function trash(c,api){const sk=window.AdminUI?.tableSkeleton?.(["ID","Name","Email","Deleted","Restore"],5);if(sk)c.append(sk);const data=await api.rpc("admin_trash",{t:api.token}),rows=[...(data.accounts||[]),...(data.walkins||[])];sk?.remove();c.append(el("div",{className:"section-heading"},el("h2",{textContent:`Trash · ${rows.length}`}),el("p",{textContent:"Deleted participant records. Restore one to bring it back exactly as it was."})),table(["ID","Name","Email","Deleted","Restore"],rows.map(r=>[r.exam_code,r.full_name,r.email||"—",new Date(r.deleted_at).toLocaleString(),button("Restore",async()=>{await api.rpc("admin_soft_delete",{t:api.token,p_kind:r.kind,p_id:r.id,p_delete:false});await api.reload()})])))}
async function walkinRoster(c,api){const search=el('input',{className:'search',placeholder:'Search walk-in by ID/name/email'}),host=el('div');function draw(){const rows=api.walkins.filter(w=>[w.exam_code,w.full_name,w.email].join(' ').toLowerCase().includes(search.value.toLowerCase()));host.replaceChildren(table(['ID','Name','Email','Phone','Segment','Score','Actions'],rows.flatMap(w=>(w.regs||[{}]).map(r=>{let action='Read only';if(api.role==='super_admin')action=el("div",{className:"toolbar"},button("Ban",async()=>{const why=await openGlassDialog({title:"Ban walk-in",message:w.full_name,requireInput:true,confirmLabel:"Ban",danger:true});if(!why)return;await api.rpc("admin_set_ban",{t:api.token,p_kind:"walkin",p_id:w.id,p_banned:true,p_reason:why});await api.reload()},"btn secondary sm"),button("Move to trash",()=>trashWithUndo(api,"walkin",w.id,w.full_name),"btn danger sm"));return[w.exam_code,w.full_name,w.email||'—',w.phone||'—',r.event||'—',String(r.score??'—'),action]}))))}search.oninput=draw;c.append(el('div',{className:'section-heading'},el('h2',{textContent:'Walk-in roster'}),el('p',{textContent:'People who registered at the venue on the day, with their passes and payment status.'})),search,host);draw()}async function controls(c,api){const q=el("input",{className:"search",placeholder:"Search ID, name, email, phone"}),host=el("div");function draw(){const people=api.people.filter(p=>[p.exam_code,p.full_name,p.email,p.phone].join(" ").toLowerCase().includes(q.value.toLowerCase()));host.replaceChildren(...people.map(p=>{const card=el("article",{className:"profile-edit person-card"+(p.banned_at?" is-banned":"")},el("div",{className:"person-head"},el("span",{className:"id-chip",textContent:p.exam_code||"No ID"}),el("div",{},el("h3",{textContent:p.full_name}),el("p",{textContent:[p.email||"Walk-in",p.phone,p.school].filter(Boolean).join(" · ")})),p.banned_at?el("span",{className:"pill bad",textContent:"Banned"}):null));const ban=button(p.banned_at?"Remove ban":"Ban / suspend",async()=>{const reason=p.banned_at?"":await openGlassDialog({title:"Ban account",message:p.full_name,requireInput:true,confirmLabel:"Ban",danger:true});if(!p.banned_at&&!reason)return;await api.rpc("admin_set_ban",{t:api.token,p_kind:p.id_kind||"account",p_id:p.id,p_banned:!p.banned_at,p_reason:reason});await api.reload()},"btn secondary sm"),del=button("Move to trash",()=>trashWithUndo(api,p.id_kind||"account",p.id,p.full_name),"btn danger sm");card.append(el("div",{className:"application-actions"},ban,del));if(p.banned_at)card.append(el("p",{className:"notice",textContent:"Banned: "+p.ban_reason}));(p.regs||[]).forEach(r=>{const leader=field("New leader six-digit ID",p.exam_code),team=field("Team name",r.team_name||""),members=area("Team member emails (one per line)",(r.team||[]).join("\n")),save=button("Save team roster",async()=>{const person=api.people.find(x=>x.exam_code===leader.querySelector("input").value);if(!person){say(card,"Leader ID was not found");return}try{await api.rpc("admin_update_team",{t:api.token,p_registration:r.id,p_leader:person.id,p_team:team.querySelector("input").value,p_emails:members.querySelector("textarea").value.split(/\r?\n|,/).map(x=>x.trim()).filter(Boolean)});await api.reload()}catch(x){say(card,x.message)}},"btn sm");card.append(el("details",{},el("summary",{textContent:`Edit team roster · ${r.event}`}),leader,team,members,save))});return card}));if(!people.length)host.textContent="No matching participant records.";count.textContent=`${people.length} of ${api.people.length}`}const count=el("span",{className:"search-count"});q.oninput=draw;host.className="person-list";c.append(el("div",{className:"section-heading"},el("h2",{textContent:"Participant controls and teams"}),el("p",{textContent:"Suspend accounts with a reason, soft-delete records, restore them from Trash, or change registration leaders and rosters."})),el("div",{className:"search-row wide"},q,count),host);draw()}
async function typingRankings(c,api){
 const sk=window.AdminUI?.tableSkeleton?.(["Rank","Participant","Score","Net WPM","Accuracy","Mistakes","Signals","Report","Action"],5);
 if(sk)c.append(sk);
 let data;
 try{data=await api.rpc("admin_typing_rankings",{t:api.token})}
 catch(x){
  sk?.remove();
  const msg=(x?.code==="PGRST202"||/schema cache/i.test(x?.message||""))
   ?"Typing exam tables are not installed yet — run supabase/typing-exam-upgrade.sql in the Supabase SQL Editor, then reopen this tab."
   :x.message||"Could not load typing results.";
  c.append(el("p",{className:"notice",textContent:msg}));return;
 }
 sk?.remove();
 const st=data?.stats||{},allRows=Array.isArray(data?.rows)?data.rows:[];
 const search=el("input",{className:"search",placeholder:"Filter by name, Participant ID, school…"}),host=el("div");
 const cfg=data?.settings||{open:false,min_accuracy:85,error_penalty:1};
 const medal=r=>r.rank?(r.rank<=3?["🥇","🥈","🥉"][r.rank-1]+" ":"")+r.rank:r.status==="submitted"?text(`Below ${cfg.min_accuracy}%`,"span","chip warn"):"—";
 const signals=r=>{const bad=(r.tab_switches||0)+(r.paste_attempts||0)+(r.resumes||0)>0;return el("div",{className:"typing-signals"+(bad?" flagged":"")},
  text(`Left page ${r.tab_switches??0}`,"span",r.tab_switches?"chip warn":"chip"),
  text(`Pastes ${r.paste_attempts??0}`,"span",r.paste_attempts?"chip warn":"chip"),
  text(`Reloads ${r.resumes??0}`,"span",r.resumes?"chip warn":"chip"),
  text(`Backspaces ${r.backspaces??0}`,"span","chip"))};
 /* v2.14: open switch + judging settings */
 const openSw=el("input",{type:"checkbox",checked:!!cfg.open}),minAcc=el("input",{type:"number",min:0,max:100,step:1,value:cfg.min_accuracy}),pen=el("input",{type:"number",min:0,max:10,step:0.5,value:cfg.error_penalty});
 const stNote=el("p",{className:"save-note"}),saveSet=el("button",{type:"submit",className:"btn",textContent:"Save exam settings"});
 const stateChip=text(cfg.open?"Open to registered participants":"Closed · admin test only","span",cfg.open?"chip ok":"chip warn");
 const setForm=el("form",{className:"panel-card typing-settings"},
  el("header",{className:"panel-card-head"},el("h3",{textContent:"Exam switch and judging"},stateChip),el("p",{textContent:"Keep the exam closed until the competition starts. While closed, only admins can take it (admin test). When open, only people registered for Speed Typing can take it."})),
  el("div",{className:"form-grid"},
   el("label",{className:"check-field"},openSw," Exam open to participants"),
   el("label",{className:"field"},el("span",{textContent:"Minimum accuracy to be ranked (%)"}),minAcc),
   el("label",{className:"field"},el("span",{textContent:"Penalty per mistake"}),pen)),
  el("p",{className:"muted",textContent:"Score = (characters typed ÷ 5 − penalty × mistakes) ÷ minutes. Penalty 1 is the standard net WPM. Mistakes are counted word by word (a slip only affects that word); finishing the passage early uses the real time taken. Changing the penalty or minimum re-ranks everyone instantly."}),
  el("div",{className:"card-actions"},saveSet),stNote);
 setForm.onsubmit=async e=>{e.preventDefault();
  if(openSw.checked&&!cfg.open){const ok=window.openGlassDialog?await openGlassDialog({title:"Open the typing exam?",message:"Everyone registered for Speed Typing can start the timed exam right away. Only do this when the competition starts.",confirmLabel:"Open the exam"}):confirm("Open the typing exam to participants?");if(!ok)return}
  saveSet.disabled=true;
  try{await api.rpc("admin_typing_settings",{t:api.token,p:{open:openSw.checked,min_accuracy:+minAcc.value,error_penalty:+pen.value}});c.replaceChildren();await typingRankings(c,api)}
  catch(x){stNote.textContent=x.message;saveSet.disabled=false}};
 function draw(){
  const q=search.value.trim().toLowerCase();
  const rows=allRows.filter(r=>!q||[r.full_name,r.exam_code,r.school].join(" ").toLowerCase().includes(q));
  host.replaceChildren(table(
   ["Rank","Participant","Score","Net WPM","Accuracy","Mistakes","Signals","Report","Action"],
   rows.map(r=>{
    const report=el("details",{},
     el("summary",{textContent:"View report"}),
     el("p",{className:"typing-report",textContent:r.typed_text?`Typed: ${r.typed_text}`:"— (not submitted yet)"}),
     el("p",{className:"muted",textContent:`Correct ${r.correct_chars??"—"} / Typed ${r.typed_chars??"—"} chars · Raw ${r.raw_wpm??"—"} WPM · Started ${r.started_at?new Date(r.started_at).toLocaleString():"—"} · Submitted ${r.submitted_at?new Date(r.submitted_at).toLocaleString():"—"}`}));
    const act=api.role==="super_admin"
     ?button("Reset attempt",async()=>{
        const ok=window.openGlassDialog?await openGlassDialog({title:"Reset typing attempt",message:`Clear ${r.full_name}'s typing attempt so they can retake the exam?`,confirmLabel:"Reset attempt",danger:true}):confirm("Reset this attempt?");
        if(!ok)return;
        try{await api.rpc("admin_typing_reset",{t:api.token,p_user:r.user_id});c.replaceChildren();await typingRankings(c,api)}
        catch(x){say(c,x.message)}
       },"btn secondary sm")
     :text("—","span","muted");
    return [
     medal(r),
     `${r.full_name} · ${r.exam_code||"—"}${r.school?` · ${r.school}`:""}${r.class?` · Class ${r.class}`:""}${r.registration_status?` · Reg: ${r.registration_status}`:""}${r.is_admin_test?" · Admin test":""}${r.status==="submitted"?"":" · In progress"}`,
     r.score??"—",
     r.net_wpm??"—",
     r.accuracy!=null?r.accuracy+"%":"—",
     r.errors??"—",
     signals(r),
     report,act
    ];
   })));
  if(!rows.length)host.append(text("No typing attempts match.","p","notice"));
 }
 search.oninput=draw;
 c.append(
  el("div",{className:"section-heading"},
   el("div",{},
    el("h2",{textContent:"Fast Typing Rankings"}),
    el("p",{textContent:`Live exam reports, ranked by score (after the mistake penalty), then accuracy. Results below ${cfg.min_accuracy}% accuracy are listed but not ranked.`}))),
  api.role==="super_admin"?setForm:text("Only Super Admins can change the typing exam switch, minimum accuracy, or mistake penalty.","p","notice"),
  el("div",{className:"stat-grid"},
   el("article",{className:"stat-card"},text("Attempts","span"),text(String(st.total_attempts??0),"b"),text("Started exams","small")),
   el("article",{className:"stat-card"},text("Submitted","span"),text(String(st.submitted??0),"b"),text(`${st.in_progress??0} in progress`,"small")),
   el("article",{className:"stat-card"},text("Top WPM","span"),text(String(st.top_wpm??"—"),"b"),text("Best net WPM","small")),
   el("article",{className:"stat-card"},text("Average","span"),text(`${st.avg_wpm??"—"} WPM`,"b"),text(`${st.avg_accuracy??"—"}% avg accuracy`,"small")),
   el("article",{className:"stat-card"},text("Flagged","span"),text(String(st.flagged??0),"b"),text("Left page, pasted or reloaded","small"))),
  search,host);
 draw();
}
async function security(c,api){const note=el("p",{className:"notice",textContent:"This action invalidates every active organizer session, including your current session."}),revoke=button("Hold to revoke all active admin sessions",async()=>{try{await api.rpc("admin_revoke_sessions",{t:api.token});sessionStorage.removeItem("adm");location.reload()}catch(x){say(c,x.message)}} ,"btn danger");revoke.dataset.holdConfirm="true";c.append(el("div",{className:"section-heading"},el("h2",{textContent:"Security settings"}),el("p",{textContent:"Invalidate all organizer sessions if an account or device may be compromised."})),el("section",{className:"panel-card danger-card"},el("header",{className:"panel-card-head"},el("h3",{textContent:"Sign out every admin"}),el("p",{textContent:"Use this if an admin password, phone or laptop may be in the wrong hands."})),el("ul",{className:"card-list"},el("li",{textContent:"Every admin is signed out on every device, including you."}),el("li",{textContent:"Everyone signs in again with their own account. No data is changed or deleted."}),el("li",{textContent:"Press and hold the button to confirm."})),note,actions(revoke)))}
const routes={cms,"gate-pass":gatePass,checkin,bulk,duplicates,judging,certificates,notifications,support,trash,walkins:walkinRoster,controls,security,"typing-rankings":typingRankings};
window.AdminExtras={render:async(tab,c,api)=>{try{const f=routes[tab];if(!f)throw Error("Unknown admin feature");await f(c,api)}catch(x){say(c,x.message)}}};
})();
