(()=>{
const revealFallbackAuth=()=>{document.getElementById("auth-sk")?.remove();const l=document.getElementById("login"),r=document.getElementById("register-btn");if(l)l.hidden=false;if(r)r.hidden=false};
if(CFG.url.includes("YOUR-")){console.warn("Set config.js to enable accounts");revealFallbackAuth();window.bootOffline&&window.bootOffline();return}
if(typeof supabase==="undefined"||!supabase.createClient){console.warn("Supabase library failed to load; showing the site without live data");revealFallbackAuth();window.bootOffline&&window.bootOffline();return}
const sb=supabase.createClient(CFG.url,CFG.key);window.NTC_SB=sb;/* v2: shared client for site-wide features */
const btn=document.getElementById("login"),regBtn=document.getElementById("register-btn"),chip=document.getElementById("profile-chip");
let user=null,currentProfile=null,pendingEventSlug=null,profileSyncPromise=null,profileSyncUid=null,mineSeq=0,resultsSeq=0;
let resolveAuthReady;
const authReady=new Promise(r=>{resolveAuthReady=r});
const signOut=async e=>{
 const b=e?.currentTarget;if(b)b.disabled=true;
 try{await (window.Loader?window.Loader.wrap(sb.auth.signOut(),"Logging out…"):sb.auth.signOut())}
 catch(x){window.GlassUI?.toast?.((x?.message||"Could not log out.")+" Try again.")}
 finally{if(b&&b.isConnected)b.disabled=false}
};
const withLoader=(p,label,opts)=>window.Loader?window.Loader.wrap(p,label,opts):(typeof p==="function"?p():p);
const withTimeout=(promise,ms=8000,msg="Request timed out.")=>{
 let tid;
 return Promise.race([promise,new Promise((_,rej)=>{tid=setTimeout(()=>rej(new Error(msg)),ms)})]).finally(()=>clearTimeout(tid));
};

const el=(t,p={},...kids)=>{const n=Object.assign(document.createElement(t),p);n.append(...kids.filter(x=>x!==null&&x!==undefined&&x!==false));return n};
const must=r=>{if(r.error)throw r.error;return r.data};
const safeImgUrl=u=>/^(https?:\/\/|data:image\/(png|jpeg|webp);base64,)/i.test(u||"")?u:"";
const safeHttpUrl=u=>/^https?:\/\//i.test(u||"")?u:"";
const initialsOf=name=>String(name||"?").trim().split(/\s+/).filter(Boolean).slice(0,2).map(w=>w[0].toUpperCase()).join("")||"?";
const normalizePhone=raw=>{let d=String(raw||"").replace(/\D/g,"");if(/^8801\d{9}$/.test(d))d=d.slice(2);return d};
const classLabel=c=>Number(c)===13?"University":c?`Class ${c}`:"—";

function normalizeSocialUrl(raw,kind){
 const v=String(raw||"").trim();
 if(!v)return "";
 if(/\s/.test(v))throw new Error(`Enter a valid ${kind} profile URL or username without spaces.`);
 let candidate=v;
 if(!/^https?:\/\//i.test(candidate)){
  const domain=kind==="Facebook"?"facebook.com":"instagram.com";
  if(/^(?:www\.)?(facebook\.com|fb\.com|instagram\.com)\//i.test(candidate)){
   candidate="https://"+candidate.replace(/^\/+/,"");
  }else{
   const handle=candidate.replace(/^@+/,"").replace(/^\/+/,"");
   if(!handle)return "";
   candidate=`https://${domain}/${handle}`;
  }
 }
 let parsed;
 try{parsed=new URL(candidate)}catch{throw new Error(`Enter a valid ${kind} profile link.`)}
 if(parsed.protocol!=="http:"&&parsed.protocol!=="https:")throw new Error(`Enter a valid ${kind} profile link.`);
 return parsed.toString();
}

async function processAvatarFile(file){
 if(!file)throw new Error("Please upload your profile picture.");
 if(!/^image\/(jpeg|png|webp)$/i.test(file.type)&&!file.type.startsWith("image/"))throw new Error("Picture must be a PNG, JPG, or WebP image.");
 if(file.size>10*1024*1024)throw new Error("Picture must be smaller than 10 MB.");
 const srcUrl=URL.createObjectURL(file);
 try{
  const img=await new Promise((resolve,reject)=>{const i=new Image();i.onload=()=>resolve(i);i.onerror=()=>reject(new Error("Could not read that image file."));i.src=srcUrl});
  const size=360,canvas=document.createElement("canvas");
  canvas.width=size;canvas.height=size;
  const ctx=canvas.getContext("2d");
  const side=Math.min(img.naturalWidth||img.width,img.naturalHeight||img.height);
  const sx=Math.floor(((img.naturalWidth||img.width)-side)/2),sy=Math.floor(((img.naturalHeight||img.height)-side)/2);
  ctx.drawImage(img,sx,sy,side,side,0,0,size,size);
  let mime="image/webp",ext="webp",dataUrl=canvas.toDataURL(mime,0.84);
  if(!dataUrl.startsWith("data:image/webp")){mime="image/jpeg";ext="jpg";dataUrl=canvas.toDataURL(mime,0.85)}
  if(dataUrl.length>180000){dataUrl=canvas.toDataURL("image/jpeg",0.7);mime="image/jpeg";ext="jpg"}
  const blob=await new Promise(resolve=>canvas.toBlob(b=>resolve(b),mime,mime==="image/webp"?0.84:0.8));
  return {blob,dataUrl,ext};
 }finally{URL.revokeObjectURL(srcUrl)}
}

async function uploadAvatar(uid,processed){
 if(!processed)return "";
 if(processed.blob){
  try{
   const path=`${uid}/avatar.${processed.ext||"webp"}`;
   const {error}=await sb.storage.from("avatars").upload(path,processed.blob,{upsert:true,contentType:processed.blob.type||"image/webp",cacheControl:"3600"});
   if(!error){
    const {data}=sb.storage.from("avatars").getPublicUrl(path);
    if(data?.publicUrl)return `${data.publicUrl}?v=${Date.now()}`;
   }
  }catch{}
 }
 return processed.dataUrl||"";
}

function dataUrlToBlob(dataUrl){
 const [head,body]=String(dataUrl||"").split(",");
 if(!body)return null;
 const mime=head.match(/data:([^;]+)/)?.[1]||"image/jpeg";
 const bin=atob(body),arr=new Uint8Array(bin.length);
 for(let i=0;i<bin.length;i++)arr[i]=bin.charCodeAt(i);
 return new Blob([arr],{type:mime});
}

function savePendingSignup(email,payload){
 try{localStorage.setItem("scpsc_pending_signup_"+email.toLowerCase(),JSON.stringify(payload))}catch{}
}
function popPendingSignup(email){
 const k="scpsc_pending_signup_"+String(email||"").toLowerCase();
 try{const raw=localStorage.getItem(k);if(!raw)return null;localStorage.removeItem(k);return JSON.parse(raw)}catch{return null}
}

async function safeUpsertProfile(row){
 const {data,error}=await sb.from("profiles").upsert(row).select("*").maybeSingle();
 if(error&&/address|avatar_url|facebook_url|instagram_url/i.test(error.message||"")&&/schema cache|column/i.test(error.message||"")){
  const fallback={...row};
  if(/address/i.test(error.message))delete fallback.address;
  if(/avatar_url/i.test(error.message))delete fallback.avatar_url;
  if(/facebook_url/i.test(error.message))delete fallback.facebook_url;
  if(/instagram_url/i.test(error.message))delete fallback.instagram_url;
  const retry=await sb.from("profiles").upsert(fallback).select("*").maybeSingle();
  if(retry.error)throw retry.error;
  return retry.data||fallback;
 }
 if(error)throw error;
 return data||row;
}

async function syncProfileForUser(u){
 if(!u)return null;
 if(profileSyncPromise&&profileSyncUid===u.id)return profileSyncPromise;
 profileSyncUid=u.id;
 profileSyncPromise=(async()=>{
  const pending=popPendingSignup(u.email);
  const {data:existing}=await sb.from("profiles").select("*").eq("id",u.id).maybeSingle();
  const meta=u.user_metadata||{};
  if(pending){
   let avatarUrl=existing?.avatar_url||"";
   if(pending.avatarDataUrl){
    const blob=dataUrlToBlob(pending.avatarDataUrl);
    avatarUrl=await uploadAvatar(u.id,{blob,dataUrl:pending.avatarDataUrl,ext:pending.avatarExt||"webp"})||avatarUrl;
   }
   const row={
    id:u.id,
    full_name:pending.full_name||existing?.full_name||meta.full_name||"Participant",
    address:pending.address??existing?.address??meta.address??"",
    phone:pending.phone||existing?.phone||meta.phone||"",
    school:pending.school||existing?.school||meta.school||"",
    class:Number(pending.class||existing?.class||meta.class||10),
    avatar_url:avatarUrl,
    facebook_url:pending.facebook_url??existing?.facebook_url??meta.facebook_url??"",
    instagram_url:pending.instagram_url??existing?.instagram_url??meta.instagram_url??"",
    referred_by_ca:pending.ca_code||existing?.referred_by_ca||meta.ca_code||null
   };
   if(row.full_name&&row.phone&&row.school&&row.class>=5&&row.class<=13){
    return await safeUpsertProfile(row);
   }
  }
  if(!existing&&meta.full_name&&meta.phone&&meta.school&&meta.class){
   return await safeUpsertProfile({
    id:u.id,
    full_name:String(meta.full_name).slice(0,100),
    address:String(meta.address||"").slice(0,300),
    phone:String(meta.phone).slice(0,20),
    school:String(meta.school).slice(0,150),
    class:Number(meta.class),
    facebook_url:String(meta.facebook_url||"").slice(0,300),
    instagram_url:String(meta.instagram_url||"").slice(0,300),
    referred_by_ca:meta.ca_code||null
   });
  }
  return existing||null;
 })();
 try{return await profileSyncPromise}finally{profileSyncPromise=null;profileSyncUid=null}
}

function makeAvatarImg(src,alt,box,fallbackNode){
 box.classList.add("sk");
 box.setAttribute("aria-busy","true");
 const img=el("img",{src,alt});
 const clear=()=>{box.classList.remove("sk");box.removeAttribute("aria-busy")};
 img.onload=clear;
 img.onerror=()=>{clear();img.replaceWith(fallbackNode())};
 box.prepend(img);
 if(img.complete&&img.naturalWidth>0)clear();
 return img;
}

function syncHeader(profile){
 document.getElementById("auth-sk")?.remove();
 if(user){
  const name=profile?.full_name||user.user_metadata?.full_name||"Profile";
  const avatar=safeImgUrl(profile?.avatar_url);
  if(btn){btn.hidden=false;btn.disabled=false;btn.textContent="Log out"}
  if(regBtn)regBtn.hidden=true;
  if(chip){
   chip.hidden=false;
   const fb=()=>el("i",{className:"auth-user-fallback",textContent:initialsOf(name)});
   if(avatar){
    chip.replaceChildren(el("span",{textContent:name.split(/\s+/)[0]||name}));
    makeAvatarImg(avatar,name,chip,fb);
   }else{
    chip.classList.remove("sk");chip.removeAttribute("aria-busy");
    chip.replaceChildren(fb(),el("span",{textContent:name.split(/\s+/)[0]||name}));
   }
  }
 }else{
  if(btn){btn.hidden=false;btn.disabled=false;btn.textContent="Log in"}
  if(regBtn)regBtn.hidden=false;
  if(chip){chip.hidden=true;chip.classList.remove("sk");chip.removeAttribute("aria-busy")}
 }
}

window.SITE_CONFIG=window.SITE_CONFIG||{};
window.EVENT_FLAGS=window.EVENT_FLAGS||{};
function syncEventCatalog(rows){for(const row of rows){if(BLOCKED_EVENTS.has(row.slug))continue;let item=EV.find(e=>e[0]===row.slug);if(!CATS.some(c=>c[0]===row.category))continue;if(!item){item=[row.slug,row.name,row.category,"1",row.fee,"TBA",CI[row.category],{}];EV.push(item)}item[1]=row.name;item[2]=row.category;item[3]=row.team_min===row.team_max?String(row.team_min):`${row.team_min}–${row.team_max}`;item[4]=row.fee;item[7]=item[7]||{};if(row.fee!==null)item[7].Fee=row.fee===0?"Free":`৳${row.fee}`;else delete item[7].Fee;window.EVENT_FLAGS[row.slug]=row}}
const referralParam=new URLSearchParams(location.search).get("ca");if(referralParam)sessionStorage.setItem("ca_referral",referralParam);

function ask(title,fields,label,run){
 const d=el("dialog",{className:"askx"}),f=el("form"),msg=el("p");msg.setAttribute("role","alert");
 f.append(el("h3",{textContent:title}));
 const no=el("button",{type:"button",className:"dialog-close",textContent:"×",ariaLabel:"Close",title:"Close",onclick:()=>d.close()});
 f.append(no);
 for(const [name,text,type="text",req=true,value] of fields){
  if(type==="note"){f.append(el("p",{className:"muted",textContent:text}));continue}
  const l=el("label",{textContent:text+" "});
  const i=Array.isArray(type)?el("select"):type==="textarea"?el("textarea"):el("input",{type});
  if(Array.isArray(type))type.forEach(([v,t])=>i.append(new Option(t,v)));
  i.name=name;i.required=req;if(value!==undefined){if(type==="checkbox")i.checked=!!value;else i.value=value}
  l.append(i);f.append(l)}
 const ok=el("button",{className:"btn sm",textContent:label}),paidRegistration=title.startsWith("Register:")&&fields.some(x=>x[0]==="payment_info");let slide=null;
 if(paidRegistration){ok.hidden=true;const range=el("input",{type:"range",min:0,max:100,value:0,step:1,"aria-label":"Slide to confirm paid registration"}),track=el("label",{className:"slide-confirm"},el("span",{textContent:"Slide to confirm registration"}),range);range.oninput=()=>{track.style.setProperty("--slide-progress",range.value+"%");if(+range.value===100){ok.hidden=false;f.requestSubmit();setTimeout(()=>{if(range.isConnected){range.value=0;track.style.setProperty("--slide-progress","0%");ok.hidden=true}},450)}};slide=track}
 const foot=el("div",{className:"pf-dialog-foot"},slide||document.createTextNode(""),ok,msg);
 f.append(foot);d.append(f);document.body.append(d);d.onclose=()=>d.remove();d.showModal();
 f.onsubmit=async e=>{e.preventDefault();
  if(!f.checkValidity()){f.querySelector(":invalid")?.focus();f.reportValidity();return}
  ok.disabled=true;
  const v=Object.fromEntries(new FormData(f));f.querySelectorAll("[type=checkbox]").forEach(c=>v[c.name]=c.checked);
  try{const note=await run(v);if(note)msg.textContent=note;else d.close()}catch(x){msg.textContent=x.message||"Request failed. Check your details and try again."}finally{ok.disabled=false}};
 return d}

const newPassword=()=>ask("Set a new password",[["password","New password (8+ characters)","password"]],"Save password",async v=>{
 if(String(v.password||"").length<8)throw new Error("Password must be at least 8 characters.");
 must(await sb.auth.updateUser({password:v.password}));return "Password saved."});

/* ===== Full Login & Register Pages ===== */
P.login=()=>`<section class="au-page" data-auth-ui="1"><div id="auth-mount" data-auth-mode="login"></div></section>`;
P.register=()=>{const w=when(),f=d=>fmtDhaka(d,{day:"numeric",month:"short",year:"numeric"});return `<section class="au-page au-page-reg su-page" data-auth-ui="1"><div class="su-wrap"><aside class="au-side su-side" aria-label="How registration works"><img class="su-mark" src="/public/icons/mark-transparent.webp" alt=""><p class="eyebrow-n">Join NTC 1.0</p><h2>One account for the whole carnival</h2><ol class="au-steps"><li><b>Create your account</b><span>One account for every event, your team and your certificates.</span></li><li><b>Register for events</b><span>Opens ${f(w.opens)}, closes ${f(w.closes)}.</span></li><li><b>Get confirmed</b><span>Your status and participant ID appear on your profile.</span></li></ol><div class="su-dates"><span><small>Registration opens</small><b>${fmtDhaka(w.opens,{day:"numeric",month:"short"})}</b></span><span><small>Closes</small><b>${fmtDhaka(w.closes,{day:"numeric",month:"short"})}</b></span><span><small>Carnival</small><b>${carnDates().replace(/ \d{4}$/,"")}</b></span></div><div class="au-side-note"><b>Registering on campus?</b><span>The registration desk at SCPSC can create your account and take the fee in cash. It works the same way as online.</span></div><p class="au-side-help">Need help? <a href="#contact">Contact us</a></p></aside><div id="auth-mount" data-auth-mode="register"></div></div></section>`};

function renderSignedInCard(mount){
 const name=currentProfile?.full_name||user.user_metadata?.full_name||user.email;
 mount.replaceChildren(
  el("div",{className:"au-signedin"},
   el("h1",{textContent:name}),
   el("p",{className:"au-reg-sub",textContent:currentProfile?.exam_code?`Participant ID: ${currentProfile.exam_code}`:user.email}),
   el("a",{className:"au-btn au-btn-primary au-btn-full",style:"text-decoration:none",href:"#my",textContent:"Go to my profile"}),
   el("button",{type:"button",className:"au-btn au-btn-ghost au-btn-full","data-auth-control":"1",textContent:"Log out",onclick:signOut})
  )
 );
}

function userPlusSvg(){
 const svg=document.createElementNS("http://www.w3.org/2000/svg","svg");
 svg.setAttribute("width","22");
 svg.setAttribute("height","22");
 svg.setAttribute("viewBox","0 0 24 24");
 svg.setAttribute("fill","none");
 svg.setAttribute("stroke","currentColor");
 svg.setAttribute("stroke-width","1.9");
 svg.setAttribute("aria-hidden","true");
 svg.innerHTML='<path d="M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="8.5" cy="7" r="4"/><line x1="20" y1="8" x2="20" y2="14"/><line x1="23" y1="11" x2="17" y2="11"/>';
 return svg;
}

function mountAuthPage(){
 const mount=document.getElementById("auth-mount");
 if(!mount)return;
 if(user){
  if(pendingEventSlug){const slug=pendingEventSlug;pendingEventSlug=null;location.hash="#ev-"+slug;setTimeout(()=>register(slug),60);return}
  renderSignedInCard(mount);
  return;
 }
 const {Input,PasswordField,AvatarUpload,Button}=window.AuthUI;
 const mode=mount.dataset.authMode==="register"?"register":"login";
 const caCode=new URLSearchParams(location.search).get("ca")||sessionStorage.getItem("ca_referral")||"";
 const pendingEvent=pendingEventSlug?EV.find(e=>e[0]===pendingEventSlug):null;

 if(mode==="login"){
  const formMsg=el("p",{className:"au-form-error",hidden:true});
  formMsg.setAttribute("aria-live","polite");
  const setFormMsg=(msg,kind="error")=>{
   formMsg.className=kind==="success"?"au-form-success":"au-form-error";
   formMsg.textContent=msg||"";
   formMsg.hidden=!msg;
  };

  const identifier=Input({
   id:"login-identifier",
   name:"identifier",
   label:"Email",
   type:"email",
   autocomplete:"email",
   placeholder:"name@example.com",
   validate:v=>{
    const s=v.trim();
    if(!s)return "Enter your email address";
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s)?"":"Enter a valid email address";
   }
  });

  const password=PasswordField({
   id:"login-password",
   name:"password",
   label:"Password",
   autocomplete:"current-password",
   placeholder:"Enter your password",
   validate:v=>v?"":"Enter your password"
  });

  const forgotBtn=el("button",{
   type:"button",
   className:"au-forgot-btn",
   textContent:"Forgot password?",
   onclick:async()=>{
    setFormMsg("");
    const raw=identifier.getValue().trim();
    if(!raw){identifier.setError("Enter your email address");identifier.focus();return}
    if(!identifier.validateNow()){identifier.focus();return}
    forgotBtn.disabled=true;
    try{
     await withLoader(async()=>{
      let targetEmail=raw.toLowerCase();
      if(targetEmail){
       const {error}=await withTimeout(sb.auth.resetPasswordForEmail(targetEmail,{redirectTo:location.origin+location.pathname}),8000);
       if(error)throw error;
      }
     },"Sending reset link…");
     setFormMsg("If an account matches, a reset link has been sent to your email.","success");
    }catch(x){
     setFormMsg((x.message||"Could not send reset email.")+" Try again.");
    }finally{
     forgotBtn.disabled=false;
    }
   }
  });
  forgotBtn.dataset.authControl="1";

  const submitBtn=Button({text:"Log In",type:"submit",variant:"primary",fullWidth:true});

  const form=el("form",{className:"au-login-form",noValidate:true},
   identifier.root,
   password.root,
   el("div",{className:"au-forgot-wrap"},forgotBtn),
   submitBtn.el,
   formMsg
  );

  form.onsubmit=async e=>{
   e.preventDefault();
   setFormMsg("");
   if(window.SITE_DATA_OFFLINE){setFormMsg("Connection unavailable. Try again in a moment.");return}
   const okId=identifier.validateNow();
   const okPw=password.validateNow();
   if(!okId){identifier.focus();return}
   if(!okPw){password.focus();return}

   submitBtn.setLoading(true,"Logging in…");
   try{
    await withLoader(async()=>{
     const rawId=identifier.getValue().trim();
     let email=rawId.toLowerCase();
     const {error}=await withTimeout(sb.auth.signInWithPassword({email,password:password.getValue()}),8000);
     if(error)throw new Error(/invalid login/i.test(error.message)?"Invalid email or password.":error.message);
     if(sessionStorage.getItem("ntc_after_login")==="/admin2k7q"){sessionStorage.removeItem("ntc_after_login");location.replace("/admin2k7q");return}
    },"Logging in…");
   }catch(x){
    setFormMsg(x.message||"Could not log in.");
   }
   submitBtn.setLoading(false);
  };

  const leftCol=el("div",{className:"au-login-col"},
   el("p",{className:"au-login-eyebrow",textContent:"SCPSC National Tech Carnival 1.0"}),el("h1",{className:"au-login-title"},el("span",{textContent:"Welcome"}),el("span",{textContent:" back"})),el("p",{className:"au-login-sub",textContent:"Log in to register for events, see your gate pass and track results."}),
   pendingEvent?el("p",{className:"au-sub-link",textContent:`Log in to register for ${pendingEvent[1]}.`}):null,
   form,
   el("div",{className:"au-login-footer"},
    el("span",{textContent:"New to NTC 1.0?"}),
    el("a",{href:"#register",textContent:"Create an account"})
   )
  );

  const rightArt=el("div",{className:"au-login-art"},
   el("img",{src:"public/images/login-desk.webp",alt:"Developer working at a desk at night",width:1152,height:864})
  );

  const loginShell=el("div",{className:"au-login-shell"},leftCol,rightArt);
  mount.replaceChildren(loginShell);
  /* Backdrop click closes the login view. Both press and release must be outside the shell,
     so selecting text inside a field and releasing outside does not dismiss it. */
  const loginPage=mount.closest(".au-page")||mount;let pressedOutside=false;
  loginPage.onpointerdown=e=>{pressedOutside=!loginShell.contains(e.target)};
  loginPage.onclick=e=>{if(!pressedOutside||loginShell.contains(e.target))return;pressedOutside=false;const back=pendingEventSlug;pendingEventSlug=null;location.hash=back?"#ev-"+back:"#home"};
  requestAnimationFrame(()=>identifier.focus());
  return;
 }

 /* ===== Frameless Registration Page ===== */
 const formMsg=el("p",{className:"au-form-error",hidden:true});
 formMsg.setAttribute("aria-live","polite");
 const setFormMsg=(msg,kind="error")=>{
  formMsg.className=kind==="success"?"au-form-success":"au-form-error";
  formMsg.textContent=msg||"";
  formMsg.hidden=!msg;
 };

 const fullName=Input({
  id:"reg-name",
  name:"full_name",
  label:"Full Name",
  required:true,
  type:"text",
  autocomplete:"name",
  placeholder:"Enter your full name",
  validate:v=>{
   const s=v.trim();
   if(s.length<2)return "Enter your full name";
   if(s.length>100)return "Keep name under 100 characters";
   return "";
  }
 });

 const addressField=Input({
  id:"reg-address",
  name:"address",
  label:"Address",
  required:true,
  type:"text",
  autocomplete:"street-address",
  placeholder:"Enter your present address",
  validate:v=>{
   const s=v.trim();
   if(s.length<3)return "Enter your address";
   if(s.length>300)return "Keep address under 300 characters";
   return "";
  }
 });

 const avatar=AvatarUpload({
  id:"reg-picture",
  label:"Upload Profile Picture",
  hint:"JPG/PNG",
  processFile:processAvatarFile,
  validate:f=>f?"":"Upload your profile picture"
 });

 const emailField=Input({
  id:"reg-email",
  name:"email",
  label:"Email ID",
  required:true,
  type:"email",
  autocomplete:"email",
  placeholder:"name@example.com",
  validate:v=>/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim())?"":"Enter a valid email address"
 });

 const phone=Input({
  id:"reg-phone",
  name:"phone",
  label:"Mobile Number",
  required:true,
  type:"tel",
  autocomplete:"tel",
  placeholder:"01712345678",
  validate:v=>{
   const s=v.trim();
   if(!s||normalizePhone(s).length<7||s.length>20)return "Enter a valid mobile number";
   return "";
  }
 });

 const school=Input({
  id:"reg-school",
  name:"school",
  label:"School / Institution",
  required:true,
  type:"text",
  autocomplete:"organization",
  placeholder:"School or college name",
  validate:v=>{
   const s=v.trim();
   if(s.length<2)return "Enter your school or institution";
   if(s.length>150)return "Keep institution name under 150 characters";
   return "";
  }
 });

 const classField=Input({
  id:"reg-class",
  name:"class",
  label:"Class",
  required:true,
  options:[["","Select class"],...[5,6,7,8,9,10,11,12].map(n=>[String(n),"Class "+n])],
  validate:v=>{
   const n=Number(v);
   return Number.isInteger(n)&&n>=5&&n<=13?"":"Select your class";
  }
 });

 const facebook=Input({
  id:"reg-facebook",
  name:"facebook_url",
  label:"Facebook Link",
  required:false,
  type:"text",
  placeholder:"https://facebook.com/username",
  validate:v=>{
   if(!v.trim())return "";
   try{normalizeSocialUrl(v,"Facebook");return ""}catch{return "Enter a valid Facebook link or handle"}
  }
 });

 const caRef=Input({
  id:"reg-ca-ref",
  name:"ca_reference",
  label:"CA Reference (Keep blank if none)",
  required:false,
  type:"text",
  value:caCode||"",
  placeholder:"e.g. CA123",
  validate:v=>{
   const s=v.trim();
   if(!s)return "";
   return /^[A-Za-z0-9_-]{3,24}$/.test(s)?"":"Enter a valid CA code or leave blank";
  }
 });

 let confirmPassword=null;
 const password=PasswordField({
  id:"reg-password",
  name:"password",
  label:"Password",
  required:true,
  autocomplete:"new-password",
  placeholder:"At least 8 characters",
  validate:v=>v.length>=8?"":"Use at least 8 characters",
  onChange:()=>{
   if(confirmPassword&&confirmPassword.getValue())confirmPassword.validateNow();
  }
 });

 confirmPassword=PasswordField({
  id:"reg-confirm-password",
  name:"confirm_password",
  label:"Confirm Password",
  required:true,
  autocomplete:"new-password",
  placeholder:"Re-enter password",
  validate:v=>{
   if(!v)return "Confirm your password";
   return v===password.getValue()?"":"Passwords do not match";
  }
 });

 const confirmCheck=el("input",{id:"reg-confirm-accuracy",type:"checkbox",name:"accuracy_confirmed"});
 confirmCheck.dataset.noSwitch="1";
 const confirmErr=el("p",{id:"reg-confirm-error",className:"au-error",hidden:true});
 confirmErr.setAttribute("aria-live","polite");
 confirmCheck.addEventListener("change",()=>{if(confirmCheck.checked)confirmErr.hidden=true});

 const submitBtn=Button({text:"Register",type:"submit",variant:"primary"});
 submitBtn.el.classList.add("au-reg-cta");

 /* v2: step-by-step sign-up — same fields, same checks, same submit */
 const SU_STEPS=[["About you","Name, address and photo"],["School & contact","How we reach you"],["Password","Secure and confirm"]];
 const stepFields=[[fullName,addressField,avatar],[emailField,phone,school,classField,facebook,caRef],[password,confirmPassword]];
 const suBar=el("ol",{className:"su-steps"},...SU_STEPS.map((x,i)=>el("li",{},el("i",{textContent:String(i+1)}),el("span",{},el("b",{textContent:x[0]}),el("small",{textContent:x[1]})))));
 const suFill=el("div",{className:"su-fill"},el("i"));
 const review=el("dl",{className:"su-review"});
 const editLink=i=>{const b=el("button",{type:"button",className:"su-edit",textContent:"Edit"});b.onclick=()=>showStep(i);return b};
 const panes=[
  el("fieldset",{className:"su-pane"},el("legend",{className:"su-legend",textContent:"Tell us about you"}),el("div",{className:"au-top-asym"},el("div",{className:"au-top-left"},fullName.root,addressField.root),avatar.root)),
  el("fieldset",{className:"su-pane"},el("legend",{className:"su-legend",textContent:"School and contact details"}),el("div",{className:"au-reg-grid"},emailField.root,phone.root,school.root,classField.root,facebook.root,caRef.root)),
  el("fieldset",{className:"su-pane"},el("legend",{className:"su-legend",textContent:"Set your password"}),el("div",{className:"au-reg-grid"},password.root,confirmPassword.root),el("div",{className:"su-review-wrap"},el("div",{className:"su-review-h"},el("h3",{textContent:"Check your details"})),review),
   el("div",{className:"au-confirm-wrap"},el("label",{className:"au-confirm-check",htmlFor:"reg-confirm-accuracy"},confirmCheck,el("span",{textContent:"I have thoroughly reviewed all the provided data and confirm that it is entirely accurate."})),confirmErr))
 ];
 const backBtn=el("button",{type:"button",className:"btn o su-back",textContent:"← Back"});
 const nextBtn=el("button",{type:"submit",className:"btn neon su-next",textContent:"Continue →"});
 let step=0;
 const fillReview=()=>{const cls=classField.getValue(),rows=[["Name",fullName.getValue().trim(),0],["Address",addressField.getValue().trim(),0],["Photo",avatar.getFile?.()?"Added":"—",0],["Email",emailField.getValue().trim(),1],["Mobile",phone.getValue().trim(),1],["School",school.getValue().trim(),1],["Class",cls==="13"?"University":cls?"Class "+cls:"",1]];if(facebook.getValue().trim())rows.push(["Facebook",facebook.getValue().trim(),1]);if(caRef.getValue().trim())rows.push(["CA reference",caRef.getValue().trim().toUpperCase(),1]);
  review.replaceChildren(...rows.flatMap(([k,v,i])=>[el("dt",{textContent:k}),el("dd",{},el("span",{textContent:v||"—"}),editLink(i))]))};
 const showStep=(i,focus=true)=>{step=i;panes.forEach((pn,j)=>pn.hidden=j!==i);[...suBar.children].forEach((li,j)=>{li.className=j<i?"done":j===i?"now":"";li.toggleAttribute("aria-current",j===i)});suFill.style.setProperty("--p",(i/(panes.length-1)*100)+"%");
  backBtn.hidden=i===0;nextBtn.hidden=i===panes.length-1;submitBtn.el.hidden=i!==panes.length-1;setFormMsg("");if(i===panes.length-1)fillReview();
  const top=suBar.getBoundingClientRect().top;if(top<70)scrollTo({top:scrollY+top-100,behavior:"smooth"});
  if(focus&&matchMedia("(hover:hover)").matches)stepFields[i][0].focus?.()};
 const form=el("form",{className:"au-reg-form su-form",noValidate:true},
  el("div",{className:"su-progress"},suBar,suFill),
  ...panes,
  el("div",{className:"au-reg-footer su-foot"},
   el("div",{className:"su-btns"},backBtn,nextBtn,submitBtn.el),
   formMsg,
   el("p",{className:"au-sub-link"},document.createTextNode("Already have an account? "),el("a",{href:"#login",textContent:"Log in"}))
  )
 );
 backBtn.onclick=()=>showStep(Math.max(0,step-1));

 form.onsubmit=async e=>{
  e.preventDefault();
  setFormMsg("");
  if(step<panes.length-1){const bad=stepFields[step].map(f=>[f,f.validateNow()]).find(x=>!x[1])?.[0];if(bad){bad.focus?.();return}showStep(step+1);return}
  if(window.SITE_DATA_OFFLINE){setFormMsg("Connection unavailable. Try again in a moment.");return}

  const checks=[
   [fullName,fullName.validateNow()],
   [addressField,addressField.validateNow()],
   [avatar,avatar.validateNow()],
   [emailField,emailField.validateNow()],
   [phone,phone.validateNow()],
   [school,school.validateNow()],
   [classField,classField.validateNow()],
   [facebook,facebook.validateNow()],
   [caRef,caRef.validateNow()],
   [password,password.validateNow()],
   [confirmPassword,confirmPassword.validateNow()]
  ];
  const firstBad=checks.find(([,ok])=>!ok);
  if(firstBad){
   const at=stepFields.findIndex(g=>g.includes(firstBad[0]));if(at>=0&&at!==step)showStep(at,false);
   firstBad[0].focus?.();
   return;
  }
  if(!confirmCheck.checked){
   confirmErr.textContent="Please confirm that your details are accurate";
   confirmErr.hidden=false;
   confirmCheck.focus();
   return;
  }

  const nameVal=fullName.getValue().trim();
  const addressVal=addressField.getValue().trim();
  const phoneVal=phone.getValue().trim();
  const emailVal=emailField.getValue().trim().toLowerCase();
  const schoolVal=school.getValue().trim();
  const classVal=Number(classField.getValue());
  const fbVal=normalizeSocialUrl(facebook.getValue(),"Facebook");
  const caVal=caRef.getValue().trim().toUpperCase()||null;
  const pwVal=password.getValue();
  const processed=avatar.getFile();

  submitBtn.setLoading(true,"Creating account…");
  try{
   const res=await withLoader(async()=>{
    const {data:phoneFree,error:phoneErr}=await withTimeout(sb.rpc("check_phone_available",{p_phone:phoneVal}),8000);
    if(!phoneErr&&phoneFree===false)return {phoneTaken:true};

    savePendingSignup(emailVal,{
     full_name:nameVal,address:addressVal,phone:phoneVal,school:schoolVal,class:classVal,
     facebook_url:fbVal,instagram_url:"",ca_code:caVal,
     avatarDataUrl:processed.dataUrl,avatarExt:processed.ext
    });

    const {data,error}=await withTimeout(sb.auth.signUp({
     email:emailVal,
     password:pwVal,
     options:{
      data:{
       full_name:nameVal,address:addressVal,phone:phoneVal,school:schoolVal,class:classVal,
       facebook_url:fbVal,instagram_url:"",
       ca_code:caVal
      }
     }
    }),8000);
    if(error){popPendingSignup(emailVal);throw error}
    if(data.session&&data.user){
     const synced=await syncProfileForUser(data.user);
     return {data,synced};
    }
    return {data};
   },"Creating account…");
   if(res?.phoneTaken){
    phone.setError("This mobile number is already registered");
    phone.focus();
    submitBtn.setLoading(false);
    return;
   }
   if(res?.data?.session&&res?.data?.user){
    currentProfile=res.synced;
    syncHeader(currentProfile);
    if(pendingEventSlug){const slug=pendingEventSlug;pendingEventSlug=null;location.hash="#ev-"+slug;setTimeout(()=>register(slug),80)}
    else location.hash="#my";
   }else{
    setFormMsg(`Check ${emailVal} to confirm your email, then log in.`,"success");
   }
  }catch(x){
   setFormMsg(x.message||"Could not create account.");
  }
  submitBtn.setLoading(false);
 };

 const shell=el("div",{className:"au-reg-shell"},
  el("header",{className:"au-reg-head",style:"position:static;padding:0;background:none"},
   el("div",{className:"au-reg-title-row"},
    el("div",{className:"au-reg-icon"},userPlusSvg()),
    el("div",{},
     el("span",{className:"au-reg-kicker",textContent:"SCPSC National Tech Carnival 1.0"}),
     el("h1",{className:"au-reg-title",textContent:"Create your account"})
    )
   ),
   el("p",{className:"au-reg-sub",textContent:pendingEvent
    ?`Fill in accurate details to register for ${pendingEvent[1]}.`
    :"Three short steps. It takes about two minutes."})
  ),
  form
 );

 mount.replaceChildren(shell);
 showStep(0,false);
 requestAnimationFrame(()=>{if(matchMedia("(hover:hover)").matches)fullName.focus()});
}

