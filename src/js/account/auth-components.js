(()=>{
 const el=(tag,props={},...kids)=>{
  const n=Object.assign(document.createElement(tag),props);
  n.append(...kids.filter(x=>x!==null&&x!==undefined&&x!==false));
  return n;
 };

 function makeLabel(id,text,required){
  const label=el("label",{className:"au-label",htmlFor:id},document.createTextNode(text));
  if(required){
   const star=el("span",{className:"au-req",textContent:" *"});
   star.setAttribute("aria-hidden","true");
   label.append(star);
  }
  return label;
 }

 /**
  * Reusable pill text/email/tel/select field with blur-triggered inline validation.
  */
 function Input({
  id,
  name,
  label,
  type="text",
  autocomplete="",
  placeholder="",
  required=false,
  options=null,
  value="",
  validate=null,
  onChange=null
 }={}){
  const isSelect=Array.isArray(options);
  const control=isSelect
   ?el("select",{id,name,className:"au-control",autocomplete})
   :el("input",{id,name,type,className:"au-control",autocomplete,placeholder,value});
  if(required)control.setAttribute("aria-required","true");
  if(isSelect){
   options.forEach(([v,text])=>control.append(new Option(text,v,false,String(v)===String(value))));
  }

  const errId=`${id}-error`;
  const errEl=el("p",{id:errId,className:"au-error",hidden:true});
  errEl.setAttribute("aria-live","polite");

  const labelEl=makeLabel(id,label,required);

  let touched=false,dirty=false;
  const setError=msg=>{
   const clean=msg?String(msg):"";
   errEl.textContent=clean;
   errEl.hidden=!clean;
   control.classList.toggle("is-invalid",!!clean);
   control.setAttribute("aria-invalid",clean?"true":"false");
   if(clean)control.setAttribute("aria-describedby",errId);
   else control.removeAttribute("aria-describedby");
  };

  const getValue=()=>control.value;
  const setValue=v=>{control.value=v};
  const validateNow=()=>{
   touched=true;
   const msg=validate?validate(getValue()):"";
   setError(msg);
   return !msg;
  };

  control.addEventListener("blur",()=>{
   if(!dirty&&!getValue().trim())return;
   touched=true;
   if(validate)setError(validate(getValue()));
  });
  control.addEventListener(isSelect?"change":"input",()=>{
   dirty=true;
   if(touched&&validate)setError(validate(getValue()));
   onChange?.(getValue());
  });

  const root=el("div",{className:"au-field"},labelEl,control,errEl);
  return {
   root,
   input:control,
   getValue,
   setValue,
   setError,
   clearError:()=>setError(""),
   validateNow,
   focus:()=>control.focus()
  };
 }

 /**
  * Reusable pill password input with Show/Hide toggle.
  */
 function PasswordField({
  id,
  name,
  label,
  autocomplete="current-password",
  placeholder="",
  required=false,
  validate=null,
  onChange=null
 }={}){
  const input=el("input",{
   id,
   name,
   type:"password",
   className:"au-control au-pw-input",
   autocomplete,
   placeholder
  });
  if(required)input.setAttribute("aria-required","true");

  const toggle=el("button",{
   type:"button",
   className:"au-pw-toggle",
   textContent:"Show"
  });
  toggle.setAttribute("aria-pressed","false");
  toggle.setAttribute("aria-label","Show password");
  toggle.dataset.authControl="1";
  toggle.onclick=()=>{
   const show=input.type==="password";
   input.type=show?"text":"password";
   toggle.textContent=show?"Hide":"Show";
   toggle.setAttribute("aria-pressed",String(show));
   toggle.setAttribute("aria-label",show?"Hide password":"Show password");
  };

  const errId=`${id}-error`;
  const errEl=el("p",{id:errId,className:"au-error",hidden:true});
  errEl.setAttribute("aria-live","polite");

  const labelEl=makeLabel(id,label,required);
  const wrap=el("div",{className:"au-pw-wrap"},input,toggle);

  let touched=false,dirty=false;
  const setError=msg=>{
   const clean=msg?String(msg):"";
   errEl.textContent=clean;
   errEl.hidden=!clean;
   input.classList.toggle("is-invalid",!!clean);
   input.setAttribute("aria-invalid",clean?"true":"false");
   if(clean)input.setAttribute("aria-describedby",errId);
   else input.removeAttribute("aria-describedby");
  };

  const getValue=()=>input.value;
  const validateNow=()=>{
   touched=true;
   const msg=validate?validate(getValue()):"";
   setError(msg);
   return !msg;
  };

  input.addEventListener("blur",()=>{
   if(!dirty&&!getValue())return;
   touched=true;
   if(validate)setError(validate(getValue()));
  });
  input.addEventListener("input",()=>{
   dirty=true;
   if(touched&&validate)setError(validate(getValue()));
   onChange?.(getValue());
  });

  const root=el("div",{className:"au-field"},labelEl,wrap,errEl);
  return {
   root,
   input,
   getValue,
   setError,
   clearError:()=>setError(""),
   validateNow,
   focus:()=>input.focus()
  };
 }

 /**
  * Dashed rounded dropzone for profile picture with click, drag-and-drop, and preview.
  */
 function AvatarUpload({
  id="reg-picture",
  label="Upload Profile Picture",
  hint="JPG/PNG",
  processFile,
  validate=null,
  onChange=null
 }={}){
  let current=null;
  const fileInput=el("input",{
   id,
   name:"picture",
   type:"file",
   accept:"image/png,image/jpeg,image/webp",
   className:"au-sr-file"
  });

  const userIcon=()=>{
   const svg=document.createElementNS("http://www.w3.org/2000/svg","svg");
   svg.setAttribute("width","28");
   svg.setAttribute("height","28");
   svg.setAttribute("viewBox","0 0 24 24");
   svg.setAttribute("fill","none");
   svg.setAttribute("stroke","currentColor");
   svg.setAttribute("stroke-width","1.7");
   svg.setAttribute("aria-hidden","true");
   svg.innerHTML='<circle cx="12" cy="8" r="4"/><path d="M4 20c1.6-3.6 4.6-5.2 8-5.2s6.4 1.6 8 5.2"/>';
   return svg;
  };

  const iconWrap=el("div",{className:"au-drop-icon"},userIcon());
  const titleEl=el("span",{className:"au-drop-title",textContent:label});
  const hintEl=el("span",{className:"au-drop-hint",textContent:hint});
  const previewImg=el("img",{className:"au-drop-preview",alt:"Profile picture preview",hidden:true});
  const removeBtn=el("button",{
   type:"button",
   className:"au-drop-remove",
   textContent:"Remove",
   hidden:true,
   onclick:e=>{
    e.stopPropagation();
    current=null;
    fileInput.value="";
    previewImg.hidden=true;
    previewImg.removeAttribute("src");
    iconWrap.hidden=false;
    titleEl.textContent=label;
    hintEl.textContent=hint;
    removeBtn.hidden=true;
    zone.classList.remove("has-photo");
    onChange?.(null);
   }
  });
  removeBtn.dataset.authControl="1";

  const zone=el("div",{
   className:"au-dropzone",
   role:"button",
   tabIndex:0
  },iconWrap,previewImg,titleEl,hintEl,removeBtn,fileInput);
  zone.setAttribute("aria-label",label);

  const errId=`${id}-error`;
  const errEl=el("p",{id:errId,className:"au-error",hidden:true});
  errEl.setAttribute("aria-live","polite");

  const setError=msg=>{
   const clean=msg?String(msg):"";
   errEl.textContent=clean;
   errEl.hidden=!clean;
   zone.classList.toggle("is-invalid",!!clean);
   if(clean)zone.setAttribute("aria-describedby",errId);
   else zone.removeAttribute("aria-describedby");
  };

  async function handleFile(file){
   if(!file)return;
   setError("");
   try{
    current=await processFile(file);
    previewImg.src=current.dataUrl;
    previewImg.hidden=false;
    iconWrap.hidden=true;
    titleEl.textContent="Change picture";
    hintEl.textContent=file.name;
    removeBtn.hidden=false;
    zone.classList.add("has-photo");
    onChange?.(current);
   }catch(x){
    current=null;
    fileInput.value="";
    setError(x.message||"Could not load image");
   }
  }

  zone.addEventListener("click",e=>{
   if(e.target===removeBtn)return;
   fileInput.click();
  });
  zone.addEventListener("keydown",e=>{
   if(e.key==="Enter"||e.key===" "){e.preventDefault();fileInput.click()}
  });
  zone.addEventListener("dragover",e=>{e.preventDefault();zone.classList.add("is-dragover")});
  zone.addEventListener("dragleave",()=>zone.classList.remove("is-dragover"));
  zone.addEventListener("drop",e=>{
   e.preventDefault();
   zone.classList.remove("is-dragover");
   if(e.dataTransfer?.files?.[0])handleFile(e.dataTransfer.files[0]);
  });
  fileInput.addEventListener("change",()=>handleFile(fileInput.files?.[0]));

  const validateNow=()=>{
   const msg=validate?validate(current):(current?"":"Upload your profile picture");
   setError(msg);
   return !msg;
  };

  const root=el("div",{className:"au-drop-field"},zone,errEl);
  return {
   root,
   input:fileInput,
   getFile:()=>current,
   setError,
   clearError:()=>setError(""),
   validateNow,
   focus:()=>zone.focus()
  };
 }

 /**
  * Reusable pill CTA button with loading spinner.
  */
 function Button({
  text,
  type="button",
  variant="primary",
  fullWidth=false,
  onClick=null
 }={}){
  const btn=el("button",{
   type,
   className:`au-btn au-btn-${variant}${fullWidth?" au-btn-full":""}`
  });
  btn.dataset.authControl="1";
  btn.append(el("span",{textContent:text}));
  if(onClick)btn.addEventListener("click",onClick);

  const setLoading=(loading,loadingLabel)=>{
   btn.disabled=!!loading;
   btn.setAttribute("aria-busy",loading?"true":"false");
   if(loading){
    const spin=el("span",{className:"au-spinner"});
    spin.setAttribute("aria-hidden","true");
    btn.replaceChildren(spin,el("span",{textContent:loadingLabel||text}));
   }else{
    btn.replaceChildren(el("span",{textContent:text}));
   }
  };

  return {el:btn,setLoading};
 }

 /* ===== Shared #my & Sheet UI Components ===== */
 const SVG_PATHS={
  ticket:'<path d="M3 9a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v2a2 2 0 0 0 0 4v2a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-2a2 2 0 0 0 0-4V9z"/><path d="M13 7v10"/>',
  calendar:'<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>',
  award:'<circle cx="12" cy="8" r="6"/><path d="M15.477 12.89 17 22l-5-3-5 3 1.523-9.11"/>',
  bell:'<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>',
  user:'<circle cx="12" cy="8" r="4"/><path d="M4 20c1.6-3.6 4.6-5.2 8-5.2s6.4 1.6 8 5.2"/>',
  alert:'<path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/>',
  check:'<polyline points="20 6 9 17 4 12"/>',
  copy:'<rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
  close:'<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>',
  camera:'<path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/>',
  plus:'<line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>',
  trash:'<polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>'
 };

 function Icon(name,size=20){
  const svg=document.createElementNS("http://www.w3.org/2000/svg","svg");
  svg.setAttribute("width",String(size));
  svg.setAttribute("height",String(size));
  svg.setAttribute("viewBox","0 0 24 24");
  svg.setAttribute("fill","none");
  svg.setAttribute("stroke","currentColor");
  svg.setAttribute("stroke-width","1.85");
  svg.setAttribute("stroke-linecap","round");
  svg.setAttribute("stroke-linejoin","round");
  svg.setAttribute("aria-hidden","true");
  svg.innerHTML=SVG_PATHS[name]||SVG_PATHS.alert;
  return svg;
 }

 const STATUS_MAP={
  pending:{cls:"is-pending",label:"Pending review"},
  shortlisted:{cls:"is-pending",label:"Shortlisted"},
  approved:{cls:"is-approved",label:"Approved"},
  ready:{cls:"is-approved",label:"Ready"},
  rejected:{cls:"is-rejected",label:"Rejected"},
  revoked:{cls:"is-rejected",label:"Revoked"},
  confirmed:{cls:"is-confirmed",label:"Entry confirmed"},
  used:{cls:"is-confirmed",label:"Entry confirmed"},
  not_applied:{cls:"is-neutral",label:"Not applied"}
 };

 function StatusChip(status,labelOverride=""){
  const key=String(status||"pending").toLowerCase();
  const meta=STATUS_MAP[key]||{cls:"is-neutral",label:String(status||"Unknown")};
  return el("span",{className:`my-chip ${meta.cls}`},
   el("i",{className:"my-chip-dot","aria-hidden":"true"}),
   el("span",{textContent:labelOverride||meta.label})
  );
 }

 function Skeleton(variant="card"){
  if(variant==="profile"){
   const card=el("div",{className:"box my-profile-card my-skel-wrap","aria-hidden":"true"},
    el("div",{className:"my-skel-row"},
     el("span",{className:"my-skel my-skel-circle"}),
     el("div",{className:"my-skel-col"},
      el("span",{className:"my-skel my-skel-title"}),
      el("span",{className:"my-skel my-skel-line"}),
      el("span",{className:"my-skel my-skel-line short"})
     )
    ),
    el("div",{className:"my-skel-actions"},
     el("span",{className:"my-skel my-skel-btn"}),
     el("span",{className:"my-skel my-skel-btn"})
    )
   );
   return card;
  }
  if(variant==="summary"){
   return el("span",{className:"my-skel my-skel-num","aria-hidden":"true"});
  }
  const wrap=el("div",{className:"my-skel-card","aria-hidden":"true"},
   el("span",{className:"my-skel my-skel-title"}),
   el("span",{className:"my-skel my-skel-line"}),
   el("span",{className:"my-skel my-skel-line short"})
  );
  return wrap;
 }

 function EmptyState({icon="calendar",title,message,actionLabel="",href="",onAction=null}={}){
  let action=null;
  if(actionLabel){
   if(href){
    action=el("a",{className:"btn sm my-tap",href,textContent:actionLabel});
   }else if(onAction){
    action=el("button",{type:"button",className:"btn sm my-tap",textContent:actionLabel,onclick:onAction});
    action.dataset.authControl="1";
   }
  }
  return el("div",{className:"my-empty"},
   el("div",{className:"my-state-icon"},Icon(icon,20)),
   el("h3",{className:"my-state-title",textContent:title}),
   el("p",{className:"my-state-msg",textContent:message}),
   action
  );
 }

 function ErrorState({title="We couldn't load this",reason="Please try again.",onRetry=null}={}){
  const retryBtn=onRetry?el("button",{type:"button",className:"btn o sm my-tap",textContent:"Retry",onclick:onRetry}):null;
  if(retryBtn)retryBtn.dataset.authControl="1";
  return el("div",{className:"my-error-box",role:"alert"},
   el("div",{className:"my-state-icon is-error"},Icon("alert",20)),
   el("div",{className:"my-error-copy"},
    el("h3",{className:"my-state-title",textContent:title}),
    el("p",{className:"my-state-msg",textContent:reason})
   ),
   retryBtn
  );
 }

 function SectionCard({id="",title,badge=null,action=null,body=null,busy=false}={}){
  const headRight=el("div",{className:"my-sec-actions"});
  if(badge!==null&&badge!==undefined)headRight.append(badge);
  if(action)headRight.append(action);
  const bodyEl=body||el("div",{className:"my-sec-body"});
  const sec=el("section",{className:"box my-sec",id},
   el("div",{className:"my-sec-head"},
    el("h2",{textContent:title}),
    headRight.childElementCount?headRight:null
   ),
   bodyEl
  );
  if(busy)sec.setAttribute("aria-busy","true");
  return {root:sec,headRight,body:bodyEl,setBusy:v=>sec.setAttribute("aria-busy",v?"true":"false")};
 }

 const openSheetStack=[];
 function focusablesIn(container){
  return [...container.querySelectorAll('a[href],button:not([disabled]),input:not([disabled]):not([type="hidden"]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])')]
   .filter(node=>node.offsetParent!==null||node.getClientRects().length>0);
 }

 function Sheet({title="",subtitle="",wide=false,onClose=null,triggerEl=null}={}){
  const prevFocus=triggerEl||document.activeElement;
  const titleId="sh-title-"+Math.random().toString(36).slice(2,8);
  const backdrop=el("div",{className:"sh-backdrop"});
  backdrop.dataset.authUi="1";
  const panel=el("div",{
   className:"sh-panel"+(wide?" is-wide":""),
   role:"dialog",
   "aria-modal":"true",
   "aria-labelledby":titleId,
   tabIndex:-1
  });
  panel.setAttribute("aria-modal","true");
  panel.setAttribute("aria-labelledby",titleId);

  const titleEl=el("h2",{id:titleId,className:"sh-title",textContent:title});
  const subEl=el("p",{className:"sh-sub",textContent:subtitle,hidden:!subtitle});
  const headerSlot=el("div",{className:"sh-header-slot"});
  const closeBtn=el("button",{type:"button",className:"sh-close",ariaLabel:"Close",title:"Close"});
  closeBtn.dataset.authControl="1";
  closeBtn.append(Icon("close",18));

  const header=el("div",{className:"sh-header"},
   el("div",{className:"sh-head-row"},
    el("div",{className:"sh-head-text"},titleEl,subEl),
    closeBtn
   ),
   headerSlot
  );

  const banner=el("div",{className:"sh-banner",hidden:true});
  banner.setAttribute("role","alert");
  banner.setAttribute("aria-live","polite");

  const mainCol=el("div",{className:"sh-main-col"});
  const sidebarEl=el("aside",{className:"sh-sidebar",hidden:true});
  const scrollArea=el("div",{className:"sh-body"},banner,el("div",{className:"sh-columns"},mainCol,sidebarEl));
  const mobileBar=el("div",{className:"sh-mobile-bar",hidden:true});
  const footer=el("div",{className:"sh-footer"});

  panel.append(header,scrollArea,mobileBar,footer);
  backdrop.append(panel);

  let closed=false,busy=false,suppressCallback=false;

  const entry={
   close:(force=false,silent=false)=>{
    if(closed||(busy&&!force))return;
    closed=true;
    suppressCallback=silent;
    const idx=openSheetStack.indexOf(entry);
    if(idx>=0)openSheetStack.splice(idx,1);
    document.removeEventListener("keydown",onKeyDown,true);
    backdrop.classList.remove("is-open");
    if(openSheetStack.length===0)document.body.classList.remove("sh-scroll-lock");
    setTimeout(()=>backdrop.remove(),210);
    if(prevFocus&&typeof prevFocus.focus==="function"&&prevFocus.isConnected){
     requestAnimationFrame(()=>prevFocus.focus());
    }
    if(!suppressCallback)onClose?.();
   }
  };

  function onKeyDown(e){
   if(openSheetStack[openSheetStack.length-1]!==entry)return;
   if(e.key==="Escape"){
    e.preventDefault();
    entry.close(false);
    return;
   }
   if(e.key==="Tab"){
    const list=focusablesIn(panel);
    if(!list.length){e.preventDefault();panel.focus();return}
    const first=list[0],last=list[list.length-1];
    if(e.shiftKey){
     if(document.activeElement===first||!panel.contains(document.activeElement)){e.preventDefault();last.focus()}
    }else{
     if(document.activeElement===last||!panel.contains(document.activeElement)){e.preventDefault();first.focus()}
    }
   }
  }

  closeBtn.onclick=()=>entry.close(false);
  let pressedOut=false;
  backdrop.addEventListener("pointerdown",e=>{pressedOut=e.target===backdrop});
  backdrop.addEventListener("click",e=>{if(pressedOut&&e.target===backdrop)entry.close(false);pressedOut=false});

  openSheetStack.push(entry);
  document.body.classList.add("sh-scroll-lock");
  document.body.append(backdrop);
  document.addEventListener("keydown",onKeyDown,true);
  requestAnimationFrame(()=>{
   backdrop.classList.add("is-open");
   const list=focusablesIn(mainCol);
   (list[0]||closeBtn).focus();
  });

  return {
   root:backdrop,
   panel,
   headerSlot,
   body:mainCol,
   scrollArea,
   sidebar:sidebarEl,
   mobileBar,
   footer,
   setTitle:t=>{titleEl.textContent=t},
   setSubtitle:t=>{subEl.textContent=t||"";subEl.hidden=!t},
   setBusy:v=>{busy=!!v;closeBtn.disabled=busy},
   setBanner:(msg,kind="error")=>{
    banner.className=`sh-banner is-${kind}`;
    banner.textContent=msg||"";
    banner.hidden=!msg;
    if(msg)scrollArea.scrollTop=0;
   },
   setSidebar:(node)=>{
    if(node){sidebarEl.replaceChildren(node);sidebarEl.hidden=false}
    else{sidebarEl.replaceChildren();sidebarEl.hidden=true}
   },
   setMobileBar:(node)=>{
    if(node){mobileBar.replaceChildren(node);mobileBar.hidden=false}
    else{mobileBar.replaceChildren();mobileBar.hidden=true}
   },
   close:(force=false,silent=false)=>entry.close(force,silent)
  };
 }

 window.AuthUI={Input,PasswordField,AvatarUpload,Button,Icon,StatusChip,Skeleton,EmptyState,ErrorState,SectionCard,Sheet};
})();
