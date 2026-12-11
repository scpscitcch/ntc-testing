(()=>{
const el=(tag,props={},...children)=>{const n=Object.assign(document.createElement(tag),props);n.append(...children.filter(x=>x!==null&&x!==undefined&&x!==false));return n};
const text=(value,tag="span",cls="")=>el(tag,{textContent:value??"",className:cls});
const button=(label,run,cls="btn secondary sm")=>el("button",{type:"button",className:cls,textContent:label,onclick:run});
const field=(label,value="",type="text")=>el("label",{className:"field"},text(label,"span"),el("input",{value:value??"",type}));
const area=(label,value="")=>el("label",{className:"field"},text(label,"span"),el("textarea",{value:value??"",rows:3}));
const check=(label,value=false)=>el("label",{className:"check-field"},el("input",{type:"checkbox",checked:!!value}),text(label));
const table=(headers,rows)=>{const wrap=el("div",{className:"table-wrap"}),t=el("table",{className:"admin-table"}),h=el("tr");headers.forEach(x=>h.append(text(x,"th")));const body=el("tbody");rows.forEach(row=>{const tr=el("tr");row.forEach(x=>tr.append(el("td",{},typeof x==="string"?text(x):x)));body.append(tr)});t.append(el("thead",{},h),body);wrap.append(t);return wrap};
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
  statusFilter=el("select",{className:"search"},new Option("All passes","all"),new Option("Active (Unused)","active"),new Option("Used (Scanned)","used")),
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
  const titleText=ok?"✓ ENTRY CONFIRMED — PASS LOCKED (1/1)":res?.code==="ALREADY_USED"?"✕ ENTRY DENIED — PASS ALREADY USED":res?.code==="REJECTED"?"✕ ENTRY DENIED — REGISTRATION REJECTED":res?.code==="BLOCKED"?"✕ ENTRY DENIED — ACCOUNT SUSPENDED":"✕ INVALID GATE PASS";
  banner.append(el("div",{className:"gp-scan-title"},text(titleText,"strong"),res?.gate_pass_code?el("span",{className:"id-chip",textContent:res.gate_pass_code}):null));
  banner.append(el("p",{className:"gp-scan-msg",textContent:res?.message||"Could not process gate pass."}));
  if(res?.participant)banner.append(renderParticipantHead(res.participant));
  if(res?.event_name){
   banner.append(el("p",{className:"gp-scan-meta",textContent:[`Competition: ${res.event_name}`,res.team_name?`Team: ${res.team_name}`:"Solo",res.room_number?`Room: ${res.room_number}`:"",res.status?`Registration: ${res.status}`:""].filter(Boolean).join(" · ")}));
  }
  if(res?.status==="pending"&&ok){
   banner.append(el("p",{className:"gp-warn-note",textContent:"Note: This registration is marked Pending Review in Finance/Registrations."}));
  }
  if(res?.gate_pass_used_at){
   banner.append(el("p",{className:"gp-scan-audit",textContent:`Scanned at ${new Date(res.gate_pass_used_at).toLocaleString()}${res.gate_pass_used_by?` · Confirmed by ${res.gate_pass_used_by}`:""}`}));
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
   showConfirmResult({
    ok:false,
    code:res.already_used?"ALREADY_USED":res.status==="rejected"?"REJECTED":res.participant?.blocked?"BLOCKED":"INVALID",
    message:res.already_used?"Gate pass already used! This QR pass cannot be used anymore.":res.status==="rejected"?"This registration was rejected and cannot be used for entry.":res.participant?.blocked?"Participant account is suspended or deleted.":"Pass cannot be confirmed.",
    gate_pass_code:res.gate_pass_code,
    gate_pass_used_at:res.gate_pass_used_at,
    gate_pass_used_by:res.gate_pass_used_by,
    status:res.status,
    event_name:res.event_name,
    team_name:res.team_name,
    room_number:res.room_number,
    participant:res.participant
   });
   return;
  }
  playScanTone(true);
  const banner=el("article",{className:"gp-scan-banner is-ready"});
  banner.append(
   el("div",{className:"gp-scan-title"},text("VALID GATE PASS — READY FOR ENTRY","strong"),el("span",{className:"id-chip",textContent:res.gate_pass_code})),
   renderParticipantHead(res.participant),
   el("p",{className:"gp-scan-meta",textContent:[`Competition: ${res.event_name}`,res.team_name?`Team: ${res.team_name}`:"Solo",res.room_number?`Room: ${res.room_number}`:"",`Registration: ${res.status}`].filter(Boolean).join(" · ")})
  );
  if(res.status==="pending"){
   banner.append(el("p",{className:"gp-warn-note",textContent:"Note: Registration status is still Pending Review."}));
  }
  const confirmBtn=button("Confirm Entry (1-Time Use)",async()=>{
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
   if(sf==="active"&&r.gate_pass_used_at)return false;
   if(sf==="used"&&!r.gate_pass_used_at)return false;
   if(q){
    const hay=[r.gate_pass_code,r.exam_code,r.full_name,r.event_name,r.team_name,r.school].join(" ").toLowerCase();
    if(!hay.includes(q))return false;
   }
   return true;
  });
  historyHost.replaceChildren(table(
   ["Pass Code","Participant","Competition","Reg Status","Gate Pass","Scanned At","Scanned By","Action"],
   rows.map(r=>{
    const used=!!r.gate_pass_used_at||Number(r.gate_pass_scan_count||0)>=1;
    const passBadge=el("span",{className:"badge "+(used?"approved":"pending"),textContent:used?"Used (1/1)":"Active (0/1)"});
    const act=used
     ?text("Locked","span","muted")
     :button("Confirm Entry",async e=>{
       const b=e.currentTarget;b.disabled=true;
       try{const out=await (window.Loader?window.Loader.wrap(api.rpc("admin_confirm_gate_pass",{t:api.token,p_code:r.gate_pass_code}),"Confirming entry…"):api.rpc("admin_confirm_gate_pass",{t:api.token,p_code:r.gate_pass_code}));
       showConfirmResult(out);
       await loadHistory();}catch(x){statusMsg.textContent=x.message||"Could not confirm entry. Try again."}finally{if(b.isConnected)b.disabled=false}
      },"btn sm");
    return [
     el("code",{textContent:r.gate_pass_code||"—"}),
     `${r.full_name} · ${r.exam_code}`,
     r.event_name+(r.team_name?` (${r.team_name})`:""),
     r.status,
     passBadge,
     r.gate_pass_used_at?new Date(r.gate_pass_used_at).toLocaleString():"—",
     r.gate_pass_used_by||"—",
     act
    ];
   })
  ));
 };

 const loadHistory=async()=>{
  const sk=window.AdminUI?.tableSkeleton?.(["Pass Code","Participant","Competition","Reg Status","Gate Pass","Scanned At","Scanned By","Action"],4);
  if(sk&&!historyHost.childElementCount)historyHost.replaceChildren(sk);
  try{
   const data=await api.rpc("admin_gate_pass_history",{t:api.token,p_limit:200});
   const st=data?.stats||{total:0,used:0,active:0};
   statsHost.replaceChildren(
    el("article",{className:"stat-card"},text("Passes Issued","span"),text(String(st.total||0),"b"),text("Valid non-rejected registrations","small")),
    el("article",{className:"stat-card"},text("Entries Confirmed","span"),text(String(st.used||0),"b"),text("Scanned & locked (1/1)","small")),
    el("article",{className:"stat-card"},text("Remaining Active","span"),text(String(st.active||0),"b"),text("Unused entry passes","small"))
   );
   historyRows=Array.isArray(data?.rows)?data.rows:[];
   drawHistory();
  }catch(x){
   statusMsg.textContent=x.message||"Could not load gate pass records. Run supabase/gate-pass-upgrade.sql first.";
  }
 };

 codeInput.onkeydown=e=>{if(e.key==="Enter"){e.preventDefault();processCode(codeInput.value,false)}};
 filterInput.oninput=drawHistory;
 statusFilter.onchange=drawHistory;

 c.append(
  el("div",{className:"section-heading"},
   el("div",{},
    el("h2",{textContent:"Gate Pass QR Scanner"}),
    el("p",{textContent:"Scan a participant's competition gate pass QR code to confirm entry. Each pass works for 1 scan only and is locked permanently afterward."})
   )
  ),
  statsHost,
  el("div",{className:"cms-form"},
   el("div",{className:"toolbar"},codeInput,scanBtn,lookupBtn,camBtn,uploadBtn,fileInput,fileTmp),
   el("label",{className:"check-field"},autoConfirm," Auto-confirm valid passes immediately on scan (1-time use)"),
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
 c.append(el("div",{className:"section-heading"},el("div",{},el("h2",{textContent:"Check-in desk"}),el("p",{textContent:"Look up a participant by six-digit code, email or phone. Check-in roles cannot view payment or marks."})),walk),el("div",{className:"toolbar"},q,button("Find",lookup,"btn sm"),start),reader,message,counts,result);q.onkeydown=e=>{if(e.key==="Enter")lookup()};await refreshCounts();const poll=setInterval(()=>{if(!c.isConnected)clearInterval(poll);else refreshCounts()},10000)}
async function bulk(c,api){const importer=el("input",{type:"file",accept:".csv,text/csv"}),type=el("select",{className:"search"},new Option("Participants","participants"),new Option("Marks","marks")),preview=el("div"),save=button("Save validated rows",runImport,"btn sm"),status=el("p",{className:"notice"});let rows=[];
 function validate(){const isMarks=type.value==="marks";return rows.map((r,i)=>({r,i,error:isMarks?(!/^\d{6}$/.test(r.exam_code||"")||!r.event_slug||!Number.isFinite(Number(r.score))||Number(r.score)<0?"Requires six-digit ID, segment key, and nonnegative score":""):(String(r.full_name||"").length<2||r.class&&(!Number.isInteger(+r.class)||+r.class<5||+r.class>13)?"Invalid participant name or class":"")}))}
 importer.onchange=async()=>{try{rows=csvParse(await importer.files[0].text());draw()}catch(x){status.textContent=x.message}};type.onchange=draw;
 function draw(){const v=validate(),bad=v.filter(x=>x.error);status.textContent=`${rows.length} rows · ${bad.length} validation errors`;save.disabled=!rows.length||!!bad.length;preview.replaceChildren(table([...Object.keys(rows[0]||{}),"Preview"],v.slice(0,200).map(x=>[...Object.values(x.r),x.error?`ERROR: ${x.error}`:"Valid"]))) }
 async function runImport(){try{const v=validate();if(v.some(x=>x.error))throw Error("Fix every row marked ERROR before saving");const result=await api.rpc(type.value==="marks"?"admin_import_marks":"admin_import_participants",{t:api.token,p_rows:rows});status.textContent=`Saved ${result.updated||result.imported} rows`;rows=[];preview.replaceChildren()}catch(x){status.textContent=x.message}}
 const bulkStatus=el("select",{className:"search"},new Option("Choose segment",""),...api.events.map(e=>new Option(e.name,e.slug))),choice=el("select",{className:"search"},new Option("Approve selected","approved"),new Option("Reject selected","rejected")),list=el("div"),all=el("input",{type:"checkbox"});function drawRegs(){const slug=bulkStatus.value,regs=api.people.flatMap(p=>p.regs.map(r=>({p,r}))).filter(x=>x.r.event_slug===slug&&x.r.status==="pending");list.replaceChildren(table(["Select","ID","Name","Team","Status"],regs.map(({p,r})=>{const cb=el("input",{type:"checkbox",value:r.id});return [cb,p.exam_code,p.full_name,r.team_name||"Individual",r.status]})))}
 const apply=button("Apply to selected",async()=>{const ids=[...list.querySelectorAll("input[type=checkbox]:checked")].map(x=>x.value);if(!ids.length)return say(c,"Select at least one registration");try{const n=await api.rpc("admin_bulk_registration_status",{t:api.token,p_ids:ids,p_status:choice.value});say(c,`Updated ${n} registrations`);await api.reload()}catch(x){say(c,x.message)}},"btn sm");bulkStatus.onchange=drawRegs;all.onchange=()=>list.querySelectorAll("input[type=checkbox]").forEach(x=>x.checked=all.checked);
 const backup=api.role==="super_admin"?button("Download full JSON backup",async()=>{try{const d=await api.rpc("admin_backup",{t:api.token});fileJson("scpsc-carnival-backup.json",d)}catch(x){say(c,x.message)}},"btn sm"):null,canImportPeople=api.role==="super_admin",canImportMarks=["super_admin","segment_judge"].includes(api.role),canBulkReview=["super_admin","finance_admin"].includes(api.role);if(!canImportPeople&&!canImportMarks)importer.disabled=true;if(!canImportPeople)type.querySelector('option[value="participants"]').disabled=true;if(!canImportMarks)type.querySelector('option[value="marks"]').disabled=true;if(type.value==="participants"&&!canImportPeople)type.value="marks";c.append(el("div",{className:"section-heading"},el("h2",{textContent:"Bulk tools and data safety"}),backup),el("div",{className:"cms-form"},el("h3",{textContent:"CSV import preview"}),type,importer,preview,status,save),canBulkReview?el("div",{className:"cms-form"},el("h3",{textContent:"Bulk registration review"}),bulkStatus,choice,all,text("Select all pending in segment"),list,apply):null);if(canBulkReview)drawRegs()}
async function duplicates(c,api){const sk=window.AdminUI?.tableSkeleton?.(["Match field","Matched value","Records"],4);if(sk)c.append(sk);const data=await api.rpc("admin_duplicates",{t:api.token});sk?.remove();c.append(el("div",{className:"section-heading"},el("h2",{textContent:"Duplicate account finder"}),el("p",{textContent:"Groups with repeated phone numbers, emails or student IDs. Review and correct records before taking action."})),table(["Match field","Matched value","Records"],data.map(x=>[x.field,x.value,(x.records||[]).map(r=>`${r.exam_code} ${r.name} (${r.email})`).join(" · ")])));const from=field("Institution name to normalize"),to=field("Canonical institution name"),save=button("Normalize exact matches",async()=>{try{const n=await api.rpc("admin_normalize_institutions",{t:api.token,p_from:from.querySelector("input").value,p_to:to.querySelector("input").value});say(c,`Normalized ${n} participant records`)}catch(x){say(c,x.message)}},"btn sm");c.append(el("div",{className:"cms-form"},el("h3",{textContent:"Institution name normalizer"}),from,to,save))}
async function judging(c,api){const select=el("select",{className:"search"},...api.events.map(e=>new Option(e.name,e.slug,false,e.scores_locked))),state=el("p",{className:"notice"}),toggle=api.role==="super_admin"?button("Hold to toggle marks lock",async()=>{try{await api.rpc("admin_score_lock",{t:api.token,p_event:select.value,p_locked:!api.events.find(e=>e.slug===select.value).scores_locked});await api.reload()}catch(x){state.textContent=x.message}},"btn sm"):null,list=el("div");if(toggle)toggle.dataset.holdConfirm="true";function draw(){const matches=api.people.flatMap(p=>p.regs.filter(r=>r.event_slug===select.value).map(r=>({p,r})));list.replaceChildren(table(["ID","Participant","Score","Tie-break rank","Action"],matches.map(({p,r})=>{const rank=field("Rank override",r.tie_breaker_rank??"","number"),save=api.role==="super_admin"?button("Save",async()=>{try{await api.rpc("admin_tiebreak",{t:api.token,p_registration:r.id,p_rank:rank.querySelector("input").value?+rank.querySelector("input").value:null});say(c,"Tie-break order saved")}catch(x){say(c,x.message)}}):text(r.tie_breaker_rank??"Automatic");if(api.role!=="super_admin")rank.querySelector("input").disabled=true;return [p.exam_code,p.full_name,String(r.score??"—"),rank,save]})))}
 select.onchange=()=>{state.textContent=`Marks are ${api.events.find(e=>e.slug===select.value)?.scores_locked?"frozen":"open"}`;draw()};state.textContent=`Marks are ${api.events.find(e=>e.slug===select.value)?.scores_locked?"frozen":"open"}`;draw();c.append(el("div",{className:"section-heading"},el("h2",{textContent:"Judging locks and tie-break order"})),select,state,toggle,list)}
async function certificates(c,api){const sk=window.AdminUI?.tableSkeleton?.(["Code","Recipient","Type","Event","Issued","Status","Action"],5);if(sk)c.append(sk);const rows=await api.rpc("admin_certificates",{t:api.token}),id=field("Participant six-digit ID"),kind=el("select",{className:"search"},...[["account","Account"],["walkin","Walk-in"]].map(([v,l])=>new Option(l,v))),type=el("select",{className:"search"},...[["participant","Participant"],["volunteer","Volunteer"],["ca","Campus Ambassador"],["winner","Winner"]].map(([v,l])=>new Option(l,v))),event=el("select",{className:"search"},new Option("No segment",""),...api.events.map(e=>new Option(e.name,e.slug))),msg=el("p",{className:"notice"}),issue=button("Issue certificate",async()=>{const person=[...api.people,...api.walkins].find(p=>p.exam_code===id.querySelector("input").value);if(!person)return msg.textContent="Participant ID not found";try{const code=await (window.Loader?window.Loader.wrap(api.rpc("admin_issue_certificate",{t:api.token,p_recipient:person.id,p_kind:person.id_kind||kind.value,p_type:type.value,p_event:event.value}),"Issuing certificate…"):api.rpc("admin_issue_certificate",{t:api.token,p_recipient:person.id,p_kind:person.id_kind||kind.value,p_type:type.value,p_event:event.value}));c.replaceChildren();await certificates(c,api);const nextMsg=c.querySelector(".notice");if(nextMsg)nextMsg.textContent=`Issued verifiable code ${code}`;window.showToast?.(`Issued verifiable code ${code}`)}catch(x){msg.textContent=x.message}},"btn sm");sk?.remove();c.append(el("div",{className:"section-heading"},el("h2",{textContent:"Certificates"}),el("p",{textContent:"Issue certificates only to eligible checked-in participants and approved volunteers or Campus Ambassadors. Winner certificates require a scored result."})),el("div",{className:"cms-form"},id,kind,type,event,issue,msg),table(["Code","Recipient","Type","Event","Issued","Status","Action"],rows.map(r=>[r.code,r.recipient_name,r.recipient_type,r.event_slug||"—",new Date(r.issued_at).toLocaleString(),r.revoked?"Revoked":"Valid",button(r.revoked?"Restore":"Revoke",async()=>{await api.rpc("admin_revoke_certificate",{t:api.token,p_id:r.id,p_revoked:!r.revoked});c.replaceChildren();await certificates(c,api)})])))}
async function notifications(c,api){const who=field("Send to participant ID (blank applies filters)"),class_=field("Class filter"),school=field("Institution filter"),event=el("select",{className:"search"},new Option("Any registered segment",""),...api.events.map(e=>new Option(e.name,e.slug))),status=el("select",{className:"search"},...[["","Any status"],["pending","Pending"],["approved","Approved"],["rejected","Rejected"]].map(([v,l])=>new Option(l,v))),title=field("Title"),body=area("Message"),link=field("Link URL (optional)"),msg=el("p",{className:"notice"}),send=button("Send notification",async()=>{send.disabled=true;try{const code=who.querySelector("input").value.trim(),person=code?api.people.find(p=>p.exam_code===code):null,filters={};if(code&&!person)throw Error("Participant ID not found");if(class_.querySelector("input").value)filters.class=class_.querySelector("input").value;if(school.querySelector("input").value)filters.school=school.querySelector("input").value;if(event.value)filters.event_slug=event.value;if(status.value)filters.status=status.value;if(!person&&!Object.keys(filters).length&&!(await openGlassDialog({title:"Broadcast",message:"Send this notification to every active participant account?",confirmLabel:"Send to all"}))){send.disabled=false;return}const n=await (window.Loader?window.Loader.wrap(api.rpc("admin_send_notification",{t:api.token,p_user:person?.id||null,p_filters:filters,p_title:title.querySelector("input").value,p_body:body.querySelector("textarea").value,p_link:link.querySelector("input").value}),"Sending notification…"):api.rpc("admin_send_notification",{t:api.token,p_user:person?.id||null,p_filters:filters,p_title:title.querySelector("input").value,p_body:body.querySelector("textarea").value,p_link:link.querySelector("input").value}));msg.textContent=`Sent to ${n} accounts`}catch(x){msg.textContent=x.message}finally{send.disabled=false}},"btn sm");c.append(el("div",{className:"section-heading"},el("h2",{textContent:"In-app notifications"}),el("p",{textContent:"Send a message to one participant or filter by segment, registration status, class, and institution."})),who,class_,school,event,status,title,body,link,send,msg)}
async function support(c,api){const sk=window.AdminUI?.tableSkeleton?.(["Received","Name / email","Subject and message","Status","Organizer note","Save"],5);if(sk)c.append(sk);const tickets=await api.rpc("admin_support_data",{t:api.token});sk?.remove();c.append(el("div",{className:"section-heading"},el("h2",{textContent:`Support inbox · ${tickets.filter(x=>x.status!=="resolved").length} open`})),table(["Received","Name / email","Subject and message","Status","Organizer note","Save"],tickets.map(x=>{const status=el("select",{className:"search"},...[["open","Open"],["in_progress","In progress"],["resolved","Resolved"]].map(([v,l])=>new Option(l,v,false,x.status===v))),note=area("Organizer note",x.admin_note),save=button("Save",async()=>{save.disabled=true;try{await api.rpc("admin_support_update",{t:api.token,p_id:x.id,p_status:status.value,p_note:note.querySelector("textarea").value});say(c,"Ticket updated")}catch(e){say(c,e.message)}finally{save.disabled=false}});return [new Date(x.created_at).toLocaleString(),`${x.name} · ${x.email}`,`${x.subject}\n${x.message}`,status,note,save]})))}
async function trash(c,api){const sk=window.AdminUI?.tableSkeleton?.(["ID","Name","Email","Deleted","Restore"],5);if(sk)c.append(sk);const data=await api.rpc("admin_trash",{t:api.token}),rows=[...(data.accounts||[]),...(data.walkins||[])];sk?.remove();c.append(el("div",{className:"section-heading"},el("h2",{textContent:`Trash · ${rows.length}`})),table(["ID","Name","Email","Deleted","Restore"],rows.map(r=>[r.exam_code,r.full_name,r.email||"—",new Date(r.deleted_at).toLocaleString(),button("Restore",async()=>{await api.rpc("admin_soft_delete",{t:api.token,p_kind:r.kind,p_id:r.id,p_delete:false});await api.reload()})])))}
async function walkinRoster(c,api){const search=el('input',{className:'search',placeholder:'Search walk-in by ID/name/email'}),host=el('div');function draw(){const rows=api.walkins.filter(w=>[w.exam_code,w.full_name,w.email].join(' ').toLowerCase().includes(search.value.toLowerCase()));host.replaceChildren(table(['ID','Name','Email','Phone','Segment','Score','Actions'],rows.flatMap(w=>(w.regs||[{}]).map(r=>{let action='Read only';if(api.role==='super_admin')action=el("div",{className:"toolbar"},button("Ban",async()=>{const why=await openGlassDialog({title:"Ban walk-in",message:w.full_name,requireInput:true,confirmLabel:"Ban",danger:true});if(!why)return;await api.rpc("admin_set_ban",{t:api.token,p_kind:"walkin",p_id:w.id,p_banned:true,p_reason:why});await api.reload()},"btn secondary sm"),button("Move to trash",()=>trashWithUndo(api,"walkin",w.id,w.full_name),"btn danger sm"));return[w.exam_code,w.full_name,w.email||'—',w.phone||'—',r.event||'—',String(r.score??'—'),action]}))))}search.oninput=draw;c.append(el('div',{className:'section-heading'},el('h2',{textContent:'Walk-in roster'})),search,host);draw()}async function controls(c,api){const q=el("input",{className:"search",placeholder:"Search ID, name, email, phone"}),host=el("div");function draw(){const people=api.people.filter(p=>[p.exam_code,p.full_name,p.email,p.phone].join(" ").toLowerCase().includes(q.value.toLowerCase()));host.replaceChildren(...people.map(p=>{const card=el("article",{className:"profile-edit"},el("h3",{textContent:`${p.exam_code} · ${p.full_name}`}),el("p",{textContent:`${p.email||"Walk-in"} · ${p.phone||""} · ${p.school||""}`}));const ban=button(p.banned_at?"Remove ban":"Ban / suspend",async()=>{const reason=p.banned_at?"":await openGlassDialog({title:"Ban account",message:p.full_name,requireInput:true,confirmLabel:"Ban",danger:true});if(!p.banned_at&&!reason)return;await api.rpc("admin_set_ban",{t:api.token,p_kind:p.id_kind||"account",p_id:p.id,p_banned:!p.banned_at,p_reason:reason});await api.reload()},"btn secondary sm"),del=button("Move to trash",()=>trashWithUndo(api,p.id_kind||"account",p.id,p.full_name),"btn danger sm");card.append(el("div",{className:"application-actions"},ban,del));if(p.banned_at)card.append(el("p",{className:"notice",textContent:"Banned: "+p.ban_reason}));(p.regs||[]).forEach(r=>{const leader=field("New leader six-digit ID",p.exam_code),team=field("Team name",r.team_name||""),members=area("Team member emails (one per line)",(r.team||[]).join("\n")),save=button("Save team roster",async()=>{const person=api.people.find(x=>x.exam_code===leader.querySelector("input").value);if(!person){say(card,"Leader ID was not found");return}try{await api.rpc("admin_update_team",{t:api.token,p_registration:r.id,p_leader:person.id,p_team:team.querySelector("input").value,p_emails:members.querySelector("textarea").value.split(/\r?\n|,/).map(x=>x.trim()).filter(Boolean)});await api.reload()}catch(x){say(card,x.message)}},"btn sm");card.append(el("details",{},el("summary",{textContent:`Edit team roster · ${r.event}`}),leader,team,members,save))});return card}));if(!people.length)host.textContent="No matching participant records."}q.oninput=draw;c.append(el("div",{className:"section-heading"},el("h2",{textContent:"Participant controls and teams"}),el("p",{textContent:"Suspend accounts with a reason, soft-delete records, restore them from Trash, or change registration leaders and rosters."})),q,host);draw()}
async function typingRankings(c,api){
 const sk=window.AdminUI?.tableSkeleton?.(["Rank","Participant","Attempt","Net WPM","Raw WPM","Accuracy","Submitted","Report","Action"],5);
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
 const medal=r=>r.rank?(r.rank<=3?["🥇","🥈","🥉"][r.rank-1]+" ":"")+r.rank:"—";
 function draw(){
  const q=search.value.trim().toLowerCase();
  const rows=allRows.filter(r=>!q||[r.full_name,r.exam_code,r.school].join(" ").toLowerCase().includes(q));
  host.replaceChildren(table(
   ["Rank","Participant","Attempt","Net WPM","Raw WPM","Accuracy","Submitted","Report","Action"],
   rows.map(r=>{
    const report=el("details",{},
     el("summary",{textContent:"View report"}),
     el("p",{className:"typing-report",textContent:r.typed_text?`Typed: ${r.typed_text}`:"— (not submitted yet)"}),
     el("p",{className:"muted",textContent:`Correct ${r.correct_chars??"—"} / Typed ${r.typed_chars??"—"} chars · Started ${r.started_at?new Date(r.started_at).toLocaleString():"—"}`}));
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
     `${r.full_name} · ${r.exam_code||"—"}${r.school?` · ${r.school}`:""}${r.registration_status?` · Reg: ${r.registration_status}`:""}`,
     r.status==="submitted"?"Submitted":r.status,
     r.net_wpm??"—",r.raw_wpm??"—",
     r.accuracy!=null?r.accuracy+"%":"—",
     r.submitted_at?new Date(r.submitted_at).toLocaleString():"—",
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
    el("p",{textContent:"Live exam reports from Speed Typing participants, ranked top to bottom by net WPM, then accuracy, then raw WPM."}))),
  el("div",{className:"stat-grid"},
   el("article",{className:"stat-card"},text("Attempts","span"),text(String(st.total_attempts??0),"b"),text("Started exams","small")),
   el("article",{className:"stat-card"},text("Submitted","span"),text(String(st.submitted??0),"b"),text(`${st.in_progress??0} in progress`,"small")),
   el("article",{className:"stat-card"},text("Top WPM","span"),text(String(st.top_wpm??"—"),"b"),text("Best net WPM","small")),
   el("article",{className:"stat-card"},text("Average","span"),text(`${st.avg_wpm??"—"} WPM`,"b"),text(`${st.avg_accuracy??"—"}% avg accuracy`,"small"))),
  search,host);
 draw();
}
async function security(c,api){const note=el("p",{className:"notice",textContent:"This action invalidates every active organizer session, including your current session."}),revoke=button("Hold to revoke all active admin sessions",async()=>{try{await api.rpc("admin_revoke_sessions",{t:api.token});sessionStorage.removeItem("adm");location.reload()}catch(x){say(c,x.message)}} ,"btn danger");revoke.dataset.holdConfirm="true";c.append(el("div",{className:"section-heading"},el("h2",{textContent:"Security settings"}),el("p",{textContent:"Invalidate all organizer sessions if an account or device may be compromised."})),note,revoke)}
const routes={cms,"gate-pass":gatePass,checkin,bulk,duplicates,judging,certificates,notifications,support,trash,walkins:walkinRoster,controls,security,"typing-rankings":typingRankings};
window.AdminExtras={render:async(tab,c,api)=>{try{const f=routes[tab];if(!f)throw Error("Unknown admin feature");await f(c,api)}catch(x){say(c,x.message)}}};
})();