/* ===== Gate Pass QR Helpers ===== */
let qrLoadPromise=null;
function ensureQrCode(){
 if(typeof window.qrcode==="function")return Promise.resolve();
 if(qrLoadPromise)return qrLoadPromise;
 qrLoadPromise=new Promise((resolve,reject)=>{
  const s=document.createElement("script");
  s.src="src/js/vendor/qrcode.min.js";
  s.onload=()=>typeof window.qrcode==="function"?resolve():reject(new Error("QR library unavailable"));
  s.onerror=()=>{qrLoadPromise=null;reject(new Error("Could not load QR generator"))};
  document.head.append(s);
 });
 return qrLoadPromise;
}

function buildQrCanvas(text,targetPx=200,quietModules=3){
 if(typeof window.qrcode!=="function")return null;
 const qr=window.qrcode(0,"M");
 qr.addData(String(text||""));
 qr.make();
 const count=qr.getModuleCount();
 const totalModules=count+quietModules*2;
 const cell=Math.max(3,Math.floor(targetPx/totalModules));
 const size=totalModules*cell;
 const canvas=document.createElement("canvas");
 canvas.width=size;
 canvas.height=size;
 const ctx=canvas.getContext("2d");
 ctx.fillStyle="#ffffff";
 ctx.fillRect(0,0,size,size);
 ctx.fillStyle="#000000";
 for(let r=0;r<count;r++){
  for(let c=0;c<count;c++){
   if(qr.isDark(r,c)){
    ctx.fillRect((c+quietModules)*cell,(r+quietModules)*cell,cell,cell);
   }
  }
 }
 return canvas;
}

async function downloadGatePassPng(pass){
 if(!pass?.gate_pass_code)return;
 try{await ensureQrCode()}catch(x){window.GlassUI?.toast?.(x.message||"Could not load QR generator. Try again.");return}
 const qrCanvas=buildQrCanvas(pass.gate_pass_code,340,3);
 if(!qrCanvas)return;
 const W=680,H=900,c=document.createElement("canvas");
 c.width=W;c.height=H;
 const ctx=c.getContext("2d");

 ctx.fillStyle="#070c08";
 ctx.fillRect(0,0,W,H);

 ctx.strokeStyle="rgba(46,216,84,0.65)";
 ctx.lineWidth=3;
 ctx.strokeRect(20,20,W-40,H-40);

 ctx.fillStyle="#2ed854";
 ctx.font="700 18px Sora, Inter, sans-serif";
 ctx.textAlign="center";
 ctx.fillText("SCPSC NATIONAL TECH CARNIVAL 2027",W/2,66);

 ctx.fillStyle="#f2f5f3";
 ctx.font="700 32px Sora, Inter, sans-serif";
 ctx.fillText("PERSONAL GATE PASS",W/2,108);

 const segs=Array.isArray(pass.segments)?pass.segments:[];
 const segText=segs.length?segs.map(s=>s.event_name||s.event_slug).join(" · "):String(pass.event_name||pass.event_slug||"Participant Pass");
 ctx.fillStyle="rgba(46,216,84,0.12)";
 ctx.fillRect(48,134,W-96,108);
 ctx.fillStyle="#f2f5f3";
 ctx.font="700 22px Sora, Inter, sans-serif";
 const subLine=[pass.participant_name||"Participant",pass.exam_code?"ID "+pass.exam_code:""].filter(Boolean).join(" · ");
 ctx.fillText(subLine.slice(0,48),W/2,168);
 ctx.fillStyle="#a9b8ad";
 ctx.font="500 15px Inter, sans-serif";
 ctx.fillText(segText.slice(0,64),W/2,200);
 if(segText.length>64)ctx.fillText(segText.slice(64,126)+(segText.length>126?"…":""),W/2,224);

 const qrSize=340,qx=(W-qrSize)/2,qy=272;
 ctx.fillStyle="#ffffff";
 ctx.fillRect(qx-18,qy-18,qrSize+36,qrSize+36);
 ctx.drawImage(qrCanvas,qx,qy,qrSize,qrSize);

 ctx.fillStyle="#2ed854";
 ctx.font="700 28px monospace";
 ctx.fillText(pass.gate_pass_code,W/2,qy+qrSize+66);

 ctx.fillStyle="#c7d2cb";
 ctx.font="500 16px Inter, sans-serif";
 ctx.fillText([pass.school,classLabel(pass.class)].filter(Boolean).join(" · ").slice(0,54),W/2,qy+qrSize+102);

 ctx.fillStyle="#2ed854";
 ctx.font="700 16px Inter, sans-serif";
 ctx.fillText("PERSONAL DAILY PASS · MAX 1 SCAN PER DAY",W/2,H-54);

 const a=document.createElement("a");
 a.href=c.toDataURL("image/png");
 a.download=`gate-pass-${pass.exam_code||"participant"}-${pass.gate_pass_code}.png`;
 a.click();
}

