/* NTC 1.0 admin, Phase 5: safety checks and friendly empty pages.
   - Adds "Are you sure?" before risky actions. It never changes what a button does: it only asks first,
     then lets the original click through. Cancel = nothing happens.
   - Makes "Hold to ..." buttons really need a press-and-hold (that code lived only on the public site before,
     so in the admin they fired on one click). Keyboard users get a confirm window instead.
   - Replaces the bare "No records to show" under empty tables with a short explanation and, where useful, the main action. */
(()=>{
"use strict";
const $=(s,r=document)=>r.querySelector(s),$$=(s,r=document)=>[...r.querySelectorAll(s)];
const txt=n=>(n?.textContent||"").replace(/\s+/g," ").trim();
const ask=o=>window.openGlassDialog?window.openGlassDialog({confirmLabel:"Yes, continue",danger:true,...o}):Promise.resolve(confirm(`${o.title}\n\n${o.message||""}`));
const toast=(m,t)=>(window.showToast||window.adminToast||(()=>{}))(m,t?{type:t}:undefined);
const inAdmin=n=>!!n.closest(".admin-content,.admin-dialog");

/* Remember a field's value the first time someone touches it, so we can tell what was changed */
const remember=e=>{const f=e.target;if(!(f instanceof HTMLElement)||!f.matches("select,input[type=checkbox]"))return;if(f.dataset.orig==null)f.dataset.orig=f.type==="checkbox"?String(f.checked):f.value};
document.addEventListener("focusin",remember,true);document.addEventListener("pointerdown",remember,true);
const changedTo=(f,v)=>f&&f.dataset.orig!=null&&(f.type==="checkbox"?String(f.checked):f.value)===v&&f.dataset.orig!==v;

/* Who / what a row or card is about, for the question text */
function nameFor(b){const card=b.closest(".person-card,.participant-card,article,.registration-card");const h=card&&$("h3,.participant-title b,summary b",card);if(h)return txt(h);const tr=b.closest("tr");if(tr){const cells=[...tr.cells].map(txt).filter(Boolean);return cells.find(x=>/[A-Za-z]{3}/.test(x)&&!/^(GP-|CERT|VOL-)/i.test(x))||cells[0]||""}return""}
const label=s=>({rejected:"Rejected",revoked:"Revoked"}[s]||s);

/* Each rule: does it apply to this click, and if so what do we ask? Return null to let the click through untouched. */
const RULES=[
 b=>txt(b)==="Reject"&&b.closest(".inline-actions")?{title:"Reject this Cyber Pass order?",message:`${nameFor(b)} will not get Cyber Pass access. You can approve it again later.`,confirmLabel:"Reject order"}:null,
 b=>txt(b)==="Move to trash"?{title:"Move to Trash?",message:`${nameFor(b)||"This record"} will be hidden everywhere. You can bring it back from System → Trash.`,confirmLabel:"Move to Trash"}:null,
 b=>txt(b)==="Revoke"&&b.closest("tr")?{title:"Revoke this certificate?",message:`${nameFor(b)}'s certificate will show as not valid when anyone checks it. You can restore it later.`,confirmLabel:"Revoke"}:null,
 b=>{if(txt(b)!=="Log refund")return null;const box=b.closest(".application-actions"),amt=box&&$("input[type=number]",box)?.value,why=box&&$("input:not([type=number])",box)?.value.trim();if(!amt||!why)return null;return{title:`Log a refund of ৳${amt}?`,message:`For ${nameFor(b)}. Reason: "${why}". This is saved permanently in the finance audit trail.`,confirmLabel:"Log refund",danger:false}},
 b=>{if(txt(b)!=="Apply to selected")return null;const card=b.closest(".panel-card")||b.parentElement,n=$$("tbody input[type=checkbox]:checked",card).length;if(!n)return null;const act=$$("select",card).map(s=>s.value).find(v=>v==="approved"||v==="rejected")||"approved";return{title:`${act==="rejected"?"Reject":"Approve"} ${n} registration${n===1?"":"s"}?`,message:`All ${n} selected registration${n===1?"":"s"} will be marked ${act}. Participants see the new status on their profile.`,confirmLabel:act==="rejected"?"Reject all":"Approve all",danger:act==="rejected"}},
 b=>{if(txt(b)!=="Normalize exact matches")return null;const ins=$$("input",b.closest(".panel-card")||b.parentElement).map(i=>i.value.trim());if(!ins[0]||!ins[1])return null;return{title:"Change these school names?",message:`Every participant record with the school name "${ins[0]}" will be changed to "${ins[1]}". This cannot be undone in one click.`,confirmLabel:"Change names"}},
 b=>{if(txt(b)!=="Save validated rows")return null;const card=b.closest(".panel-card")||b.parentElement,rows=(txt($(".notice",card)).match(/^(\d+) rows/)||[])[1],kind=$("select",card)?.value==="marks"?"marks":"participant records";return rows?{title:`Import ${rows} rows of ${kind}?`,message:kind==="marks"?"Existing marks for these IDs will be replaced by the file's values.":"New participant records will be created from the file.",confirmLabel:"Import"}:null},
 b=>{if(txt(b)!=="Send notification")return null;const card=b.closest(".two-col")||b.closest(".admin-content"),who=$("input",card)?.value.trim(),aud=txt($(".audience",card));if(who||!/^Goes to everyone who matches/.test(aud))return null;return{title:"Send to this group?",message:aud.replace(/^Goes to/,"This message goes to"),confirmLabel:"Send",danger:false}},
 b=>{if(b.closest(".admin-account-form")==null||!/^(Add \/ update|Update) account$/.test(txt(b)))return null;const f=b.closest("form"),user=$("input",f)?.value.trim(),role=($("select[name=role]",f)||$("select",f))?.value,active=($("input[name=active]",f)||$("input[type=checkbox]",f))?.checked;if(!user)return null;if(active===false)return{title:`Turn off ${user}?`,message:`${user} will not be able to sign in to the admin until the account is turned on again.`,confirmLabel:"Turn off"};if(role==="super_admin")return{title:`Give ${user} Super Admin?`,message:"Super Admins can change everything, including payments, marks, other admin accounts and site settings.",confirmLabel:"Give full access"};return null},
 b=>{const f=b.closest("form");if(!f||!$("input[name=maintenance_mode]",f)||b.type!=="submit")return null;const msgs=[];if(changedTo($("input[name=maintenance_mode]",f),"true"))msgs.push("Maintenance mode turns ON: visitors will only see the maintenance page.");if(changedTo($("input[name=registrations_open]",f),"false"))msgs.push("Registration CLOSES: nobody can register for any segment.");return msgs.length?{title:"Change what the public sees?",message:msgs.join(" "),confirmLabel:"Save and apply"}:null},
 /* Status dropdowns (volunteers, CAs, segment registrations): only when changed to Rejected/Revoked */
 b=>{if(!/^(save|update)/i.test(txt(b)))return null;let n=b.parentElement,sel=null;while(n&&!n.matches(".admin-content")){sel=$$("select",n).find(s=>[...s.options].some(o=>o.value==="rejected"||o.value==="revoked"));if(sel)break;n=n.parentElement}if(!sel||!(changedTo(sel,"rejected")||changedTo(sel,"revoked")))return null;return{title:`Mark as ${label(sel.value)}?`,message:`${nameFor(b)||"This application"} will be marked ${label(sel.value)}${sel.value==="revoked"?" and lose access they were given":""}. They will see this status. You can change it again later.`,confirmLabel:`Mark ${label(sel.value)}`}}
];

/* One click guard for all rules */
document.addEventListener("click",async e=>{
 const b=e.target.closest?.("button");if(!b||b.disabled||!inAdmin(b))return;
 if(b.hasAttribute("data-hold-confirm"))return; // handled by the hold logic below
 if(b.dataset.confirmed){delete b.dataset.confirmed;return}
 let rule=null;for(const r of RULES){try{rule=r(b)}catch{rule=null}if(rule)break}
 if(!rule)return;
 e.preventDefault();e.stopImmediatePropagation();
 const ok=await ask(rule);
 if(ok&&b.isConnected){b.dataset.confirmed="1";b.click()}
},true);

/* Press-and-hold for [data-hold-confirm] buttons (0.9 s) */
const holding=new Set(),ready=new Set(),timers=new WeakMap(),HOLD=900;
document.addEventListener("pointerdown",e=>{const b=e.target.closest?.("[data-hold-confirm]");if(!b||b.disabled||!inAdmin(b)||e.button>0)return;holding.add(b);b.classList.add("holding");const start=performance.now();const tick=()=>{if(!b.isConnected||!holding.has(b))return;const p=Math.min(1,(performance.now()-start)/HOLD);b.style.setProperty("--hold-progress",p*100+"%");if(p>=1){ready.add(b);b.classList.remove("holding");b.classList.add("hold-done");return}timers.set(b,requestAnimationFrame(tick))};timers.set(b,requestAnimationFrame(tick))},true);
const release=()=>{holding.forEach(x=>{holding.delete(x);cancelAnimationFrame(timers.get(x));if(!ready.has(x)){x.classList.remove("holding");x.style.setProperty("--hold-progress","0%")}})};
document.addEventListener("pointerup",release,true);document.addEventListener("pointercancel",release,true);
document.addEventListener("click",async e=>{
 const b=e.target.closest?.("[data-hold-confirm]");if(!b||!inAdmin(b))return;
 if(b.dataset.confirmed){delete b.dataset.confirmed;return}
 if(ready.has(b)){ready.delete(b);setTimeout(()=>{b.classList.remove("hold-done");b.style.setProperty("--hold-progress","0%")},300);return}
 e.preventDefault();e.stopImmediatePropagation();
 if(e.detail===0){ // keyboard (Enter/Space): no way to hold, so ask instead
  const what=txt(b).replace(/^Hold to\s*/i,"");
  if(await ask({title:"Are you sure?",message:`This will ${what}.`,confirmLabel:"Yes, "+what.split(" ")[0]})&&b.isConnected){b.dataset.confirmed="1";b.click()}
  return}
 b.classList.remove("hold-cancel");void b.offsetWidth;b.classList.add("hold-cancel");setTimeout(()=>b.classList.remove("hold-cancel"),350);
 toast("Press and hold the button to confirm.");
},true);

/* Friendly empty tables. Matched by the table's column headings. */
const go=id=>()=>window.AdminNav?.open(id),press=label=>()=>$$(".admin-content button").find(x=>txt(x)===label)?.click();
const EMPTY=[
 ["Match field|","No duplicates found","Every phone number, email and student ID is used only once. Nothing to fix."],
 ["Participant / segment|","No payments waiting","New bKash and Nagad submissions appear here for checking."],
 ["Code|Discount|","No Club Partner codes yet","Create a Club Partner code to give a discount for a segment or for everyone.",["Add Club Partner code",press("Add Club Partner code"),"Add Club Partner code"]],
 ["Participant|Segment|Refund action","No paid registrations to refund","Approved payments appear here if a refund needs to be logged."],
 ["Participant|Email|Transaction ID|","No Cyber Pass requests yet","Orders appear here when participants pay for the Cyber Pass."],
 ["ID|Participant|Score|","No entries in this segment yet","Registered participants of the chosen segment appear here with their scores."],
 ["Code|Recipient|","No certificates issued yet","Use the form above to issue the first one."],
 ["Applicant|Application|Status","No volunteer applications yet","Applications appear here once the volunteer form is open.",["Check site switches",go("site"),null,"site"]],
 ["Rank|Ambassador|","No referrals yet","The leaderboard fills in as Campus Ambassadors' codes are used."],
 ["Applicant|Application|Referrals|","No Campus Ambassador applications yet","Applications appear here once the CA form is open.",["Check site switches",go("site"),null,"site"]],
 ["Pass Code|","No gate passes scanned yet","Every scan from the scanner above is logged here."],
 ["ID|Name|Email|Phone|Segment|","No walk-ins yet","People registered at the venue on the day appear here.",["Open check-in desk",go("checkin"),null,"checkin"]],
 ["Order|","Nothing here yet","Add the first item for this section of the public site.",["Add item",press("Add item"),"Add item"]],
 ["Received|","Inbox is clear","Messages sent from the public Contact page appear here."],
 ["Username|","No separate admin accounts","Add one with the form above."],
 ["ID|Name|Email|Deleted|","Trash is empty","Records you move to Trash appear here, ready to restore."],
 ["Select|","Nothing pending here","Choose a segment above. Its pending registrations appear here."]
];
/* A search box or filter is in use: an empty table then means "no matches", not "nothing yet" */
function filtering(t){const c=t.closest(".admin-content");if(!c)return false;return $$("input.search,input[type=search],.search-row input,.toolbar input",c).some(i=>i.type!=="checkbox"&&!i.closest(".table-wrap,form,.two-col .panel-card:last-child")&&i.value.trim()&&!/pass id|vol-/i.test(i.placeholder||""))||$$(".search-row select,.toolbar select",c).some(s=>s.selectedIndex>0&&/^all/i.test(s.options[0]?.textContent||""))}
function decorate(){
 $$(".table-empty").forEach(n=>{if(!n.previousElementSibling?.classList.contains("is-empty"))n.remove()});
 $$(".admin-content table").forEach(t=>{
  const wrap=t.closest(".table-wrap")||t.parentElement,body=t.tBodies[0];if(!body)return;
  const empty=!body.rows.length,note=wrap.nextElementSibling?.classList.contains("table-empty")?wrap.nextElementSibling:null;
  if(!empty){note?.remove();wrap.classList.remove("is-empty");return}
  const head=[...t.querySelectorAll("th")].map(txt).join("|"),m0=EMPTY.find(([k])=>head.startsWith(k));if(!m0)return;
  const m=filtering(t)?[m0[0],"Nothing matches","No records match your search or filter. Clear it to see everything."]:m0,key=m[1];
  if(note){if(note.dataset.key===key)return;note.remove()}
  const n=document.createElement("div");n.className="table-empty";n.dataset.key=key;n.innerHTML="<b></b><p></p>";n.querySelector("b").textContent=m[1];n.querySelector("p").textContent=m[2];
  const act=m[3],ok=act&&(act[2]?$$(".admin-content button").some(x=>txt(x)===act[2]):(window.AdminNav?.sections||[]).some(sec=>sec[3].some(x=>x[0]===act[3])));if(ok){const a=document.createElement("button");a.type="button";a.className="btn secondary sm";a.textContent=act[0];a.onclick=act[1];n.append(a)}
  wrap.classList.add("is-empty");wrap.after(n)});
}
let q=0;const soon=()=>{if(q)return;q=requestAnimationFrame(()=>{q=0;decorate()})};new MutationObserver(soon).observe(document.documentElement,{childList:true,subtree:true});document.addEventListener("input",soon,true);document.addEventListener("change",soon,true);
})();
