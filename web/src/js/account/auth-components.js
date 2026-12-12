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
  fileInput.setAttribute("aria-label",label||"Profile picture");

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

 window.AuthUI={Input,PasswordField,AvatarUpload,Button};
})();
