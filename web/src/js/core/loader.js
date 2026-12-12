(()=>{
 let count=0,firstLoadActive=false,firstLoadDone=false,shownAt=0,showTimer=null,timeoutTimer=null;
 let currentLabel="Loading…",currentRetry=null,dlg=null,resetEpoch=0;

 function ensureDlg(){
  if(dlg&&dlg.isConnected)return dlg;
  dlg=document.createElement("dialog");
  dlg.className="loader-dialog";
  dlg.setAttribute("aria-modal","true");
  dlg.setAttribute("aria-label","Loading");
  dlg.addEventListener("cancel",e=>e.preventDefault());

  const ring=document.createElement("div");
  ring.className="boot-ring";
  const orbit=document.createElement("span");
  orbit.className="boot-orbit";
  orbit.setAttribute("aria-hidden","true");
  const img=document.createElement("img");
  img.src="/public/icons/mark-transparent.webp";
  img.alt="";
  ring.append(orbit,img);

  const lbl=document.createElement("p");
  lbl.className="loader-label";
  lbl.setAttribute("role","status");
  lbl.setAttribute("aria-live","polite");

  const errWrap=document.createElement("div");
  errWrap.className="loader-err";
  errWrap.hidden=true;
  const errMsg=document.createElement("p");
  errMsg.className="loader-err-msg";
  errMsg.setAttribute("role","alert");
  const retryBtn=document.createElement("button");
  retryBtn.type="button";
  retryBtn.className="loader-retry";
  retryBtn.textContent="Try again";
   retryBtn.onclick=()=>{
    const fn=currentRetry;
    resetEpoch++;
    count=0;
    if(typeof fn==="function"){
     setErrorState(null);
     fn();
    }else{
     firstLoadActive=false;
     closeNow();
    }
   };
  errWrap.append(errMsg,retryBtn);

  const box=document.createElement("div");
  box.className="loader-box";
  box.append(ring,lbl,errWrap);
  dlg.append(box);
  (document.body||document.documentElement).append(dlg);
  return dlg;
 }

 function setErrorState(msg){
  const d=ensureDlg();
  const ring=d.querySelector(".boot-ring"),lbl=d.querySelector(".loader-label"),errWrap=d.querySelector(".loader-err"),errMsg=d.querySelector(".loader-err-msg");
  if(msg){
   ring.hidden=true;lbl.hidden=true;errMsg.textContent=msg;errWrap.hidden=false;
  }else{
   ring.hidden=false;lbl.hidden=false;errWrap.hidden=true;armTimeout();
  }
 }

 function armTimeout(){
  clearTimeout(timeoutTimer);
  timeoutTimer=setTimeout(()=>{
   if(!(count>0||firstLoadActive))return;
   /* During the first ~20s of a visit never trap the visitor behind an error box:
      release the loader and show the site with built-in defaults instead. */
   if(!firstLoadDone||performance.now()<20000){
    resetEpoch++;count=0;firstLoadActive=false;firstLoadDone=true;
    try{if(window.SITE_CONFIG_READY!==true)window.bootOffline?.()}catch{}
    closeNow();document.getElementById("boot")?.remove();
    return;
   }
   setErrorState("Taking too long. Check your connection.");
  },8000);
 }

 function openNow(label){
  const d=ensureDlg();
  currentLabel=label||currentLabel||"Loading…";
  d.querySelector(".loader-label").textContent=currentLabel;
  setErrorState(null);
  if(!d.open){
   try{d.showModal()}catch{}
   shownAt=performance.now();
  }
  document.getElementById("boot")?.remove();
  armTimeout();
 }

 function closeNow(){
  clearTimeout(showTimer);showTimer=null;
  clearTimeout(timeoutTimer);timeoutTimer=null;
  if(dlg&&dlg.open){try{dlg.close()}catch{}}
  shownAt=0;
  currentRetry=null;
 }

 function startFirstLoad(label="Loading…"){
  if(firstLoadDone||firstLoadActive)return;
  firstLoadActive=true;
  currentRetry=()=>location.reload();
  openNow(label);
 }

 function endFirstLoad(){
  firstLoadDone=true;
  if(!firstLoadActive){document.getElementById("boot")?.remove();return}
  firstLoadActive=false;
  if(count===0)closeNow();
 }

 async function wrap(promiseOrFn,label="Loading…",opts={}){
  const epoch=resetEpoch;
  let released=false;
  count++;
  currentLabel=label||"Loading…";
  if(opts?.onRetry)currentRetry=opts.onRetry;
  else if(typeof promiseOrFn==="function")currentRetry=()=>wrap(promiseOrFn,label,opts);

  if(dlg&&dlg.open){
   dlg.querySelector(".loader-label").textContent=currentLabel;
  }else if(!firstLoadDone&&document.getElementById("boot")){
   if(firstLoadActive)openNow(currentLabel);/* v2: never cover the start-up screen */
  }else if(!showTimer){
   showTimer=setTimeout(()=>{
    showTimer=null;
    if(count>0)openNow(currentLabel);
   },150);
  }

  try{
   const p=typeof promiseOrFn==="function"?promiseOrFn():promiseOrFn;
   return await p;
  }finally{
   if(!released&&epoch===resetEpoch){
    released=true;
    count=Math.max(0,count-1);
    if(count===0&&!firstLoadActive){
     clearTimeout(showTimer);showTimer=null;
     clearTimeout(timeoutTimer);timeoutTimer=null;
     if(dlg&&dlg.open){
      const elapsed=performance.now()-shownAt;
      if(elapsed<300){
       await new Promise(r=>setTimeout(r,300-elapsed));
      }
      if(count===0&&!firstLoadActive)closeNow();
     }
    }
   }
  }
 }

 /* v2: the public site (#boot .boot-in) keeps its own start-up screen; admin and verify pages use this loader */
 if(document.getElementById("boot")&&!document.querySelector("#boot .boot-in"))startFirstLoad("Loading…");
 window.Loader={wrap,startFirstLoad,endFirstLoad};
})();