async function openGatePassModal(pass,justRegistered=false){
 if(!pass)return;
 const d=el("dialog",{className:"gate-pass-dialog"});
 const closeBtn=el("button",{type:"button",className:"dialog-close",textContent:"×",ariaLabel:"Close",title:"Close",onclick:()=>d.close()});
 const isScannedToday=!!pass.scanned_today||(!!pass.gate_pass_used_at&&!pass.segments);
 const isRejected=pass.status==="rejected";
 const segs=Array.isArray(pass.segments)?pass.segments:[];
 const qrWrap=el("div",{className:"gate-pass-qr-frame"+(isScannedToday?" is-used":"")});

 if(!isRejected&&pass.gate_pass_code){
  try{await ensureQrCode()}catch{}
  const qrCanvas=buildQrCanvas(pass.gate_pass_code,240,3);
  if(qrCanvas)qrWrap.append(qrCanvas);
  else qrWrap.textContent=pass.gate_pass_code;
 }

 const actions=el("div",{className:"gate-pass-actions"});
 if(!isRejected&&pass.gate_pass_code){
  actions.append(
   el("button",{type:"button",className:"btn sm",textContent:"Download Pass PNG",onclick:async e=>{const b=e.currentTarget;b.disabled=true;try{await downloadGatePassPng(pass)}finally{if(b.isConnected)b.disabled=false}}}),
   el("button",{type:"button",className:"btn o sm",textContent:"Copy Pass Code",onclick:async e=>{try{await navigator.clipboard.writeText(pass.gate_pass_code);e.currentTarget.textContent="Copied!";setTimeout(()=>{if(e.currentTarget)e.currentTarget.textContent="Copy Pass Code"},1400)}catch{}}})
  );
 }
 if(justRegistered){
  actions.append(el("a",{className:"btn o sm",href:"#my",textContent:"Go to My Gate Passes",onclick:()=>d.close()}));
 }

 const statusBadge=el("span",{
  className:"gate-pass-badge "+(isRejected?"is-rejected":isScannedToday?"is-used":"is-active"),
  textContent:isRejected?"Inactive":isScannedToday?"Scanned today (1/1)":"Active · 0/1 today"
 });

 const segList=segs.length
  ?el("ul",{className:"gate-pass-segs"},...segs.map(s=>el("li",{textContent:`${s.event_name||s.event_slug}${s.team_name?" ("+s.team_name+")":""}${s.status==="pending"?" · Pending":""}`})))
  :null;

 d.append(
  closeBtn,
  el("div",{className:"gate-pass-modal-head"},
   el("span",{className:"gate-pass-kicker",textContent:justRegistered?"REGISTRATION SAVED · PERSONAL GATE PASS":"PERSONAL PARTICIPANT GATE PASS"}),
   el("h3",{textContent:segs.length?`Personal Pass · ${segs.length} segment${segs.length===1?"":"s"}`:(pass.event_name||pass.event_slug||"Personal Gate Pass")}),
   statusBadge
  ),
  isRejected
   ?el("p",{className:"muted",textContent:"No active registration on this pass."})
   :el("div",{className:"gate-pass-modal-body"},
     qrWrap,
     el("div",{className:"gate-pass-code-pill",textContent:pass.gate_pass_code||"Pending code"}),
     el("p",{className:"gate-pass-meta",textContent:`${pass.participant_name||"Participant"}${pass.exam_code?" · ID "+pass.exam_code:""}${pass.school?" · "+pass.school:""}`}),
     segList,
     el("p",{className:"gate-pass-warning",textContent:isScannedToday?`Scanned today (${pass.today_dhaka||"Dhaka"})${pass.today_scan?.scanned_at?" at "+new Date(pass.today_scan.scanned_at).toLocaleTimeString():""}. Valid again tomorrow.`:"Show this single personal QR code at the gate. Allowed once per day across all carnival days."})
   ),
  actions
 );
 document.body.append(d);
 d.onclose=()=>d.remove();
 d.showModal();
}

function pfEmpty(text,actions=[]){
 return el("div",{className:"pf-empty"},el("p",{textContent:text}),actions.length?el("div",{className:"pf-empty-actions"},...actions):null);
}

function pfChip(status,text){
 const s=String(status||"").toLowerCase();
 const cls=s==="approved"||s==="active"?"is-approved":s==="rejected"||s==="revoked"?"is-rejected":s==="used"?"is-used":"is-pending";
 return el("span",{className:"pf-chip "+cls,textContent:text});
}

function setPfTab(key,save=true){
 const keys=["passes","events","apply","certificates","alerts"];
 const active=keys.includes(key)?key:"events";
 const tabs=[...document.querySelectorAll("[data-pf-tab]")];
 tabs.forEach(t=>{
  const on=t.dataset.pfTab===active;
  t.setAttribute("aria-selected",String(on));
  t.tabIndex=on?0:-1;
  const panel=document.getElementById("pf-panel-"+t.dataset.pfTab);
  if(panel)panel.hidden=!on;
 });
 if(save){try{sessionStorage.setItem("pf_tab",active)}catch{}}
}

function bindPfTabs(){
 const list=document.getElementById("pf-tablist");
 if(!list||list.dataset.bound)return;
 list.dataset.bound="1";
 list.addEventListener("click",e=>{
  const tab=e.target.closest("[data-pf-tab]");
  if(tab)setPfTab(tab.dataset.pfTab,true);
 });
 list.addEventListener("keydown",e=>{
  const tabs=[...list.querySelectorAll("[data-pf-tab]")];
  const i=tabs.indexOf(document.activeElement);
  if(i<0)return;
  let next=-1;
  if(e.key==="ArrowRight")next=(i+1)%tabs.length;
  else if(e.key==="ArrowLeft")next=(i-1+tabs.length)%tabs.length;
  else if(e.key==="Home")next=0;
  else if(e.key==="End")next=tabs.length-1;
  if(next<0)return;
  e.preventDefault();
  tabs[next].focus();
  setPfTab(tabs[next].dataset.pfTab,true);
 });
}

function updateAlertsCount(items){
 const badge=document.getElementById("pf-alerts-count");
 if(!badge)return;
 const unread=(items||[]).filter(n=>!n.read_at).length;
 badge.textContent=String(unread);
 badge.hidden=unread===0;
}

/* ===== Volunteer Gate Pass (approved volunteers only) ===== */
function buildVolunteerPass(rpcData,vol,me){
 const EVENT_NAME="SCPSC National Tech Carnival 2027";
 if(rpcData&&rpcData.found&&rpcData.pass_id)return {...rpcData,_volunteer:true,event_name:EVENT_NAME};
 if(vol&&vol.status==="approved"&&vol.pass_id&&me)return {found:true,status:"approved",pass_id:vol.pass_id,full_name:me.full_name,exam_code:me.exam_code,school:me.school,school_id:vol.school_id||"",tshirt_size:vol.tshirt_size,contact_number:vol.contact_number||vol.phone||"",assigned_department:vol.assigned_department,assigned_shift:vol.assigned_shift,kit_issued:vol.kit_issued,_volunteer:true,event_name:EVENT_NAME};
 return null;
}
function volLogoRow(compact=false){
 const row=el("div",{className:"vol-pass-logos"+(compact?" is-compact":"")});
 (typeof LOGOS!=="undefined"?LOGOS:[]).forEach(l=>{
  const im=el("img",{src:l.src,alt:l.alt,width:44,height:44,loading:"lazy"});
  im.onerror=()=>im.remove();
  row.append(el("span",{className:"vol-pass-logo",title:l.label},im,el("small",{textContent:l.label})));
 });
 return row;
}
function buildVolunteerPassCard(pass){
 const row=(k,v)=>el("div",{className:"vol-pass-row"},el("dt",{textContent:k}),el("dd",{textContent:v||"—"}));
 const qrBox=el("div",{className:"vol-pass-qr gate-pass-qr-frame"});
 const card=el("article",{className:"vol-pass-card"},
  volLogoRow(),
  el("div",{className:"vol-pass-head"},el("span",{className:"gate-pass-kicker",textContent:"Volunteer Gate Pass"}),pfChip("approved","VOLUNTEER")),
  el("h3",{className:"vol-pass-event",textContent:pass.event_name||"SCPSC National Tech Carnival 2027"}),
  el("dl",{className:"vol-pass-details"},
   row("Full name",pass.full_name),
   row("School ID",pass.school_id),
   row("T-shirt size",pass.tshirt_size),
   row("Contact number",pass.contact_number),
   el("div",{className:"vol-pass-row"},el("dt",{textContent:"Pass ID"}),el("dd",{className:"vol-pass-id",textContent:pass.pass_id||"—"})),
   pass.assigned_department?row("Department",pass.assigned_department):null,
   pass.assigned_shift?row("Shift",pass.assigned_shift):null,
   row("Venue","Savar Cantonment Public School and College, Savar, Dhaka"),
   row("Dates","4–6 Feb 2027"),
   row("Entry scans",`${Number(pass.total_scans||0)} / ${Number(pass.max_scans||3)}${pass.scanned_today?" (checked in today)":""}`)
  ),
  el("div",{className:"vol-pass-qrwrap"},qrBox),
  el("p",{className:"gate-pass-warning",textContent:"Show this QR code at the gate. Approved volunteer passes allow up to 3 total scans (1 per day)."})
 );
 card._qrBox=qrBox;
 return card;
}
async function fillVolQr(qrBox,code,size=240){
 try{await ensureQrCode()}catch{}
 const c=buildQrCanvas(code,size,3);
 if(c)qrBox.append(c);else qrBox.textContent=code;
}
async function openVolunteerPassModal(pass){
 if(!pass?.pass_id)return;
 const d=el("dialog",{className:"pf-dialog vol-pass-dialog"});
 const closeBtn=el("button",{type:"button",className:"dialog-close",textContent:"×",ariaLabel:"Close",title:"Close",onclick:()=>d.close()});
 const card=buildVolunteerPassCard(pass);
 const actions=el("div",{className:"gate-pass-actions vol-pass-actions"},
  el("button",{type:"button",className:"btn sm",textContent:"Download Pass PNG",onclick:async e=>{const b=e.currentTarget;b.disabled=true;try{await downloadVolunteerPassPng(pass)}finally{if(b.isConnected)b.disabled=false}}}),
  el("button",{type:"button",className:"btn o sm",textContent:"Print",onclick:()=>window.print()}),
  el("button",{type:"button",className:"btn o sm",textContent:"Copy Pass ID",onclick:async e=>{try{await navigator.clipboard.writeText(pass.pass_id);e.currentTarget.textContent="Copied!";setTimeout(()=>{if(e.currentTarget)e.currentTarget.textContent="Copy Pass ID"},1400)}catch{}}})
 );
 d.append(closeBtn,card,actions);
 document.body.append(d);
 d.onclose=()=>d.remove();
 d.showModal();
 fillVolQr(card._qrBox,pass.pass_id,240);
}
async function downloadVolunteerPassPng(pass){
 if(!pass?.pass_id)return;
 try{await ensureQrCode()}catch(x){window.GlassUI?.toast?.(x.message||"Could not load QR generator. Try again.");return}
 const qrCanvas=buildQrCanvas(pass.pass_id,340,3);
 if(!qrCanvas)return;
 const loadLogo=l=>new Promise(res=>{const im=new Image();im.onload=()=>res(im);im.onerror=()=>res(null);im.src=l.src});
 const logoImgs=(await Promise.all((typeof LOGOS!=="undefined"?LOGOS:[]).map(loadLogo))).filter(Boolean);
 const W=760,H=1020,c=document.createElement("canvas");
 c.width=W;c.height=H;
 const ctx=c.getContext("2d");
 ctx.fillStyle="#070c08";ctx.fillRect(0,0,W,H);
 ctx.strokeStyle="rgba(46,216,84,0.65)";ctx.lineWidth=3;ctx.strokeRect(20,20,W-40,H-40);
 let lx=40;const logoH=56,logoGap=18,logoWs=logoImgs.map(im=>Math.min(im.width/im.height*logoH,150));
 const totalLogoW=logoWs.reduce((a,b)=>a+b,0)+logoGap*(logoImgs.length-1||0);
 lx=(W-totalLogoW)/2;
 logoImgs.forEach((im,i)=>{ctx.drawImage(im,lx,34,logoWs[i],logoH);lx+=logoWs[i]+logoGap});
 ctx.textAlign="center";
 ctx.fillStyle="#2ed854";ctx.font="700 18px Sora, Inter, sans-serif";
 ctx.fillText("SCPSC NATIONAL TECH CARNIVAL 2027",W/2,132);
 ctx.fillStyle="#f2f5f3";ctx.font="700 34px Sora, Inter, sans-serif";
 ctx.fillText("VOLUNTEER GATE PASS",W/2,176);
 const lines=[[ "Full name",pass.full_name],["School ID",pass.school_id],["T-shirt size",pass.tshirt_size],["Contact number",pass.contact_number],["Department",pass.assigned_department],["Shift",pass.assigned_shift]].filter(x=>x[1]);
 ctx.font="500 19px Inter, sans-serif";ctx.textAlign="left";
 lines.forEach(([k,v],i)=>{ctx.fillStyle="#a9b8ad";ctx.fillText(k+":",70,232+i*30);ctx.fillStyle="#f2f5f3";ctx.fillText(String(v),250,232+i*30)});
 ctx.textAlign="center";
 const qrSize=300,qx=(W-qrSize)/2,qy=232+lines.length*30+24;
 ctx.fillStyle="#ffffff";ctx.fillRect(qx-18,qy-18,qrSize+36,qrSize+36);
 ctx.drawImage(qrCanvas,qx,qy,qrSize,qrSize);
 ctx.fillStyle="#2ed854";ctx.font="700 27px monospace";
 ctx.fillText(pass.pass_id,W/2,qy+qrSize+64);
 ctx.fillStyle="#c7d2cb";ctx.font="500 16px Inter, sans-serif";
 ctx.fillText("Savar Cantonment Public School and College, Savar, Dhaka",W/2,H-72);
 ctx.fillStyle="#2ed854";ctx.font="700 16px Inter, sans-serif";
 ctx.fillText("4–6 FEB 2027 · VOLUNTEER",W/2,H-44);
 const a=document.createElement("a");
 a.href=c.toDataURL("image/png");
 a.download=`volunteer-gate-pass-${pass.pass_id}.png`;
 a.click();
}
function volunteerTicketCard(pass){
 const totalScans=Number(pass.total_scans||0),maxScans=Number(pass.max_scans||3),scannedToday=!!pass.scanned_today;
 const card=el("article",{className:"pf-ticket is-active"});
 const body=el("div",{className:"pf-ticket-body"},
  volLogoRow(true),
  el("div",{className:"pf-ticket-head"},el("h3",{textContent:"Volunteer Gate Pass"}),pfChip(totalScans>=maxScans?"rejected":scannedToday?"approved":"pending",`VOLUNTEER · ${totalScans}/${maxScans} SCANS`)),
  el("p",{className:"pf-ticket-meta",textContent:pass.event_name||"SCPSC National Tech Carnival 2027"}),
  el("p",{className:"pf-ticket-meta",textContent:`${pass.full_name||"Volunteer"} · School ID ${pass.school_id||"—"}`}),
  el("p",{className:"pf-ticket-meta",textContent:`T-shirt: ${pass.tshirt_size||"—"} · ${pass.contact_number||""}`}),
  el("p",{className:"pf-ticket-meta",textContent:totalScans>=maxScans?"All 3 entry scans used":scannedToday?`Checked in today · ${totalScans}/${maxScans} scans used`:`Ready for entry today (${totalScans}/${maxScans} scans used)`}),
  el("div",{className:"pf-ticket-code",textContent:pass.pass_id})
 );
 const showBtn=el("button",{type:"button",className:"pf-btn is-sm",textContent:"Show QR",onclick:async()=>{showBtn.disabled=true;try{await openVolunteerPassModal(pass)}finally{if(showBtn.isConnected)showBtn.disabled=false}}});
 const dlBtn=el("button",{type:"button",className:"pf-btn is-outline is-sm",textContent:"Download",onclick:async()=>{dlBtn.disabled=true;try{await downloadVolunteerPassPng(pass)}finally{if(dlBtn.isConnected)dlBtn.disabled=false}}});
 const prBtn=el("button",{type:"button",className:"pf-btn is-outline is-sm",textContent:"Print",onclick:async()=>{await openVolunteerPassModal(pass);setTimeout(()=>window.print(),350)}});
 body.append(el("div",{className:"pf-ticket-actions"},showBtn,dlBtn,prBtn));
 card.append(body);
 const qrBox=el("div",{className:"pf-qr-box"});
 const canvas=buildQrCanvas(pass.pass_id,132,2);
 if(canvas)qrBox.append(canvas);
 else{qrBox.classList.add("sk");qrBox.setAttribute("aria-busy","true");fillVolQr(qrBox,pass.pass_id,132).then(()=>{qrBox.classList.remove("sk");qrBox.removeAttribute("aria-busy")})}
 card.append(el("div",{className:"pf-ticket-stub"},qrBox));
 return card;
}

