(()=>{
if(CFG.url.includes("YOUR-")){console.warn("Set config.js to enable accounts");window.bootOffline&&window.bootOffline();return}
if(typeof supabase==="undefined"||!supabase.createClient){console.warn("Supabase library failed to load; showing the site without live data");window.bootOffline&&window.bootOffline();return}
const sb=supabase.createClient(CFG.url,CFG.key);
const btn=document.getElementById("login"),regBtn=document.getElementById("register-btn"),chip=document.getElementById("profile-chip");
let user=null,currentProfile=null,pendingEventSlug=null,profileSyncPromise=null,profileSyncUid=null;
let registering=false; /* true while the registration form is saving, so the auth listener does not race it */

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

const EMAIL_CONFIRM_MSG="Registration cannot finish: Supabase still has email confirmation turned ON, so no login session was returned. Admin/developer: open Supabase Dashboard > Authentication > Providers > Email and turn OFF \"Confirm email\", then try again. (If this email was already used while confirmation was on, delete that unconfirmed user under Authentication > Users first.)";
function describeError(label,x){
 const m=(x&&x.message)||String(x||"Unknown error");
 const extra=[x&&x.details,x&&x.hint&&"hint: "+x.hint,x&&x.code&&"code "+x.code].filter(Boolean).join("; ");
 return `${label}: ${m}${extra?" ("+extra+")":""}`;
}
async function uploadAvatarStrict(uid,processed){
 if(!processed||!processed.blob)throw new Error("Photo upload failed: the processed profile photo is missing. Please choose the photo again.");
 const path=`${uid}/avatar.${processed.ext||"webp"}`;
 const {error}=await sb.storage.from("avatars").upload(path,processed.blob,{upsert:true,contentType:processed.blob.type||"image/webp",cacheControl:"3600"});
 if(error){console.error("avatar upload failed",error);throw new Error(describeError("Photo upload failed",error))}
 const {data}=sb.storage.from("avatars").getPublicUrl(path);
 if(!data||!data.publicUrl)throw new Error("Photo upload failed: could not get a public URL for the uploaded photo.");
 return `${data.publicUrl}?v=${Date.now()}`;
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

async function safeUpsertProfile(row,strict=false){
 const {data,error}=await sb.from("profiles").upsert(row).select("*").maybeSingle();
 if(strict){
  if(error){console.error("profile save failed",error);throw new Error(describeError("Profile save failed",error))}
  if(!data)throw new Error("Profile save failed: the database accepted the request but returned no profile row (check the profiles RLS policies).");
  return data;
 }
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
  const {data:existing}=await withTimeout(sb.from("profiles").select("*").eq("id",u.id).maybeSingle(),3000,"Profile sync");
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

   registering=true;
   /* Reuse the session if an earlier attempt already created the account but the profile/photo save failed. */
   let authUser=null;
   const {data:cur}=await sb.auth.getSession();
   if(cur?.session?.user&&String(cur.session.user.email||"").toLowerCase()===emailVal)authUser=cur.session.user;

   if(!authUser){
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
    if(error)throw new Error(describeError("Sign-up failed",error));
    if(!data.session||!data.user){
     if(data.user&&Array.isArray(data.user.identities)&&data.user.identities.length===0)throw new Error("This email is already registered. Please log in instead.");
     throw new Error(EMAIL_CONFIRM_MSG);
    }
    authUser=data.user;
   }

   submitBtn.setLoading(true,"Uploading photo…");
   const avatarUrl=await uploadAvatarStrict(authUser.id,processed);

   submitBtn.setLoading(true,"Saving your details…");
   const saved=await safeUpsertProfile({
    id:authUser.id,
    full_name:nameVal,
    address:addressVal,
    phone:phoneVal,
    school:schoolVal,
    class:classVal,
    avatar_url:avatarUrl,
    facebook_url:fbVal,
    instagram_url:"",
    referred_by_ca:caVal
   },true);

   /* Everything is saved: sign the user straight in and go to #my. */
   user=authUser;currentProfile=saved;registering=false;
   await applyAuthState("SIGNED_IN");
   if(location.hash==="#register"||location.hash==="#login")location.hash="#my";
  }catch(x){
   registering=false;
   console.error("registration failed",x);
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

/* ===== Shared #my / Registration / Profile Helpers ===== */
const MY_TIMEOUT_MS=10000;
let myRenderGen=0;
let authReadyResolve;
let authReady=false;
const authReadyPromise=new Promise(res=>{authReadyResolve=res});

function markAuthReady(){
 if(!authReady){authReady=true;authReadyResolve?.()}
}

function withTimeout(promise,ms=MY_TIMEOUT_MS,label="Request"){
 let tid=null;
 const timer=new Promise((_,reject)=>{
  tid=setTimeout(()=>reject(new Error(`${label} timed out after ${Math.round(ms/1000)} seconds.`)),ms);
 });
 return Promise.race([Promise.resolve(promise),timer]).finally(()=>{if(tid)clearTimeout(tid)});
}

async function runQuery(fn,{timeoutMs=MY_TIMEOUT_MS,label="Request"}={}){
 try{
  const res=await withTimeout(Promise.resolve().then(fn),timeoutMs,label);
  if(res&&res.error)throw res.error;
  return res?.data;
 }catch(err){
  console.error(`[${label}]`,err);
  throw err;
 }
}

function isMissingRpcOrTable(err){
 const code=String(err?.code||"");
 const msg=String(err?.message||"");
 return code==="PGRST202"||code==="42883"||code==="42P01"||/could not find the function|does not exist|schema cache/i.test(msg);
}

function validateBdPhone(raw){
 const d=normalizePhone(raw);
 if(!/^01[3-9]\d{8}$/.test(d))return "Enter a valid Bangladesh mobile number (e.g. 01712345678)";
 return "";
}

function isValidEmail(raw){
 return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(raw||"").trim());
}

function formatRelativeTime(iso){
 if(!iso)return "";
 const ts=new Date(iso).getTime();
 if(Number.isNaN(ts))return "";
 const diffSec=Math.max(0,Math.floor((Date.now()-ts)/1000));
 if(diffSec<60)return "Just now";
 const mins=Math.floor(diffSec/60);
 if(mins<60)return `${mins} m ago`;
 const hrs=Math.floor(mins/60);
 if(hrs<24)return `${hrs} h ago`;
 const days=Math.floor(hrs/24);
 if(days<7)return `${days} d ago`;
 return new Date(ts).toLocaleDateString();
}

function formatShortDate(iso){
 if(!iso)return "";
 const d=new Date(iso);
 if(Number.isNaN(d.getTime()))return "";
 return d.toLocaleDateString(undefined,{day:"numeric",month:"short",year:"numeric"});
}

function eventMetaFor(slug,fallbackName=""){
 const ev=typeof EV!=="undefined"?EV.find(x=>x[0]===slug):null;
 const catRow=ev&&typeof CATS!=="undefined"?CATS.find(c=>c[0]===ev[2]):null;
 const cover=(typeof PHOTO!=="undefined"&&PHOTO[slug])?`public/images/events/${PHOTO[slug]}.jpg`:(ev&&typeof IMG!=="undefined"&&IMG[ev[6]]?.[0])||"";
 const slots=typeof SCH!=="undefined"?SCH.flatMap(([day,date,items])=>items.filter(x=>x[3]===slug).map(x=>`${day} (${date}), ${x[0]}${x[1]?"–"+x[1]:""}`)):[];
 const cmsSeg=window.PUBLIC_CMS?.segments?.find?.(s=>s.slug===slug);
 return {
  name:ev?.[1]||fallbackName||slug,
  category:catRow?.[1]||ev?.[2]||"",
  cover,
  schedule:slots[0]||"",
  room:cmsSeg?.room_number||"",
  teamText:ev?.[3]==="1"?"Solo":ev?.[3]==="5"?"Team of 5":ev?.[3]?`Team of ${ev[3].replace("–"," to ")}`:"Solo"
 };
}

function makeCopyBtn(value,idleLabel="Copy"){
 const b=el("button",{type:"button",className:"my-copy-btn",textContent:idleLabel,ariaLabel:`${idleLabel} ${value}`});
 b.dataset.authControl="1";
 b.dataset.copy=String(value||"");
 return b;
}

/* ===== Profile & Applications Page (#my) ===== */
P.my=()=>`<div class="wrap pg my-page" id="my-page-root" data-auth-ui="1"><div class="my-head"><h1>My profile &amp; applications</h1></div><div id="my-root"></div></div>`;

async function fetchMyRegistrationsAndPasses(){
 try{
  const passRes=await withTimeout(sb.rpc("my_gate_passes"),MY_TIMEOUT_MS,"Registrations");
  if(!passRes.error&&Array.isArray(passRes.data)){
   return {data:passRes.data,error:null};
  }
  if(passRes.error&&!isMissingRpcOrTable(passRes.error)){
   console.error("[my_gate_passes]",passRes.error);
   return {data:null,error:passRes.error};
  }
 }catch(err){
  if(!isMissingRpcOrTable(err)){
   console.error("[my_gate_passes]",err);
   return {data:null,error:err};
  }
 }
 try{
  const fb=await withTimeout(
   sb.from("registrations").select("id,event_slug,status,team_name,txn_id,admin_note,created_at,events(name,room_number)").eq("user_id",user.id).order("created_at"),
   MY_TIMEOUT_MS,
   "Registrations"
  );
  if(fb.error){
   console.error("[registrations fallback]",fb.error);
   return {data:null,error:fb.error};
  }
  return {
   data:(fb.data||[]).map(r=>({...r,event_name:r.events?.name||r.event_slug,room_number:r.events?.room_number||""})),
   error:null
  };
 }catch(err){
  console.error("[registrations fallback]",err);
  return {data:null,error:err};
 }
}

function renderProfileCardBody(host,me,err,onRetry){
 if(!host)return;
 const {EmptyState,ErrorState,Icon}=window.AuthUI;
 if(err){
  host.replaceChildren(
   el("div",{className:"box my-profile-card"},
    ErrorState({title:"We couldn't load this",reason:err.message||"Could not load profile.",onRetry})
   )
  );
  return;
 }
 if(!me){
  const completeBtn=el("button",{type:"button",className:"btn sm my-tap",textContent:"Complete profile",onclick:e=>profile(showMine,null,e.currentTarget)});
  completeBtn.dataset.authControl="1";
  const logoutBtn=el("button",{type:"button",className:"btn o sm my-tap",textContent:"Log out",onclick:()=>sb.auth.signOut()});
  logoutBtn.dataset.authControl="1";
  host.replaceChildren(
   el("div",{className:"box my-profile-card"},
    el("div",{className:"my-callout is-amber",role:"status"},
     el("div",{className:"my-callout-head"},Icon("alert",18),el("strong",{textContent:"Finish your profile to register for events"})),
     el("p",{className:"muted",textContent:"Add your participant details once so you can enter competitions and receive your Gate Pass."})
    ),
    el("div",{className:"my-profile-actions"},completeBtn,logoutBtn)
   )
  );
  return;
 }

 const avatar=safeImgUrl(me.avatar_url);
 const fb=safeHttpUrl(me.facebook_url),ig=safeHttpUrl(me.instagram_url);
 const avatarNode=el("div",{className:"my-avatar-72"},
  avatar?el("img",{src:avatar,alt:me.full_name}):el("span",{textContent:initialsOf(me.full_name)})
 );
 const contactRows=el("ul",{className:"my-contact-list"});
 if(me.phone)contactRows.append(el("li",{},el("span",{className:"my-contact-k",textContent:"Phone"}),el("span",{className:"my-contact-v my-copyable",textContent:me.phone})));
 if(user?.email)contactRows.append(el("li",{},el("span",{className:"my-contact-k",textContent:"Email"}),el("span",{className:"my-contact-v my-copyable",textContent:user.email})));
 if(me.address)contactRows.append(el("li",{},el("span",{className:"my-contact-k",textContent:"Address"}),el("span",{className:"my-contact-v my-copyable",textContent:me.address})));

 const socials=el("div",{className:"profile-social-links"});
 if(fb)socials.append(el("a",{className:"profile-social-pill",href:fb,target:"_blank",rel:"noopener noreferrer",textContent:"Facebook"}));
 if(ig)socials.append(el("a",{className:"profile-social-pill",href:ig,target:"_blank",rel:"noopener noreferrer",textContent:"Instagram"}));

 const idChip=me.exam_code?el("div",{className:"my-id-row"},
  el("span",{className:"my-mono-chip",textContent:`ID ${me.exam_code}`}),
  makeCopyBtn(me.exam_code,"Copy")
 ):null;

 const editBtn=el("button",{type:"button",className:"btn sm my-tap",textContent:"Edit profile",onclick:e=>profile(showMine,me,e.currentTarget)});
 editBtn.dataset.authControl="1";
 const outBtn=el("button",{type:"button",className:"btn o sm my-tap",textContent:"Log out",onclick:()=>sb.auth.signOut()});
 outBtn.dataset.authControl="1";

 host.replaceChildren(
  el("article",{className:"box my-profile-card"},
   el("div",{className:"my-profile-top"},
    avatarNode,
    el("div",{className:"my-profile-id"},
     el("h2",{textContent:me.full_name}),
     el("p",{className:"my-profile-sub",textContent:`${classLabel(me.class)} · ${me.school||"SCPSC"}`})
    )
   ),
   idChip,
   contactRows,
   socials.childElementCount?socials:null,
   el("div",{className:"my-profile-actions"},editBtn,outBtn)
  )
 );
}

function renderGatePassesSection(host,passes,err,onRetry){
 if(!host)return;
 const {EmptyState,ErrorState,StatusChip}=window.AuthUI;
 if(err){
  host.replaceChildren(ErrorState({title:"We couldn't load this",reason:err.message||"Could not load gate passes.",onRetry}));
  return;
 }
 const approved=(passes||[]).filter(p=>p.status==="approved");
 if(!approved.length){
  host.replaceChildren(EmptyState({
   icon:"ticket",
   title:"No gate pass yet",
   message:"Your pass appears here once an event registration is approved.",
   actionLabel:"Browse events",
   href:"#events"
  }));
  return;
 }
 host.replaceChildren(
  el("div",{className:"my-ticket-list"},...approved.map(pass=>{
   const isUsed=!!pass.gate_pass_used_at||Number(pass.gate_pass_scan_count||0)>=1;
   const meta=eventMetaFor(pass.event_slug,pass.event_name);
   const whenVenue=[meta.schedule,pass.room_number?`Room ${pass.room_number}`:"SCPSC Campus"].filter(Boolean).join(" · ");
   const chip=StatusChip(isUsed?"confirmed":"ready",isUsed?"Used":"Ready");
   const qrBtn=pass.gate_pass_code
    ?el("button",{type:"button",className:"btn sm my-tap",textContent:"Show QR",onclick:()=>openGatePassModal(pass,false)})
    :el("span",{className:"muted my-small-note",textContent:"QR code pending migration"});
   if(qrBtn.tagName==="BUTTON")qrBtn.dataset.authControl="1";
   return el("article",{className:"my-ticket-card"+(isUsed?" is-used":"")},
    el("div",{className:"my-ticket-main"},
     el("div",{className:"my-ticket-top"},
      el("h3",{textContent:pass.event_name||meta.name}),
      chip
     ),
     el("p",{className:"my-ticket-meta",textContent:whenVenue}),
     pass.team_name?el("p",{className:"my-ticket-sub",textContent:`Team: ${pass.team_name}`}):null,
     isUsed?el("p",{className:"my-ticket-used",textContent:`Entry confirmed on ${formatShortDate(pass.gate_pass_used_at)}`}):null
    ),
    el("div",{className:"my-ticket-side"},qrBtn)
   );
  }))
 );
}

function renderRegistrationsSection(host,regs,err,onRetry){
 if(!host)return;
 const {EmptyState,ErrorState,StatusChip}=window.AuthUI;
 if(err){
  host.replaceChildren(ErrorState({title:"We couldn't load this",reason:err.message||"Could not load registrations.",onRetry}));
  return;
 }
 if(!regs?.length){
  host.replaceChildren(EmptyState({
   icon:"calendar",
   title:"No registrations yet",
   message:"Pick an event and register in under a minute.",
   actionLabel:"See all events",
   href:"#events"
  }));
  return;
 }
 host.replaceChildren(
  el("div",{className:"my-reg-list"},...regs.map(r=>{
   const meta=eventMetaFor(r.event_slug,r.event_name||r.events?.name);
   const statusKey=r.gate_pass_used_at?"confirmed":r.status;
   const thumb=meta.cover
    ?el("img",{className:"my-reg-thumb",src:meta.cover,alt:meta.name,loading:"lazy"})
    :el("div",{className:"my-reg-thumb is-fallback",textContent:initialsOf(meta.name)});
   const details=[];
   if(r.team_name)details.push(`Team: ${r.team_name}`);
   if(r.txn_id)details.push(`TrxID: ${r.txn_id}`);
   if(r.created_at)details.push(`Submitted ${formatShortDate(r.created_at)}`);
   const againBtn=r.status==="rejected"
    ?el("button",{type:"button",className:"btn o sm my-tap",textContent:"Register again",onclick:e=>register(r.event_slug,e.currentTarget)})
    :null;
   if(againBtn)againBtn.dataset.authControl="1";
   const card=el("article",{className:"my-reg-card"},
    el("div",{className:"my-reg-row"},
     thumb,
     el("div",{className:"my-reg-info"},
      el("div",{className:"my-reg-top"},
       el("h3",{textContent:r.event_name||meta.name}),
       StatusChip(statusKey)
      ),
      details.length?el("p",{className:"my-reg-meta",textContent:details.join(" · ")}):null
     ),
     againBtn?el("div",{className:"my-reg-actions"},againBtn):null
    ),
    r.admin_note?el("div",{className:"my-org-note"},
     el("strong",{textContent:"Note from organisers"}),
     el("p",{textContent:r.admin_note})
    ):null
   );
   return card;
  }))
 );
}

function renderApplicationCard(host,kind,app,isOpen,hasProfile,err,onRetry){
 if(!host)return;
 const {ErrorState,StatusChip}=window.AuthUI;
 host.className="box my-app-card";
 const title=kind;
 const desc=kind==="Volunteer"
  ?"Help run operations, tech, media, or hospitality on campus."
  :"Represent your institution, share your code, and earn rewards.";

 if(err){
  host.replaceChildren(
   el("div",{className:"my-sec-head"},el("h2",{textContent:title})),
   ErrorState({title:"We couldn't load this",reason:err.message||`Could not load ${kind} status.`,onRetry})
  );
  return;
 }

 const statusKey=app?app.status:"not_applied";
 const head=el("div",{className:"my-sec-head"},
  el("h2",{textContent:title}),
  StatusChip(statusKey)
 );
 const body=el("div",{className:"my-app-body"},el("p",{className:"muted my-app-desc",textContent:desc}));

 if(app?.admin_note){
  body.append(el("div",{className:"my-org-note"},
   el("strong",{textContent:"Note from organisers"}),
   el("p",{textContent:app.admin_note})
  ));
 }
 if(kind==="Volunteer"&&app?.status==="approved"){
  body.append(el("p",{className:"my-app-meta",textContent:`Department: ${app.assigned_department||"Pending"} · Shift: ${app.assigned_shift||"Pending"} · Kit: ${app.kit_issued?"Issued":"Not yet"}`}));
 }
 if(kind==="Campus Ambassador"&&app?.status==="approved"&&app.ca_code){
  const u=new URL(location.pathname,location.origin);
  u.searchParams.set("ca",app.ca_code);
  const caSection=el("div",{className:"my-ca-box"},
   el("div",{className:"my-id-row"},
    el("span",{className:"my-mono-chip",textContent:app.ca_code}),
    makeCopyBtn(app.ca_code,"Copy code")
   ),
   el("div",{className:"my-id-row"},
    el("span",{className:"my-ca-link",textContent:u.toString()}),
    makeCopyBtn(u.toString(),"Copy link")
   )
  );
  loadReferrals(app.ca_code,caSection);
  body.append(caSection);
 }

 const foot=el("div",{className:"my-app-foot"});
 if(!app){
  if(isOpen){
   const applyBtn=el("button",{type:"button",className:"btn sm my-tap",textContent:"Apply",onclick:e=>{
    if(!hasProfile){profile(showMine,null,e.currentTarget);return}
    applicationForm(kind,null,e.currentTarget);
   }});
   applyBtn.dataset.authControl="1";
   foot.append(applyBtn);
  }else{
   foot.append(el("p",{className:"muted my-closed-note",textContent:"Applications are closed"}));
  }
 }else if(app.status==="pending"){
  if(isOpen){
   const editBtn=el("button",{type:"button",className:"btn o sm my-tap",textContent:"Edit application",onclick:e=>applicationForm(kind,app,e.currentTarget)});
   editBtn.dataset.authControl="1";
   foot.append(editBtn);
  }else{
   foot.append(el("p",{className:"muted my-closed-note",textContent:"Applications are closed"}));
  }
 }else if(!isOpen){
  foot.append(el("p",{className:"muted my-closed-note",textContent:"Applications are closed"}));
 }

 host.replaceChildren(head,body,foot.childElementCount?foot:null);
}

async function loadReferrals(code,section){
 try{
  const {data,error}=await withTimeout(sb.rpc("my_ca_referral_counts",{p_code:code}),MY_TIMEOUT_MS,"Referral counts");
  if(!error&&data&&section.isConnected){
   section.append(el("p",{className:"my-app-meta",textContent:`Referrals: ${data.total_signups} total · ${data.confirmed_signups} approved`}));
  }
 }catch{}
}

function renderCertificatesSection(host,certs,err,onRetry){
 if(!host)return;
 const {EmptyState,ErrorState}=window.AuthUI;
 if(err){
  host.replaceChildren(ErrorState({title:"We couldn't load this",reason:err.message||"Could not load certificates.",onRetry}));
  return;
 }
 if(!certs?.length){
  host.replaceChildren(EmptyState({
   icon:"award",
   title:"No certificates yet",
   message:"Certificates issued after the carnival will appear here."
  }));
  return;
 }
 const typeLabel={participant:"Participant certificate",volunteer:"Volunteer certificate",ca:"Campus Ambassador certificate",winner:"Winner certificate"};
 host.replaceChildren(
  el("div",{className:"my-cert-list"},...certs.map(c=>{
   const url=new URL("/verify/",location.origin);
   url.searchParams.set("code",c.code);
   return el("article",{className:"my-cert-row"},
    el("div",{className:"my-cert-info"},
     el("h3",{textContent:typeLabel[c.recipient_type]||c.recipient_type}),
     c.event?el("p",{className:"muted",textContent:c.event}):null
    ),
    el("div",{className:"my-cert-actions"},
     el("span",{className:"my-mono-chip",textContent:c.code}),
     makeCopyBtn(c.code,"Copy"),
     el("a",{className:"btn o sm my-tap",href:url.toString(),textContent:"Verify"})
    )
   );
  }))
 );
}

function renderNotificationsSection(host,headerActionHost,notifs,err,onRetry,onCountChange){
 if(!host)return;
 const {EmptyState,ErrorState}=window.AuthUI;
 if(headerActionHost)headerActionHost.replaceChildren();
 if(err){
  host.replaceChildren(ErrorState({title:"We couldn't load this",reason:err.message||"Could not load notifications.",onRetry}));
  onCountChange?.(0);
  return;
 }
 const sorted=[...(notifs||[])].sort((a,b)=>new Date(b.created_at)-new Date(a.created_at));
 const unread=sorted.filter(n=>!n.read_at);
 onCountChange?.(unread.length);

 if(!sorted.length){
  host.replaceChildren(EmptyState({
   icon:"bell",
   title:"You're all caught up",
   message:"Updates from the organisers will show here."
  }));
  return;
 }

 if(unread.length&&headerActionHost){
  const markAllBtn=el("button",{type:"button",className:"btn o sm my-tap",textContent:"Mark all read"});
  markAllBtn.dataset.authControl="1";
  markAllBtn.onclick=async()=>{
   markAllBtn.disabled=true;
   try{
    const now=new Date().toISOString();
    const {error}=await withTimeout(sb.from("user_notifications").update({read_at:now}).eq("user_id",user.id).is("read_at",null),MY_TIMEOUT_MS,"Mark all read");
    if(error)throw error;
    sorted.forEach(n=>{if(!n.read_at)n.read_at=now});
    renderNotificationsSection(host,headerActionHost,sorted,null,onRetry,onCountChange);
    window.GlassUI?.toast?.("All notifications marked as read.");
   }catch(x){
    console.error("[mark all read]",x);
    markAllBtn.disabled=false;
    window.GlassUI?.toast?.(x.message||"Could not update notifications.");
   }
  };
  headerActionHost.append(markAllBtn);
 }

 host.replaceChildren(
  el("div",{className:"my-notif-list"},...sorted.map(n=>{
   const isUnread=!n.read_at;
   const linkHref=safeHttpUrl(n.link)||(/^#[a-z0-9_-]+$/i.test(n.link||"")?n.link:"");
   const actions=el("div",{className:"my-notif-actions"});
   if(linkHref){
    actions.append(el("a",{className:"btn o sm my-tap",href:linkHref,target:linkHref.startsWith("http")?"_blank":null,rel:linkHref.startsWith("http")?"noopener noreferrer":null,textContent:"Open"}));
   }
   if(isUnread){
    const readBtn=el("button",{type:"button",className:"btn o sm my-tap",textContent:"Mark read"});
    readBtn.dataset.authControl="1";
    readBtn.onclick=async()=>{
     readBtn.disabled=true;
     try{
      const now=new Date().toISOString();
      const {error}=await withTimeout(sb.from("user_notifications").update({read_at:now}).eq("id",n.id),MY_TIMEOUT_MS,"Mark read");
      if(error)throw error;
      n.read_at=now;
      renderNotificationsSection(host,headerActionHost,sorted,null,onRetry,onCountChange);
     }catch(x){
      console.error("[mark read]",x);
      readBtn.disabled=false;
      window.GlassUI?.toast?.(x.message||"Could not mark notification as read.");
     }
    };
    actions.append(readBtn);
   }
   return el("article",{className:"my-notif-item"+(isUnread?" is-unread":"")},
    el("div",{className:"my-notif-top"},
     el("div",{className:"my-notif-title-wrap"},
      isUnread?el("i",{className:"my-unread-dot","aria-label":"Unread"}):null,
      el("h3",{textContent:n.title})
     ),
     el("time",{className:"my-notif-time",dateTime:n.created_at,textContent:formatRelativeTime(n.created_at)})
    ),
    el("p",{className:"my-notif-body",textContent:n.body}),
    actions.childElementCount?actions:null
   );
  }))
 );
}

async function showMine(){
 const pageRoot=document.getElementById("my-page-root");
 const mount=document.getElementById("my-root");
 if(!pageRoot||!mount)return;
 const gen=++myRenderGen;
 const {Skeleton,SectionCard,Icon}=window.AuthUI;

 /* Wait briefly if initial auth check has not resolved yet */
 if(!authReady){
  mount.replaceChildren(
   el("div",{className:"my-layout"},
    el("aside",{className:"my-sidebar"},Skeleton("profile")),
    el("div",{className:"my-main"},Skeleton("card"),Skeleton("card"),Skeleton("card"))
   )
  );
  await Promise.race([authReadyPromise,new Promise(r=>setTimeout(r,2500))]);
  if(gen!==myRenderGen||!document.getElementById("my-root"))return;
 }

 if(!user){
  mount.replaceChildren(
   el("div",{className:"box my-guest-card"},
    el("div",{className:"my-state-icon"},Icon("user",20)),
    el("h2",{textContent:"Log in to see your profile"}),
    el("p",{className:"muted",textContent:"Access your participant ID, entry gate passes, registrations, certificates, and updates."}),
    el("div",{className:"my-guest-actions"},
     el("a",{className:"btn my-tap",href:"#login",textContent:"Log in"}),
     el("a",{className:"btn o my-tap",href:"#register",textContent:"Register"})
    )
   )
  );
  return;
 }

 /* Build full page shell with skeletons immediately */
 const profileSlot=el("div",{id:"my-profile-card"});
 profileSlot.replaceChildren(Skeleton("profile"));

 const tileVals={
  regs:el("strong",{className:"my-tile-val"}),
  approved:el("strong",{className:"my-tile-val"}),
  unread:el("strong",{className:"my-tile-val"})
 };
 tileVals.regs.replaceChildren(Skeleton("summary"));
 tileVals.approved.replaceChildren(Skeleton("summary"));
 tileVals.unread.replaceChildren(Skeleton("summary"));

 const makeTile=(label,valEl,targetId)=>{
  const b=el("button",{type:"button",className:"box my-tile",onclick:()=>{
   document.getElementById(targetId)?.scrollIntoView({behavior:matchMedia("(prefers-reduced-motion:reduce)").matches?"auto":"smooth",block:"start"});
  }},valEl,el("span",{className:"my-tile-label",textContent:label}));
  b.dataset.authControl="1";
  return b;
 };
 const summaryRow=el("div",{className:"my-summary-row",id:"my-summary-row"},
  makeTile("Registrations",tileVals.regs,"my-registrations-section"),
  makeTile("Approved",tileVals.approved,"my-passes-section"),
  makeTile("Unread notifications",tileVals.unread,"my-notifications-section")
 );

 const passesBody=el("div",{id:"my-gate-passes"});
 passesBody.replaceChildren(Skeleton("card"));
 const passesSec=SectionCard({id:"my-passes-section",title:"Entry Gate Passes",body:passesBody,busy:true});

 const regsBody=el("div",{id:"my"});
 regsBody.replaceChildren(Skeleton("card"));
 const regsSec=SectionCard({id:"my-registrations-section",title:"My registrations",body:regsBody,busy:true});

 const volHost=el("section",{className:"box my-app-card",id:"my-vol-card"});
 volHost.setAttribute("aria-busy","true");
 volHost.replaceChildren(el("div",{className:"my-sec-head"},el("h2",{textContent:"Volunteer"})),Skeleton("card"));

 const caHost=el("section",{className:"box my-app-card",id:"my-ca-card"});
 caHost.setAttribute("aria-busy","true");
 caHost.replaceChildren(el("div",{className:"my-sec-head"},el("h2",{textContent:"Campus Ambassador"})),Skeleton("card"));

 const appsGrid=el("div",{id:"applications",className:"application-grid"},volHost,caHost);

 const certsBody=el("div",{id:"my-certificates"});
 certsBody.replaceChildren(Skeleton("card"));
 const certsSec=SectionCard({id:"my-certificates-section",title:"Certificates",body:certsBody,busy:true});

 const notifsAction=el("div",{className:"my-notif-head-action"});
 const notifsBody=el("div",{id:"my-notifications"});
 notifsBody.replaceChildren(Skeleton("card"));
 const notifsSec=SectionCard({id:"my-notifications-section",title:"Notifications",action:notifsAction,body:notifsBody,busy:true});

 mount.replaceChildren(
  el("div",{className:"my-layout"},
   el("aside",{className:"my-sidebar"},profileSlot),
   el("div",{className:"my-main"},summaryRow,passesSec.root,regsSec.root,appsGrid,certsSec.root,notifsSec.root)
  )
 );

 let hasProfile=false;
 const stale=()=>gen!==myRenderGen||!mount.isConnected;

 const loadProfile=async()=>{
  profileSlot.replaceChildren(Skeleton("profile"));
  try{
   const me=await runQuery(()=>sb.from("profiles").select("*").eq("id",user.id).maybeSingle(),{label:"Profile"});
   if(stale())return;
   currentProfile=me||null;
   hasProfile=!!me;
   syncHeader(currentProfile);
   renderProfileCardBody(profileSlot,me||null,null,loadProfile);
  }catch(err){
   if(stale())return;
   renderProfileCardBody(profileSlot,null,err,loadProfile);
  }
 };

 const loadRegsAndPasses=async()=>{
  passesSec.setBusy(true);regsSec.setBusy(true);
  passesBody.replaceChildren(Skeleton("card"));
  regsBody.replaceChildren(Skeleton("card"));
  tileVals.regs.replaceChildren(Skeleton("summary"));
  tileVals.approved.replaceChildren(Skeleton("summary"));
  try{
   const {data,error}=await fetchMyRegistrationsAndPasses();
   if(error)throw error;
   if(stale())return;
   const list=data||[];
   const approvedCount=list.filter(r=>r.status==="approved").length;
   tileVals.regs.textContent=String(list.length);
   tileVals.approved.textContent=String(approvedCount);
   renderGatePassesSection(passesBody,list,null,loadRegsAndPasses);
   renderRegistrationsSection(regsBody,list,null,loadRegsAndPasses);
  }catch(err){
   if(stale())return;
   tileVals.regs.textContent="0";
   tileVals.approved.textContent="0";
   renderGatePassesSection(passesBody,null,err,loadRegsAndPasses);
   renderRegistrationsSection(regsBody,null,err,loadRegsAndPasses);
  }finally{
   passesSec.setBusy(false);regsSec.setBusy(false);
  }
 };

 const loadVolunteer=async()=>{
  volHost.setAttribute("aria-busy","true");
  volHost.replaceChildren(el("div",{className:"my-sec-head"},el("h2",{textContent:"Volunteer"})),Skeleton("card"));
  try{
   const vol=await runQuery(()=>sb.from("volunteer_applications").select("*").eq("user_id",user.id).maybeSingle(),{label:"Volunteer application"});
   if(stale())return;
   renderApplicationCard(volHost,"Volunteer",vol||null,!!window.SITE_CONFIG.volunteer_apps_open,hasProfile||!!currentProfile,null,loadVolunteer);
  }catch(err){
   if(stale())return;
   renderApplicationCard(volHost,"Volunteer",null,!!window.SITE_CONFIG.volunteer_apps_open,hasProfile||!!currentProfile,err,loadVolunteer);
  }finally{
   volHost.setAttribute("aria-busy","false");
  }
 };

 const loadCA=async()=>{
  caHost.setAttribute("aria-busy","true");
  caHost.replaceChildren(el("div",{className:"my-sec-head"},el("h2",{textContent:"Campus Ambassador"})),Skeleton("card"));
  try{
   const ca=await runQuery(()=>sb.from("ca_applications").select("*").eq("user_id",user.id).maybeSingle(),{label:"Campus Ambassador application"});
   if(stale())return;
   renderApplicationCard(caHost,"Campus Ambassador",ca||null,!!window.SITE_CONFIG.ca_apps_open,hasProfile||!!currentProfile,null,loadCA);
  }catch(err){
   if(stale())return;
   renderApplicationCard(caHost,"Campus Ambassador",null,!!window.SITE_CONFIG.ca_apps_open,hasProfile||!!currentProfile,err,loadCA);
  }finally{
   caHost.setAttribute("aria-busy","false");
  }
 };

 const loadCertificates=async()=>{
  certsSec.setBusy(true);
  certsBody.replaceChildren(Skeleton("card"));
  try{
   const certs=await runQuery(()=>sb.rpc("my_certificates"),{label:"Certificates"});
   if(stale())return;
   renderCertificatesSection(certsBody,certs||[],null,loadCertificates);
  }catch(err){
   if(stale())return;
   renderCertificatesSection(certsBody,null,err,loadCertificates);
  }finally{
   certsSec.setBusy(false);
  }
 };

 const loadNotifications=async()=>{
  notifsSec.setBusy(true);
  notifsBody.replaceChildren(Skeleton("card"));
  tileVals.unread.replaceChildren(Skeleton("summary"));
  try{
   const notifs=await runQuery(()=>sb.rpc("my_notifications"),{label:"Notifications"});
   if(stale())return;
   renderNotificationsSection(notifsBody,notifsAction,notifs||[],null,loadNotifications,cnt=>{tileVals.unread.textContent=String(cnt)});
  }catch(err){
   if(stale())return;
   renderNotificationsSection(notifsBody,notifsAction,null,err,loadNotifications,cnt=>{tileVals.unread.textContent=String(cnt)});
  }finally{
   notifsSec.setBusy(false);
  }
 };

 await Promise.allSettled([
  loadProfile().then(()=>{
   /* Refresh application CTA profile awareness if profile finished after app cards */
   if(!stale()){
    const vBtn=volHost.querySelector("button.btn");
    if(vBtn&&vBtn.textContent==="Apply")vBtn.onclick=e=>{if(!currentProfile)profile(showMine,null,e.currentTarget);else applicationForm("Volunteer",null,e.currentTarget)};
    const cBtn=caHost.querySelector("button.btn");
    if(cBtn&&cBtn.textContent==="Apply")cBtn.onclick=e=>{if(!currentProfile)profile(showMine,null,e.currentTarget);else applicationForm("Campus Ambassador",null,e.currentTarget)};
   }
  }),
  loadRegsAndPasses(),
  loadVolunteer(),
  loadCA(),
  loadCertificates(),
  loadNotifications()
 ]);
}

function applicationForm(kind,existing,triggerEl=null){
 const volunteer=kind==="Volunteer";
 const fields=volunteer?[
  ["phone","Phone / WhatsApp","tel",true],
  ["institution","Institution","text",true],
  ["class_grade","Class / grade","text",true],
  ["preferred_department","Preferred department",[["Logistics","Logistics"],["Media","Media"],["Tech","Tech"],["Hospitality","Hospitality"],["Registration Desk","Registration Desk"]],true],
  ["past_experience","Past experience (optional)","textarea",false],
  ["availability","Availability / preferred days and hours","textarea",true],
  ["tshirt_size","T-shirt size",[["XS","XS"],["S","S"],["M","M"],["L","L"],["XL","XL"],["2XL","2XL"],["3XL","3XL"]],true],
  ["motivation","Why do you want to volunteer? (min 20 characters)","textarea",true]
 ]:[
  ["phone","Phone / WhatsApp","tel",true],
  ["institution","Institution","text",true],
  ["class_grade","Class / grade","text",true],
  ["social_url","Social profile URL","url",true],
  ["club_roles","Club / community roles (optional)","textarea",false],
  ["expected_reach","Expected student reach","number",true],
  ["outreach_plan","Outreach plan (min 20 characters)","textarea",true]
 ];

 const {Sheet}=window.AuthUI;
 const sheet=Sheet({
  title:(existing?"Edit ":"Apply for ")+kind,
  subtitle:"Your application status and updates will appear on your profile.",
  triggerEl
 });

 const form=el("form",{className:"sh-form",noValidate:true});
 const controls={};
 for(const [name,labelText,type,req] of fields){
  const id="app-"+name;
  const val=existing&&existing[name]!==undefined?existing[name]:(name==="phone"?currentProfile?.phone||"":name==="institution"?currentProfile?.school||"":name==="class_grade"&&currentProfile?.class?classLabel(currentProfile.class):"");
  let ctrl;
  if(Array.isArray(type)){
   ctrl=el("select",{id,name,className:"au-control",required:req});
   type.forEach(([v,t])=>ctrl.append(new Option(t,v,false,String(v)===String(val))));
  }else if(type==="textarea"){
   ctrl=el("textarea",{id,name,className:"sh-textarea",required:req,value:val||""});
  }else{
   ctrl=el("input",{id,name,type,className:"au-control",required:req,value:val!==undefined&&val!==null?String(val):""});
  }
  const errEl=el("p",{className:"au-error",hidden:true});
  controls[name]={ctrl,errEl,req,type};
  form.append(el("div",{className:"au-field"},el("label",{className:"au-label",htmlFor:id,textContent:labelText},req?el("span",{className:"au-req",textContent:" *"}):null),ctrl,errEl));
 }
 sheet.body.append(form);

 const cancelBtn=el("button",{type:"button",className:"btn o sm my-tap",textContent:"Cancel",onclick:()=>sheet.close()});
 cancelBtn.dataset.authControl="1";
 const saveBtn=el("button",{type:"button",className:"btn sm my-tap",textContent:"Save application"});
 saveBtn.dataset.authControl="1";
 sheet.footer.append(cancelBtn,saveBtn);

 const submitApp=async()=>{
  sheet.setBanner("");
  let firstBad=null;
  const values={};
  for(const [name,info] of Object.entries(controls)){
   const v=info.ctrl.value.trim();
   values[name]=v;
   let msg="";
   if(info.req&&!v)msg="This field is required";
   else if(name==="phone"&&v)msg=validateBdPhone(v);
   else if((name==="motivation"||name==="outreach_plan")&&v.length<20)msg="Please write at least 20 characters";
   else if(name==="social_url"&&v&&!/^https?:\/\//i.test(v))msg="Enter a full URL starting with https://";
   info.errEl.textContent=msg;
   info.errEl.hidden=!msg;
   info.ctrl.classList.toggle("is-invalid",!!msg);
   if(msg&&!firstBad)firstBad=info.ctrl;
  }
  if(firstBad){firstBad.focus();return}

  saveBtn.disabled=true;cancelBtn.disabled=true;sheet.setBusy(true);
  saveBtn.textContent="Saving…";
  try{
   if(volunteer)await withTimeout(sb.rpc("submit_volunteer_application",{p_data:values}),MY_TIMEOUT_MS,"Save application").then(must);
   else await withTimeout(sb.rpc("submit_ca_application",{p_data:values}),MY_TIMEOUT_MS,"Save application").then(must);
   sheet.setBusy(false);
   sheet.close(true);
   window.GlassUI?.toast?.("Application saved.");
   await showMine();
  }catch(x){
   console.error("[applicationForm]",x);
   sheet.setBanner(x.message||"Could not save application.");
   sheet.setBusy(false);
   saveBtn.disabled=false;cancelBtn.disabled=false;
   saveBtn.textContent="Save application";
  }
 };
 saveBtn.onclick=submitApp;
 form.onsubmit=e=>{e.preventDefault();submitApp()};
}

addEventListener("hashchange",()=>{if(location.hash==="#my")showMine()});
addEventListener("hashchange",loadPublicResults);
async function loadPublicResults(){const slot=document.getElementById("public-results"),h=location.hash.slice(1);if(!slot||!h.startsWith("ev-")||!window.SITE_CONFIG.results_public||!window.EVENT_FLAGS?.[h.slice(3)]?.results_public)return;const {data,error}=await sb.rpc("public_results",{p_event:h.slice(3)});if(error||!data?.length)return;const t=el("table"),head=el("tr");["Rank","Participant ID","Name","Marks"].forEach(x=>head.append(el("th",{textContent:x})));t.append(head,...data.map(r=>{const tr=el("tr");[r.rank,r.exam_code,r.full_name,r.score].forEach(v=>tr.append(el("td",{textContent:v})));return tr}));slot.replaceChildren(el("h3",{textContent:"Published results"}),t)}

window.mountPublicFeatures=()=>{
 const form=document.getElementById("public-support-form");if(form&&!form.dataset.bound){form.dataset.bound="1";form.onsubmit=async ev=>{ev.preventDefault();if(!form.reportValidity()){window.GlassUI?.shake(form);return}const button=form.querySelector("button[type=submit]"),msg=form.querySelector('[role="status"]'),v=Object.fromEntries(new FormData(form));button.disabled=true;button.textContent="Sending…";try{const {error}=await sb.from("support_tickets").insert({user_id:user?.id||null,name:v.name.trim(),email:v.email.trim().toLowerCase(),subject:v.subject.trim(),message:v.message.trim()});if(error)throw error;form.reset();msg.textContent="Your message has been sent to the event team.";button.textContent="✓ Sent";await new Promise(r=>setTimeout(r,1400))}catch(x){msg.textContent=x.message||"Could not send your message.";window.GlassUI?.shake(form)}button.disabled=false;button.textContent="Send message"}}
 const stage=document.querySelector("[data-teaser-stage]"),play=stage?.querySelector("[data-video-play]");if(stage&&play&&!stage.dataset.bound){stage.dataset.bound="1";play.onclick=()=>{const url=window.SITE_CONFIG?.teaser_video_url||"https://www.facebook.com/share/r/1CWLD845Nu/",player=stage.querySelector("[data-teaser-player]"),fallback=stage.querySelector("[data-teaser-fallback]");player.replaceChildren();fallback.href=url;let parsed;try{parsed=new URL(url,location.href)}catch{parsed=null}if(!parsed){window.GlassUI?.shake(stage);return}const path=parsed.pathname.toLowerCase();if(/\.(mp4|webm)$/.test(path)){const v=el("video",{controls:true,autoplay:true,playsInline:true,src:parsed.href});v.setAttribute("playsinline","");player.append(v)}else{let embed="";if(parsed.hostname.includes("youtu.be")){embed="https://www.youtube-nocookie.com/embed/"+parsed.pathname.slice(1)+"?autoplay=1&playsinline=1"}else if(parsed.hostname.includes("youtube.com")){const id=parsed.searchParams.get("v")||parsed.pathname.match(/\/embed\/([^/]+)/)?.[1];if(id)embed="https://www.youtube-nocookie.com/embed/"+encodeURIComponent(id)+"?autoplay=1&playsinline=1"}else if(parsed.hostname.endsWith("facebook.com")){embed="https://www.facebook.com/plugins/video.php?href="+encodeURIComponent(parsed.href)+"&show_text=false&autoplay=true"}if(embed){player.append(el("iframe",{src:embed,title:"SCPSC NATIONAL TECH CARNIVAL 1.0 video teaser",allow:"autoplay; encrypted-media; picture-in-picture",allowFullscreen:true,loading:"lazy",referrerPolicy:"no-referrer-when-downgrade"}))}else{window.GlassUI?.shake(stage);return}}stage.classList.add("playing");stage.querySelector(".teaser-poster")?.setAttribute("hidden","");play.hidden=true;player.hidden=false;fallback.hidden=false}}
 mountAuthPage();
 if(document.getElementById("my-page-root"))showMine();
 window.GlassUI?.mount(document)
}

/* ===== Profile Sheet ("Complete your profile" / "Edit your profile") ===== */
function profile(then,existing=currentProfile,triggerEl=null){
 const {Input,Icon,Sheet}=window.AuthUI;
 let pickedAvatar=null;
 const currentImg=safeImgUrl(existing?.avatar_url);
 const initialClass=String(existing?.class||user?.user_metadata?.class||10);

 const sheet=Sheet({
  title:existing?"Edit your profile":"Complete your profile",
  subtitle:"Keep your participant details up to date for event entries and gate passes.",
  triggerEl:triggerEl||document.activeElement
 });

 /* 1. Photo section */
 const fileInput=el("input",{id:"prof-avatar-input",type:"file",accept:"image/png,image/jpeg,image/webp",className:"au-sr-file"});
 const previewWrap=el("div",{className:"sh-avatar-preview"});
 const renderPreview=(srcUrl,nameText)=>{
  if(srcUrl)previewWrap.replaceChildren(el("img",{src:srcUrl,alt:"Profile photo preview"}));
  else previewWrap.replaceChildren(el("span",{textContent:initialsOf(nameText||"SC")}));
 };
 renderPreview(currentImg,existing?.full_name||user?.user_metadata?.full_name||"SC");

 const photoBtn=el("button",{type:"button",className:"btn o sm my-tap",onclick:()=>fileInput.click()},Icon("camera",16),el("span",{textContent:currentImg?"Change photo":"Upload photo"}));
 photoBtn.dataset.authControl="1";
 const photoErr=el("p",{className:"au-error",hidden:true});
 photoErr.setAttribute("aria-live","polite");

 fileInput.onchange=async()=>{
  photoErr.hidden=true;photoErr.textContent="";
  const f=fileInput.files?.[0];
  if(!f)return;
  try{
   pickedAvatar=await processAvatarFile(f);
   renderPreview(pickedAvatar.dataUrl,fullNameField.getValue()||existing?.full_name);
   photoBtn.querySelector("span").textContent="Change photo";
  }catch(x){
   pickedAvatar=null;
   fileInput.value="";
   photoErr.textContent=x.message||"Could not process image.";
   photoErr.hidden=false;
  }
 };

 /* 2. About you */
 const fullNameField=Input({
  id:"prof-full-name",name:"full_name",label:"Full name",required:true,
  value:existing?.full_name||user?.user_metadata?.full_name||"",
  placeholder:"Enter your full name",
  validate:v=>{
   const s=v.trim();
   if(s.length<2)return "Enter your full name";
   if(s.length>100)return "Keep name under 100 characters";
   return "";
  }
 });

 const phoneField=Input({
  id:"prof-phone",name:"phone",label:"Phone",type:"tel",required:true,
  value:existing?.phone||user?.user_metadata?.phone||"",
  placeholder:"01712345678",
  validate:v=>v.trim()?validateBdPhone(v):"Enter your phone number"
 });

 const schoolField=Input({
  id:"prof-school",name:"school",label:"School / Institution",required:true,
  value:existing?.school||user?.user_metadata?.school||"",
  placeholder:"School or college name",
  validate:v=>{
   const s=v.trim();
   if(s.length<2)return "Enter your school or institution";
   if(s.length>150)return "Keep institution name under 150 characters";
   return "";
  }
 });

 const classOptions=[...[5,6,7,8,9,10,11,12].map(n=>[String(n),"Class "+n]),["13","University"]];
 const guardianGroup=el("section",{className:"sh-group"});
 const syncGuardianVisibility=v=>{
  const isUnder18=Number(v)<13;
  guardianGroup.hidden=!isUnder18;
 };
 const classField=Input({
  id:"prof-class",name:"class",label:"Class",required:true,
  options:classOptions,value:initialClass,
  validate:v=>{
   const n=Number(v);
   return Number.isInteger(n)&&n>=5&&n<=13?"":"Select your class";
  },
  onChange:syncGuardianVisibility
 });

 /* 3. Contact and social */
 const addressField=Input({
  id:"prof-address",name:"address",label:"Address",required:false,
  value:existing?.address||user?.user_metadata?.address||"",
  placeholder:"Present address (optional)",
  validate:v=>v.trim().length>300?"Keep address under 300 characters":""
 });

 const fbField=Input({
  id:"prof-facebook",name:"facebook_url",label:"Facebook (optional)",required:false,
  value:existing?.facebook_url||"",
  placeholder:"https://facebook.com/username",
  validate:v=>{
   if(!v.trim())return "";
   try{normalizeSocialUrl(v,"Facebook");return ""}catch(e){return e.message}
  }
 });

 const igField=Input({
  id:"prof-instagram",name:"instagram_url",label:"Instagram (optional)",required:false,
  value:existing?.instagram_url||"",
  placeholder:"https://instagram.com/username",
  validate:v=>{
   if(!v.trim())return "";
   try{normalizeSocialUrl(v,"Instagram");return ""}catch(e){return e.message}
  }
 });

 /* 4. Guardian */
 const guardianPhoneField=Input({
  id:"prof-guardian-phone",name:"guardian_phone",label:"Guardian phone",type:"tel",required:false,
  value:existing?.guardian_phone||"",
  placeholder:"01712345678",
  validate:v=>v.trim()?validateBdPhone(v):""
 });

 const consentInput=el("input",{id:"prof-consent",type:"checkbox",name:"consent",checked:!!existing?.consent});
 consentInput.dataset.noSwitch="1";
 const consentRow=el("label",{className:"sh-check-row",htmlFor:"prof-consent"},
  consentInput,
  el("span",{textContent:"My guardian knows about and consents to my participation."})
 );

 guardianGroup.append(
  el("h3",{className:"sh-group-title",textContent:"Guardian"}),
  el("p",{className:"muted sh-group-note",textContent:"Participants under 18 (Classes 5–12) need a guardian's phone number and consent to enter events."}),
  guardianPhoneField.root,
  consentRow
 );
 syncGuardianVisibility(initialClass);

 const form=el("form",{className:"sh-form",noValidate:true},
  el("section",{className:"sh-group"},
   el("h3",{className:"sh-group-title",textContent:"Photo"}),
   el("div",{className:"sh-photo-row"},
    previewWrap,
    el("div",{className:"sh-photo-controls"},
     photoBtn,
     el("p",{className:"muted sh-group-note",textContent:"PNG, JPG, or WebP up to 10 MB."}),
     fileInput,
     photoErr
    )
   )
  ),
  el("section",{className:"sh-group"},
   el("h3",{className:"sh-group-title",textContent:"About you"}),
   el("div",{className:"sh-grid-2"},fullNameField.root,phoneField.root,schoolField.root,classField.root)
  ),
  el("section",{className:"sh-group"},
   el("h3",{className:"sh-group-title",textContent:"Contact and social"}),
   addressField.root,
   el("div",{className:"sh-grid-2"},fbField.root,igField.root)
  ),
  guardianGroup
 );
 sheet.body.append(form);

 const cancelBtn=el("button",{type:"button",className:"btn o sm my-tap",textContent:"Cancel",onclick:()=>sheet.close()});
 cancelBtn.dataset.authControl="1";
 const saveBtn=el("button",{type:"button",className:"btn sm my-tap",textContent:"Save details"});
 saveBtn.dataset.authControl="1";
 sheet.footer.append(cancelBtn,saveBtn);

 const setFormDisabled=dis=>{
  form.querySelectorAll("input,select,button").forEach(n=>{n.disabled=dis});
  cancelBtn.disabled=dis;
  saveBtn.disabled=dis;
 };

 const submitProfile=async()=>{
  sheet.setBanner("");
  const checks=[
   [fullNameField,fullNameField.validateNow()],
   [phoneField,phoneField.validateNow()],
   [schoolField,schoolField.validateNow()],
   [classField,classField.validateNow()],
   [addressField,addressField.validateNow()],
   [fbField,fbField.validateNow()],
   [igField,igField.validateNow()],
   [guardianPhoneField,guardianGroup.hidden?true:guardianPhoneField.validateNow()]
  ];
  const bad=checks.find(([,ok])=>!ok);
  if(bad){bad[0].focus();return}

  setFormDisabled(true);
  sheet.setBusy(true);
  saveBtn.replaceChildren(el("span",{className:"au-spinner","aria-hidden":"true"}),el("span",{textContent:"Saving…"}));
  try{
   const fb=normalizeSocialUrl(fbField.getValue(),"Facebook");
   const ig=normalizeSocialUrl(igField.getValue(),"Instagram");
   const avatarUrl=pickedAvatar?await uploadAvatarStrict(user.id,pickedAvatar):(existing?.avatar_url||"");
   const saved=await safeUpsertProfile({
    id:user.id,
    full_name:fullNameField.getValue().trim(),
    address:addressField.getValue().trim(),
    phone:phoneField.getValue().trim(),
    school:schoolField.getValue().trim(),
    class:+classField.getValue(),
    avatar_url:avatarUrl,
    facebook_url:fb,
    instagram_url:ig,
    guardian_phone:guardianGroup.hidden?null:(guardianPhoneField.getValue().trim()||null),
    consent:guardianGroup.hidden?false:!!consentInput.checked,
    referred_by_ca:existing?.referred_by_ca||user.user_metadata?.ca_code||null
   },true);
   currentProfile=saved;
   syncHeader(currentProfile);
   sheet.setBusy(false);
   sheet.close(true);
   window.GlassUI?.toast?.("Profile saved.");
   if(then)then(saved);
  }catch(x){
   console.error("[profile save]",x);
   sheet.setBanner(x.message||"Could not save profile.");
   sheet.setBusy(false);
   setFormDisabled(false);
   saveBtn.textContent="Save details";
  }
 };

 saveBtn.onclick=submitProfile;
 form.onsubmit=e=>{e.preventDefault();submitProfile()};
 return sheet;
}

/* ===== Event Registration Sheet Wizard ===== */
async function register(slug,triggerEl=null){
 const {Sheet,StatusChip,Icon}=window.AuthUI;
 const evMeta=eventMetaFor(slug);
 const activeTrigger=triggerEl||document.activeElement;

 if(!user){
  pendingEventSlug=slug;
  const s=Sheet({
   title:`Log in to register for ${evMeta.name}`,
   subtitle:"Sign in or create your participant account to enter this event.",
   triggerEl:activeTrigger
  });
  s.body.append(
   el("div",{className:"my-empty"},
    el("div",{className:"my-state-icon"},Icon("user",20)),
    el("h3",{className:"my-state-title",textContent:"Account required"}),
    el("p",{className:"my-state-msg",textContent:"Once you sign in, we'll bring you straight back to complete your registration."})
   )
  );
  const loginLink=el("a",{className:"btn sm my-tap",href:"#login",textContent:"Log in",onclick:()=>s.close(true)});
  const regLink=el("a",{className:"btn o sm my-tap",href:"#register",textContent:"Create account",onclick:()=>s.close(true)});
  s.footer.append(regLink,loginLink);
  return;
 }

 let p,e,existingReg=null;
 try{
  const [pRes,eRes,regsRes]=await Promise.all([
   runQuery(()=>sb.from("profiles").select("id,full_name,phone,school,class,avatar_url,guardian_phone,consent").eq("id",user.id).maybeSingle(),{label:"Profile"}),
   runQuery(()=>sb.from("events").select("*").eq("slug",slug).single(),{label:"Event details"}),
   fetchMyRegistrationsAndPasses().catch(()=>({data:[]}))
  ]);
  p=pRes;e=eRes;
  existingReg=(regsRes?.data||[]).find(r=>r.event_slug===slug&&r.status!=="rejected")||null;
 }catch(err){
  window.GlassUI?.toast?.(err.message||"Could not open registration right now.");
  return;
 }

 if(!p)return profile(()=>register(slug,activeTrigger),null,activeTrigger);

 if(existingReg){
  const s=Sheet({title:`Register for ${e.name}`,triggerEl:activeTrigger});
  const statusKey=existingReg.gate_pass_used_at?"confirmed":existingReg.status;
  s.body.append(
   el("div",{className:"my-empty"},
    el("div",{className:"my-state-icon is-ok"},Icon("check",20)),
    el("h3",{className:"my-state-title",textContent:"You're already registered"}),
    StatusChip(statusKey),
    el("p",{className:"my-state-msg",textContent:existingReg.team_name?`Registered with team "${existingReg.team_name}".`:"Your entry is recorded under your participant account."})
   )
  );
  const closeBtn=el("button",{type:"button",className:"btn o sm my-tap",textContent:"Close",onclick:()=>s.close()});
  closeBtn.dataset.authControl="1";
  const myLink=el("a",{className:"btn sm my-tap",href:"#my",textContent:"View in My registrations",onclick:()=>s.close(true)});
  s.footer.append(closeBtn,myLink);
  return;
 }

 const sheet=Sheet({
  title:`Register for ${e.name}`,
  wide:true,
  triggerEl:activeTrigger
 });

 const baseFee=Number(e.fee||0);
 const state={
  team:"",
  members:Array.from({length:Math.max(0,(e.team_max||1)-1)},()=>""),
  optionalVisible:Math.max(0,(e.team_min||1)-1),
  guardian_phone:p.guardian_phone||"",
  consent:!!p.consent,
  payMethod:"bkash",
  payer_phone:"",
  txn:"",
  promoInput:"",
  appliedPromo:null, // { code, discount_bdt, final_bdt }
  promoNote:"",
  agree:false
 };

 const needsTeam=e.team_max>1;
 const computeNeedsGuardian=()=>p.class<13&&(!p.consent||!p.guardian_phone);
 const needsPay=baseFee>0;

 const buildSteps=()=>{
  const list=[{id:"overview",label:"Event & you"}];
  if(needsTeam)list.push({id:"team",label:"Team"});
  if(computeNeedsGuardian())list.push({id:"guardian",label:"Guardian"});
  if(needsPay)list.push({id:"payment",label:"Payment"});
  list.push({id:"review",label:"Review"});
  return list;
 };

 let steps=buildSteps();
 let stepIdx=0;
 let submittedPass=null;

 const discountBdt=()=>state.appliedPromo?Number(state.appliedPromo.discount_bdt||0):0;
 const totalBdt=()=>Math.max(0,baseFee-discountBdt());

 function updateSummaryChrome(){
  if(submittedPass!==null){
   sheet.setSidebar(null);
   sheet.setMobileBar(null);
   return;
  }
  const tot=totalBdt();
  const disc=discountBdt();
  const summaryCard=el("div",{className:"sh-summary-card"},
   el("h3",{textContent:"Summary"}),
   el("div",{className:"sh-sum-row"},el("span",{textContent:"Event"}),el("strong",{textContent:e.name})),
   el("div",{className:"sh-sum-row"},el("span",{textContent:"Fee"}),el("span",{textContent:baseFee>0?`৳${baseFee}`:"Free"})),
   disc>0?el("div",{className:"sh-sum-row is-discount"},el("span",{textContent:`Promo (${state.appliedPromo.code})`}),el("span",{textContent:`-৳${disc}`})):null,
   el("div",{className:"sh-sum-total"},el("span",{textContent:"Total"}),el("strong",{textContent:tot>0?`৳${tot}`:(baseFee>0?"৳0 (Free)":"Free")}))
  );
  sheet.setSidebar(summaryCard);

  const mobBar=el("div",{className:"sh-mob-summary"},
   el("span",{className:"muted",textContent:disc>0?`Discount -৳${disc}`:"Total due"}),
   el("strong",{textContent:tot>0?`Total ৳${tot}`:"Total Free"})
  );
  sheet.setMobileBar(mobBar);
 }

 function renderProgress(){
  if(submittedPass!==null){sheet.headerSlot.replaceChildren();return}
  const bar=el("div",{className:"sh-steps","aria-label":"Registration progress"});
  steps.forEach((st,i)=>{
   const item=el("div",{className:"sh-step"+(i===stepIdx?" is-active":i<stepIdx?" is-done":"")},
    el("span",{className:"sh-step-num",textContent:i<stepIdx?"✓":String(i+1)}),
    el("span",{className:"sh-step-lbl",textContent:st.label})
   );
   bar.append(item);
  });
  sheet.headerSlot.replaceChildren(bar);
 }

 let stepValidator=()=>true;

 function renderStep(){
  steps=buildSteps();
  if(stepIdx>=steps.length)stepIdx=steps.length-1;
  sheet.setBanner("");
  renderProgress();
  updateSummaryChrome();
  const cur=steps[stepIdx];
  stepValidator=()=>true;

  const backBtn=el("button",{type:"button",className:"btn o sm my-tap",textContent:"Back",hidden:stepIdx===0,onclick:()=>{
   if(stepIdx>0){stepIdx--;renderStep()}
  }});
  backBtn.dataset.authControl="1";
  const isLast=stepIdx===steps.length-1;
  const nextBtn=el("button",{type:"button",className:"btn sm my-tap",textContent:isLast?"Submit registration":"Continue"});
  nextBtn.dataset.authControl="1";
  sheet.footer.replaceChildren(backBtn,nextBtn);

  if(cur.id==="overview"){
   const thumb=evMeta.cover
    ?el("img",{className:"sh-ev-cover",src:evMeta.cover,alt:e.name})
    :null;
   const ruleText=e.team_min===e.team_max?(e.team_max===1?"Solo entry":`Team of ${e.team_max}`):`Team of ${e.team_min} to ${e.team_max}`;
   const snapAvatar=safeImgUrl(p.avatar_url);
   const editProfBtn=el("button",{type:"button",className:"sh-link-btn",textContent:"Edit profile",onclick:e=>{
    profile(updated=>{
     if(updated)p=updated;
     state.guardian_phone=p.guardian_phone||state.guardian_phone;
     state.consent=!!p.consent||state.consent;
     renderStep();
    },p,e.currentTarget);
   }});
   editProfBtn.dataset.authControl="1";

   sheet.body.replaceChildren(
    el("div",{className:"sh-ev-card"},
     thumb,
     el("div",{className:"sh-ev-info"},
      evMeta.category?el("span",{className:"sh-kicker",textContent:evMeta.category}):null,
      el("h3",{textContent:e.name}),
      el("p",{className:"muted",textContent:[evMeta.schedule,ruleText,baseFee>0?`Fee ৳${baseFee}`:"Free"].filter(Boolean).join(" · ")})
     )
    ),
    el("div",{className:"sh-participant-card"},
     el("div",{className:"sh-part-head"},
      el("span",{className:"sh-part-label",textContent:"Participant"}),
      editProfBtn
     ),
     el("div",{className:"sh-part-row"},
      el("div",{className:"my-avatar-44"},snapAvatar?el("img",{src:snapAvatar,alt:p.full_name}):el("span",{textContent:initialsOf(p.full_name)})),
      el("div",{className:"sh-part-meta"},
       el("strong",{textContent:p.full_name}),
       el("span",{className:"muted",textContent:`${classLabel(p.class)} · ${p.school}`}),
       el("span",{className:"muted",textContent:p.phone})
      )
     )
    )
   );
  }
  else if(cur.id==="team"){
   const reqExtras=Math.max(0,(e.team_min||1)-1);
   const maxExtras=Math.max(0,(e.team_max||1)-1);
   const teamNameWrap=el("div",{className:"au-field"});
   const teamInput=el("input",{id:"reg-team-name",type:"text",className:"au-control",placeholder:"Enter your team name",maxLength:80,value:state.team});
   const teamErr=el("p",{className:"au-error",hidden:true});
   teamInput.addEventListener("input",()=>{state.team=teamInput.value;if(!teamErr.hidden)validateTeam()});
   teamInput.addEventListener("blur",()=>validateTeam(true));
   teamNameWrap.append(el("label",{className:"au-label",htmlFor:"reg-team-name",textContent:"Team name"},el("span",{className:"au-req",textContent:" *"})),teamInput,teamErr);

   const rowsHost=el("div",{className:"sh-team-list"});
   const lockedRow=el("div",{className:"au-field"},
    el("label",{className:"au-label",htmlFor:"reg-tm-self",textContent:"Teammate 1 (you)"}),
    el("input",{id:"reg-tm-self",type:"email",className:"au-control",value:user.email||"",readOnly:true,disabled:true})
   );
   rowsHost.append(lockedRow);

   const memberInputs=[];
   const renderTeamRows=()=>{
    rowsHost.replaceChildren(lockedRow);
    memberInputs.length=0;
    const count=Math.max(reqExtras,Math.min(maxExtras,state.optionalVisible));
    for(let idx=0;idx<count;idx++){
     const isReq=idx<reqExtras;
     const num=idx+2;
     const id=`reg-tm-${num}`;
     const inp=el("input",{id,type:"email",className:"au-control",placeholder:`teammate${num}@example.com`,value:state.members[idx]||""});
     const err=el("p",{className:"au-error",hidden:true});
     inp.addEventListener("input",()=>{
      state.members[idx]=inp.value;
      if(!err.hidden)validateMember(idx,inp,err,isReq);
     });
     inp.addEventListener("blur",()=>{if(inp.value.trim()||isReq)validateMember(idx,inp,err,isReq)});
     const rmBtn=!isReq?el("button",{type:"button",className:"sh-remove-btn",textContent:"Remove",onclick:()=>{
      state.members.splice(idx,1);
      state.members.push("");
      state.optionalVisible=Math.max(reqExtras,count-1);
      renderTeamRows();
     }}):null;
     if(rmBtn)rmBtn.dataset.authControl="1";
     const labelRow=el("div",{className:"sh-label-row"},
      el("label",{className:"au-label",htmlFor:id,textContent:`Teammate ${num} ${isReq?"(Required)":"(Optional)"}`},isReq?el("span",{className:"au-req",textContent:" *"}):null),
      rmBtn
     );
     rowsHost.append(el("div",{className:"au-field"},labelRow,inp,err));
     memberInputs.push({idx,inp,err,isReq});
    }
    addBtn.hidden=count>=maxExtras;
   };

   const addBtn=el("button",{type:"button",className:"btn o sm my-tap",onclick:()=>{
    state.optionalVisible=Math.min(maxExtras,Math.max(reqExtras,state.optionalVisible)+1);
    renderTeamRows();
    memberInputs[memberInputs.length-1]?.inp.focus();
   }},Icon("plus",16),el("span",{textContent:"Add teammate"}));
   addBtn.dataset.authControl="1";

   function validateTeam(onBlurOnly=false){
    const s=state.team.trim();
    const msg=!s&&(!onBlurOnly||teamInput.value!=="")?"Enter a team name":(!s&&onBlurOnly?"Enter a team name":"");
    teamErr.textContent=msg;teamErr.hidden=!msg;
    teamInput.classList.toggle("is-invalid",!!msg);
    return !msg;
   }
   function validateMember(idx,inp,err,isReq){
    const raw=inp.value.trim().toLowerCase();
    let msg="";
    if(isReq&&!raw)msg="Teammate email is required";
    else if(raw&&!isValidEmail(raw))msg="Enter a valid email address";
    else if(raw&&raw===(user.email||"").toLowerCase())msg="You are already included as Teammate 1";
    else if(raw&&state.members.some((m,j)=>j!==idx&&m.trim().toLowerCase()===raw))msg="Duplicate teammate email";
    err.textContent=msg;err.hidden=!msg;
    inp.classList.toggle("is-invalid",!!msg);
    return !msg;
   }

   renderTeamRows();
   sheet.body.replaceChildren(
    el("p",{className:"muted sh-step-note",textContent:e.team_min===e.team_max?`This event requires ${e.team_max} players including you.`:`Add between ${e.team_min} and ${e.team_max} total players including you.`}),
    teamNameWrap,
    rowsHost,
    addBtn
   );

   stepValidator=()=>{
    let firstBad=null;
    if(!validateTeam(false))firstBad=teamInput;
    for(const m of memberInputs){
     if(!validateMember(m.idx,m.inp,m.err,m.isReq)&&!firstBad)firstBad=m.inp;
    }
    if(firstBad){firstBad.focus();return false}
    return true;
   };
  }
  else if(cur.id==="guardian"){
   const gPhone=el("input",{id:"reg-g-phone",type:"tel",className:"au-control",placeholder:"01712345678",value:state.guardian_phone});
   const gErr=el("p",{className:"au-error",hidden:true});
   const cBox=el("input",{id:"reg-g-consent",type:"checkbox",checked:state.consent});
   cBox.dataset.noSwitch="1";
   const cErr=el("p",{className:"au-error",hidden:true});

   const valGPhone=()=>{
    const msg=state.guardian_phone.trim()?validateBdPhone(state.guardian_phone):"Enter a guardian phone number";
    gErr.textContent=msg;gErr.hidden=!msg;gPhone.classList.toggle("is-invalid",!!msg);
    return !msg;
   };
   const valConsent=()=>{
    const msg=state.consent?"":"Guardian consent is required";
    cErr.textContent=msg;cErr.hidden=!msg;
    return !msg;
   };

   gPhone.addEventListener("input",()=>{state.guardian_phone=gPhone.value;if(!gErr.hidden)valGPhone()});
   gPhone.addEventListener("blur",()=>valGPhone());
   cBox.addEventListener("change",()=>{state.consent=cBox.checked;if(!cErr.hidden)valConsent()});

   sheet.body.replaceChildren(
    el("div",{className:"my-callout is-amber"},
     el("p",{textContent:"Students in Classes 5 to 12 need a guardian's consent to enter."})
    ),
    el("div",{className:"au-field"},
     el("label",{className:"au-label",htmlFor:"reg-g-phone",textContent:"Guardian phone number"},el("span",{className:"au-req",textContent:" *"})),
     gPhone,gErr
    ),
    el("div",{className:"au-field"},
     el("label",{className:"sh-check-row is-large",htmlFor:"reg-g-consent"},
      cBox,
      el("span",{textContent:"My guardian knows about and consents to my participation in this event."})
     ),
     cErr
    )
   );

   stepValidator=()=>{
    const okP=valGPhone(),okC=valConsent();
    if(!okP){gPhone.focus();return false}
    if(!okC){cBox.focus();return false}
    return true;
   };
  }
  else if(cur.id==="payment"){
   const pay=window.SITE_CONFIG||{};
   const methods=[
    {id:"bkash",name:"bKash",num:pay.bkash_number||"Not set"},
    {id:"nagad",name:"Nagad",num:pay.nagad_number||"Not set"},
    {id:"rocket",name:"Rocket",num:pay.rocket_number||"Not set"}
   ];
   const tabs=el("div",{className:"sh-pay-tabs",role:"tablist"});
   const numberDisplay=el("div",{className:"sh-pay-number-box"});
   const renderMethod=()=>{
    tabs.replaceChildren(...methods.map(m=>{
     const b=el("button",{type:"button",role:"tab",className:"sh-pay-tab"+(state.payMethod===m.id?" is-active":""),"aria-selected":String(state.payMethod===m.id),textContent:m.name,onclick:()=>{state.payMethod=m.id;renderMethod()}});
     b.dataset.authControl="1";
     return b;
    }));
    const active=methods.find(m=>m.id===state.payMethod)||methods[0];
    numberDisplay.replaceChildren(
     el("div",{className:"sh-pay-num-row"},
      el("div",{},
       el("small",{className:"muted",textContent:`Send ৳${totalBdt()} via ${active.name} to:`}),
       el("strong",{className:"sh-pay-num",textContent:active.num})
      ),
      active.num!=="Not set"?makeCopyBtn(active.num,"Copy"):null
     ),
     pay.payment_instructions?el("p",{className:"muted sh-pay-inst",textContent:pay.payment_instructions}):null
    );
   };

   const promoInp=el("input",{id:"reg-promo",type:"text",className:"au-control",placeholder:"Enter promo code",value:state.promoInput});
   const promoBtn=el("button",{type:"button",className:"btn o sm my-tap",textContent:state.appliedPromo?"Applied":"Apply"});
   promoBtn.dataset.authControl="1";
   const promoMsg=el("p",{className:"sh-promo-msg",hidden:!state.promoNote,textContent:state.promoNote});
   const payFieldsWrap=el("div",{className:"sh-pay-fields"});
   const noPayBox=el("div",{className:"my-callout is-green",hidden:totalBdt()>0},
    el("strong",{textContent:"No payment needed"}),
    el("p",{className:"muted",textContent:"Your promo code covers the full fee. You can skip the transaction fields."})
   );

   const senderInp=el("input",{id:"reg-payer-phone",type:"tel",className:"au-control",placeholder:"01712345678",value:state.payer_phone});
   const senderErr=el("p",{className:"au-error",hidden:true});
   const txnInp=el("input",{id:"reg-txn-id",type:"text",className:"au-control",placeholder:"e.g. 9A7B6C5D4E",value:state.txn});
   const txnErr=el("p",{className:"au-error",hidden:true});

   const syncPayFields=()=>{
    const freeNow=totalBdt()<=0;
    payFieldsWrap.hidden=freeNow;
    tabs.hidden=freeNow;
    numberDisplay.hidden=freeNow;
    noPayBox.hidden=!freeNow;
    updateSummaryChrome();
    renderMethod();
   };

   promoInp.addEventListener("input",()=>{
    state.promoInput=promoInp.value.toUpperCase();
    promoInp.value=state.promoInput;
    if(state.appliedPromo&&state.appliedPromo.code!==state.promoInput.trim()){
     state.appliedPromo=null;state.promoNote="";promoMsg.hidden=true;promoBtn.textContent="Apply";
     syncPayFields();
    }
   });
   promoBtn.onclick=async()=>{
    const code=state.promoInput.trim().toUpperCase();
    if(!code){
     state.appliedPromo=null;state.promoNote="";promoMsg.hidden=true;syncPayFields();return;
    }
    promoBtn.disabled=true;promoBtn.textContent="Checking…";
    promoMsg.hidden=true;
    try{
     const {data,error}=await withTimeout(sb.rpc("preview_promo_code",{p_event:slug,p_code:code}),MY_TIMEOUT_MS,"Promo code");
     if(error)throw error;
     if(!data?.valid)throw new Error(data?.message||"Promo code is invalid or expired.");
     state.appliedPromo={code:data.code||code,discount_bdt:Number(data.discount_bdt||0),final_bdt:Number(data.final_bdt??baseFee)};
     state.promoNote=`Applied ${state.appliedPromo.code}: -৳${state.appliedPromo.discount_bdt}`;
     promoMsg.className="sh-promo-msg is-ok";
     promoMsg.textContent=state.promoNote;promoMsg.hidden=false;
     promoBtn.textContent="Applied";
     syncPayFields();
    }catch(x){
     if(isMissingRpcOrTable(x)){
      state.appliedPromo=null;
      state.promoNote="Code saved — discount will be verified when you submit.";
      promoMsg.className="sh-promo-msg";
      promoMsg.textContent=state.promoNote;promoMsg.hidden=false;
      promoBtn.textContent="Apply";
      syncPayFields();
     }else{
      state.appliedPromo=null;
      state.promoNote=x.message||"Promo code could not be applied.";
      promoMsg.className="sh-promo-msg is-err";
      promoMsg.textContent=state.promoNote;promoMsg.hidden=false;
      promoBtn.textContent="Apply";
      syncPayFields();
     }
    }finally{promoBtn.disabled=false}
   };

   const valSender=()=>{
    if(totalBdt()<=0)return true;
    const msg=state.payer_phone.trim()?validateBdPhone(state.payer_phone):"Enter the sender mobile number";
    senderErr.textContent=msg;senderErr.hidden=!msg;senderInp.classList.toggle("is-invalid",!!msg);
    return !msg;
   };
   const valTxn=()=>{
    if(totalBdt()<=0)return true;
    const msg=state.txn.trim().length>=3?"":"Enter the payment Transaction ID";
    txnErr.textContent=msg;txnErr.hidden=!msg;txnInp.classList.toggle("is-invalid",!!msg);
    return !msg;
   };
   senderInp.addEventListener("input",()=>{state.payer_phone=senderInp.value;if(!senderErr.hidden)valSender()});
   senderInp.addEventListener("blur",()=>valSender());
   txnInp.addEventListener("input",()=>{state.txn=txnInp.value;if(!txnErr.hidden)valTxn()});
   txnInp.addEventListener("blur",()=>valTxn());

   payFieldsWrap.append(
    el("div",{className:"au-field"},
     el("label",{className:"au-label",htmlFor:"reg-payer-phone",textContent:"Sender phone"},el("span",{className:"au-req",textContent:" *"})),
     senderInp,senderErr
    ),
    el("div",{className:"au-field"},
     el("label",{className:"au-label",htmlFor:"reg-txn-id",textContent:"Transaction ID"},el("span",{className:"au-req",textContent:" *"})),
     txnInp,txnErr
    )
   );

   syncPayFields();
   sheet.body.replaceChildren(
    el("div",{className:"sh-fee-banner"},
     el("span",{textContent:"Registration fee"}),
     el("strong",{textContent:`৳${baseFee}`})
    ),
    tabs,
    numberDisplay,
    el("div",{className:"au-field"},
     el("label",{className:"au-label",htmlFor:"reg-promo",textContent:"Promo code (optional)"}),
     el("div",{className:"sh-promo-row"},promoInp,promoBtn),
     promoMsg
    ),
    noPayBox,
    payFieldsWrap
   );

   stepValidator=()=>{
    if(totalBdt()<=0)return true;
    const okS=valSender(),okT=valTxn();
    if(!okS){senderInp.focus();return false}
    if(!okT){txnInp.focus();return false}
    return true;
   };
  }
  else if(cur.id==="review"){
   const jumpBtn=targetId=>{
    const idx=steps.findIndex(s=>s.id===targetId);
    const b=el("button",{type:"button",className:"sh-link-btn",textContent:"Edit",onclick:()=>{if(idx>=0){stepIdx=idx;renderStep()}}});
    b.dataset.authControl="1";
    return b;
   };
   const block=(title,targetId,lines)=>el("div",{className:"sh-rev-block"},
    el("div",{className:"sh-rev-head"},el("h4",{textContent:title}),targetId?jumpBtn(targetId):null),
    ...lines.filter(Boolean).map(t=>el("p",{className:"sh-rev-line",textContent:t}))
   );

   const blocks=[
    block("Event & participant","overview",[
     `${e.name} · ${baseFee>0?`৳${baseFee}`:"Free"}`,
     `${p.full_name} · ${classLabel(p.class)} · ${p.school}`
    ])
   ];
   if(needsTeam){
    const activeMembers=state.members.map(m=>m.trim()).filter(Boolean);
    blocks.push(block("Team","team",[
     `Team: ${state.team.trim()}`,
     `Members: ${[user.email,...activeMembers].join(", ")}`
    ]));
   }
   if(computeNeedsGuardian()){
    blocks.push(block("Guardian consent","guardian",[
     `Guardian phone: ${state.guardian_phone}`,
     `Consent: ${state.consent?"Confirmed":"Not confirmed"}`
    ]));
   }
   if(needsPay){
    const tot=totalBdt();
    blocks.push(block("Payment","payment",[
     state.appliedPromo?`Promo: ${state.appliedPromo.code} (-৳${discountBdt()})`:(state.promoInput.trim()?`Promo code: ${state.promoInput.trim()}`:null),
     `Total: ৳${tot}`,
     tot>0?`Sender: ${state.payer_phone} · TrxID: ${state.txn}`:"No payment needed"
    ]));
   }

   const agreeInput=el("input",{id:"reg-agree",type:"checkbox",checked:state.agree});
   agreeInput.dataset.noSwitch="1";
   const agreeErr=el("p",{className:"au-error",hidden:true});
   agreeInput.addEventListener("change",()=>{state.agree=agreeInput.checked;if(state.agree)agreeErr.hidden=true});
   const policyLink=el("a",{href:"#privacy",target:"_blank",rel:"noopener noreferrer",textContent:"privacy policy"});

   sheet.body.replaceChildren(
    el("div",{className:"sh-rev-list"},...blocks),
    el("div",{className:"au-field"},
     el("label",{className:"sh-check-row is-large",htmlFor:"reg-agree"},
      agreeInput,
      el("span",{},document.createTextNode("I accept the "),policyLink,document.createTextNode(" and fest protocols"))
     ),
     agreeErr
    )
   );

   stepValidator=()=>{
    if(!state.agree){
     agreeErr.textContent="Please accept the privacy policy and fest protocols";
     agreeErr.hidden=false;
     agreeInput.focus();
     return false;
    }
    return true;
   };
  }

  nextBtn.onclick=async()=>{
   if(!stepValidator())return;
   if(!isLast){stepIdx++;renderStep();return}

   /* Submit registration */
   sheet.setBanner("");
   sheet.setBusy(true);
   backBtn.disabled=true;nextBtn.disabled=true;
   sheet.body.querySelectorAll("input,select,button").forEach(n=>{n.disabled=true});
   nextBtn.replaceChildren(el("span",{className:"au-spinner","aria-hidden":"true"}),el("span",{textContent:"Submitting…"}));

   try{
    if(computeNeedsGuardian()){
     await withTimeout(sb.from("profiles").update({guardian_phone:state.guardian_phone.trim(),consent:!!state.consent}).eq("id",user.id),MY_TIMEOUT_MS,"Save guardian consent").then(must);
     p.guardian_phone=state.guardian_phone.trim();
     p.consent=!!state.consent;
    }
    const membersPayload=needsTeam?state.members.map(m=>m.trim()).filter(Boolean):[];
    await withTimeout(
     sb.rpc("register",{
      p_event:slug,
      p_team:needsTeam?state.team.trim():null,
      p_members:membersPayload,
      p_txn:totalBdt()>0?(state.txn.trim()||null):null,
      p_payer_phone:totalBdt()>0?(state.payer_phone.trim()||null):null,
      p_promo:(state.appliedPromo?.code||state.promoInput.trim()||null)
     }),
     MY_TIMEOUT_MS,
     "Submit registration"
    ).then(must);

    const {data:passes}=await fetchMyRegistrationsAndPasses().catch(()=>({data:[]}));
    const createdPass=(passes||[]).find(x=>x.event_slug===slug&&x.status!=="rejected")||{event_slug:slug,event_name:e.name,status:totalBdt()===0&&e.fee===0?"pending":"pending"};
    submittedPass=createdPass;
    sheet.setBusy(false);
    renderSuccess(createdPass);
    if(document.getElementById("my-page-root"))showMine();
   }catch(x){
    console.error("[register submit]",x);
    sheet.setBanner(x.message||"Could not submit registration.");
    sheet.setBusy(false);
    backBtn.disabled=false;nextBtn.disabled=false;
    sheet.body.querySelectorAll("input,select,button").forEach(n=>{n.disabled=false});
    nextBtn.textContent="Submit registration";
   }
  };
 }

 function renderSuccess(pass){
  sheet.setBanner("");
  renderProgress();
  updateSummaryChrome();
  const statusKey=pass.status||"pending";
  const nextNote=statusKey==="approved"
   ?"Your registration is approved and your Entry Gate Pass is ready."
   :"Your entry is submitted for review. Once approved, your Entry Gate Pass will be active.";

  const successBox=el("div",{className:"sh-success"},
   el("div",{className:"sh-success-circle"},Icon("check",28)),
   el("h3",{textContent:"You're registered!"}),
   StatusChip(statusKey),
   el("p",{className:"muted",textContent:nextNote})
  );

  if(pass.gate_pass_code){
   const qrBtn=el("button",{type:"button",className:"btn o sm my-tap",textContent:"Open Gate Pass QR",onclick:()=>openGatePassModal(pass,true)});
   qrBtn.dataset.authControl="1";
   successBox.append(el("div",{className:"sh-pass-pill-box"},el("span",{className:"my-mono-chip",textContent:pass.gate_pass_code}),qrBtn));
  }

  sheet.body.replaceChildren(successBox);
  const browseBtn=el("a",{className:"btn o sm my-tap",href:"#events",textContent:"Browse more events",onclick:()=>sheet.close(true)});
  const mineBtn=el("a",{className:"btn sm my-tap",href:"#my",textContent:"View my registrations",onclick:()=>sheet.close(true)});
  sheet.footer.replaceChildren(browseBtn,mineBtn);
 }

 renderStep();
}

let shown=null;
async function applyAuthState(event){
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
   route();
   if(location.hash==="#my")showMine();
  }
}
sb.auth.onAuthStateChange((event,s)=>{
 user=s?.user||null;
 markAuthReady();
 if(registering)return; /* the registration form saves the profile first, then calls applyAuthState itself */
 setTimeout(()=>applyAuthState(event),0);
});
sb.auth.getSession().then(({data})=>{
 if(!authReady){
  user=data?.session?.user||null;
  markAuthReady();
  setTimeout(()=>applyAuthState("INITIAL_SESSION"),0);
 }
}).catch(()=>markAuthReady());

if(btn)btn.onclick=()=>{if(user)sb.auth.signOut();else location.hash="#login"};
document.addEventListener("click",e=>{const b=e.target.closest("[data-reg]");if(b)register(b.dataset.reg,b).catch(x=>window.GlassUI?.toast?.(x.message))});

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
