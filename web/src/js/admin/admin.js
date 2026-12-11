(async()=>{
const out=document.getElementById("out"),sb=supabase.createClient(CFG.url,CFG.key);
const el=(t,p={})=>Object.assign(document.createElement(t),p);
const withLoader=(p,l)=>window.Loader?window.Loader.wrap(p,l):p;
const {data:{user}}=await withLoader(sb.auth.getUser(),"Loading…");
if(!user){
 window.Loader?.endFirstLoad?.();
 const m=el("input",{type:"email",placeholder:"Email"}),p=el("input",{type:"password",placeholder:"Password"}),msg=el("p");
 out.replaceChildren(m,p,el("button",{className:"btn sm",textContent:"Log in",onclick:async e=>{const b=e.currentTarget;b.disabled=true;try{const {error}=await withLoader(sb.auth.signInWithPassword({email:m.value,password:p.value}),"Logging in…");error?msg.textContent=error.message:location.reload()}finally{b.disabled=false}}}),msg);return}
const {data:ok}=await withLoader(sb.rpc("is_admin"),"Checking access…");
if(!ok){window.Loader?.endFirstLoad?.();out.textContent="This account is not an admin.";return}
let rows=[];
for(let i=0;;i+=1000){const {data,error}=await withLoader(sb.from("registrations").select("*,profiles(full_name,phone,school,class),members(email)").order("created_at").order("id").range(i,i+999),"Loading registrations…");
 if(error){window.Loader?.endFirstLoad?.();out.textContent=error.message;return}rows.push(...data);if(data.length<1000)break}
window.Loader?.endFirstLoad?.();
const q=el("input",{placeholder:"Search name, event, school, transaction"}),count=el("p"),body=el("tbody");
const flat=r=>[r.event_slug,r.profiles.full_name,r.profiles.phone,r.profiles.school,r.profiles.class,r.team_name||"",r.members.map(m=>m.email).join(" "),r.txn_id||"",r.status];
const head=["Event","Name","Phone","School","Class","Team","Members","Transaction","Status"];
const shown=()=>rows.filter(r=>flat(r).join(" ").toLowerCase().includes(q.value.toLowerCase()));
function draw(){const list=shown();count.textContent=list.length+" registrations";
 body.replaceChildren(...list.map(r=>{const tr=el("tr");flat(r).slice(0,-1).forEach(v=>tr.append(el("td",{textContent:v})));
  const s=el("select");["pending","approved","rejected"].forEach(x=>s.append(new Option(x,x,false,x===r.status)));
  s.onchange=async()=>{s.disabled=true;try{const {error}=await withLoader(sb.from("registrations").update({status:s.value}).eq("id",r.id),"Updating status…");if(error){window.AdminUI?.toast?.(error.message,"error");s.value=r.status}else r.status=s.value}finally{s.disabled=false}};
  const td=el("td");td.append(s);tr.append(td);return tr}))}
const csv=el("button",{className:"btn sm",textContent:"Download CSV",onclick:()=>{
 const cell=v=>{v=String(v??"");if(/^[=+\-@]/.test(v))v="'"+v;return '"'+v.replace(/"/g,'""')+'"'};
 const a=el("a",{href:URL.createObjectURL(new Blob(["\ufeff"+[head,...shown().map(flat)].map(r=>r.map(cell).join(",")).join("\n")],{type:"text/csv"})),download:"registrations.csv"});a.click()}});
const t=el("table"),h=el("tr");head.forEach(x=>h.append(el("th",{textContent:x})));t.append(h,body);
const wrap=el("div");wrap.style.overflowX="auto";wrap.append(t);q.oninput=draw;out.replaceChildren(q," ",csv,count,wrap);draw();
})();