function renderGatePasses(passes,hasProfile,volunteerPass=null,volunteerStatus=null,personPass=null){
 const host=document.getElementById("my-gate-passes");
 if(!host)return;
 if(!user){host.replaceChildren();return}
 if(!hasProfile){
  host.replaceChildren(pfEmpty("Finish your profile to join events.",[el("button",{type:"button",className:"pf-btn",textContent:"Complete profile",onclick:()=>profile(showMine)})]));
  return;
 }
 const activeSegments=personPass?.segments||(passes||[]).filter(p=>p.status!=="rejected");
 const hasUnified=!!personPass?.gate_pass_code&&activeSegments.length>0;
 if(!activeSegments.length&&!passes?.length&&!volunteerPass){
  if(volunteerStatus&&volunteerStatus!=="approved"){
   const lbl={pending:"Pending",shortlisted:"Shortlisted",rejected:"Rejected",revoked:"Revoked"}[volunteerStatus]||volunteerStatus;
   host.replaceChildren(pfEmpty(`Volunteer application: ${lbl}. Your Volunteer Gate Pass will appear here once your application is approved.`,[el("button",{type:"button",className:"pf-btn is-outline",textContent:"View application",onclick:()=>setPfTab("apply")})]));
  }else{
   host.replaceChildren(pfEmpty("Your entry pass appears here after you join an event.",[el("a",{className:"pf-btn",href:"#events",textContent:"Browse events"})]));
  }
  return;
 }
 const cards=[];
 if(volunteerPass)cards.push(volunteerTicketCard(volunteerPass));
 if(hasUnified){
  const scannedToday=!!personPass.scanned_today;
  const totalScans=Number(personPass.total_scans||0);
  const card=el("article",{className:"pf-ticket "+(scannedToday?"is-used":"is-active")});
  const segList=el("ul",{className:"pf-ticket-segs"},...activeSegments.map(s=>el("li",{textContent:`${s.event_name||s.event_slug}${s.team_name?" ("+s.team_name+")":""}${s.status==="pending"?" · Pending":""}`})));
  const scanLine=scannedToday
   ?`Scanned today (${personPass.today_dhaka||"Dhaka"})${personPass.today_scan?.scanned_at?" at "+new Date(personPass.today_scan.scanned_at).toLocaleTimeString():""} · Total scans: ${totalScans}`
   :`Today (${personPass.today_dhaka||"Dhaka"}): 0/1 scanned · Total scans: ${totalScans}`;
  const body=el("div",{className:"pf-ticket-body"},
   el("div",{className:"pf-ticket-head"},
    el("h3",{textContent:"Personal Gate Pass"}),
    pfChip(scannedToday?"used":"active",scannedToday?"Scanned today (1/1)":"Active · 0/1 today")
   ),
   el("p",{className:"pf-ticket-meta",textContent:`${personPass.participant_name||"Participant"} · ID ${personPass.exam_code||"—"}`}),
   el("p",{className:"pf-ticket-meta",textContent:scanLine}),
   segList,
   el("div",{className:"pf-ticket-code",textContent:personPass.gate_pass_code})
  );
  const showBtn=el("button",{type:"button",className:"pf-btn is-sm",textContent:"Show QR",onclick:async()=>{showBtn.disabled=true;try{await openGatePassModal(personPass,false)}finally{if(showBtn.isConnected)showBtn.disabled=false}}});
  const dlBtn=el("button",{type:"button",className:"pf-btn is-outline is-sm",textContent:"Download",onclick:async()=>{dlBtn.disabled=true;try{await downloadGatePassPng(personPass)}finally{if(dlBtn.isConnected)dlBtn.disabled=false}}});
  body.append(el("div",{className:"pf-ticket-actions"},showBtn,dlBtn));
  card.append(body);
  const qrBox=el("div",{className:"pf-qr-box"});
  const canvas=buildQrCanvas(personPass.gate_pass_code,132,2);
  if(canvas){qrBox.append(canvas)}
  else{
   qrBox.classList.add("sk");qrBox.setAttribute("aria-busy","true");
   ensureQrCode().then(()=>{
    if(!qrBox.isConnected)return;
    qrBox.classList.remove("sk");qrBox.removeAttribute("aria-busy");
    const c=buildQrCanvas(personPass.gate_pass_code,132,2);
    if(c)qrBox.prepend(c);else qrBox.textContent=personPass.gate_pass_code;
   }).catch(()=>{
    if(!qrBox.isConnected)return;
    qrBox.classList.remove("sk");qrBox.removeAttribute("aria-busy");
    qrBox.textContent=personPass.gate_pass_code;
   });
  }
  if(scannedToday)qrBox.append(el("div",{className:"pf-used-stamp",textContent:"Today 1/1"}));
  card.append(el("div",{className:"pf-ticket-stub"},qrBox));
  cards.push(card);
 }else if(!volunteerPass&&!activeSegments.length){
  host.replaceChildren(pfEmpty("Your entry pass appears here after you join an active event.",[el("a",{className:"pf-btn",href:"#events",textContent:"Browse events"})]));
  return;
 }else if(!personPass&&passes?.length){
  (passes||[]).forEach(pass=>{
   const isUsed=!!pass.gate_pass_used_at||Number(pass.gate_pass_scan_count||0)>=1;
   const isRejected=pass.status==="rejected";
   const hasCode=!!pass.gate_pass_code&&!isRejected;
   const card=el("article",{className:"pf-ticket "+(isRejected?"is-rejected":isUsed?"is-used":"is-active")});
   const metaText=[pass.team_name?pass.team_name:"Solo",pass.room_number?"Room "+pass.room_number:""].filter(Boolean).join(", ");
   const body=el("div",{className:"pf-ticket-body"},
    el("div",{className:"pf-ticket-head"},el("h3",{textContent:pass.event_name||pass.event_slug}),pfChip(isRejected?"rejected":isUsed?"used":"active",isRejected?"Rejected":isUsed?"Used":"Active")),
    el("p",{className:"pf-ticket-meta",textContent:metaText}),
    hasCode?el("div",{className:"pf-ticket-code",textContent:pass.gate_pass_code}):null
   );
   if(hasCode&&!isUsed){
    const showBtn=el("button",{type:"button",className:"pf-btn is-sm",textContent:"Show QR",onclick:async()=>{showBtn.disabled=true;try{await openGatePassModal(pass,false)}finally{if(showBtn.isConnected)showBtn.disabled=false}}});
    const dlBtn=el("button",{type:"button",className:"pf-btn is-outline is-sm",textContent:"Download",onclick:async()=>{dlBtn.disabled=true;try{await downloadGatePassPng(pass)}finally{if(dlBtn.isConnected)dlBtn.disabled=false}}});
    body.append(el("div",{className:"pf-ticket-actions"},showBtn,dlBtn));
   }
   card.append(body);
   if(hasCode){
    const qrBox=el("div",{className:"pf-qr-box"});
    const canvas=buildQrCanvas(pass.gate_pass_code,132,2);
    if(canvas)qrBox.append(canvas);else qrBox.textContent=pass.gate_pass_code;
    if(isUsed)qrBox.append(el("div",{className:"pf-used-stamp",textContent:"Used"}));
    card.append(el("div",{className:"pf-ticket-stub"},qrBox));
   }
   cards.push(card);
  });
 }
 host.replaceChildren(el("div",{className:"pf-ticket-list"},...cards));
}

/* ===== Profile Page (#my) ===== */
P.my=()=>`<div class="wrap pg pf"><h1>Profile</h1><div class="pf-layout" id="pf-layout"><aside class="pf-side" id="my-profile-card"></aside><div class="pf-main"><div class="pf-tabs" id="pf-tablist" role="tablist" aria-label="Profile sections"><button type="button" class="pf-tab" role="tab" id="pf-tab-passes" aria-controls="pf-panel-passes" aria-selected="false" tabindex="-1" data-pf-tab="passes">Passes</button><button type="button" class="pf-tab" role="tab" id="pf-tab-events" aria-controls="pf-panel-events" aria-selected="false" tabindex="-1" data-pf-tab="events">Events</button><button type="button" class="pf-tab" role="tab" id="pf-tab-apply" aria-controls="pf-panel-apply" aria-selected="false" tabindex="-1" data-pf-tab="apply">Apply</button><button type="button" class="pf-tab" role="tab" id="pf-tab-certificates" aria-controls="pf-panel-certificates" aria-selected="false" tabindex="-1" data-pf-tab="certificates">Certificates</button><button type="button" class="pf-tab" role="tab" id="pf-tab-alerts" aria-controls="pf-panel-alerts" aria-selected="false" tabindex="-1" data-pf-tab="alerts">Alerts <span class="pf-tab-count" id="pf-alerts-count" hidden>0</span></button></div><section class="pf-panel" role="tabpanel" id="pf-panel-passes" aria-labelledby="pf-tab-passes" hidden><div id="my-gate-passes"></div></section><section class="pf-panel" role="tabpanel" id="pf-panel-events" aria-labelledby="pf-tab-events" hidden><div id="my"></div></section><section class="pf-panel" role="tabpanel" id="pf-panel-apply" aria-labelledby="pf-tab-apply" hidden><div id="applications" class="pf-apply-grid"></div></section><section class="pf-panel" role="tabpanel" id="pf-panel-certificates" aria-labelledby="pf-tab-certificates" hidden><div id="my-certificates"></div></section><section class="pf-panel" role="tabpanel" id="pf-panel-alerts" aria-labelledby="pf-tab-alerts" hidden><div id="my-notifications"></div></section></div></div></div>`;

function renderProfileBanner(me){
 const host=document.getElementById("my-profile-card");
 if(!host)return;
 if(!user){host.replaceChildren();host.hidden=true;return}
 host.hidden=false;
 if(!me){
  host.replaceChildren(el("div",{className:"pf-card"},
   el("div",{className:"pf-id-titles"},
    el("h2",{className:"pf-name",textContent:user.email||"Participant"}),
    el("p",{className:"pf-detail-line",textContent:"Finish your profile to join events."})
   ),
   el("div",{className:"pf-side-actions"},
    el("button",{type:"button",className:"pf-btn",textContent:"Complete profile",onclick:()=>profile(showMine)}),
    el("button",{type:"button",className:"pf-btn is-ghost",textContent:"Log out",onclick:signOut})
   )
  ));
  return;
 }
 const avatarUrl=safeImgUrl(me.avatar_url);
 const avatarBox=el("div",{className:"pf-avatar"});
 if(avatarUrl){
  makeAvatarImg(avatarUrl,me.full_name,avatarBox,()=>document.createTextNode(initialsOf(me.full_name)));
 }else{
  avatarBox.textContent=initialsOf(me.full_name);
  /* v2.8: no picture yet (e.g. email confirmed on another device) - one tap to add it */
  const addPic=el("button",{type:"button",className:"pf-avatar-add",title:"Add a profile picture","aria-label":"Add a profile picture",textContent:"+",onclick:()=>profile(()=>showMine())});
  avatarBox.classList.add("pf-avatar-empty");avatarBox.append(addPic);
 }
 const fb=safeHttpUrl(me.facebook_url),ig=safeHttpUrl(me.instagram_url);
 const socials=el("div",{className:"pf-socials"});
 if(fb)socials.append(el("a",{className:"pf-social-link",href:fb,target:"_blank",rel:"noopener noreferrer",textContent:"Facebook"}));
 if(ig)socials.append(el("a",{className:"pf-social-link",href:ig,target:"_blank",rel:"noopener noreferrer",textContent:"Instagram"}));

 const details=el("div",{className:"pf-details",id:"pf-details",hidden:true},
  el("p",{className:"pf-detail-line"},el("strong",{textContent:me.school||"—"})),
  el("p",{className:"pf-detail-line",textContent:classLabel(me.class)}),
  el("p",{className:"pf-detail-line",textContent:[user.email,me.phone].filter(Boolean).join(" / ")}),
  me.address?el("p",{className:"pf-detail-line",textContent:me.address}):null,
  socials.childElementCount?socials:null
 );
 const detailsBtn=el("button",{type:"button",className:"pf-btn is-outline is-sm pf-details-toggle",textContent:"Details"});
 detailsBtn.setAttribute("aria-expanded","false");
 detailsBtn.setAttribute("aria-controls","pf-details");
 detailsBtn.onclick=()=>{
  const open=details.hidden;
  details.hidden=!open;
  detailsBtn.setAttribute("aria-expanded",String(open));
  detailsBtn.textContent=open?"Hide details":"Details";
 };

 const codeRow=el("div",{className:"pf-code-row"},
  el("span",{className:"pf-code-pill",textContent:"ID "+(me.exam_code||"—")}),
  me.exam_code?el("button",{type:"button",className:"pf-btn is-outline is-sm","data-copy":me.exam_code,textContent:"Copy"}):null
 );

 host.replaceChildren(
  el("div",{className:"pf-card"},
   el("div",{className:"pf-id-head"},
    avatarBox,
    el("div",{className:"pf-id-titles"},
     el("h2",{className:"pf-name",textContent:me.full_name}),
     codeRow
    )
   ),
   detailsBtn,
   details,
   el("div",{className:"pf-side-actions"},
    el("button",{type:"button",className:"pf-btn is-outline",textContent:"Edit profile",onclick:()=>profile(showMine,me)}),
    el("button",{type:"button",className:"pf-btn is-ghost",textContent:"Log out",onclick:signOut})
   )
  )
 );
}

async function fetchMyRegistrationsAndPasses(){
 const passRes=await sb.rpc("my_gate_passes");
 if(!passRes.error&&passRes.data&&!Array.isArray(passRes.data)&&typeof passRes.data==="object"){
  return {data:passRes.data.registrations||passRes.data.segments||[],personPass:passRes.data,error:null};
 }
 if(!passRes.error&&Array.isArray(passRes.data)){
  return {data:passRes.data,personPass:null,error:null};
 }
 const fb=await sb.from("registrations").select("id,event_slug,status,team_name,txn_id,admin_note,events(name)").eq("user_id",user.id).order("created_at");
 if(fb.error)return {data:null,personPass:null,error:fb.error};
 return {
  data:(fb.data||[]).map(r=>({...r,event_name:r.events?.name||r.event_slug})),
  personPass:null,
  error:null
 };
}

async function showMine(){
 const box=document.getElementById("my"),apps=document.getElementById("applications"),profileCard=document.getElementById("my-profile-card");
 const layout=document.getElementById("pf-layout"),tablist=document.getElementById("pf-tablist");
 if(!box)return;
 bindPfTabs();
 const seq=++mineSeq;
 const isActive=()=>seq===mineSeq&&(location.hash.slice(1)||"home")==="my"&&box.isConnected;
 let loadedSignedIn=false;
 try{
  await withLoader(async()=>{
   await withTimeout(authReady,8000,"Couldn't verify your session.");
   if(!isActive())return;
   const uid=user?.id||null;
   if(!user){
    if(layout)layout.classList.add("is-signed-out");
    if(tablist)tablist.hidden=true;
    if(profileCard){profileCard.replaceChildren();profileCard.hidden=true}
    renderGatePasses([],false);
    document.querySelectorAll(".pf-panel").forEach(p=>{p.hidden=p.id!=="pf-panel-events"});
    box.replaceChildren(pfEmpty("Log in to see your passes and registrations.",[
     el("a",{className:"pf-btn",href:"#login",textContent:"Log in"}),
     el("a",{className:"pf-btn is-outline",href:"#register",textContent:"Register"})
    ]));
    if(apps)apps.replaceChildren();
    updateAlertsCount([]);
    return;
   }
   if(layout)layout.classList.remove("is-signed-out");
   if(tablist)tablist.hidden=false;
   const [{data,personPass,error},{data:me,error:meErr},{data:vol},{data:ca},{data:volPassData}]=await withTimeout(Promise.all([
    fetchMyRegistrationsAndPasses(),
    sb.from("profiles").select("*").eq("id",uid).maybeSingle(),
    sb.from("volunteer_applications").select("*").eq("user_id",uid).maybeSingle(),
    sb.from("ca_applications").select("*").eq("user_id",uid).maybeSingle(),
    sb.rpc("my_volunteer_pass").then(r=>({data:r.data||null})).catch(()=>({data:null}))
   ]),8000,"Couldn't load your profile.");
   if(!isActive()||(user?.id||null)!==uid)return;
   if(error||meErr)throw error||meErr;
   currentProfile=me||null;
   syncHeader(currentProfile);
   renderProfileBanner(me);
   const volunteerPass=buildVolunteerPass(volPassData,vol,me);
   renderGatePasses(data||[],!!me,volunteerPass,vol?.status||null,personPass);
   if(!me){
    box.replaceChildren(pfEmpty("Finish your profile to join events.",[
     el("button",{type:"button",className:"pf-btn",textContent:"Complete profile",onclick:()=>profile(showMine)})
    ]));
   }else if(!data?.length){
    box.replaceChildren(pfEmpty("You haven't joined an event yet.",[
     el("a",{className:"pf-btn",href:"#events",textContent:"Browse events"})
    ]));
   }else{
    const label={pending:"Pending review",approved:"Approved",rejected:"Rejected"};
    box.replaceChildren(el("div",{className:"pf-list"},...data.map(r=>{
     const sub=[r.team_name?"Team: "+r.team_name:"Solo",r.txn_id?"TrxID: "+r.txn_id:"",r.gate_pass_used_at?"Entry confirmed":""].filter(Boolean).join(" · ");
     const card=el("article",{className:"pf-row-card"},
      el("div",{className:"pf-row-top"},
       el("div",{className:"pf-row-info"},
        el("h3",{className:"pf-row-title",textContent:r.event_name||r.events?.name||r.event_slug}),
        el("p",{className:"pf-row-sub",textContent:sub})
       ),
       pfChip(r.status,label[r.status]||r.status)
      )
     );
     if(r.admin_note)card.append(el("p",{className:"pf-row-note",textContent:"Organizer note: "+r.admin_note}));
     return card;
    })));
   }
   if(apps)apps.replaceChildren(applicationCard("Volunteer",vol,!!me&&!!window.SITE_CONFIG.volunteer_apps_open),applicationCard("Campus Ambassador",ca,!!me&&!!window.SITE_CONFIG.ca_apps_open));
   let savedTab=null;
   try{savedTab=sessionStorage.getItem("pf_tab")}catch{}
   const hasPass=(Array.isArray(data)&&data.length>0)||!!volunteerPass;
   setPfTab(savedTab||(hasPass?"passes":"events"),false);
   loadedSignedIn=true;
  },"Loading profile…",{onRetry:()=>showMine()});
  if(loadedSignedIn&&isActive()){loadMyNotifications();loadMyCertificates()}
 }catch(err){
  if(!isActive())return;
  if(layout)layout.classList.add("is-signed-out");
  if(tablist)tablist.hidden=true;
  if(profileCard){profileCard.replaceChildren();profileCard.hidden=true}
  const passes=document.getElementById("my-gate-passes");
  if(passes)passes.replaceChildren();
  if(apps)apps.replaceChildren();
  document.querySelectorAll(".pf-panel").forEach(p=>{p.hidden=p.id!=="pf-panel-events"});
  box.replaceChildren(pfEmpty("Couldn't load your profile. Check your connection.",[
   el("button",{type:"button",className:"pf-btn",textContent:"Try again",onclick:()=>showMine()})
  ]));
 }finally{
  /* loading state finished */
 }
}

