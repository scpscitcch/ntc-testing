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
   el("div",{className:"tp-big"},text(String(r.net_wpm??"—"),"b"),text("net WPM","small")),
   el("div",{className:"tp-stats"},
    el("div",{},text("Accuracy","span"),text(`${r.accuracy??"—"}%`,"b")),
    el("div",{},text("Raw WPM","span"),text(String(r.raw_wpm??"—"),"b")),
    el("div",{},text("Correct chars","span"),text(String(r.correct_chars??"—"),"b")),
    el("div",{},text("Typed chars","span"),text(String(r.typed_chars??"—"),"b")),
    r.rank?el("div",{},text("Current rank","span"),text("#"+r.rank,"b")):null
   ),
   text("Your report has been sent to the exam admins. One attempt per participant — results are final unless an organizer resets your attempt.","p","muted")
  );
  if(r.submitted_at)card.append(text("Submitted "+new Date(r.submitted_at).toLocaleString(),"p","muted"));
  return card;
 }

 async function submitExam(root,typed){
  stopTimer();
  root.replaceChildren(text("Submitting your result…","p"));
  try{
   const {data,error}=await sb.rpc("typing_exam_submit",{p_typed:typed});
   if(error)throw error;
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

  const paint=()=>{
   const typed=ta.value;let correct=0;
   charSpans.forEach((s,i)=>{
    if(i>=typed.length){s.className=i===typed.length?"tp-cur":""}
    else if(typed[i]===passage[i]){s.className="tp-ok";correct++}
    else s.className="tp-bad";
   });
   const elapsed=Math.max(0,Math.min(duration,duration-remaining()));
   wpmEl.textContent=elapsed>=3?String(Math.round((correct/5)/(elapsed/60))):"0";
   accEl.textContent=(typed.length?Math.round(correct/typed.length*100):100)+"%";
   charEl.textContent=String(typed.length);
  };
  const remaining=()=>duration-(Date.now()-startedAt)/1000;

  root.replaceChildren(
   el("div",{className:"toolbar"},finish),
   stats,passageEl,ta,msg);
  examLive=true;
  window.addEventListener("beforeunload",warnLeave);
  ta.focus();
  ta.addEventListener("input",paint);
  ta.addEventListener("paste",e=>{e.preventDefault();msg.textContent="Pasting is not allowed in the exam — please type it yourself."});
  finish.onclick=()=>submitExam(root,ta.value);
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
   el("li",{textContent:"Ranking: highest net WPM first; ties go to the more accurate typist."}));
  root.replaceChildren(
   el("article",{className:"tp-result"},text(att?"Exam in progress":"Ready when you are","h2"),notes,startBtn,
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
