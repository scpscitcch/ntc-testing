(()=>{
if(CFG.url.includes("YOUR-")){console.warn("Set config.js to enable accounts");window.bootOffline&&window.bootOffline();return}
if(typeof supabase==="undefined"||!supabase.createClient){console.warn("Supabase library failed to load; showing the site without live data");window.bootOffline&&window.bootOffline();return}
const sb=supabase.createClient(CFG.url,CFG.key);
const btn=document.getElementById("login"),regBtn=document.getElementById("register-btn"),chip=document.getElementById("profile-chip");
let user=null,currentProfile=null,pendingEventSlug=null,profileSyncPromise=null,profileSyncUid=null;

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

function syncHeader(profile){
 if(user){
  const name=profile?.full_name||user.user_metadata?.full_name||"My profile";
  const avatar=safeImgUrl(profile?.avatar_url);
  if(btn){btn.disabled=false;btn.textContent="Log out"}
  if(regBtn)regBtn.hidden=true;
  if(chip){
   chip.hidden=false;
   chip.replaceChildren(
    avatar?el("img",{src:avatar,alt:name}):el("i",{className:"auth-user-fallback",textContent:initialsOf(name)}),
    el("span",{textContent:name.split(/\s+/)[0]||name})
   );
  }
 }else{
  if(btn){btn.disabled=false;btn.textContent="Log in"}
  if(regBtn)regBtn.hidden=false;
  if(chip)chip.hidden=true;
 }
}

if(btn){btn.disabled=false;btn.textContent="Log in"}
window.SITE_CONFIG=window.SITE_CONFIG||{};
window.EVENT_FLAGS=window.EVENT_FLAGS||{};
function syncEventCatalog(rows){for(const row of rows){let item=EV.find(e=>e[0]===row.slug);if(!CATS.some(c=>c[0]===row.category))continue;if(!item){item=[row.slug,row.name,row.category,"1",row.fee,"TBA",CI[row.category],{}];EV.push(item)}item[1]=row.name;item[2]=row.category;item[3]=row.team_min===row.team_max?String(row.team_min):`${row.team_min}–${row.team_max}`;item[4]=row.fee;item[7]=item[7]||{};if(row.fee!==null)item[7].Fee=row.fee===0?"Free":`৳${row.fee}`;else delete item[7].Fee;window.EVENT_FLAGS[row.slug]=row}}
const referralParam=new URLSearchParams(location.search).get("ca");if(referralParam)sessionStorage.setItem("ca_referral",referralParam);

function ask(title,fields,label,run){
 const d=el("dialog"),f=el("form"),msg=el("p");msg.setAttribute("role","alert");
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
 f.append(slide||document.createTextNode(""),ok," ",msg);d.append(f);document.body.append(d);d.onclose=()=>d.remove();d.showModal();
 f.onsubmit=async e=>{e.preventDefault();ok.disabled=true;
  const v=Object.fromEntries(new FormData(f));f.querySelectorAll("[type=checkbox]").forEach(c=>v[c.name]=c.checked);
  try{const note=await run(v);if(note)msg.textContent=note;else d.close()}catch(x){msg.textContent=x.message}
  ok.disabled=false};
 return d}

const newPassword=()=>ask("Set a new password",[["password","New password (8+ characters)","password"]],"Save password",async v=>{
 if(String(v.password||"").length<8)throw new Error("Password must be at least 8 characters.");
 must(await sb.auth.updateUser({password:v.password}));return "Password saved."});

/* ===== Full Login & Register Pages ===== */
P.login=()=>`<section class="au-page" data-auth-ui="1"><div id="auth-mount" data-auth-mode="login"></div></section>`;
P.register=()=>`<section class="au-page" data-auth-ui="1"><div id="auth-mount" data-auth-mode="register"></div></section>`;

function renderSignedInCard(mount){
 const name=currentProfile?.full_name||user.user_metadata?.full_name||user.email;
 mount.replaceChildren(
  el("div",{className:"au-signedin"},
   el("h1",{textContent:name}),
   el("p",{className:"au-reg-sub",textContent:currentProfile?.exam_code?`Participant ID: ${currentProfile.exam_code}`:user.email}),
   el("a",{className:"au-btn au-btn-primary au-btn-full",style:"text-decoration:none",href:"#my",textContent:"Go to my profile"}),
   el("button",{type:"button",className:"au-btn au-btn-ghost au-btn-full","data-auth-control":"1",textContent:"Log out",onclick:()=>sb.auth.signOut()})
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
   label:"Email or phone",
   type:"text",
   autocomplete:"username",
   placeholder:"name@example.com or 01712345678",
   validate:v=>{
    const s=v.trim();
    if(!s)return "Enter your email or phone number";
    if(s.includes("@"))return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s)?"":"Enter a valid email address";
    return normalizePhone(s).length>=7?"":"Enter a valid phone number";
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
   textContent:"FORGOT PASSWORD?",
   onclick:async()=>{
    setFormMsg("");
    const raw=identifier.getValue().trim();
    if(!raw){identifier.setError("Enter your email or phone number");identifier.focus();return}
    if(!identifier.validateNow()){identifier.focus();return}
    try{
     let targetEmail=raw.toLowerCase();
     if(!raw.includes("@")){
      const {data,error}=await sb.rpc("resolve_login_email",{p_identifier:raw});
      if(error)throw error;
      targetEmail=data||"";
     }
     if(targetEmail){
      const {error}=await sb.auth.resetPasswordForEmail(targetEmail,{redirectTo:location.origin+location.pathname});
      if(error)throw error;
     }
     setFormMsg("If an account matches, a reset link has been sent to your email.","success");
    }catch(x){
     setFormMsg(x.message||"Could not send reset email");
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
    const rawId=identifier.getValue().trim();
    let email=rawId.toLowerCase();
    if(!rawId.includes("@")){
     const {data:resolved,error:resErr}=await sb.rpc("resolve_login_email",{p_identifier:rawId});
     if(resErr)throw resErr;
     if(!resolved)throw new Error("Invalid email/phone or password.");
     email=resolved;
    }
    const {error}=await sb.auth.signInWithPassword({email,password:password.getValue()});
    if(error)throw new Error(/invalid login/i.test(error.message)?"Invalid email/phone or password.":error.message);
   }catch(x){
    setFormMsg(x.message||"Could not log in.");
   }
   submitBtn.setLoading(false);
  };

  const leftCol=el("div",{className:"au-login-col"},
   el("h1",{className:"au-login-title"},el("span",{textContent:"WELCOME"}),el("span",{textContent:"BACK"})),
   pendingEvent?el("p",{className:"au-sub-link",textContent:`Log in to register for ${pendingEvent[1]}.`}):null,
   form,
   el("div",{className:"au-login-footer"},
    el("span",{textContent:"HAVEN'T REGISTERED YET?"}),
    el("a",{href:"#register",textContent:"REGISTER NOW!"})
   )
  );

  const rightArt=el("div",{className:"au-login-art"},
   el("img",{src:"public/images/login-desk.jpg",alt:"Developer working at a desk at night"})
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
  placeholder:"e.g. CA123456",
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

 const form=el("form",{className:"au-reg-form",noValidate:true},
  el("div",{className:"au-top-asym"},
   el("div",{className:"au-top-left"},fullName.root,addressField.root),
   avatar.root
  ),
  el("div",{className:"au-reg-grid"},
   emailField.root,phone.root,
   school.root,classField.root,
   facebook.root,caRef.root,
   password.root,confirmPassword.root
  ),
  el("div",{className:"au-reg-footer"},
   el("div",{className:"au-confirm-wrap"},
    el("label",{className:"au-confirm-check",htmlFor:"reg-confirm-accuracy"},
     confirmCheck,
     el("span",{textContent:"I have thoroughly reviewed all the provided data and confirm that it is entirely accurate."})
    ),
    confirmErr
   ),
   submitBtn.el,
   formMsg,
   el("p",{className:"au-sub-link"},document.createTextNode("Already have an account? "),el("a",{href:"#login",textContent:"Log in"}))
  )
 );

 form.onsubmit=async e=>{
  e.preventDefault();
  setFormMsg("");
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
  const caVal=caRef.getValue().trim().toUpperCase()||caCode||null;
  const pwVal=password.getValue();
  const processed=avatar.getFile();

  submitBtn.setLoading(true,"Creating account…");
  try{
   const {data:phoneFree,error:phoneErr}=await sb.rpc("check_phone_available",{p_phone:phoneVal});
   if(!phoneErr&&phoneFree===false){
    phone.setError("This mobile number is already registered");
    phone.focus();
    submitBtn.setLoading(false);
    return;
   }

   savePendingSignup(emailVal,{
    full_name:nameVal,address:addressVal,phone:phoneVal,school:schoolVal,class:classVal,
    facebook_url:fbVal,instagram_url:"",ca_code:caVal,
    avatarDataUrl:processed.dataUrl,avatarExt:processed.ext
   });

   const {data,error}=await sb.auth.signUp({
    email:emailVal,
    password:pwVal,
    options:{
     data:{
      full_name:nameVal,address:addressVal,phone:phoneVal,school:schoolVal,class:classVal,
      facebook_url:fbVal,instagram_url:"",
      ca_code:caVal
     }
    }
   });
   if(error){popPendingSignup(emailVal);throw error}

   if(data.session&&data.user){
    const synced=await syncProfileForUser(data.user);
    currentProfile=synced;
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
     el("span",{className:"au-reg-kicker",textContent:"SCPSC NATIONAL TECH CARNIVAL 1.0"}),
     el("h1",{className:"au-reg-title",textContent:"REGISTRATION"})
    )
   ),
   el("p",{className:"au-reg-sub",textContent:pendingEvent
    ?`Fill in accurate details to register for ${pendingEvent[1]}.`
    :"Fill in accurate details below to register for SCPSC NATIONAL TECH CARNIVAL 1.0."})
  ),
  form
 );

 mount.replaceChildren(shell);
 requestAnimationFrame(()=>fullName.focus());
}

/* ===== Gate Pass QR Helpers ===== */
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

function downloadGatePassPng(pass){
 if(!pass?.gate_pass_code)return;
 const qrCanvas=buildQrCanvas(pass.gate_pass_code,340,3);
 if(!qrCanvas)return;
 const W=680,H=860,c=document.createElement("canvas");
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
 ctx.fillText("SCPSC NATIONAL TECH CARNIVAL 2027",W/2,68);

 ctx.fillStyle="#f2f5f3";
 ctx.font="700 32px Sora, Inter, sans-serif";
 ctx.fillText("COMPETITION GATE PASS",W/2,110);

 ctx.fillStyle="rgba(46,216,84,0.12)";
 ctx.fillRect(50,136,W-100,96);
 ctx.fillStyle="#f2f5f3";
 ctx.font="700 24px Sora, Inter, sans-serif";
 ctx.fillText(String(pass.event_name||pass.event_slug||"Competition").slice(0,36),W/2,174);
 ctx.fillStyle="#a9b8ad";
 ctx.font="500 17px Inter, sans-serif";
 const subLine=[pass.participant_name||"Participant",pass.exam_code?"ID "+pass.exam_code:"",pass.team_name?"Team: "+pass.team_name:""].filter(Boolean).join(" · ");
 ctx.fillText(subLine.slice(0,56),W/2,208);

 const qrSize=340,qx=(W-qrSize)/2,qy=264;
 ctx.fillStyle="#ffffff";
 ctx.fillRect(qx-18,qy-18,qrSize+36,qrSize+36);
 ctx.drawImage(qrCanvas,qx,qy,qrSize,qrSize);

 ctx.fillStyle="#2ed854";
 ctx.font="700 28px monospace";
 ctx.fillText(pass.gate_pass_code,W/2,qy+qrSize+66);

 ctx.fillStyle="#c7d2cb";
 ctx.font="500 16px Inter, sans-serif";
 ctx.fillText([pass.school,classLabel(pass.class)].filter(Boolean).join(" · ").slice(0,54),W/2,qy+qrSize+102);

 ctx.fillStyle=pass.gate_pass_used_at?"#f87171":"#2ed854";
 ctx.font="700 16px Inter, sans-serif";
 ctx.fillText(pass.gate_pass_used_at?"PASS ALREADY USED · CANNOT BE REUSED":"SINGLE-USE ENTRY PASS · VALID FOR 1 SCAN ONLY",W/2,H-54);

 const a=document.createElement("a");
 a.href=c.toDataURL("image/png");
 a.download=`gate-pass-${pass.event_slug||"event"}-${pass.gate_pass_code}.png`;
 a.click();
}

function openGatePassModal(pass,justRegistered=false){
 if(!pass)return;
 const d=el("dialog",{className:"gate-pass-dialog"});
 const closeBtn=el("button",{type:"button",className:"dialog-close",textContent:"×",ariaLabel:"Close",title:"Close",onclick:()=>d.close()});
 const isUsed=!!pass.gate_pass_used_at||Number(pass.gate_pass_scan_count||0)>=1;
 const isRejected=pass.status==="rejected";
 const qrWrap=el("div",{className:"gate-pass-qr-frame"+(isUsed?" is-used":"")});

 if(!isRejected&&pass.gate_pass_code){
  const qrCanvas=buildQrCanvas(pass.gate_pass_code,240,3);
  if(qrCanvas)qrWrap.append(qrCanvas);
  else qrWrap.textContent=pass.gate_pass_code;
 }

 const actions=el("div",{className:"gate-pass-actions"});
 if(!isRejected&&pass.gate_pass_code&&!isUsed){
  actions.append(
   el("button",{type:"button",className:"btn sm",textContent:"Download Pass PNG",onclick:()=>downloadGatePassPng(pass)}),
   el("button",{type:"button",className:"btn o sm",textContent:"Copy Pass Code",onclick:async e=>{try{await navigator.clipboard.writeText(pass.gate_pass_code);e.currentTarget.textContent="Copied!";setTimeout(()=>{if(e.currentTarget)e.currentTarget.textContent="Copy Pass Code"},1400)}catch{}}})
  );
 }
 if(justRegistered){
  actions.append(el("a",{className:"btn o sm",href:"#my",textContent:"Go to My Gate Passes",onclick:()=>d.close()}));
 }

 const statusBadge=el("span",{
  className:"gate-pass-badge "+(isRejected?"is-rejected":isUsed?"is-used":"is-active"),
  textContent:isRejected?"Revoked (Rejected)":isUsed?"Used · Entry Confirmed":"Active · 1-Time Entry"
 });

 d.append(
  closeBtn,
  el("div",{className:"gate-pass-modal-head"},
   el("span",{className:"gate-pass-kicker",textContent:justRegistered?"REGISTRATION CONFIRMED · GATE PASS ISSUED":"COMPETITION ENTRY GATE PASS"}),
   el("h3",{textContent:pass.event_name||pass.event_slug}),
   statusBadge
  ),
  isRejected
   ?el("p",{className:"muted",textContent:"This registration was rejected, so its gate pass is inactive."})
   :el("div",{className:"gate-pass-modal-body"},
     qrWrap,
     el("div",{className:"gate-pass-code-pill",textContent:pass.gate_pass_code||"Pending code"}),
     el("p",{className:"gate-pass-meta",textContent:`${pass.participant_name||"Participant"}${pass.exam_code?" · ID "+pass.exam_code:""}${pass.team_name?" · Team "+pass.team_name:""}`}),
     el("p",{className:"gate-pass-warning",textContent:isUsed?`Scanned on ${new Date(pass.gate_pass_used_at).toLocaleString()}. This pass cannot be used again.`:"Show this QR code to the admin at the check-in gate. Valid for 1 scan only."})
   ),
  actions
 );
 document.body.append(d);
 d.onclose=()=>d.remove();
 d.showModal();
}

function renderGatePasses(passes,hasProfile){
 const host=document.getElementById("my-gate-passes");
 if(!host)return;
 if(!user){
  host.replaceChildren(el("p",{className:"muted",textContent:"Log in and participate in a competition to receive your single-use Entry Gate Pass QR code."}));
  return;
 }
 if(!hasProfile){
  host.replaceChildren(el("p",{className:"muted",textContent:"Complete your profile and participate in any competition to generate your Entry Gate Pass QR code."}));
  return;
 }
 if(!passes?.length){
  host.replaceChildren(
   el("p",{className:"muted",textContent:"You have not participated in any competition yet. Register for an event to receive your single-use Entry Gate Pass QR code."}),
   el("a",{className:"btn sm",href:"#events",textContent:"Browse competitions"})
  );
  return;
 }
 const regLabel={pending:"Pending review",approved:"Approved",rejected:"Rejected"};
 host.replaceChildren(
  el("div",{className:"gate-pass-grid"},...passes.map(pass=>{
   const isUsed=!!pass.gate_pass_used_at||Number(pass.gate_pass_scan_count||0)>=1;
   const isRejected=pass.status==="rejected";
   const card=el("article",{className:"gate-pass-card"+(isUsed?" is-used":isRejected?" is-rejected":"")});

   const top=el("div",{className:"gate-pass-card-top"},
    el("div",{},
     el("h3",{textContent:pass.event_name||pass.event_slug}),
     el("p",{className:"gate-pass-sub",textContent:[pass.team_name?`Team: ${pass.team_name}`:"Solo Entry",pass.room_number?`Room: ${pass.room_number}`:"",`Reg: ${regLabel[pass.status]||pass.status}`].filter(Boolean).join(" · ")})
    ),
    el("span",{
     className:"gate-pass-badge "+(isRejected?"is-rejected":isUsed?"is-used":"is-active"),
     textContent:isRejected?"Revoked":isUsed?"Used (1/1)":"Active · 1 Scan"
    })
   );
   card.append(top);

   if(isRejected){
    card.append(el("p",{className:"muted",textContent:"Registration was rejected. No gate pass is active."}));
    return card;
   }
   if(!pass.gate_pass_code){
    card.append(el("p",{className:"muted",textContent:"Gate pass code will appear once the database gate pass migration is applied."}));
    return card;
   }

   const qrBox=el("div",{className:"gate-pass-qr-wrap"});
   const qrFrame=el("div",{className:"gate-pass-qr-frame"+(isUsed?" is-used":"")});
   const canvas=buildQrCanvas(pass.gate_pass_code,164,3);
   if(canvas)qrFrame.append(canvas);
   if(isUsed){
    qrFrame.append(el("div",{className:"gate-pass-used-stamp",textContent:"USED"}));
   }
   qrBox.append(qrFrame);

   const info=el("div",{className:"gate-pass-card-info"},
    el("div",{className:"gate-pass-code-pill",textContent:pass.gate_pass_code}),
    el("p",{className:"gate-pass-hint",textContent:isUsed?`Entry confirmed on ${new Date(pass.gate_pass_used_at).toLocaleString()}. Cannot be used again.`:"Present this QR to the admin at entry. Automatically locks after 1 scan."})
   );

   const btns=el("div",{className:"gate-pass-actions"});
   if(!isUsed){
    btns.append(
     el("button",{type:"button",className:"btn sm",textContent:"Enlarge QR",onclick:()=>openGatePassModal(pass,false)}),
     el("button",{type:"button",className:"btn o sm",textContent:"Download PNG",onclick:()=>downloadGatePassPng(pass)})
    );
   }
   info.append(btns);
   card.append(el("div",{className:"gate-pass-card-body"},qrBox,info));
   return card;
  }))
 );
}

/* ===== Profile & Applications Page (#my) ===== */
P.my=()=>`<div class="wrap pg pre"><h1>My profile &amp; applications</h1><div id="my-profile-card"></div><section class="box"><h2>Entry Gate Passes</h2><div id="my-gate-passes">Loading…</div></section><section class="box"><h2>My registrations</h2><div id="my">Loading…</div></section><div id="applications" class="application-grid"></div><section class="box"><h2>Certificates</h2><div id="my-certificates">Loading…</div></section><section class="box"><h2>Notifications</h2><div id="my-notifications">Loading…</div></section></div>`;

function renderProfileBanner(me){
 const host=document.getElementById("my-profile-card");
 if(!host)return;
 if(!user||!me){host.replaceChildren();return}
 const avatar=safeImgUrl(me.avatar_url);
 const fb=safeHttpUrl(me.facebook_url),ig=safeHttpUrl(me.instagram_url);
 const socials=el("div",{className:"profile-social-links"});
 if(fb)socials.append(el("a",{className:"profile-social-pill",href:fb,target:"_blank",rel:"noopener noreferrer",textContent:"Facebook"}));
 if(ig)socials.append(el("a",{className:"profile-social-pill",href:ig,target:"_blank",rel:"noopener noreferrer",textContent:"Instagram"}));

 const info=el("div",{className:"profile-banner-info"},
  el("h2",{},document.createTextNode(me.full_name),me.exam_code?el("span",{className:"profile-id-pill",textContent:"ID "+me.exam_code}):null),
  el("div",{className:"profile-meta-line",textContent:`${me.school} · ${classLabel(me.class)}`}),
  el("div",{className:"profile-meta-line",textContent:`${user.email} · ${me.phone}${me.address?" · "+me.address:""}`}),
  socials.childElementCount?socials:null
 );
 host.replaceChildren(
  el("div",{className:"box profile-banner"},
   el("div",{className:"profile-banner-avatar"},avatar?el("img",{src:avatar,alt:me.full_name}):initialsOf(me.full_name)),
   info,
   el("button",{type:"button",className:"btn o sm",textContent:"Edit profile",onclick:()=>profile(showMine,me)})
  )
 );
}

async function fetchMyRegistrationsAndPasses(){
 const passRes=await sb.rpc("my_gate_passes");
 if(!passRes.error&&Array.isArray(passRes.data)){
  return {data:passRes.data,error:null};
 }
 const fb=await sb.from("registrations").select("id,event_slug,status,team_name,txn_id,admin_note,events(name)").eq("user_id",user.id).order("created_at");
 if(fb.error)return {data:null,error:fb.error};
 return {
  data:(fb.data||[]).map(r=>({...r,event_name:r.events?.name||r.event_slug})),
  error:null
 };
}

async function showMine(){
 const box=document.getElementById("my"),apps=document.getElementById("applications"),profileCard=document.getElementById("my-profile-card");
 if(!box)return;
 if(!user){if(profileCard)profileCard.replaceChildren();renderGatePasses([],false);box.replaceChildren(el("p",{textContent:"Log in or register to see your profile and registrations."}),el("div",{className:"row",style:"justify-content:flex-start"},el("a",{className:"btn o sm",href:"#login",textContent:"Log in"}),el("a",{className:"btn sm",href:"#register",textContent:"Register"})));loadMyNotifications();loadMyCertificates();return}
 const [{data,error},{data:me},{data:vol},{data:ca}]=await Promise.all([
  fetchMyRegistrationsAndPasses(),
  sb.from("profiles").select("*").eq("id",user.id).maybeSingle(),
  sb.from("volunteer_applications").select("*").eq("user_id",user.id).maybeSingle(),
  sb.from("ca_applications").select("*").eq("user_id",user.id).maybeSingle()
 ]);
 if(error){renderGatePasses([],!!me);box.textContent="Could not load your registrations. Refresh to try again.";return}
 currentProfile=me||null;
 syncHeader(currentProfile);
 renderProfileBanner(me);
 renderGatePasses(data||[],!!me);
 if(!me){box.replaceChildren(el("p",{textContent:"Complete your participant profile before registering or applying."}),el("button",{className:"btn sm",textContent:"Complete profile",onclick:()=>profile(showMine)}))}
 else if(!data?.length)box.replaceChildren(el("p",{textContent:"No event registrations yet."}),el("a",{className:"btn sm",href:"#events",textContent:"See all events"}));
 else{
  const label={pending:"Pending review",approved:"Approved",rejected:"Rejected"};
  box.replaceChildren(...data.map(r=>{const row=el("div",{className:"sr"});
   row.append(el("span",{className:"t",textContent:label[r.status]||r.status}),el("span",{textContent:(r.event_name||r.events?.name||r.event_slug)+(r.team_name?" (team "+r.team_name+")":"")+(r.txn_id?" · TrxID "+r.txn_id:"")+(r.gate_pass_used_at?" · Entry confirmed":"")}));if(r.admin_note)row.append(el("small",{textContent:"Organizer note: "+r.admin_note}));return row}))
 }
 if(apps)apps.replaceChildren(applicationCard("Volunteer",vol,!!me&&!!window.SITE_CONFIG.volunteer_apps_open),applicationCard("Campus Ambassador",ca,!!me&&!!window.SITE_CONFIG.ca_apps_open));
 loadMyNotifications();loadMyCertificates();
}

function statusView(app,kind,isOpen){if(!app)return null;const section=el("div",{className:"application-status"},el("p",{className:"application-state",textContent:"Status: "+app.status}));if(app.admin_note)section.append(el("p",{textContent:"Organizer note: "+app.admin_note}));if(kind==="Volunteer"&&app.status==="approved")section.append(el("p",{textContent:"Department: "+(app.assigned_department||"Pending assignment")+" · Shift: "+(app.assigned_shift||"Pending assignment")}),el("p",{textContent:"Kit issued: "+(app.kit_issued?"Yes":"Not yet")}));if(kind==="Campus Ambassador"&&app.status==="approved"){section.append(el("p",{className:"copy-row"},el("span",{textContent:"Your CA code: "+app.ca_code}),el("button",{type:"button",className:"btn o sm copy-button",dataset:{copy:app.ca_code},textContent:"Copy code"})));const u=new URL(location.pathname,location.origin);u.searchParams.set("ca",app.ca_code);section.append(el("label",{className:"field"},el("span",{textContent:"Your referral link"}),el("input",{readOnly:true,value:u.toString(),onclick:e=>e.target.select()})));loadReferrals(app.ca_code,section)}if(app.status==="pending"&&isOpen)section.append(el("button",{className:"btn o sm",textContent:"Edit application",onclick:()=>applicationForm(kind,app)}));return section}
async function loadReferrals(code,section){const {data,error}=await sb.rpc("my_ca_referral_counts",{p_code:code});if(!error&&data)section.append(el("p",{textContent:`Referrals: ${data.total_signups} total · ${data.confirmed_signups} approved / confirmed`}))}
function applicationCard(kind,app,isOpen){const card=el("section",{className:"box application-card"},el("h2",{textContent:"Apply for "+kind}),el("p",{className:"muted",textContent:app?"Your application status and organizer updates.":isOpen?"Applications are open. Complete the form to apply.":"Applications are currently closed."}));const status=app&&statusView(app,kind,isOpen);if(status)card.append(status);if(isOpen&&!app)card.append(el("button",{className:"btn sm",textContent:"Apply now",onclick:()=>applicationForm(kind,null)}));return card}
function applicationForm(kind,existing){const volunteer=kind==="Volunteer",fields=volunteer?[
 ["phone","Phone / WhatsApp","tel"],["institution","Institution"],["class_grade","Class / grade"],["preferred_department","Preferred department",[["Logistics","Logistics"],["Media","Media"],["Tech","Tech"],["Hospitality","Hospitality"],["Registration Desk","Registration Desk"]]],
 ["past_experience","Past experience (optional)","textarea",false],["availability","Availability / preferred days and hours","textarea"],["tshirt_size","T-shirt size",[["XS","XS"],["S","S"],["M","M"],["L","L"],["XL","XL"],["2XL","2XL"],["3XL","3XL"]]],["motivation","Why do you want to volunteer?","textarea"]
 ]:[ ["phone","Phone / WhatsApp","tel"],["institution","Institution"],["class_grade","Class / grade"],["social_url","Social profile URL","url"],["club_roles","Club / community roles","textarea",false],["expected_reach","Expected student reach","number"],["outreach_plan","Outreach plan","textarea"] ];
 fields.forEach(f=>{if(existing&&existing[f[0]]!==undefined)f[4]=existing[f[0]]});
 ask((existing?"Edit ":"Apply for ")+kind+" application",fields,"Save application",async values=>{if(volunteer)await sb.rpc("submit_volunteer_application",{p_data:values}).then(must);else await sb.rpc("submit_ca_application",{p_data:values}).then(must);await showMine();return "Application saved."})}

addEventListener("hashchange",showMine);
addEventListener("hashchange",loadPublicResults);
async function loadPublicResults(){const slot=document.getElementById("public-results"),h=location.hash.slice(1);if(!slot||!h.startsWith("ev-")||!window.SITE_CONFIG.results_public||!window.EVENT_FLAGS?.[h.slice(3)]?.results_public)return;const {data,error}=await sb.rpc("public_results",{p_event:h.slice(3)});if(error||!data?.length)return;const t=el("table"),head=el("tr");["Rank","Participant ID","Name","Marks"].forEach(x=>head.append(el("th",{textContent:x})));t.append(head,...data.map(r=>{const tr=el("tr");[r.rank,r.exam_code,r.full_name,r.score].forEach(v=>tr.append(el("td",{textContent:v})));return tr}));slot.replaceChildren(el("h3",{textContent:"Published results"}),t)}
async function loadMyNotifications(){const box=document.getElementById("my-notifications");if(!box)return;if(!user){box.textContent="Log in to see notifications.";return}const {data,error}=await sb.rpc("my_notifications");if(error){box.textContent="Notifications are unavailable right now.";return}box.replaceChildren(...(data||[]).map(n=>{const row=el("article",{className:"notification-item"},el("h3",{textContent:n.title}),el("p",{textContent:n.body}),el("time",{textContent:new Date(n.created_at).toLocaleString()}));if(n.link&&/^https?:\/\//i.test(n.link))row.append(el("a",{href:n.link,target:"_blank",rel:"noopener noreferrer",textContent:"Open"}));if(!n.read_at)row.append(el("button",{type:"button",className:"btn o sm",textContent:"Mark read",onclick:async()=>{await sb.from("user_notifications").update({read_at:new Date().toISOString()}).eq("id",n.id);row.classList.add("read");row.querySelector("button")?.remove()}}));return row}));if(!data?.length)box.textContent="No notifications yet."}
async function loadMyCertificates(){const box=document.getElementById("my-certificates");if(!box)return;if(!user){box.textContent="Log in to see certificates issued to you.";return}const {data,error}=await sb.rpc("my_certificates");if(error){box.textContent="Certificates are unavailable right now.";return}box.replaceChildren(...(data||[]).map(c=>{const url=new URL("/verify/",location.origin);url.searchParams.set("code",c.code);return el("article",{className:"notification-item"},el("h3",{textContent:c.recipient_type+(c.event?" · "+c.event:"")}),el("p",{className:"copy-row"},el("span",{textContent:"Code: "+c.code}),el("button",{type:"button",className:"btn o sm copy-button",dataset:{copy:c.code},textContent:"Copy code"})),el("a",{href:url.toString(),textContent:"Verify certificate"}))}));if(!data?.length)box.textContent="No certificates have been issued to this account yet."}

window.mountPublicFeatures=()=>{
 const form=document.getElementById("public-support-form");if(form&&!form.dataset.bound){form.dataset.bound="1";form.onsubmit=async ev=>{ev.preventDefault();if(!form.reportValidity()){window.GlassUI?.shake(form);return}const button=form.querySelector("button[type=submit]"),msg=form.querySelector('[role="status"]'),v=Object.fromEntries(new FormData(form));button.disabled=true;button.textContent="Sending…";try{const {error}=await sb.from("support_tickets").insert({user_id:user?.id||null,name:v.name.trim(),email:v.email.trim().toLowerCase(),subject:v.subject.trim(),message:v.message.trim()});if(error)throw error;form.reset();msg.textContent="Your message has been sent to the event team.";button.textContent="✓ Sent";await new Promise(r=>setTimeout(r,1400))}catch(x){msg.textContent=x.message||"Could not send your message.";window.GlassUI?.shake(form)}button.disabled=false;button.textContent="Send message"}}
 const stage=document.querySelector("[data-teaser-stage]"),play=stage?.querySelector("[data-video-play]");if(stage&&play&&!stage.dataset.bound){stage.dataset.bound="1";play.onclick=()=>{const url=window.SITE_CONFIG?.teaser_video_url||"https://www.facebook.com/share/r/1CWLD845Nu/",player=stage.querySelector("[data-teaser-player]"),fallback=stage.querySelector("[data-teaser-fallback]");player.replaceChildren();fallback.href=url;let parsed;try{parsed=new URL(url,location.href)}catch{parsed=null}if(!parsed){window.GlassUI?.shake(stage);return}const path=parsed.pathname.toLowerCase();if(/\.(mp4|webm)$/.test(path)){const v=el("video",{controls:true,autoplay:true,playsInline:true,src:parsed.href});v.setAttribute("playsinline","");player.append(v)}else{let embed="";if(parsed.hostname.includes("youtu.be")){embed="https://www.youtube-nocookie.com/embed/"+parsed.pathname.slice(1)+"?autoplay=1&playsinline=1"}else if(parsed.hostname.includes("youtube.com")){const id=parsed.searchParams.get("v")||parsed.pathname.match(/\/embed\/([^/]+)/)?.[1];if(id)embed="https://www.youtube-nocookie.com/embed/"+encodeURIComponent(id)+"?autoplay=1&playsinline=1"}else if(parsed.hostname.endsWith("facebook.com")){embed="https://www.facebook.com/plugins/video.php?href="+encodeURIComponent(parsed.href)+"&show_text=false&autoplay=true"}if(embed){player.append(el("iframe",{src:embed,title:"SCPSC NATIONAL TECH CARNIVAL 1.0 video teaser",allow:"autoplay; encrypted-media; picture-in-picture",allowFullscreen:true,loading:"lazy",referrerPolicy:"no-referrer-when-downgrade"}))}else{window.GlassUI?.shake(stage);return}}stage.classList.add("playing");stage.querySelector(".teaser-poster")?.setAttribute("hidden","");play.hidden=true;player.hidden=false;fallback.hidden=false}}
 mountAuthPage();
 window.GlassUI?.mount(document)
}

 const profile=(then,existing=currentProfile)=>{
 let pickedAvatar=null;
 const currentImg=safeImgUrl(existing?.avatar_url);
 const d=ask(existing?"Edit your profile":"Complete your profile",[
  ["full_name","Full name","text",true,existing?.full_name||user?.user_metadata?.full_name||""],
  ["address","Address","text",false,existing?.address||user?.user_metadata?.address||""],
  ["phone","Phone number","tel",true,existing?.phone||user?.user_metadata?.phone||""],
  ["school","School / Institution","text",true,existing?.school||user?.user_metadata?.school||""],
  ["class","Class",[...[5,6,7,8,9,10,11,12].map(n=>[String(n),"Class "+n])],true,String(existing?.class||user?.user_metadata?.class||10)],
  ["facebook_url","Facebook profile (optional)","text",false,existing?.facebook_url||""],
  ["instagram_url","Instagram profile (optional)","text",false,existing?.instagram_url||""],
  ["guardian_phone","Guardian phone (if under 18)","tel",false,existing?.guardian_phone||""],
  ["consent","My guardian knows and consents (if under 18)","checkbox",false,existing?.consent||false]
 ],"Save details",async v=>{
  const fb=normalizeSocialUrl(v.facebook_url,"Facebook");
  const ig=normalizeSocialUrl(v.instagram_url,"Instagram");
  const avatarUrl=pickedAvatar?await uploadAvatar(user.id,pickedAvatar):(existing?.avatar_url||"");
  const saved=await safeUpsertProfile({
   id:user.id,
   full_name:v.full_name.trim(),
   address:(v.address||"").trim(),
   phone:v.phone.trim(),
   school:v.school.trim(),
   class:+v.class,
   avatar_url:avatarUrl,
   facebook_url:fb,
   instagram_url:ig,
   guardian_phone:v.guardian_phone?.trim()||null,
   consent:!!v.consent,
   referred_by_ca:existing?.referred_by_ca||user.user_metadata?.ca_code||null
  });
  currentProfile=saved;
  syncHeader(currentProfile);
  if(then)then();
 });
 const form=d.querySelector("form");
 const thumb=currentImg?el("img",{src:currentImg,alt:"Current picture"}):el("div",{className:"pass-preview-photo",textContent:initialsOf(existing?.full_name||"SC")});
 const picInput=el("input",{type:"file",accept:"image/png,image/jpeg,image/webp"});
 picInput.onchange=async()=>{
  if(!picInput.files?.[0])return;
  try{
   pickedAvatar=await processAvatarFile(picInput.files[0]);
   if(thumb.tagName==="IMG")thumb.src=pickedAvatar.dataUrl;
   else thumb.replaceChildren(el("img",{src:pickedAvatar.dataUrl,alt:"Preview"}));
  }catch(x){form.querySelector("[role=alert]").textContent=x.message}
 };
 form.insertBefore(el("div",{className:"dialog-avatar-row"},thumb,el("label",{style:"margin:0;flex:1"},document.createTextNode("Update picture (optional)"),picInput)),form.children[1]);
};

async function register(slug){
 if(!user){
  pendingEventSlug=slug;
  window.GlassUI?.toast?.("Log in or create an account to register.");
  location.hash="#login";
  return;
 }
 const p=must(await sb.from("profiles").select("id,class,guardian_phone,consent").eq("id",user.id).maybeSingle());
 if(!p)return profile(()=>register(slug));
 const e=must(await sb.from("events").select("*").eq("slug",slug).single());
 const f=[];
 if(p.class<13&&(!p.consent||!p.guardian_phone)){
  f.push(["guardian_note","Students in Classes 5–12 need a guardian phone number and consent to enter events.","note"]);
  f.push(["guardian_phone","Guardian phone number","tel",true,p.guardian_phone||""]);
  f.push(["consent","My guardian knows and consents","checkbox",true,!!p.consent]);
 }
 if(e.team_max>1){f.push(["team","Team name"]);for(let i=1;i<e.team_max;i++)f.push(["m"+i,"Teammate "+i+" email","email",i<e.team_min])}
 if(e.fee>0){f.push(["txn","Payment transaction ID (required unless fully discounted)","text",false]);f.push(["payer_phone","Sender phone / bKash, Nagad or Rocket number","tel",false]);f.push(["promo","Promo code (optional)","text",false])}
 if(e.fee>0){const pay=window.SITE_CONFIG;f.unshift(["payment_info",`Payment: ৳${e.fee}. bKash ${pay.bkash_number||"—"} · Nagad ${pay.nagad_number||"—"} · Rocket ${pay.rocket_number||"—"}. ${pay.payment_instructions||""}`,"note"]);}
 f.push(["agree","I accept the privacy policy and fest protocols","checkbox"]);
 ask("Register: "+e.name,f,"Register",async v=>{
  if(p.class<13&&(!p.consent||!p.guardian_phone)){
   must(await sb.from("profiles").update({guardian_phone:v.guardian_phone.trim(),consent:!!v.consent}).eq("id",user.id));
  }
  must(await sb.rpc("register",{p_event:slug,p_team:v.team||null,p_txn:v.txn||null,p_members:Object.keys(v).filter(k=>/^m\d/.test(k)&&v[k]).map(k=>v[k]),p_payer_phone:v.payer_phone||null,p_promo:v.promo||null}));
  const {data:passes}=await fetchMyRegistrationsAndPasses();
  const createdPass=(passes||[]).find(x=>x.event_slug===slug&&x.status!=="rejected");
  await showMine();
  if(createdPass&&createdPass.gate_pass_code){
   setTimeout(()=>openGatePassModal(createdPass,true),40);
   return null;
  }
  return "Registered. Status: pending review."})}

let shown=null;
sb.auth.onAuthStateChange((event,s)=>{
 user=s?.user||null;
 setTimeout(async()=>{
  if(event==="PASSWORD_RECOVERY")newPassword();
  const id=user?.id||"";
  if(user){
   try{currentProfile=await syncProfileForUser(user)}catch{}
  }else{
   currentProfile=null;
  }
  syncHeader(currentProfile);
  if(id===shown)return;
  shown=id;
  const at=NAV.findIndex(n=>n[0]==="my");
  if(user&&at<0)NAV.push(["my","My registrations"]);
  if(!user&&at>=0)NAV.splice(at,1);
  if(user&&(location.hash==="#login"||location.hash==="#register")){
   if(pendingEventSlug){const slug=pendingEventSlug;pendingEventSlug=null;location.hash="#ev-"+slug;setTimeout(()=>register(slug),80)}
   else location.hash="#my";
  }else{
   route();showMine();
  }
 });
});

if(btn)btn.onclick=()=>{if(user)sb.auth.signOut();else location.hash="#login"};
document.addEventListener("click",e=>{const b=e.target.closest("[data-reg]");if(b)register(b.dataset.reg).catch(x=>alert(x.message))});

Promise.all([sb.rpc("get_public_config"),sb.from("events").select("slug,name,category,team_min,team_max,fee,is_open,results_public"),sb.rpc("get_public_cms")]).then(([cr,er,cm])=>{
 if(cr.error||!cr.data)throw cr.error||new Error("Site settings unavailable");
 window.SITE_CONFIG=cr.data;
 if(!er.error)syncEventCatalog(er.data||[]);
 window.PUBLIC_CMS=cm.error?{}:cm.data||{};
 window.SITE_DATA_OFFLINE=false;window.SITE_CONFIG_READY=true;
 route();loadPublicResults();
}).catch(()=>{
 window.SITE_CONFIG={maintenance_mode:false,registrations_open:true,volunteer_apps_open:true,ca_apps_open:true,results_public:false,show_schedule:true,show_gallery:true,show_sponsors:true,show_faqs:true,show_notices:true,show_certificate_verification:false};
 window.PUBLIC_CMS={};
 window.SITE_DATA_OFFLINE=true;
 window.SITE_CONFIG_READY=true;
 route();
});
})();