function statusView(app,kind,isOpen){
 if(!app)return null;
 const section=el("div",{className:"pf-apply-status"});
 const statusLabel=String(app.status||"pending").replace(/^./,c=>c.toUpperCase());
 section.append(el("div",{},pfChip(app.status,statusLabel)));
 if(app.admin_note)section.append(el("p",{textContent:"Organizer note: "+app.admin_note}));
 if(kind==="Volunteer"&&app.status==="approved"){
  section.append(
   el("p",{textContent:"Department: "+(app.assigned_department||"Pending assignment")+" · Shift: "+(app.assigned_shift||"Pending assignment")}),
   el("p",{textContent:"Kit issued: "+(app.kit_issued?"Yes":"Not yet")}),
   el("p",{className:"pf-row-actions"},el("button",{type:"button",className:"pf-btn is-sm",textContent:"View my Volunteer Gate Pass",onclick:()=>setPfTab("passes")}))
  );
 }
 if(kind==="Campus Ambassador"&&app.status==="approved"){
  section.append(el("p",{className:"pf-row-actions"},el("span",{textContent:"Your CA code: "+app.ca_code+(app.discount_value>0?" · gives "+(app.discount_type==="percent"?app.discount_value+"% off":"৳"+app.discount_value+" off")+" on paid segments":"")}),el("button",{type:"button",className:"pf-btn is-outline is-sm","data-copy":app.ca_code,textContent:"Copy code"})));
  const u=new URL(location.pathname,location.origin);u.searchParams.set("ca",app.ca_code);
  section.append(el("label",{className:"pf-ref-field"},el("span",{textContent:"Your referral link"}),el("input",{readOnly:true,value:u.toString(),onclick:e=>e.target.select()})));
  loadReferrals(app.ca_code,section);
 }
 return section;
}
async function loadReferrals(code,section){
 const sk=el("p",{className:"sk sk-line",style:"width:220px;margin:4px 0"});
 sk.setAttribute("aria-busy","true");
 section.append(sk);
 try{
  const {data,error}=await withTimeout(sb.rpc("my_ca_referral_counts",{p_code:code}),8000);
  if(error||!data)throw error||new Error("Unavailable");
  sk.replaceWith(el("p",{textContent:`Referrals: ${data.total_signups} total · ${data.confirmed_signups} approved / confirmed`}));
 }catch{
  if(!sk.isConnected)return;
  const errRow=el("p",{className:"pf-row-actions"},
   el("span",{textContent:"Couldn't load referrals."}),
   el("button",{type:"button",className:"pf-btn is-outline is-sm",textContent:"Try again",onclick:()=>{errRow.remove();loadReferrals(code,section)}})
  );
  sk.replaceWith(errRow);
 }
}
function applicationCard(kind,app,isOpen){
 const card=el("section",{className:"pf-apply-card"},el("h3",{textContent:kind}));
 if(app){
  const status=statusView(app,kind,isOpen);
  if(status)card.append(status);
  if(app.status==="pending"&&isOpen)card.append(el("button",{type:"button",className:"pf-btn is-outline",textContent:"Edit application",onclick:()=>applicationForm(kind,app)}));
 }else{
  card.append(el("p",{className:"pf-detail-line",textContent:isOpen?"Applications are open.":"Applications are currently closed."}));
  if(isOpen)card.append(el("button",{type:"button",className:"pf-btn",textContent:"Apply now",onclick:()=>applicationForm(kind,null)}));
 }
 return card;
}
const BD_PHONE_RE=/^(\+880|880|0)1[3-9]\d{8}$/;
const cleanBdPhone=v=>String(v||"").replace(/[\s\-()]/g,"");
function createValidatedDialog(title){
 const d=el("dialog",{className:"pf-dialog vol-dialog"}),f=el("form"),msg=el("p");msg.setAttribute("role","alert");
 f.setAttribute("novalidate","");
 f.append(el("div",{className:"regx-head"},el("small",{textContent:"Join the team · NTC 1.0"}),el("h3",{textContent:title})));
 f.append(el("button",{type:"button",className:"dialog-close",textContent:"×",ariaLabel:"Close",title:"Close",onclick:()=>d.close()}));
 const errors={};
 const setErr=(name,text)=>{
  const e=errors[name];if(!e)return;
  e.err.textContent=text;e.err.hidden=!text;
  e.control.setAttribute("aria-invalid",text?"true":"false");
  e.control.classList.toggle("is-invalid",!!text);
 };
 const mkField=(label,control,name,required=true)=>{
  const err=el("p",{className:"field-error",role:"alert",hidden:true});
  errors[name]={err,control};
  const l=el("label",{},el("span",{textContent:label+(required?"":" (optional)")+" "}),control,err);
  control.addEventListener("input",()=>setErr(name,""));
  control.addEventListener("change",()=>setErr(name,""));
  return l;
 };
 const validateFields=(order,validateField)=>{
  let first=null;
  order.forEach(name=>{
   const t=validateField(name);setErr(name,t);
   if(t&&!first)first=errors[name].control;
  });
  if(first)first.focus();
  return !first;
 };
 return {d,f,msg,errors,setErr,mkField,validateFields};
}
function volunteerForm(existing){
 const {d,f,msg,errors,setErr,mkField,validateFields}=createValidatedDialog((existing?"Edit your ":"")+"Volunteer application");
 const contact=el("input",{type:"tel",name:"contact_number",autocomplete:"tel",inputmode:"tel",placeholder:"01XXXXXXXXX",required:true,value:existing?.contact_number||existing?.phone||"",maxlength:17});
 const schoolId=el("input",{type:"text",name:"school_id",autocomplete:"off",inputmode:"numeric",placeholder:"e.g. 123456",required:true,value:existing?.school_id||"",maxlength:6});
 schoolId.addEventListener("input",()=>{schoolId.value=schoolId.value.replace(/\D/g,"").slice(0,6)});
 const past=el("textarea",{name:"past_experience",rows:3,value:existing?.past_experience||"",maxlength:1500});
 const shirt=el("select",{name:"tshirt_size",required:true});
 ["XS","S","M","L","XL","XXL"].forEach(s=>shirt.append(new Option(s,s)));
 const existingShirt=existing?.tshirt_size==="2XL"?"XXL":existing?.tshirt_size;
 if(existingShirt)shirt.value=existingShirt;
 const motivation=el("textarea",{name:"motivation",rows:4,required:true,value:existing?.motivation||"",maxlength:2000,placeholder:"Tell us why you want to volunteer (at least 20 characters)"});
 const check=el("input",{type:"checkbox",name:"is_scpsc_student",required:true});
 check.checked=!!existing?.is_scpsc_student;
 const checkErr=el("p",{className:"field-error",role:"alert",hidden:true});
 errors.is_scpsc_student={err:checkErr,control:check};
 const checkLabel=el("label",{className:"vol-check"},check,el("span",{textContent:"I'm a student of SCPSC"}),checkErr);
 const ok=el("button",{className:"btn sm",type:"submit",textContent:"Save application"});
 ok.disabled=!check.checked;
 check.addEventListener("change",()=>{ok.disabled=!check.checked;if(check.checked)setErr("is_scpsc_student","")});
 const validateField=name=>{
  if(name==="contact_number"){const v=cleanBdPhone(contact.value);return BD_PHONE_RE.test(v)?"":"Enter a valid Bangladeshi contact number (e.g. 01XXXXXXXXX)."}
  if(name==="school_id")return /^\d{6}$/.test(schoolId.value.trim())?"":"School ID must be exactly 6 digits (e.g. 123456).";
  if(name==="tshirt_size")return shirt.value?"":"Please choose a T-shirt size.";
  if(name==="motivation"){const n=motivation.value.trim().length;return n>=20?"":`Please write at least 20 characters (${n}/20).`}
  if(name==="is_scpsc_student")return check.checked?"":"Only SCPSC students can apply — please tick the box to confirm.";
  return "";
 };
 f.append(
  mkField("Contact Number",contact,"contact_number"),
  mkField("School ID",schoolId,"school_id"),
  mkField("Past experience",past,"past_experience",false),
  mkField("T-shirt size",shirt,"tshirt_size"),
  mkField("Why do you want to volunteer?",motivation,"motivation"),
  checkLabel
 );
 const foot=el("div",{className:"pf-dialog-foot"},ok,msg);
 f.append(foot);
 d.append(f);document.body.append(d);d.onclose=()=>d.remove();d.showModal();
 f.onsubmit=async e=>{
  e.preventDefault();
  if(!check.checked){setErr("is_scpsc_student",validateField("is_scpsc_student"));check.focus();return}
  if(!validateFields(["contact_number","school_id","tshirt_size","motivation","is_scpsc_student"],validateField))return;
  ok.disabled=true;msg.textContent="";
  try{
   const values={contact_number:cleanBdPhone(contact.value),phone:cleanBdPhone(contact.value),school_id:schoolId.value.trim(),past_experience:past.value.trim(),tshirt_size:shirt.value,motivation:motivation.value.trim(),is_scpsc_student:true};
   await withLoader(async()=>{await sb.rpc("submit_volunteer_application",{p_data:values}).then(must)},"Saving application…");
   d.close();
   await showMine();
   window.GlassUI?.toast?.("Volunteer application saved.");
  }catch(x){
   msg.textContent=x.message||"Request failed. Check your details and try again.";
   ok.disabled=!check.checked;
  }
 };
 return d;
}
function caApplicationForm(kind,existing){
 const {d,f,msg,mkField,validateFields}=createValidatedDialog((existing?"Edit your ":"")+kind+" application");
 const phone=el("input",{type:"tel",name:"phone",autocomplete:"tel",inputmode:"tel",placeholder:"01XXXXXXXXX",required:true,value:existing?.phone||"",maxlength:30});
 const institution=el("input",{type:"text",name:"institution",required:true,value:existing?.institution||"",maxlength:150});
 const classGrade=el("input",{type:"text",name:"class_grade",required:true,value:existing?.class_grade||"",maxlength:40});
 const socialUrl=el("input",{type:"url",name:"social_url",placeholder:"https://...",required:true,value:existing?.social_url||"",maxlength:300});
 const clubRoles=el("textarea",{name:"club_roles",rows:3,value:existing?.club_roles||"",maxlength:1500});
 const expectedReach=el("input",{type:"number",name:"expected_reach",min:0,max:1000000,step:1,inputmode:"numeric",required:true,value:existing?.expected_reach??""});
 const outreachPlan=el("textarea",{name:"outreach_plan",rows:4,required:true,value:existing?.outreach_plan||"",maxlength:2000,placeholder:"Describe how you will promote the carnival (at least 20 characters)"});
 const ok=el("button",{className:"btn sm",type:"submit",textContent:"Save application"});
 const validateField=name=>{
  if(name==="phone")return phone.value.trim().length>=5?"":"Enter a valid phone or WhatsApp number (at least 5 characters).";
  if(name==="institution")return institution.value.trim().length>=2?"":"Enter your institution name (at least 2 characters).";
  if(name==="class_grade")return classGrade.value.trim().length>=1?"":"Enter your class or grade.";
  if(name==="social_url"){
   const u=socialUrl.value.trim();
   return u.length>=8&&/^https?:\/\/\S+/i.test(u)?"":"Enter a valid social profile URL starting with https:// or http://.";
  }
  if(name==="expected_reach"){
   const raw=expectedReach.value.trim(),n=Number(raw);
   return raw!==""&&Number.isInteger(n)&&n>=0&&n<=1000000?"":"Enter a whole number between 0 and 1,000,000.";
  }
  if(name==="outreach_plan"){
   const n=outreachPlan.value.trim().length;
   return n>=20?"":`Please write at least 20 characters (${n}/20).`;
  }
  return "";
 };
 f.append(
  mkField("Phone / WhatsApp",phone,"phone"),
  mkField("Institution",institution,"institution"),
  mkField("Class / grade",classGrade,"class_grade"),
  mkField("Social profile URL",socialUrl,"social_url"),
  mkField("Club / community roles",clubRoles,"club_roles",false),
  mkField("Expected student reach",expectedReach,"expected_reach"),
  mkField("Outreach plan",outreachPlan,"outreach_plan")
 );
 const foot=el("div",{className:"pf-dialog-foot"},ok,msg);
 f.append(foot);
 d.append(f);document.body.append(d);d.onclose=()=>d.remove();d.showModal();
 f.onsubmit=async e=>{
  e.preventDefault();
  if(!validateFields(["phone","institution","class_grade","social_url","expected_reach","outreach_plan"],validateField))return;
  ok.disabled=true;msg.textContent="";
  try{
   const normalizedUrl=socialUrl.value.trim().replace(/^https?:\/\//i,m=>m.toLowerCase());
   const values={
    phone:phone.value.trim(),
    institution:institution.value.trim(),
    class_grade:classGrade.value.trim(),
    social_url:normalizedUrl,
    club_roles:clubRoles.value.trim(),
    expected_reach:String(Math.trunc(Number(expectedReach.value.trim()))),
    outreach_plan:outreachPlan.value.trim()
   };
   await withLoader(async()=>{await sb.rpc("submit_ca_application",{p_data:values}).then(must)},"Saving application…");
   d.close();
   await showMine();
   window.GlassUI?.toast?.("Campus Ambassador application saved.");
  }catch(x){
   msg.textContent=x.message||"Request failed. Check your details and try again.";
  }finally{
   ok.disabled=false;
  }
 };
 return d;
}
function applicationForm(kind,existing){
 if(kind==="Volunteer")return volunteerForm(existing);
 return caApplicationForm(kind,existing);
}

async function loadPublicResults(){
 const slot=document.getElementById("public-results"),h=location.hash.slice(1);
 if(!slot||!h.startsWith("ev-")||!window.SITE_CONFIG.results_public||!window.EVENT_FLAGS?.[h.slice(3)]?.results_public)return;
 const seq=++resultsSeq,slug=h.slice(3);
 slot.setAttribute("aria-busy","true");
 slot.replaceChildren(
  el("div",{className:"sk sk-line",style:"width:180px;height:22px;margin:16px 0 12px"}),
  el("div",{className:"sk-table-wrap"},...[0,1,2,3].map(()=>el("div",{className:"sk-table-row"},...[0,1,2,3].map(()=>el("div",{className:"sk sk-line"})))))
 );
 try{
  const {data,error}=await withTimeout(sb.rpc("public_results",{p_event:slug}),8000);
  if(seq!==resultsSeq||location.hash.slice(1)!==h||!slot.isConnected)return;
  if(error)throw error;
  if(!data?.length){slot.replaceChildren();return}
  const t=el("table"),head=el("tr");["Rank","Participant ID","Name","Marks"].forEach(x=>head.append(el("th",{textContent:x})));t.append(head,...data.map(r=>{const tr=el("tr");[r.rank,r.exam_code,r.full_name,r.score].forEach(v=>tr.append(el("td",{textContent:v})));return tr}));slot.replaceChildren(el("h3",{textContent:"Published results"}),t);
 }catch{
  if(seq===resultsSeq&&slot.isConnected)slot.replaceChildren(el("p",{className:"muted",textContent:"Couldn't load results. Check your connection."}),el("button",{type:"button",className:"btn o sm",textContent:"Try again",onclick:()=>loadPublicResults()}));
 }finally{
  if(seq===resultsSeq&&slot.isConnected)slot.removeAttribute("aria-busy");
 }
}

function listSkeletons(count){
 return el("div",{className:"pf-list"},...Array.from({length:count},()=>el("div",{className:"pf-row-card"},
  el("div",{className:"sk sk-line",style:"width:48%;height:18px"}),
  el("div",{className:"sk sk-line",style:"width:72%"})
 )));
}

async function loadMyNotifications(){
 const box=document.getElementById("my-notifications");
 if(!box)return;
 if(!user){box.replaceChildren();box.removeAttribute("aria-busy");updateAlertsCount([]);return}
 box.setAttribute("aria-busy","true");
 box.replaceChildren(listSkeletons(3));
 try{
  const {data,error}=await withTimeout(sb.rpc("my_notifications"),8000);
  if(!box.isConnected)return;
  if(error)throw error;
  const items=data||[];
  updateAlertsCount(items);
  if(!items.length){box.replaceChildren(pfEmpty("You're all caught up."));return}
  box.replaceChildren(el("div",{className:"pf-list"},...items.map(n=>{
   const row=el("article",{className:"pf-row-card pf-alert-row"+(n.read_at?" is-read":" is-unread")});
   const head=el("div",{className:"pf-alert-head"},
    !n.read_at?el("span",{className:"pf-dot","aria-hidden":"true"}):null,
    el("h3",{className:"pf-row-title",textContent:n.title})
   );
   const actions=el("div",{className:"pf-row-actions"});
   if(n.link&&/^https?:\/\//i.test(n.link))actions.append(el("a",{className:"pf-btn is-outline is-sm",href:n.link,target:"_blank",rel:"noopener noreferrer",textContent:"Open"}));
   if(!n.read_at){
    const markBtn=el("button",{type:"button",className:"pf-btn is-outline is-sm",textContent:"Mark read",onclick:async()=>{
     markBtn.disabled=true;
     try{
      const {error:upErr}=await sb.from("user_notifications").update({read_at:new Date().toISOString()}).eq("id",n.id);
      if(upErr)throw upErr;
      n.read_at=new Date().toISOString();
      row.classList.remove("is-unread");
      row.classList.add("is-read");
      row.querySelector(".pf-dot")?.remove();
      markBtn.remove();
      updateAlertsCount(items);
     }catch(x){
      markBtn.disabled=false;
      window.GlassUI?.toast?.(x.message||"Couldn't mark alert as read.");
     }
    }});
    actions.append(markBtn);
   }
   row.append(
    el("div",{className:"pf-row-top"},
     el("div",{className:"pf-row-info"},
      head,
      el("p",{className:"pf-row-sub",textContent:n.body}),
      el("p",{className:"pf-row-sub"},el("time",{textContent:new Date(n.created_at).toLocaleString()}))
     ),
     actions.childElementCount?actions:null
    )
   );
   return row;
  })));
 }catch{
  if(box.isConnected)box.replaceChildren(pfEmpty("Couldn't load alerts. Check your connection.",[el("button",{type:"button",className:"pf-btn is-outline is-sm",textContent:"Try again",onclick:()=>loadMyNotifications()})]));
 }finally{
  if(box.isConnected)box.removeAttribute("aria-busy");
 }
}
async function loadMyCertificates(){
 const box=document.getElementById("my-certificates");
 if(!box)return;
 if(!user){box.replaceChildren();box.removeAttribute("aria-busy");return}
 box.setAttribute("aria-busy","true");
 box.replaceChildren(listSkeletons(2));
 try{
  const {data,error}=await withTimeout(sb.rpc("my_certificates"),8000);
  if(!box.isConnected)return;
  if(error)throw error;
  if(!data?.length){box.replaceChildren(pfEmpty("Certificates appear here once issued."));return}
  box.replaceChildren(el("div",{className:"pf-list"},...data.map(c=>{
   const url=new URL("/verify/",location.origin);url.searchParams.set("code",c.code);
   return el("article",{className:"pf-row-card"},
    el("div",{className:"pf-row-top"},
     el("div",{className:"pf-row-info"},
      el("h3",{className:"pf-row-title",textContent:c.recipient_type+(c.event?" · "+c.event:"")}),
      el("p",{className:"pf-row-sub",textContent:"Code: "+c.code})
     ),
     el("div",{className:"pf-row-actions"},
      el("button",{type:"button",className:"pf-btn is-outline is-sm","data-copy":c.code,textContent:"Copy code"}),
      el("a",{className:"pf-btn is-sm",href:url.toString(),textContent:"Verify certificate"})
     )
    )
   );
  })));
 }catch{
  if(box.isConnected)box.replaceChildren(pfEmpty("Couldn't load certificates. Check your connection.",[el("button",{type:"button",className:"pf-btn is-outline is-sm",textContent:"Try again",onclick:()=>loadMyCertificates()})]));
 }finally{
  if(box.isConnected)box.removeAttribute("aria-busy");
 }
}

function bindImageSkeletons(){
 document.querySelectorAll(".gi.sk img").forEach(img=>{
  const fig=img.closest(".gi");
  if(!fig)return;
  const done=()=>{fig.classList.remove("sk");fig.removeAttribute("aria-busy")};
  img.addEventListener("load",done,{once:true});
  img.addEventListener("error",done,{once:true});
  if(img.complete)done();
 });
}

window.mountPublicFeatures=()=>{
 if(location.hash==="#cyberpass")setTimeout(refreshCyberPassPage,0); /* v2.7: fill the payment box after the page is drawn */
 /* v2.16: FAQ page search */
 const fq=document.getElementById("faq-q");if(fq&&!fq.dataset.bound){fq.dataset.bound="1";fq.oninput=()=>{const q=fq.value.trim().toLowerCase();let any=false;document.querySelectorAll("#faq-groups .faq-group").forEach(g=>{let n=0;g.querySelectorAll("details").forEach(d=>{const hit=!q||d.textContent.toLowerCase().includes(q);d.hidden=!hit;if(hit)n++;if(q&&hit)d.open=true;if(!q)d.open=false});g.hidden=!n;if(n)any=true});document.getElementById("faq-none").hidden=any;document.getElementById("faq-cats").hidden=!!q}}
 /* v2.16: message boxes (Home and Contact) → Admin → Support inbox. Name, phone, email, topic, question. */
 document.querySelectorAll("form[data-support]").forEach(form=>{if(form.dataset.bound)return;form.dataset.bound="1";
  const f=n=>form.elements[n],msg=form.querySelector('[role="status"]'),count=form.querySelector(".mb-count"),button=form.querySelector("button[type=submit]");
  const fill=()=>{const p=currentProfile||{},md=user?.user_metadata||{};if(!f("name").value)f("name").value=p.full_name||md.full_name||"";if(!f("email").value)f("email").value=user?.email||p.email||"";if(!f("phone").value)f("phone").value=p.phone||md.phone||""};
  if(user)fill();authReady?.then?.(()=>{if(user){fill();setTimeout(fill,2500)}}).catch(()=>{}); /* profile phone can arrive a moment later */
  f("message").addEventListener("input",()=>{count.textContent=f("message").value.length+" / 4000"});
  const phoneOk=v=>/^01[3-9]\d{8}$/.test(normalizePhone(v));
  f("phone").addEventListener("input",()=>f("phone").setCustomValidity(""));
  form.onsubmit=async ev=>{ev.preventDefault();
   f("phone").setCustomValidity(f("phone").value.trim()&&!phoneOk(f("phone").value)?"Enter a Bangladeshi mobile number, e.g. 01712345678":"");
   if(!form.reportValidity()){form.querySelector(":invalid")?.focus();window.GlassUI?.shake(form);return}
   const v=Object.fromEntries(new FormData(form));if(v.website){form.reset();msg.textContent="Your message has been sent to the event team.";return}
   button.disabled=true;button.textContent="Sending…";msg.textContent="";
   try{const topic=(v.topic||"General").slice(0,60),{error}=await withTimeout(sb.from("support_tickets").insert({user_id:user?.id||null,name:v.name.trim(),email:v.email.trim().toLowerCase(),phone:normalizePhone(v.phone),topic,subject:topic+" question",message:v.message.trim()}),8000);if(error)throw error;
    const done=el("div",{className:"msgbox-done"},el("i",{className:"msgbox-ok","aria-hidden":"true",textContent:"✓"}),el("h3",{textContent:"Message sent"}),el("p",{textContent:`Thanks, ${v.name.trim().split(/\s+/)[0]}. The team will reply to ${v.email.trim()} or ${normalizePhone(v.phone)}.`}),el("button",{type:"button",className:"btn o sm",textContent:"Send another message",onclick:()=>{done.remove();form.classList.remove("is-sent");form.reset();count.textContent="0 / 4000";if(user)fill();f("message").focus()}}));
    form.classList.add("is-sent");form.append(done);done.querySelector("button").focus({preventScroll:true})}
   catch(x){msg.textContent=(x.message||"Could not send your message.")+" Please try again.";window.GlassUI?.shake(form)}
   button.disabled=false;button.textContent="Send message"}});
 const stage=document.querySelector("[data-teaser-stage]"),play=stage?.querySelector("[data-video-play]");if(stage&&play&&!stage.dataset.bound){stage.dataset.bound="1";const teaserUrl=window.SITE_CONFIG?.teaser_video_url||"https://www.facebook.com/share/r/1CWLD845Nu/",fallbackLink=stage.querySelector("[data-teaser-fallback]");if(fallbackLink)fallbackLink.href=teaserUrl;play.onclick=()=>{const url=window.SITE_CONFIG?.teaser_video_url||"https://www.facebook.com/share/r/1CWLD845Nu/",player=stage.querySelector("[data-teaser-player]"),fallback=stage.querySelector("[data-teaser-fallback]");player.replaceChildren();fallback.href=url;let parsed;try{parsed=new URL(url,location.href)}catch{parsed=null}if(!parsed){window.GlassUI?.shake(stage);return}const path=parsed.pathname.toLowerCase();if(/\.(mp4|webm)$/.test(path)){const v=el("video",{controls:true,autoplay:true,playsInline:true,src:parsed.href});v.setAttribute("playsinline","");player.append(v)}else{let embed="";if(parsed.hostname.includes("youtu.be")){embed="https://www.youtube-nocookie.com/embed/"+parsed.pathname.slice(1)+"?autoplay=1&playsinline=1"}else if(parsed.hostname.includes("youtube.com")){const id=parsed.searchParams.get("v")||parsed.pathname.match(/\/embed\/([^/]+)/)?.[1];if(id)embed="https://www.youtube-nocookie.com/embed/"+encodeURIComponent(id)+"?autoplay=1&playsinline=1"}else if(parsed.hostname.endsWith("facebook.com")){if(/^\/share\//i.test(path)){window.open(parsed.href,"_blank","noopener,noreferrer");return}embed="https://www.facebook.com/plugins/video.php?href="+encodeURIComponent(parsed.href)+"&show_text=false&autoplay=true"}if(embed){player.append(el("iframe",{src:embed,title:"SCPSC NATIONAL TECH CARNIVAL 1.0 video teaser",allow:"autoplay; encrypted-media; picture-in-picture",allowFullscreen:true,loading:"lazy",referrerPolicy:"no-referrer-when-downgrade"}))}else{window.GlassUI?.shake(stage);return}}stage.classList.add("playing");stage.querySelector(".teaser-poster")?.setAttribute("hidden","");play.hidden=true;player.hidden=false;fallback.hidden=false}}
 mountAuthPage();
 bindImageSkeletons();
 showMine();
 loadPublicResults();
 window.GlassUI?.mount(document)
}

/* v2.7: Edit / complete profile restyled to match the v2 registration form.
   Same fields and rules as before (address, guardian phone and consent stay optional here). */
 const profile=(after,existing=currentProfile,opts={})=>{
 const {Input,AvatarUpload}=window.AuthUI;
 const md=user?.user_metadata||{},p=existing||{};
 const d=el("dialog",{className:"regx pfx"}),f=el("form",{noValidate:true}),msg=el("p",{className:"regx-msg"});
 msg.setAttribute("role","alert");f.setAttribute("data-auth-ui","1");
 let busy=false;
 const close=el("button",{type:"button",className:"dialog-close",textContent:"×",ariaLabel:"Close",title:"Close",onclick:()=>{if(!busy)d.close()}});
 d.addEventListener("cancel",ev=>{if(busy)ev.preventDefault()});
 const isNew=!existing;
 const head=el("div",{className:"regx-head"},el("small",{textContent:"My account"}),el("h3",{textContent:isNew?"Complete your profile":"Edit profile"}),el("p",{textContent:"Keep these up to date. We use them for your gate pass, certificates and results."}));
 const len=(min,max,what)=>v=>{const s=v.trim();return s.length<min?`Enter your ${what}`:s.length>max?`Keep it under ${max} characters`:""};
 const optUrl=kind=>v=>{if(!v.trim())return"";try{normalizeSocialUrl(v,kind);return""}catch{return`Enter a valid ${kind} link or username`}};
 const name=Input({id:"pf-name",name:"full_name",label:"Full name",required:true,autocomplete:"name",value:p.full_name||md.full_name||"",validate:len(2,100,"full name")});
 const phone=Input({id:"pf-phone",name:"phone",label:"Mobile number",type:"tel",required:true,autocomplete:"tel",placeholder:"01712345678",value:p.phone||md.phone||"",validate:v=>{const s=v.trim();return !s||normalizePhone(s).length<7||s.length>20?"Enter a valid mobile number":""}});
 const school=Input({id:"pf-school",name:"school",label:"School / institution",required:true,autocomplete:"organization",value:p.school||md.school||"",validate:len(2,150,"school or institution")});
 const classes=[5,6,7,8,9,10,11,12].map(n=>[String(n),"Class "+n]);if(p.class===13)classes.push(["13","University"]);
 const cls=Input({id:"pf-class",name:"class",label:"Class",required:true,options:[["","Select class"],...classes],value:String(p.class||md.class||10),validate:v=>{const n=Number(v);return Number.isInteger(n)&&n>=5&&n<=13?"":"Select your class"}});
 const address=Input({id:"pf-address",name:"address",label:"Address (optional)",autocomplete:"street-address",value:p.address||md.address||"",validate:v=>v.trim().length>300?"Keep it under 300 characters":""});
 const fb=Input({id:"pf-fb",name:"facebook_url",label:"Facebook (optional)",value:p.facebook_url||"",placeholder:"https://facebook.com/username",validate:optUrl("Facebook")});
 const ig=Input({id:"pf-ig",name:"instagram_url",label:"Instagram (optional)",value:p.instagram_url||"",placeholder:"https://instagram.com/username",validate:optUrl("Instagram")});
 const gPhone=Input({id:"pf-guardian",name:"guardian_phone",label:"Guardian phone number (optional now)",type:"tel",autocomplete:"tel",value:p.guardian_phone||"",validate:v=>{const s=v.trim();if(!s)return"";return normalizePhone(s).length<7||s.length>20?"Enter a valid phone number":""}});
 const consent=el("input",{type:"checkbox",id:"pf-consent"});consent.checked=!!p.consent;
 const cErr=el("p",{className:"field-error",role:"alert",hidden:true});
 const guard=el("div",{className:"regx-warn"},el("b",{textContent:"Guardian consent"}),el("p",{className:"regx-note",textContent:"Students in Classes 5–12 need both before joining an event. You can also add them later when you register."}),gPhone.root,el("div",{className:"regx-tick"},el("label",{className:"regx-check",htmlFor:"pf-consent"},consent,el("span",{textContent:"My guardian knows and consents to my participation"})),cErr));
 const syncGuard=()=>{guard.hidden=Number(cls.getValue())>=13};cls.input.addEventListener("change",syncGuard);syncGuard();
 const av=AvatarUpload({id:"pf-picture",label:p.avatar_url?"Change profile picture":"Upload profile picture",hint:"JPG/PNG · optional",processFile:processAvatarFile,validate:()=>""});
 const cur=p.avatar_url&&safeImgUrl(p.avatar_url)?el("img",{className:"pfx-avatar",src:safeImgUrl(p.avatar_url),alt:"Current profile picture"}):null;
 const sec=(t,...kids)=>el("fieldset",{className:"pfx-sec"},el("legend",{textContent:t}),...kids);
 const body=el("div",{className:"regx-body"},
  sec("About you",el("div",{className:"pfx-row"},cur||el("span",{hidden:true}),av.root),name.root,address.root),
  sec("School & contact",el("div",{className:"regx-grid"},school.root,cls.root),phone.root,guard),
  sec("Social links",el("div",{className:"regx-grid"},fb.root,ig.root)));
 const cancel=el("button",{type:"button",className:"btn o",textContent:"Cancel",onclick:()=>{if(!busy)d.close()}}),save=el("button",{type:"submit",className:"btn neon",textContent:isNew?"Save profile":"Save changes"});
 const foot=el("div",{className:"regx-foot"},cancel,save);
 f.append(close,head,body,msg,foot);d.append(f);document.body.append(d);d.onclose=()=>d.remove();
 f.onsubmit=async ev=>{ev.preventDefault();if(busy)return;
  const list=[name,address,school,cls,phone,fb,ig,gPhone];const bad=list.map(x=>[x,x.validateNow()]).find(x=>!x[1]);if(bad){bad[0].focus();return}
  const young=Number(cls.getValue())<13;cErr.hidden=true;
  if(opts.preview){msg.textContent="Preview only: nothing was saved.";return}
  busy=true;save.disabled=true;cancel.disabled=true;msg.textContent="";
  try{
   await withLoader(async()=>{
    const row={id:user.id,full_name:name.getValue().trim(),phone:phone.getValue().trim(),school:school.getValue().trim(),class:Number(cls.getValue()),address:address.getValue().trim(),
     facebook_url:fb.getValue().trim()?normalizeSocialUrl(fb.getValue(),"Facebook"):null,instagram_url:ig.getValue().trim()?normalizeSocialUrl(ig.getValue(),"Instagram"):null,
     guardian_phone:young?(gPhone.getValue().trim()||null):(p.guardian_phone||null),consent:young?consent.checked:!!p.consent,referred_by_ca:p.referred_by_ca||md.ca_code||null};
    const file=av.getFile();row.avatar_url=file?await uploadAvatar(user.id,file):(p.avatar_url||"");
    currentProfile=await safeUpsertProfile(row);
   },"Saving your profile…");
   syncHeader(currentProfile);d.close();window.GlassUI?.toast?.("Profile saved.");if(typeof after==="function")after();
  }catch(x){msg.textContent=x.message||"Could not save your profile. Please try again.";window.GlassUI?.shake?.(f)}
  finally{busy=false;save.disabled=false;cancel.disabled=false}};
 d.showModal();requestAnimationFrame(()=>name.focus());return d};

/* ===== Event registration (segment-tailored) ===== */
function entryRulesFor(slug,category){
 if(slug==="ai-video"||slug==="gaming-montage")return{accept:"video/mp4,video/webm,.mp4,.webm",types:["video/mp4","video/webm"],max:200*1024*1024,kind:"video",formats:"MP4 or WebM video",maxLabel:"200 MB"};
 if(category==="subm")return{accept:"image/png,image/jpeg,image/webp",types:["image/jpeg","image/png","image/webp"],max:15*1024*1024,kind:"image",formats:"JPG, PNG or WebP image",maxLabel:"15 MB"};
 return null;
}
const fmtBytes=b=>b>=1048576?(b/1048576).toFixed(1)+" MB":Math.max(1,Math.round(b/1024))+" KB";

function EntryDropzone({id,rules}){
 let current=null,busy=false;
 const fileInput=el("input",{id:`${id}-file`,type:"file",accept:rules.accept,className:"au-sr-file","aria-label":"Choose entry file"});
 const svg=document.createElementNS("http://www.w3.org/2000/svg","svg");
 svg.setAttribute("width","34");svg.setAttribute("height","34");svg.setAttribute("viewBox","0 0 24 24");svg.setAttribute("fill","none");svg.setAttribute("stroke","currentColor");svg.setAttribute("stroke-width","1.7");svg.setAttribute("aria-hidden","true");
 svg.innerHTML='<path d="M12 16V5m0 0-4 4m4-4 4 4"/><path d="M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"/>';
 const iconWrap=el("div",{className:"reg-drop-icon","aria-hidden":"true"},svg);
 const titleEl=el("span",{className:"reg-drop-title",textContent:"Drag your entry file here, or click to browse"});
 const hintEl=el("span",{className:"reg-drop-hint",textContent:`${rules.formats} · up to ${rules.maxLabel}`});
 const fileNameEl=el("b",{textContent:""});
 const fileMetaEl=el("span",{textContent:""});
 const removeBtn=el("button",{type:"button",className:"reg-file-remove",textContent:"Remove",onclick:e=>{e.stopPropagation();if(busy)return;current=null;fileInput.value="";fileCard.hidden=true;iconWrap.hidden=false;titleEl.hidden=false;hintEl.hidden=false;zone.classList.remove("has-file");setError("");}});
 removeBtn.addEventListener("keydown",e=>e.stopPropagation());
 const fileCard=el("div",{className:"reg-file-card",hidden:true},
  el("span",{className:"reg-file-kind","aria-hidden":"true",textContent:rules.kind==="video"?"VIDEO":"IMAGE"}),
  el("span",{className:"reg-file-meta"},fileNameEl,fileMetaEl),
  removeBtn);
 const barFill=el("i");
 const progLabel=el("span",{className:"reg-progress-label",textContent:""});
 const progWrap=el("div",{className:"reg-progress-wrap",hidden:true},el("div",{className:"reg-progress"},barFill),progLabel);
 const zone=el("div",{className:"reg-dropzone",role:"button",tabIndex:0,"aria-label":"Upload your entry file"},iconWrap,titleEl,hintEl,fileCard,progWrap,fileInput);
 const errId=`${id}-error`;
 const errEl=el("p",{id:errId,className:"au-error",hidden:true});
 errEl.setAttribute("aria-live","polite");
 const setError=m=>{errEl.textContent=m||"";errEl.hidden=!m;zone.classList.toggle("is-invalid",!!m);if(m)zone.setAttribute("aria-describedby",errId);else zone.removeAttribute("aria-describedby");};
 function check(file){
  if(!file.type||!rules.types.includes(file.type))throw new Error(rules.kind==="video"?"Please choose an MP4 or WebM video file.":"Please choose a JPG, PNG or WebP image.");
  if(file.size===0)throw new Error("That file is empty.");
  if(file.size>rules.max)throw new Error(`File is too large. Maximum size is ${rules.maxLabel}.`);
 }
 function handleFile(file){
  if(busy||!file)return;
  setError("");
  try{check(file)}catch(x){current=null;fileInput.value="";fileCard.hidden=true;iconWrap.hidden=false;titleEl.hidden=false;hintEl.hidden=false;zone.classList.remove("has-file");setError(x.message);return}
  current=file;
  fileNameEl.textContent=file.name;
  fileMetaEl.textContent=`${fmtBytes(file.size)} · ${file.type}`;
  fileCard.hidden=false;iconWrap.hidden=true;titleEl.hidden=true;hintEl.hidden=true;
  zone.classList.add("has-file");
 }
 zone.addEventListener("click",()=>{if(!busy)fileInput.click()});
 zone.addEventListener("keydown",e=>{if(e.target!==zone)return;if(e.key==="Enter"||e.key===" "){e.preventDefault();if(!busy)fileInput.click()}});
 zone.addEventListener("dragover",e=>{e.preventDefault();if(!busy)zone.classList.add("is-dragover")});
 zone.addEventListener("dragleave",()=>zone.classList.remove("is-dragover"));
 zone.addEventListener("drop",e=>{e.preventDefault();zone.classList.remove("is-dragover");handleFile(e.dataTransfer?.files?.[0])});
 fileInput.addEventListener("change",()=>handleFile(fileInput.files?.[0]));
 const root=el("div",{className:"reg-drop-field"},zone,errEl);
 return {
  root,
  getFile:()=>current,
  setError,clearError:()=>setError(""),
  validateNow:()=>{const m=current?"":`Upload your entry file (${rules.formats}, up to ${rules.maxLabel}).`;setError(m);return !m;},
  focus:()=>zone.focus(),
  setBusy:v=>{busy=!!v},
  setProgress:(frac,label)=>{if(frac===null){progWrap.hidden=true;barFill.style.width="0%";return}progWrap.hidden=false;const pct=Math.round(Math.max(0,Math.min(1,frac))*100);barFill.style.width=pct+"%";progLabel.textContent=label||`Uploading… ${pct}%`;}
 };
}

async function uploadEntryFile(file,slug,onProgress){
 const {data:{session},error}=await sb.auth.getSession();
 if(error||!session?.access_token)throw new Error("Your session has expired. Please log in again.");
 const safe=String(file.name||"entry").replace(/[^\w.\-]+/g,"_").slice(-90)||"entry";
 const path=`${user.id}/${slug}/${crypto.randomUUID()}-${safe}`;
 const url=`${CFG.url}/storage/v1/object/entries/${path.split("/").map(encodeURIComponent).join("/")}`;
 await new Promise((resolve,reject)=>{
  const xhr=new XMLHttpRequest();
  xhr.upload.onprogress=e=>{if(e.lengthComputable)onProgress(e.loaded/e.total)};
  xhr.onload=()=>{if(xhr.status>=200&&xhr.status<300)resolve();else{let m=`Upload failed (status ${xhr.status}). Try again.`;try{m=JSON.parse(xhr.responseText).message||m}catch{}reject(new Error(m))}};
  xhr.onerror=()=>reject(new Error("Upload failed. Check your connection and try again."));
  xhr.ontimeout=()=>reject(new Error("Upload timed out. Check your connection and try again."));
  xhr.onabort=()=>reject(new Error("Upload cancelled."));
  xhr.timeout=15*60*1000;
  xhr.open("POST",url);
  xhr.setRequestHeader("Authorization",`Bearer ${session.access_token}`);
  xhr.setRequestHeader("apikey",CFG.key);
  xhr.setRequestHeader("Content-Type",file.type||"application/octet-stream");
  xhr.setRequestHeader("x-upsert","false");
  xhr.send(file);
 });
 return {path,name:file.name};
}

function openRegistrationDialog(slug,p,e){
 const {Input}=window.AuthUI;
 const isTeam=e.team_max>1,isPaid=(Number(e.fee)||0)>0,isSubm=e.category==="subm";
 const rules=isSubm?entryRulesFor(slug,e.category):null;
 const needGuardian=p.class<13&&(!p.consent||!p.guardian_phone);
 const sizeText=e.team_max===1?"Solo":e.team_min===e.team_max?`Team of ${e.team_max}`:`Team of ${e.team_min}–${e.team_max}`;
 const feeText=e.fee===null?"Fee via Cyber Pass":Number(e.fee)===0?"Free entry":`Fee ৳${e.fee}`;
 const fe=EV.find(x=>x[0]===slug);
 const coverSrc=PHOTO[slug]?`public/images/events/${PHOTO[slug]}.webp`:((IMG[fe?.[6]]||IMG[CI[e.category]]||IMG.gm)[0]);
 const modeText=fe?.[5]||"Mode to be announced";
 const nameValidate=v=>{const s=String(v||"").trim();return s.length>=2&&s.length<=120?"":"Enter the full name (at least 2 characters)"};
 const phoneValidate=v=>normalizePhone(v).length>=7?"":"Enter a valid phone number";
 const emailValidate=v=>/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(v||"").trim())?"":"Enter a valid email address";

 const d=el("dialog",{className:"reg-dialog pf-dialog"});
 const form=el("form",{className:"reg-form",noValidate:true});
 form.setAttribute("data-auth-ui","1");
 const msg=el("p",{className:"reg-msg",role:"alert"});
 let submitting=false;
 const closeBtn=el("button",{type:"button",className:"dialog-close",textContent:"×",ariaLabel:"Close",title:"Close",onclick:()=>{if(!submitting)d.close()}});
 d.addEventListener("cancel",e=>{if(submitting)e.preventDefault()});

 const banner=el("div",{className:"reg-banner"},
  el("img",{src:coverSrc,alt:""}),
  el("div",{className:"reg-banner-in"},
   el("span",{className:"reg-kicker",textContent:"Event registration"}),
   el("h3",{textContent:e.name}),
   el("p",{className:"reg-meta",textContent:`${feeText} · ${modeText} · ${sizeText}`})));

 const body=el("div",{className:"reg-body"});

 /* Guardian consent (Classes 5–12) */
 let guardianPhone=null,guardianConsent=null,guardianConsentErr=null;
 if(needGuardian){
  guardianPhone=Input({id:"reg-guardian-phone",name:"guardian_phone",label:"Guardian phone number",type:"tel",required:true,value:p.guardian_phone||"",autocomplete:"tel",validate:phoneValidate});
  guardianConsent=el("input",{id:"reg-guardian-consent",type:"checkbox",name:"guardian_consent"});
  guardianConsent.checked=!!p.consent;
  guardianConsentErr=el("p",{className:"field-error",role:"alert",hidden:true});
  body.append(el("section",{className:"reg-sec reg-sec-warn"},
   el("h4",{textContent:"Guardian consent"}),
   el("p",{className:"reg-note",textContent:"Students in Classes 5–12 need a guardian phone number and consent to enter events."}),
   guardianPhone.root,
   el("label",{className:"reg-check",htmlFor:"reg-guardian-consent"},guardianConsent,el("span",{textContent:"My guardian knows and consents to my participation"})),
   guardianConsentErr));
 }

 /* Participant / team details */
 let nameField=null,teamField=null,leaderEmail=null,leaderPhone=null;
 const mateFields=[];
 const secAbout=el("section",{className:"reg-sec"},el("h4",{textContent:isTeam?"Team details":"Your details"}));
 if(isTeam){
  teamField=Input({id:"reg-team-name",name:"team_name",label:"Team name",required:true,placeholder:"e.g. Code Crusaders",validate:v=>{const s=String(v||"").trim();return s.length>=2&&s.length<=80?"":"Enter your team name (2–80 characters)"}});
  leaderEmail=Input({id:"reg-leader-email",name:"leader_email",label:"Team leader email",type:"email",required:true,value:user.email||"",autocomplete:"email",validate:emailValidate});
  leaderPhone=Input({id:"reg-leader-phone",name:"leader_phone",label:"Team leader phone",type:"tel",required:true,value:p.phone||"",autocomplete:"tel",placeholder:"01XXXXXXXXX",validate:phoneValidate});
  const autofillBtn=el("button",{type:"button",className:"btn o sm",textContent:"Autofill from my profile",onclick:ev=>{
   const em=user.email||"",ph=p.phone||"";
   if(em)leaderEmail.setValue(em);
   if(ph)leaderPhone.setValue(ph);
   leaderEmail.clearError();leaderPhone.clearError();
   const b=ev.currentTarget,orig=b.textContent;b.textContent=(em||ph)?"Filled from profile ✓":"Profile phone is empty — please type it";setTimeout(()=>{if(b.isConnected)b.textContent=orig},1600);
  }});
  const leaderLine=el("p",{className:"reg-leader-line"},el("span",{textContent:"Team leader: "}),el("b",{textContent:p.full_name||user.email||"You"}));
  secAbout.append(
   el("div",{className:"reg-autofill-row"},autofillBtn),
   leaderLine,
   el("div",{className:"reg-grid"},teamField.root,leaderPhone.root,leaderEmail.root),
   el("p",{className:"reg-note",textContent:`Add the names of your other members. The team will have ${e.team_min}–${e.team_max} people including you as leader.`}));
  const matesWrap=el("div",{className:"reg-grid"});
  for(let i=1;i<e.team_max;i++){
   const req=i<e.team_min;
   const f=Input({id:`reg-mate-${i}`,name:`member_${i}`,label:`Teammate ${i} name`,required:req,placeholder:"Full name",validate:v=>{const s=String(v||"").trim();if(!s)return req?"Enter this teammate's name":"";return s.length>=2&&s.length<=120?"":"Enter the full name (2–120 characters)"}});
   mateFields.push(f);matesWrap.append(f.root);
  }
  secAbout.append(matesWrap);
 }else{
  nameField=Input({id:"reg-name",name:"participant_name",label:"Participant name",required:true,value:p.full_name||"",autocomplete:"name",validate:nameValidate});
  secAbout.append(nameField.root,el("p",{className:"reg-note",textContent:"This name is printed on your gate pass."}));
 }
 body.append(secAbout);

 /* Direct entry upload (submission segments) */
 let drop=null;
 if(isSubm&&rules){
  drop=EntryDropzone({id:"reg-entry",rules});
  const hints={
   "ai-video":"Upload your finished AI-generated video. Make sure every AI tool you used is credited in the work itself.",
   "gaming-montage":"Upload your edited gameplay montage video — your own clips and editing.",
   "poster-designing":"Upload your final poster design.",
   "mobile-photography":"Upload your photograph (selected works are framed for exhibition)."};
  body.append(el("section",{className:"reg-sec"},
   el("h4",{textContent:"Your entry"}),
   el("p",{className:"reg-note",textContent:hints[slug]||"Upload your entry file to complete this registration."}),
   drop.root));
 }

 /* Payment (paid segments) */
 let txnField=null,payerField=null,promoField=null;
 if(isPaid){
  const pay=window.SITE_CONFIG||{};
  txnField=Input({id:"reg-txn",name:"txn_id",label:"Payment transaction ID",placeholder:"e.g. 9HX7… (required unless fully discounted)",validate:v=>promoField.getValue().trim()?"":(String(v||"").trim()?"":"Enter the transaction ID, or a promo/CA code if you have one")});
  payerField=Input({id:"reg-payer-phone",name:"payer_phone",label:"Sender phone / bKash, Nagad or Rocket number",type:"tel",placeholder:"01XXXXXXXXX",validate:v=>promoField.getValue().trim()?"":(normalizePhone(v).length>=5?"":"Enter the sender phone number")});
  promoField=Input({id:"reg-promo",name:"promo_code",label:"Promo or CA code (optional, e.g. CA123)",value:p.referred_by_ca||"",validate:()=>"",onChange:()=>{txnField.clearError();payerField.clearError()}});
  body.append(el("section",{className:"reg-sec"},
   el("h4",{textContent:"Payment"}),
   el("div",{className:"reg-note"},document.createTextNode(`Registration fee: ৳${e.fee}. `),
    el("span",{textContent:`Send payment to bKash ${pay.bkash_number||"—"} · Nagad ${pay.nagad_number||"—"} · Rocket ${pay.rocket_number||"—"}.`}),
    pay.payment_instructions?el("span",{textContent:" "+pay.payment_instructions}):null),
   el("div",{className:"reg-grid"},txnField.root,payerField.root,promoField.root)));
 }

 /* Agreement */
 const agreeCheck=el("input",{id:"reg-agree",type:"checkbox",name:"agree"});
 const agreeErr=el("p",{className:"field-error",role:"alert",hidden:true});
 body.append(
  el("label",{className:"reg-check",htmlFor:"reg-agree"},agreeCheck,el("span",{textContent:"I accept the privacy policy and fest protocols"})),
  agreeErr);

 /* Footer: slide-to-confirm for paid, plain button otherwise */
 const okBtn=el("button",{className:"btn sm",type:"submit",textContent:isSubm?"Submit entry":isPaid?"Confirm registration":"Register"});
 okBtn.dataset.authControl="1";
 let slide=null,slideDone=false;
 if(isPaid){
  okBtn.hidden=true;
  const range=el("input",{type:"range",min:0,max:100,value:0,step:1,"aria-label":"Slide to confirm paid registration"});
  slide=el("label",{className:"slide-confirm"},el("span",{textContent:"Slide to confirm registration"}),range);
  range.oninput=()=>{slide.style.setProperty("--slide-progress",range.value+"%");if(+range.value===100&&!submitting){slideDone=true;okBtn.hidden=false;form.requestSubmit();setTimeout(()=>{if(range.isConnected){range.value=0;slide.style.setProperty("--slide-progress","0%");okBtn.hidden=true}},450)}};
 }
 const foot=el("div",{className:"reg-foot"},msg,slide||document.createTextNode(""),okBtn);

 form.append(closeBtn,banner,body,foot);
 d.append(form);
 document.body.append(d);
 d.onclose=()=>d.remove();
 d.showModal();
 requestAnimationFrame(()=>{(needGuardian?guardianPhone:(isTeam?teamField:nameField))?.focus()});

 let uploadedCache=null;
 form.onsubmit=async ev=>{
  ev.preventDefault();
  if(submitting)return;
  if(isPaid){if(!slideDone){msg.textContent="Please slide to confirm your registration.";return}slideDone=false;}
  msg.textContent="";
  const checks=[];
  if(needGuardian)checks.push([guardianPhone,guardianPhone.validateNow()]);
  if(isTeam){
   checks.push([teamField,teamField.validateNow()],[leaderEmail,leaderEmail.validateNow()],[leaderPhone,leaderPhone.validateNow()]);
   mateFields.forEach(f=>checks.push([f,f.validateNow()]));
  }else{
   checks.push([nameField,nameField.validateNow()]);
  }
  if(drop)checks.push([drop,drop.validateNow()]);
  if(isPaid){checks.push([txnField,txnField.validateNow()],[payerField,payerField.validateNow()])}
  const firstBad=checks.find(([,ok])=>!ok);
  if(firstBad){firstBad[0].focus();return}
  if(needGuardian){
   if(!guardianConsent.checked){guardianConsentErr.textContent="Please confirm guardian consent";guardianConsentErr.hidden=false;guardianConsent.focus();return}
   guardianConsentErr.hidden=true;
  }
  if(!agreeCheck.checked){agreeErr.textContent="Please accept the privacy policy and fest protocols";agreeErr.hidden=false;agreeCheck.focus();return}
  agreeErr.hidden=true;

  const oldLabel=okBtn.textContent;
  submitting=true;closeBtn.disabled=true;form.inert=true;
  okBtn.disabled=true;if(slide)slide.style.opacity=".55";
  try{
   let entryPath=null,entryName=null;
   if(drop){
    const file=drop.getFile();
    const cacheKey=file?`${file.name}|${file.size}|${file.lastModified}`:"";
    if(uploadedCache&&uploadedCache.key===cacheKey){entryPath=uploadedCache.path;entryName=uploadedCache.name;drop.setProgress(1,"Entry uploaded ✓");}
    else{
     okBtn.textContent="Uploading your entry…";
     drop.setBusy(true);drop.setProgress(0,"Uploading your entry…");
     try{const up=await uploadEntryFile(file,slug,frac=>drop.setProgress(frac));entryPath=up.path;entryName=up.name;uploadedCache={key:cacheKey,path:up.path,name:up.name};drop.setProgress(1,"Entry uploaded ✓");}
     catch(x){drop.setProgress(null);throw x}
    }
   }
   okBtn.textContent="Submitting…";
   await withLoader(async()=>{
    if(needGuardian)must(await sb.from("profiles").update({guardian_phone:guardianPhone.getValue().trim(),consent:!!guardianConsent.checked}).eq("id",user.id));
    try{
     must(await sb.rpc("register",{
      p_event:slug,
      p_team:isTeam?teamField.getValue().trim():null,
      p_txn:isPaid?(txnField.getValue().trim()||null):null,
      p_payer_phone:isPaid?(payerField.getValue().trim()||null):null,
      p_promo:isPaid?(promoField.getValue().trim()||null):null,
      p_member_names:isTeam?mateFields.map(f=>f.getValue().trim()).filter(Boolean):[],
      p_participant_name:isTeam?((p.full_name||"").slice(0,120)||null):nameField.getValue().trim(),
      p_leader_email:isTeam?leaderEmail.getValue().trim():(user.email||null),
      p_leader_phone:isTeam?leaderPhone.getValue().trim():(p.phone||null),
      p_entry_path:entryPath,p_entry_name:entryName
     }));
    }catch(x){if(!/already registered/i.test(x?.message||""))throw x}
   },"Submitting registration…");
   d.close();
   await showMine();
   const {data:passes,personPass}=await fetchMyRegistrationsAndPasses().catch(()=>({data:[],personPass:null}));
   const createdPass=(personPass?.gate_pass_code&&personPass)||(passes||[]).find(x=>x.event_slug===slug&&x.status!=="rejected");
   if(createdPass?.gate_pass_code)setTimeout(()=>openGatePassModal(createdPass,true),60);
   window.GlassUI?.toast?.(isSubm?"Entry submitted successfully. Good luck!":isPaid?"Registration submitted — we will verify your payment shortly.":"Registered successfully!");
  }catch(x){
   msg.textContent=x.message||"Request failed. Check your details and try again.";
   window.GlassUI?.shake?.(form);
  }finally{
   submitting=false;closeBtn.disabled=false;form.inert=false;
   if(drop)drop.setBusy(false);
   okBtn.disabled=false;okBtn.textContent=oldLabel;if(slide)slide.style.opacity="";
  }
 };
}

async function register(slug){
 if(BLOCKED_EVENTS.has(slug)){window.GlassUI?.toast?.("This segment is no longer available.");return;}
 if(window.SITE_CONFIG?.registrations_open===false){window.GlassUI?.toast?.("Registrations are closed.");return;}
 if(!user){try{await withTimeout(authReady,8000)}catch{}} /* v2.13: sign-in may still be loading */
 if(!user){try{const {data}=await sb.auth.getSession();if(data?.session?.user)user=data.session.user}catch{}}
 if(!user){
  pendingEventSlug=slug;
  window.GlassUI?.toast?.("Log in or create an account to register.");
  location.hash="#login";
  return;
 }
 const [p,e]=await withLoader(()=>Promise.all([
  sb.from("profiles").select("id,full_name,phone,class,guardian_phone,consent,referred_by_ca").eq("id",user.id).maybeSingle().then(must),
  sb.from("events").select("*").eq("slug",slug).maybeSingle().then(must).then(ev=>{if(!ev)throw new Error("This segment is not set up in the database yet, so registration is not possible. An organiser needs to add it in Admin → Competitions → Segments.");return ev})
 ]),"Loading event…");
 if(!p)return profile(()=>register(slug));
 regWizard(slug,p,e);
}

/* v2.6: step-by-step event registration (details → entry → payment → confirm).
   The look and steps are v2's; the fields, entry upload, checks and the "register" call are the team's (ntc-testing). */
function regWizard(slug,p,e,opts={}){
 const {Input}=window.AuthUI;
 const isTeam=e.team_max>1,isPaid=(Number(e.fee)||0)>0,isSubm=e.category==="subm";
 const rules=isSubm?entryRulesFor(slug,e.category):null;
 if(p.class<13&&((e.min_class!=null&&p.class<e.min_class)||(e.max_class!=null&&p.class>e.max_class))){const lim=e.min_class!=null&&e.max_class!=null?`Classes ${e.min_class}–${e.max_class}`:e.min_class!=null?`Class ${e.min_class} and above`:`up to Class ${e.max_class}`;window.GlassUI?.toast?.(`${e.name||"This event"} is open to ${lim}. Your profile says Class ${p.class}.`);return}
 const needGuardian=p.class<13&&(!p.consent||!p.guardian_phone);
 const pay=window.SITE_CONFIG||{};
 const size=e.team_max>1?(e.team_min===e.team_max?`Team of ${e.team_max}`:`Team of ${e.team_min}–${e.team_max}`):"Solo";
 const nameValidate=v=>{const s=String(v||"").trim();return s.length>=2&&s.length<=120?"":"Enter the full name (at least 2 characters)"};
 const phoneValidate=v=>normalizePhone(v).length>=7?"":"Enter a valid phone number";
 const emailValidate=v=>/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(v||"").trim())?"":"Enter a valid email address";
 const steps=[["details",isTeam?"Team":"Details"],...(rules?[["entry","Entry"]]:[]),...(isPaid?[["payment","Payment"]]:[]),["confirm","Confirm"]];
 const d=el("dialog",{className:"regx"}),f=el("form",{noValidate:true}),msg=el("p",{className:"regx-msg"});
 msg.setAttribute("role","alert");f.setAttribute("data-auth-ui","1");
 let busy=false;
 const close=el("button",{type:"button",className:"dialog-close",textContent:"×",ariaLabel:"Close",title:"Close",onclick:()=>{if(!busy)d.close()}});
 d.addEventListener("cancel",ev=>{if(busy)ev.preventDefault()});
 const head=el("div",{className:"regx-head"},el("small",{textContent:"Event registration"}),el("h3",{textContent:e.name}),el("p",{textContent:[size,isPaid?"৳"+e.fee:e.fee===null?"Included with Cyber Pass":"Free"].join(" · ")}));
 const bar=el("ol",{className:"regx-steps"},...steps.map(([,t],i)=>el("li",{},el("i",{textContent:String(i+1)}),el("span",{textContent:t}))));
 const note=t=>el("p",{className:"regx-note",textContent:t});
 const tick=(label,id)=>{const i=el("input",{type:"checkbox",id}),err=el("p",{className:"field-error",role:"alert",hidden:true});return {i,err,root:el("div",{className:"regx-tick"},el("label",{className:"regx-check",htmlFor:id},i,el("span",{textContent:label})),err),fail(m){err.textContent=m;err.hidden=false;i.focus();return false},ok(){err.hidden=true;return true}}};
 const firstBad=list=>{const bad=list.filter(Boolean).map(x=>[x,x.validateNow()]).find(x=>!x[1]);if(bad){bad[0].focus();return true}return false};
 const panes={},checks={};

 /* Step 1: details */
 const det=el("div",{className:"regx-pane"});
 let gPhone=null,gConsent=null;
 if(needGuardian){
  gPhone=Input({id:"reg-guardian-phone",name:"guardian_phone",label:"Guardian phone number",type:"tel",required:true,value:p.guardian_phone||"",autocomplete:"tel",validate:phoneValidate});
  gConsent=tick("My guardian knows and consents to my participation","reg-guardian-consent");gConsent.i.checked=!!p.consent;
  det.append(el("div",{className:"regx-warn"},el("b",{textContent:"Guardian consent"}),note("Students in Classes 5–12 need a guardian phone number and consent to enter events."),gPhone.root,gConsent.root));
 }
 let nameField=null,teamField=null,leaderEmail=null,leaderPhone=null;const mates=[];
 if(isTeam){
  teamField=Input({id:"reg-team-name",name:"team_name",label:"Team name",required:true,placeholder:"e.g. Code Crusaders",validate:v=>{const s=String(v||"").trim();return s.length>=2&&s.length<=80?"":"Enter your team name (2–80 characters)"}});
  leaderEmail=Input({id:"reg-leader-email",name:"leader_email",label:"Team leader email",type:"email",required:true,value:user?.email||"",autocomplete:"email",validate:emailValidate});
  leaderPhone=Input({id:"reg-leader-phone",name:"leader_phone",label:"Team leader phone",type:"tel",required:true,value:p.phone||"",autocomplete:"tel",placeholder:"01XXXXXXXXX",validate:phoneValidate});
  const autofill=el("button",{type:"button",className:"btn o sm",textContent:"Autofill from my profile",onclick:ev=>{const em=user?.email||"",ph=p.phone||"";if(em)leaderEmail.setValue(em);if(ph)leaderPhone.setValue(ph);leaderEmail.clearError();leaderPhone.clearError();const b=ev.currentTarget,o=b.textContent;b.textContent=(em||ph)?"Filled from profile ✓":"Profile phone is empty, please type it";setTimeout(()=>{if(b.isConnected)b.textContent=o},1600)}});
  det.append(el("div",{className:"regx-row"},el("p",{className:"regx-lead"},el("span",{textContent:"Team leader: "}),el("b",{textContent:p.full_name||user?.email||"You"})),autofill),
   el("div",{className:"regx-grid"},teamField.root,leaderPhone.root,leaderEmail.root),
   note(`Add the names of your other members. The team has ${e.team_min}–${e.team_max} people including you as leader.`));
  const grid=el("div",{className:"regx-grid"});
  for(let i=1;i<e.team_max;i++){const req=i<e.team_min;const m=Input({id:`reg-mate-${i}`,name:`member_${i}`,label:`Teammate ${i} name${req?"":" (optional)"}`,required:req,placeholder:"Full name",validate:v=>{const s=String(v||"").trim();if(!s)return req?"Enter this teammate's name":"";return s.length>=2&&s.length<=120?"":"Enter the full name (2–120 characters)"}});mates.push(m);grid.append(m.root)}
  det.append(grid);
 }else{
  nameField=Input({id:"reg-name",name:"participant_name",label:"Participant name",required:true,value:p.full_name||"",autocomplete:"name",validate:nameValidate});
  det.append(nameField.root,note("This name is printed on your gate pass."));
 }
 panes.details=det;
 checks.details=()=>{if(firstBad([gPhone,...(isTeam?[teamField,leaderEmail,leaderPhone,...mates]:[nameField])]))return false;if(gConsent)return gConsent.i.checked?gConsent.ok():gConsent.fail("Please confirm guardian consent");return true};

 /* Step 2: entry upload (submission segments) */
 let drop=null;
 if(rules){
  drop=EntryDropzone({id:"reg-entry",rules});
  const hints={"ai-video":"Upload your finished AI-generated video. Credit every AI tool you used in the work itself.","gaming-montage":"Upload your edited gameplay montage: your own clips and editing.","poster-designing":"Upload your final poster design.","mobile-photography":"Upload your photograph. Selected works are framed for the exhibition."};
  panes.entry=el("div",{className:"regx-pane"},note(hints[slug]||"Upload your entry file to complete this registration."),drop.root);
  checks.entry=()=>{if(!drop.validateNow()){drop.focus();return false}return true};
 }

 /* Step 3: payment (paid segments) */
 let txn=null,payer=null,promo=null;
 if(isPaid){
  const methods=[["bKash",pay.bkash_number],["Nagad",pay.nagad_number],["Rocket",pay.rocket_number]].filter(x=>x[1]);
  const amt=el("div",{className:"regx-amt"},el("small",{textContent:"Amount to send"}),el("b",{textContent:"৳"+e.fee}));
  const list=el("div",{className:"regx-pay"},...(methods.length?methods.map(([n,num])=>{const b=el("button",{type:"button",className:"btn o sm copy-button",textContent:"Copy"});b.setAttribute("data-copy",num);return el("div",{className:"regx-payrow"},el("span",{textContent:n}),el("b",{textContent:num}),b)}):[note("Payment numbers will be announced soon.")]));
  txn=Input({id:"reg-txn",name:"txn_id",label:"Payment transaction ID",placeholder:"e.g. 9HX7… (not needed if a code covers the fee)",validate:v=>promo.getValue().trim()?"":(String(v||"").trim()?"":"Enter the transaction ID, or a promo/CA code if you have one")});
  payer=Input({id:"reg-payer-phone",name:"payer_phone",label:"Sender phone (bKash, Nagad or Rocket number)",type:"tel",placeholder:"01XXXXXXXXX",validate:v=>promo.getValue().trim()?"":(normalizePhone(v).length>=5?"":"Enter the sender phone number")});
  promo=Input({id:"reg-promo",name:"promo_code",label:"Promo or CA code (optional, e.g. CA123)",value:p.referred_by_ca||"",validate:()=>"",onChange:()=>{txn.clearError();payer.clearError()}});
  panes.payment=el("div",{className:"regx-pane"},amt,list,...(pay.payment_instructions?[note(pay.payment_instructions)]:[]),el("div",{className:"regx-grid"},txn.root,payer.root,promo.root));
  checks.payment=()=>!firstBad([txn,payer]);
 }

 /* Step 4: confirm */
 const sum=el("dl",{className:"regx-sum"}),agree=tick("I accept the privacy policy and fest protocols","reg-agree");
 const con=el("div",{className:"regx-pane"},sum,agree.root);
 const range=el("input",{type:"range",min:0,max:100,value:0,step:1,ariaLabel:"Slide to confirm registration"}),slide=el("label",{className:"regx-slide"},el("span",{textContent:"Slide to confirm →"}),range);
 if(isPaid)con.append(slide);
 panes.confirm=con;
 checks.confirm=()=>agree.i.checked?agree.ok():agree.fail("Please accept the privacy policy and fest protocols");

 const back=el("button",{type:"button",className:"btn o",textContent:"Back"}),next=el("button",{type:"submit",className:"btn neon",textContent:"Continue"});
 const foot=el("div",{className:"regx-foot"},back,next);
 const body=el("div",{className:"regx-body"},...steps.map(([k])=>panes[k]));
 f.append(close,head,bar,body,msg,foot);d.append(f);document.body.append(d);d.onclose=()=>d.remove();
 let at=0;
 const fill=()=>{const rows=[["Event",e.name],["Entry",size]];
  if(isTeam){rows.push(["Team",teamField.getValue().trim()],["Leader",[p.full_name,leaderPhone.getValue().trim(),leaderEmail.getValue().trim()].filter(Boolean).join(" · ")]);const mm=mates.map(m=>m.getValue().trim()).filter(Boolean);if(mm.length)rows.push(["Teammates",mm.join(", ")])}
  else rows.push(["Name",nameField.getValue().trim()]);
  if(drop?.getFile())rows.push(["Entry file",drop.getFile().name]);
  rows.push(["Fee",isPaid?"৳"+e.fee:e.fee===null?"Included with Cyber Pass":"Free"]);
  if(isPaid&&txn.getValue().trim())rows.push(["Transaction ID",txn.getValue().trim()]);
  if(isPaid&&promo.getValue().trim())rows.push(["Promo / CA code",promo.getValue().trim().toUpperCase()]);
  sum.replaceChildren(...rows.flatMap(([a,b])=>[el("dt",{textContent:a}),el("dd",{textContent:b||"—"})]))};
 const show=i=>{at=i;steps.forEach(([k],j)=>{panes[k].hidden=j!==i;bar.children[j].className=j<i?"done":j===i?"now":""});back.hidden=i===0;const last=i===steps.length-1;next.textContent=last?(isSubm?"Submit entry":"Confirm registration"):"Continue";next.hidden=last&&isPaid;msg.textContent="";if(steps[i][0]==="confirm")fill();const first=panes[steps[i][0]].querySelector("input,[tabindex='0']");if(first&&matchMedia("(hover:hover)").matches)first.focus()};
 back.onclick=()=>{if(!busy)show(Math.max(0,at-1))};
 let uploaded=null;
 const go=async()=>{if(busy)return;for(let j=0;j<steps.length;j++){if(!checks[steps[j][0]]()){if(j!==at)show(j);checks[steps[j][0]]();return}}
  busy=true;next.disabled=true;back.disabled=true;slide.classList.add("busy");msg.textContent="";
  const values={slug,team:teamField?.getValue().trim()||null,mates:mates.map(m=>m.getValue().trim()).filter(Boolean),name:nameField?.getValue().trim()||null,leaderEmail:leaderEmail?.getValue().trim()||null,leaderPhone:leaderPhone?.getValue().trim()||null,txn:txn?.getValue().trim()||null,payer:payer?.getValue().trim()||null,promo:promo?.getValue().trim()||null,guardianPhone:gPhone?.getValue().trim()||null,consent:!!gConsent?.i.checked};
  try{
   if(opts.preview){msg.textContent="Preview only: nothing was sent.";console.log("preview submit",values,drop?.getFile());return}
   let entryPath=null,entryName=null;
   if(drop){const file=drop.getFile(),key=`${file.name}|${file.size}|${file.lastModified}`;
    if(uploaded?.key===key){entryPath=uploaded.path;entryName=uploaded.name}
    else{msg.textContent="Uploading your entry…";drop.setBusy(true);drop.setProgress(0,"Uploading your entry…");
     try{const up=await uploadEntryFile(file,slug,fr=>drop.setProgress(fr));entryPath=up.path;entryName=up.name;uploaded={key,...up};drop.setProgress(1,"Entry uploaded ✓")}
     catch(x){drop.setProgress(null);throw x}finally{drop.setBusy(false)}}}
   msg.textContent="Submitting…";
   await withLoader(async()=>{
    if(needGuardian)must(await sb.from("profiles").update({guardian_phone:values.guardianPhone,consent:values.consent}).eq("id",user.id));
    try{must(await sb.rpc("register",{p_event:slug,p_team:isTeam?values.team:null,p_txn:isPaid?values.txn:null,p_payer_phone:isPaid?values.payer:null,p_promo:isPaid?values.promo:null,p_member_names:isTeam?values.mates:[],p_participant_name:isTeam?((p.full_name||"").slice(0,120)||null):values.name,p_leader_email:isTeam?values.leaderEmail:(user.email||null),p_leader_phone:isTeam?values.leaderPhone:(p.phone||null),p_entry_path:entryPath,p_entry_name:entryName}))}
    catch(x){if(!/already registered/i.test(x?.message||""))throw x}
   },"Submitting registration…");
   body.replaceChildren(el("div",{className:"regx-done"},el("i",{textContent:"✓"}),el("h4",{textContent:isSubm?"Entry submitted":"You're registered"}),el("p",{textContent:isPaid?"Status: pending review. The team will check your payment and confirm.":"Status: pending review. You'll see updates and your gate pass on your profile."})));
   bar.hidden=true;msg.textContent="";
   const passBtn=el("button",{type:"button",className:"btn o",textContent:"Show gate pass",hidden:true});
   foot.replaceChildren(el("a",{className:"btn neon",href:"#my",textContent:"Go to my profile",onclick:()=>d.close()}),passBtn,el("button",{type:"button",className:"btn o",textContent:"Close",onclick:()=>d.close()}));
   showMine();
   fetchMyRegistrationsAndPasses().then(({data,personPass})=>{const pass=(personPass?.gate_pass_code&&personPass)||(data||[]).find(x=>x.event_slug===slug&&x.status!=="rejected");if(pass?.gate_pass_code&&passBtn.isConnected){passBtn.hidden=false;passBtn.onclick=()=>{d.close();openGatePassModal(pass,true)}}}).catch(()=>{});
   window.GlassUI?.toast?.(isSubm?"Entry submitted. Good luck!":isPaid?"Registration submitted. We will verify your payment shortly.":"Registered successfully!");
  }catch(x){msg.textContent=x.message||"Could not register. Please try again.";window.GlassUI?.shake?.(f)}
  finally{busy=false;next.disabled=false;back.disabled=false;slide.classList.remove("busy")}};
 range.oninput=()=>{slide.style.setProperty("--p",range.value+"%");if(+range.value>=100){range.value=0;slide.style.setProperty("--p","0%");go()}};
 f.onsubmit=ev=>{ev.preventDefault();if(busy)return;if(at<steps.length-1){if(checks[steps[at][0]]())show(at+1)}else go()};
 show(0);d.showModal();return d}
if(/^(localhost|127\.0\.0\.1)$/.test(location.hostname)){
 window.__ntcAskPreview=k=>applicationForm(k||"Volunteer");
 window.__ntcProfilePreview=(me={full_name:"Preview Student",phone:"01700000000",school:"Preview School",class:9,address:"Savar"})=>profile(null,me,{preview:true});
 /* Local preview of the wizard (never submits): __ntcRegPreview("ai-video") */
 window.__ntcRegPreview=(slug="mlbb",p={class:9,full_name:"Preview Student",phone:"01700000000"})=>{const r=EV.find(x=>x[0]===slug)||EV[0],tm=String(r[3]).match(/\d+/g)||["1"];return regWizard(r[0],p,{name:r[1],category:r[2],fee:r[4],team_min:+tm[0],team_max:+tm[tm.length-1]},{preview:true})};
}

/* ===== Live notifications: pop in the top bar for 2s while the site is open ===== */
let notifyUid=null,notifyTimer=null,notifySeen=null,notifyChan=null;
function stopNotifyWatch(){clearInterval(notifyTimer);notifyTimer=null;if(notifyChan){try{sb.removeChannel(notifyChan)}catch{}notifyChan=null}notifySeen=null;notifyUid=null}
function announceNotification(n){
 if(!n||!n.id||!notifySeen||notifySeen.has(n.id))return;
 notifySeen.add(n.id);
 const body=String(n.body||"");
 window.NotifyBar?.show(n.title||"New notification",body.length>90?body.slice(0,87)+"…":body);
 if(document.getElementById("my-notifications"))loadMyNotifications();
}
async function pollNotifications(first){
 try{
  const {data,error}=await sb.rpc("my_notifications");
  if(error||!notifySeen)return;
  const items=data||[];
  if(first){items.forEach(n=>notifySeen.add(n.id));return}
  items.filter(n=>!n.read_at&&!notifySeen.has(n.id)).reverse().forEach(announceNotification);
 }catch{}
}
function startNotifyWatch(){
 if(!user){stopNotifyWatch();return}
 if(notifyUid===user.id)return;
 stopNotifyWatch();
 notifyUid=user.id;notifySeen=new Set();
 const uid=user.id;
 pollNotifications(true).then(()=>{if(notifyUid===uid)notifyTimer=setInterval(()=>{if(!document.hidden)pollNotifications(false)},30000)});
 try{notifyChan=sb.channel("notif-"+uid).on("postgres_changes",{event:"INSERT",schema:"public",table:"user_notifications",filter:"user_id=eq."+uid},pl=>announceNotification(pl.new)).subscribe()}catch{}
}
document.addEventListener("visibilitychange",()=>{if(!document.hidden&&notifyUid)pollNotifications(false)});

let shown=null;
sb.auth.onAuthStateChange((event,s)=>{
 user=s?.user||null;
 setTimeout(async()=>{
  if(event==="PASSWORD_RECOVERY")newPassword();
  const id=user?.id||"";
  if(user){
   try{currentProfile=await withTimeout(syncProfileForUser(user),8000)}catch{}
   if(currentProfile?.archived_at){
    currentProfile=null;user=null;window.NTC_ADMIN_TEST=false;
    try{await sb.auth.signOut()}catch{}
    syncHeader(null);
    window.GlassUI?.toast?.("Your account has been archived. Contact the organising team.",{type:"error"});
    location.hash="#login";
    resolveAuthReady();
    return;
   }
   /* v2.7: admins may register before opening day to test (server checks the same) */
   try{window.NTC_ADMIN_TEST=!!(await withTimeout(sb.rpc("is_admin").then(r=>r.data),5000))}catch{window.NTC_ADMIN_TEST=false}
  }else{
   currentProfile=null;window.NTC_ADMIN_TEST=false;
  }
  syncHeader(currentProfile);
  startNotifyWatch();
  const firstEvent=shown===null;
  resolveAuthReady();
  if(id===shown)return;
  shown=id;
  const at=NAV.findIndex(n=>n[0]==="my");
  if(user&&at<0)NAV.push(["my","Profile"]);
  if(!user&&at>=0)NAV.splice(at,1);
  if(user&&(location.hash==="#login"||location.hash==="#register")){
   if(pendingEventSlug){const slug=pendingEventSlug;pendingEventSlug=null;location.hash="#ev-"+slug;setTimeout(()=>register(slug),80)}
   else location.hash="#my";
  }else if(firstEvent&&(location.hash.slice(1)||"home")==="my"){
   window.syncPublicNav?.();
  }else{
   route();
  }
 });
});

if(btn)btn.onclick=e=>{if(user)signOut(e);else location.hash="#login"};
document.addEventListener("click",async e=>{
 const b=e.target.closest("[data-reg]");
 if(!b||b.disabled)return;
 b.disabled=true;
 try{await register(b.dataset.reg)}
 catch(x){window.GlassUI?.toast?.((x?.message||"Could not open registration.")+" Click Register to try again.")}
 finally{if(b.isConnected)b.disabled=false}
});

const PUBLIC_CACHE_KEY="scpsc_public_cache_v1",PUBLIC_CACHE_TTL=60000;
const readPublicCache=()=>{try{const raw=localStorage.getItem(PUBLIC_CACHE_KEY);if(!raw)return null;const p=JSON.parse(raw);return p&&p.config?p:null}catch{return null}};
const writePublicCache=snap=>{try{localStorage.setItem(PUBLIC_CACHE_KEY,JSON.stringify({...snap,cachedAt:Date.now()}))}catch{}};
const publicSnapKey=snap=>JSON.stringify({config:snap.config,events:snap.events||[],cms:snap.cms||{}});
const applyPublicSnapshot=snap=>{
 window.SITE_CONFIG=snap.config;
 if(Array.isArray(snap.events)){const rows=snap.events,hid=new Set(rows.filter(r=>r.is_hidden).map(r=>r.slug));rows.filter(r=>!r.is_hidden).forEach(r=>HIDDEN_EVENTS.delete(r.slug));hid.forEach(x=>HIDDEN_EVENTS.add(x));for(let i=EV.length-1;i>=0;i--)if(hid.has(EV[i][0]))EV.splice(i,1);syncEventCatalog(rows.filter(r=>!r.is_hidden))}/* v2: events.is_hidden from admin */
 window.PUBLIC_CMS=snap.cms||{};
 window.SITE_DATA_OFFLINE=false;
 window.SITE_CONFIG_READY=true;
};
const canAutoRerender=()=>{
 const h=location.hash.slice(1)||"home";
 if(h==="login"||h==="register"||h==="typing-exam")return false;
 if(document.querySelector("dialog[open]"))return false;
 return true;
};

const cachedPublic=readPublicCache();
let lastPublicJson=cachedPublic?publicSnapKey(cachedPublic):null;
if(cachedPublic){
 applyPublicSnapshot(cachedPublic);
 route();
}

const refreshPublicSnapshot=()=>withTimeout(
 Promise.all([sb.rpc("get_public_config"),sb.from("events").select("slug,name,category,team_min,team_max,fee,is_open,results_public,is_hidden"),sb.rpc("get_public_cms")]),
 8000,
 "Public config timed out."
).then(([cr,er,cm])=>{
 if(cr.error||!cr.data)throw cr.error||new Error("Site settings unavailable");
 const snap={config:cr.data,events:er.error?[]:(er.data||[]),cms:cm.error?{}:(cm.data||{})};
 const nextJson=publicSnapKey(snap);
 writePublicCache(snap);
 if(!cachedPublic){
  lastPublicJson=nextJson;
  applyPublicSnapshot(snap);
  route();
 }else if(nextJson!==lastPublicJson){
  lastPublicJson=nextJson;
  applyPublicSnapshot(snap);
  if(canAutoRerender())route();
 }
}).catch(()=>{
 if(cachedPublic)return;
 window.SITE_CONFIG={maintenance_mode:false,registrations_open:true,volunteer_apps_open:true,ca_apps_open:true,results_public:false,show_schedule:true,show_gallery:true,show_sponsors:true,show_faqs:true,show_notices:true,show_certificate_verification:false};
 window.PUBLIC_CMS={};
 window.SITE_DATA_OFFLINE=true;
 window.SITE_CONFIG_READY=true;
 route();
});

const cacheAge=cachedPublic?Date.now()-(Number(cachedPublic.cachedAt)||0):Infinity;
if(!cachedPublic)refreshPublicSnapshot();
else if(cacheAge<0||cacheAge>=PUBLIC_CACHE_TTL)setTimeout(refreshPublicSnapshot,150+Math.random()*650);
async function refreshCyberPassPage(){
 const settingsBox=document.getElementById("cyberpass-settings"),stateBox=document.getElementById("cyberpass-account-state"),form=document.getElementById("cyberpass-order-form");if(!settingsBox||!stateBox||!form)return;
 stateBox.dataset.filled="1";try{try{await withTimeout(authReady,8000)}catch{}const sess=(await sb.auth.getSession()).data?.session;const [sr,ur]=await Promise.all([sb.rpc("get_public_cyber_pass_settings"),Promise.resolve({data:{user:user||sess?.user||null}})]);if(sr.error)throw sr.error;const cfg=sr.data||{};{/* v2.13: top button follows sign-in (was always "Create account / Log in") */const cta=document.querySelector(".cyberpass-cta a.btn.neon");if(cta){if(ur.data?.user){cta.textContent="Buy your Cyber Pass";cta.setAttribute("href","#cyberpass");cta.onclick=ev=>{ev.preventDefault();(form.hidden?stateBox:form).scrollIntoView({behavior:"smooth",block:"center"});if(!form.hidden)form.querySelector("input")?.focus({preventScroll:true})}}else{cta.textContent="Create account / Log in";cta.setAttribute("href","#register");cta.onclick=null}}}const priceNode=document.getElementById("cyberpass-price");if(priceNode)priceNode.textContent="৳"+(cfg.price??250);const inlinePrice=document.getElementById("cyberpass-inline-price");if(inlinePrice)inlinePrice.textContent="৳"+(cfg.price??250);settingsBox.textContent=cfg.payment_instructions||"Payment instructions will appear here once published by the organisers. The Cyber Pass costs ৳"+(cfg.price??250)+".";if(cfg.active===false){stateBox.textContent="Cyber Pass purchases are currently paused.";form.hidden=true;return}const regClosed=window.SITE_CONFIG?.registrations_open===false;if(!ur.data?.user){if(regClosed){stateBox.textContent="Registrations are closed.";form.hidden=true;return}const go=el("a",{className:"btn sm",href:"#login",textContent:"Log in or create account"});stateBox.replaceChildren(el("p",{className:"cyberpass-status",textContent:"Log in or create an account before purchasing your Cyber Pass."}),go);form.hidden=true;return}const status=await sb.rpc("my_cyber_pass_status");if(status.error)throw status.error;const order=status.data; if(order){stateBox.replaceChildren(el("p",{className:"cyberpass-status",textContent:order.status==="approved"?"Your Cyber Pass is active. All four quiz segments are unlocked.":order.status==="archived"?`This Cyber Pass was archived (${order.archive_reason||"queued for refund"}).`:regClosed?"Registrations are closed.":order.status==="rejected"?"Your previous request was rejected. Contact the organisers before making another payment.":"Your payment is awaiting admin verification."}));form.hidden=regClosed||order.status!=="rejected";const inp=form.querySelector("input");if(inp)inp.value=""}else{stateBox.textContent=regClosed?"Registrations are closed.":"No Cyber Pass order found for your account.";form.hidden=regClosed}}catch(e){settingsBox.textContent="Could not load payment instructions. Refresh the page or contact the organisers.";stateBox.textContent=e.message;form.hidden=true}
}
addEventListener("hashchange",()=>{if(location.hash==="#cyberpass")setTimeout(refreshCyberPassPage,0)});
/* v2.13: the router can redraw the page after settings or sign-in arrive; refill the account box each time */
{const appRoot=document.getElementById("app");if(appRoot)new MutationObserver(()=>{const b=document.getElementById("cyberpass-account-state");if(b&&!b.dataset.filled)refreshCyberPassPage()}).observe(appRoot,{childList:true});
sb.auth.onAuthStateChange(()=>{if(location.hash==="#cyberpass")setTimeout(refreshCyberPassPage,50)})}
document.addEventListener("submit",async e=>{const form=e.target.closest("#cyberpass-order-form");if(!form)return;e.preventDefault();const button=form.querySelector("button[type=submit]"),input=form.querySelector("input[name=txn_id]");button.disabled=true;try{const {error}=await sb.rpc("request_cyber_pass",{p_txn:input.value.trim()});if(error)throw error;window.GlassUI?.toast?.("Payment submitted for verification.");input.value="";await refreshCyberPassPage()}catch(x){window.GlassUI?.toast?.(x.message||"Could not submit Cyber Pass payment.",{type:"error"})}finally{button.disabled=false}});
if(location.hash==="#cyberpass")setTimeout(refreshCyberPassPage,0);

})();
