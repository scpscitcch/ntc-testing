/* Fast Typing Exam — the page and a read-only preview are public (navbar
   "More" link for everyone), but participating requires login. The server
   enforces this via typing_exam_access()/typing_exam_start(): logged-out
   visitors only ever see the preview below. */
(()=>{
 if(typeof supabase==="undefined"||!supabase.createClient||typeof CFG==="undefined")return;
 const sb=supabase.createClient(CFG.url,CFG.key);
 const el=(tag,props={},...kids)=>{const n=Object.assign(document.createElement(tag),props);n.append(...kids.filter(x=>x!==null&&x!==undefined&&x!==false));return n};
 const text=(v,tag="span",cls="")=>el(tag,{textContent:v??"",className:cls});
 let tick=null,examLive=false,renderSeq=0;
 const warnLeave=e=>{if(examLive){e.preventDefault();e.returnValue=""}};

 const friendly=x=>{
  if(x?.code==="PGRST202"||/schema cache/i.test(x?.message||""))
   return "The typing exam system is not installed in the database yet — an organizer needs to run supabase/typing-exam-upgrade.sql in the Supabase SQL Editor, then reload this page.";
  return x?.message||"Something went wrong. Please try again.";
 };

 function syncTypingNav(){
  // Link now lives in MORE (pages.js) for everyone; just drop any legacy duplicates.
  document.querySelectorAll("[data-typing-nav]").forEach(a=>a.remove());
 }

 async function checkAccess(){
  try{
   const {data:{session}}=await sb.auth.getSession();
   if(!session){window.__TYPING_ACCESS__=false;syncTypingNav();return null}
   const {data,error}=await sb.rpc("typing_exam_access");
   if(error)throw error;
   window.__TYPING_ACCESS__=!!data?.eligible;
   syncTypingNav();
   return data;
  }catch(x){
   window.__TYPING_ACCESS__=false;syncTypingNav();
   return {eligible:false,reason:friendly(x),setupError:true};
  }
 }

 function judgingRules(a){
  const pen=+(a?.error_penalty??1),min=+(a?.min_accuracy??85);
  return [
   el("li",{textContent:`Score = (characters typed ÷ 5 − ${pen===1?"":pen+" × "}mistakes) ÷ minutes.`}),
   el("li",{textContent:"Each word is checked against the same word in the passage. Wrong, missing or extra letters are mistakes, and a slip only affects that word."}),
   el("li",{textContent:"Finish the whole passage before time runs out and the exam ends at once, scored on the time you actually took."}),
   el("li",{textContent:`Accuracy below ${min}% is not ranked.`}),
   el("li",{textContent:"Ranking: highest score first; ties go to the more accurate typist."}),
   el("li",{textContent:"Leaving the page, paste attempts, backspaces and reloads are recorded and shown to the judges."})];
 }
 function stopTimer(){
  if(tick){clearInterval(tick);tick=null}
  examLive=false;
  window.removeEventListener("beforeunload",warnLeave);
 }

 const DEMO_PASSAGE="Technology has changed the way students learn, communicate and create. A phone in every pocket puts a library, a classroom and a studio within reach at any hour. Yet tools alone do not guarantee progress. The students who benefit most are those who combine curiosity with discipline, who ask better questions each day, and who treat every screen as a chance to practice a useful skill. Whether it is writing code, designing a poster or solving a puzzle, steady practice turns small efforts into lasting ability…";

 function renderPreview(root,reason){
  const ta=el("textarea",{className:"tp-input",rows:5,disabled:true,placeholder:"Log in to take the exam…","aria-label":"Typing area (login required)"});
  root.replaceChildren(el("article",{className:"tp-result"},
   text("Preview — log in to take the exam","h2"),
   text(reason||"Please log in first to participate in this exam.","p","notice"),
   el("ul",{className:"tp-rules"},
    el("li",{textContent:"Duration: 2 minutes. The timer starts when you press Start (after login) — refreshing the page resumes the same attempt."}),
    el("li",{textContent:"Type the passage exactly as shown. Pasting text is blocked during the real exam."}),
    el("li",{textContent:"One attempt per participant. Your WPM and accuracy are verified on the server and the report goes directly to the exam admins."})),
   el("div",{className:"tp-passage"},text(DEMO_PASSAGE)),
   ta,
   text("Preview passage — your real passage is assigned when you start.","p","muted"),
   el("div",{className:"toolbar"},
    el("a",{className:"btn neon sm",href:"#login",textContent:"Log in to start"}),
    el("a",{className:"btn o sm",href:"#register",textContent:"Create account"}),
    el("a",{className:"btn o sm",href:"#ev-speed-typing",textContent:"Speed Typing details"}))));
 }

 function resultCard(r,heading="Exam submitted — result locked"){
  const card=el("article",{className:"tp-result"});
  card.append(
   text(heading,"h2"),
   el("div",{className:"tp-big"},text(String(r.score??r.net_wpm??"—"),"b"),text(r.score!=null?"score (net WPM after mistakes)":"net WPM","small")),
   ...(r.qualified===false?[text(`Your accuracy is below the ${r.min_accuracy??85}% minimum, so this result is not ranked.`,"p","notice")]:[]),
   el("div",{className:"tp-stats"},
    el("div",{},text("Accuracy","span"),text(`${r.accuracy??"—"}%`,"b")),
    el("div",{},text("Raw WPM","span"),text(String(r.raw_wpm??"—"),"b")),
    r.errors!=null?el("div",{},text("Mistakes","span"),text(String(r.errors),"b")):null,
    el("div",{},text("Correct chars","span"),text(String(r.correct_chars??"—"),"b")),
    el("div",{},text("Typed chars","span"),text(String(r.typed_chars??"—"),"b")),
    r.rank?el("div",{},text("Current rank","span"),text("#"+r.rank,"b")):null
   ),
   text("Your report has been sent to the exam admins. One attempt per participant — results are final unless an organizer resets your attempt.","p","muted")
  );
  if(r.submitted_at)card.append(text("Submitted "+new Date(r.submitted_at).toLocaleString(),"p","muted"));
  return card;
 }

 const sigKey=id=>"ntc-typing-sig-"+id;
 const readSig=id=>{try{return JSON.parse(localStorage.getItem(sigKey(id))||"{}")}catch{return {}}};
 let sigId=null;
 async function submitExam(root,typed){
  stopTimer();const signals=sigId?readSig(sigId):{};
  root.replaceChildren(text("Submitting your result…","p"));
  try{
   const {data,error}=await sb.rpc("typing_exam_submit",{p_typed:typed,p_signals:signals});
   if(error)throw error;
   if(sigId)try{localStorage.removeItem(sigKey(sigId))}catch{}
   root.replaceChildren(resultCard(data));
  }catch(x){
   root.replaceChildren(el("article",{className:"tp-result"},text("Could not submit","h2"),text(friendly(x)+" Check your connection and try again.","p"),
    el("button",{type:"button",className:"btn sm",textContent:"Try again",onclick:()=>submitExam(root,typed)})));
  }
 }

 function beginExam(root,start){
  stopTimer();
  const passage=start.passage_text||"",duration=+start.duration_seconds||120;
  const startedAt=new Date(start.started_at).getTime();
  const timeEl=text("--:--","b"),wpmEl=text("0","b"),accEl=text("100%","b"),charEl=text("0","b");
  const msg=text(start.resumed?"Exam resumed — your original timer kept running.":"Type the passage below exactly as shown. The timer has started.","p","notice");
  const ta=el("textarea",{className:"tp-input",rows:5,spellcheck:false,autocomplete:"off",autocapitalize:"characters","aria-label":"Type the passage here",placeholder:"Start typing here…"});
  const charSpans=[...passage].map(ch=>el("span",{textContent:ch}));
  const passageEl=el("div",{className:"tp-passage","aria-hidden":"true"},...charSpans);
  const finish=el("button",{type:"button",className:"btn secondary sm",textContent:"Finish now"});
  const stats=el("div",{className:"tp-live"},
   el("div",{},text("Time left","span"),timeEl),
   el("div",{},text("Live WPM","span"),wpmEl),
   el("div",{},text("Accuracy","span"),accEl),
   el("div",{},text("Chars","span"),charEl));

  /* v2.15: word-by-word checking, the same rule the server scores with (typing_score_text) */
  const pw=[];{const re=/\S+/g;let m;while((m=re.exec(passage)))pw.push([m.index,m[0]])}
  let finished=false;
  const paint=()=>{
   const typed=ta.value.replace(/^\s+/,""),tw=typed.split(/\s+/);let correct=0,errs=0,cur=-1;
   charSpans.forEach(s=>s.className="");
   tw.forEach((w,i)=>{
    if(i>=pw.length){errs+=w.length;return}
    const [st,p]=pw[i],done=i<tw.length-1;
    for(let j=0;j<w.length;j++){if(j<p.length){const ok=w[j]===p[j];charSpans[st+j].className=ok?"tp-ok":"tp-bad";ok?correct++:errs++}else{errs++;charSpans[st+p.length-1].className="tp-bad"}}
    if(done){for(let j=w.length;j<p.length;j++){charSpans[st+j].className="tp-miss";errs++}if(i<pw.length-1){charSpans[st+p.length].className="tp-ok";correct++}}
    else cur=st+Math.min(w.length,p.length);
   });
   if(cur>=0&&charSpans[cur]&&!charSpans[cur].className)charSpans[cur].className="tp-cur";
   const elapsed=Math.max(0,Math.min(duration,duration-remaining()));
   wpmEl.textContent=elapsed>=3?String(Math.round((correct/5)/(elapsed/60))):"0";
   accEl.textContent=(correct+errs?Math.round(correct/(correct+errs)*100):100)+"%";
   charEl.textContent=String(ta.value.length);
   const last=tw[tw.length-1]||"";
   if(!finished&&pw.length&&(tw.length>pw.length||(tw.length===pw.length&&last.length>=pw[pw.length-1][1].length))){
    finished=true;ta.readOnly=true;msg.textContent="Passage finished — submitting with the time you took.";
    window.removeEventListener("blur",away);setTimeout(()=>submitExam(root,ta.value),150);
   }
  };
  const remaining=()=>duration-(Date.now()-startedAt)/1000;

  root.replaceChildren(
   el("div",{className:"toolbar"},finish),
   stats,passageEl,ta,msg);
  examLive=true;
  window.addEventListener("beforeunload",warnLeave);
  ta.focus();
  ta.addEventListener("input",paint);
  sigId=start.attempt_id||null;
  const sig=Object.assign({backspaces:0,tab_switches:0,paste_attempts:0},sigId?readSig(sigId):{});
  const saveSig=()=>{if(sigId)try{localStorage.setItem(sigKey(sigId),JSON.stringify(sig))}catch{}};
  ta.addEventListener("keydown",e=>{if(e.key==="Backspace"||e.key==="Delete"){sig.backspaces++;saveSig()}});
  const away=()=>{if(!examLive)return;sig.tab_switches++;saveSig();msg.textContent="Leaving the exam page is recorded and shown to the judges."};
  window.addEventListener("blur",away);
  const offAway=()=>{window.removeEventListener("blur",away);removeEventListener("hashchange",offAway)};addEventListener("hashchange",offAway);
  ta.addEventListener("paste",e=>{e.preventDefault();sig.paste_attempts++;saveSig();msg.textContent="Pasting is not allowed in the exam — please type it yourself. Paste attempts are recorded."});
  ta.addEventListener("drop",e=>{e.preventDefault();sig.paste_attempts++;saveSig()});
  finish.onclick=()=>{window.removeEventListener("blur",away);submitExam(root,ta.value)};
  paint();
  const step=()=>{
   const left=remaining();
   if(left<=0){timeEl.textContent="0:00";submitExam(root,ta.value);return}
   const m=Math.floor(left/60),s=Math.floor(left%60);
   timeEl.textContent=`${m}:${String(s).padStart(2,"0")}`;
   timeEl.parentElement.classList.toggle("tp-danger",left<=15);
  };
  step();tick=setInterval(step,200);
 }

 async function renderExam(){
  const root=document.getElementById("typing-exam-root");
  if(!root)return;
  stopTimer();
  const seq=++renderSeq;
  const sk=el("div",{className:"tp-sk-card"},
   el("div",{className:"sk sk-line",style:"width:45%;height:22px"}),
   el("div",{className:"sk sk-line",style:"width:85%"}),
   el("div",{className:"sk sk-line",style:"width:70%"}),
   el("div",{className:"sk",style:"height:120px"})
  );
  root.setAttribute("aria-busy","true");
  root.replaceChildren(sk);
  const access=await checkAccess();
  root.removeAttribute("aria-busy");
  if(seq!==renderSeq||!document.getElementById("typing-exam-root"))return;

  if(!access?.eligible){
   if(access?.setupError){
    root.replaceChildren(el("article",{className:"tp-result"},text("Fast Typing Exam", "h2"),text(access.reason,"p"),
     el("button",{type:"button",className:"btn sm",textContent:"Try again",onclick:()=>renderExam()})));
    return;
   }
   if(access?.closed||access?.need_registration){
    root.replaceChildren(el("article",{className:"tp-result"},
     text(access.closed?"The exam is not open yet":"Register for Speed Typing first","h2"),
     text(access.reason,"p","notice"),
     el("ul",{className:"tp-rules"},...judgingRules(access)),
     el("div",{className:"toolbar"},
      el("a",{className:access.closed?"btn o sm":"btn neon sm",href:"#ev-speed-typing",textContent:access.closed?"Speed Typing details":"Register for Speed Typing"}))));
    return;
   }
   renderPreview(root,access?.reason||"Please log in first to participate in this exam.");
   return;
  }

  const att=access.attempt;
  if(att?.status==="submitted"){
   root.replaceChildren(resultCard(att,"Your submitted result"));
   return;
  }

  const startBtn=el("button",{type:"button",className:"btn neon",textContent:att?"Resume exam":"Start exam"});
  const notes=el("ul",{className:"tp-rules"},
   el("li",{textContent:`Duration: ${access.duration_seconds||120} seconds. The timer starts the moment you press Start — refreshing the page resumes the same attempt and timer.`}),
   el("li",{textContent:"Type the passage exactly as shown. Pasting text is blocked."}),
   el("li",{textContent:"One attempt per participant. Your WPM and accuracy are verified on the server and the report goes directly to the exam admins."}),
   ...judgingRules(access));
  root.replaceChildren(
   el("article",{className:"tp-result"},
    access.admin_test?text("Admin test: the exam is closed to participants, so only admins can take it now. Your attempt is a test; reset it in Admin → Competitions → Typing rankings.","p","notice tp-admin-test"):null,
    text(att?"Exam in progress":"Ready when you are","h2"),notes,startBtn,
    access.registration_status?text(`Registration status: ${access.registration_status}`,"p","muted"):null));
  startBtn.onclick=async()=>{
   startBtn.disabled=true;startBtn.textContent="Starting…";
   try{
    const {data,error}=await sb.rpc("typing_exam_start");
    if(error)throw error;
    if(data?.done){root.replaceChildren(resultCard(data));return}
    if((+data.duration_seconds||120)-(Date.now()-new Date(data.started_at).getTime())/1000<=0&&data.resumed){
     msgAfterExpiry(root);return;
    }
    beginExam(root,data);
   }catch(x){
    startBtn.disabled=false;startBtn.textContent=att?"Resume exam":"Start exam";
    startBtn.after(text(friendly(x),"p","notice"));
   }
  };
 }
 function msgAfterExpiry(root){
  root.replaceChildren(el("article",{className:"tp-result"},text("Time expired","h2"),
   text("This attempt's time has run out, so it will be submitted as it is. If this was a technical problem, contact an organizer.","p"),
   el("button",{type:"button",className:"btn sm",textContent:"Submit result",onclick:()=>submitExam(root,"")})));
 }

 const prevMount=window.mountPublicFeatures;
 window.mountPublicFeatures=()=>{
  if(typeof prevMount==="function")prevMount();
  if(document.getElementById("typing-exam-root"))renderExam();
  else checkAccess();
 };
 sb.auth.onAuthStateChange((event,session)=>{
  if(!session){window.__TYPING_ACCESS__=false;syncTypingNav()}
  else checkAccess().then(()=>{if(document.getElementById("typing-exam-root"))renderExam()});
 });
 addEventListener("hashchange",()=>{if(location.hash!=="#typing-exam")stopTimer()});
 checkAccess();
})();
