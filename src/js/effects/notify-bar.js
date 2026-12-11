/* Top-bar notification: a new alert replaces the navbar for 2 seconds, then the navbar comes back as it was. */
(()=>{
const wrap=document.querySelector("header .wrap"),header=document.querySelector("header");
if(!wrap||!header)return;
const box=document.createElement("div");
box.id="bar-alert";box.setAttribute("role","status");box.setAttribute("aria-live","polite");box.setAttribute("aria-atomic","true");
wrap.append(box);
const queue=[];let busy=false;
const SHOW_MS=2000,GAP_MS=350;
function next(){
 const n=queue.shift();
 if(!n){busy=false;return}
 busy=true;
 const pill=document.createElement("div");pill.className="bar-alert-pill";
 const dot=document.createElement("i");dot.className="bar-alert-dot";dot.setAttribute("aria-hidden","true");
 const text=document.createElement("span");text.className="bar-alert-text";
 const b=document.createElement("b");b.textContent=n.title;text.append(b);
 if(n.body){text.append(document.createTextNode(" · "+n.body))}
 pill.append(dot,text);
 box.replaceChildren(pill);
 header.classList.add("alerting");
 requestAnimationFrame(()=>requestAnimationFrame(()=>box.classList.add("on")));
 setTimeout(()=>{
  box.classList.remove("on");
  header.classList.remove("alerting");
  setTimeout(next,GAP_MS);
 },SHOW_MS);
}
window.NotifyBar={show(title,body){queue.push({title:String(title||"New notification"),body:String(body||"")});if(!busy)next()}};
})();
