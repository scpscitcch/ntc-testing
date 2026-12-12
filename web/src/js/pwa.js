/* Installable app: registers the service worker and shows "Install app" where it can be used.
   Android/desktop Chrome: real install prompt. iPhone/iPad Safari: short "Add to Home Screen" steps. Hidden once installed. */
(()=>{
const standalone=()=>matchMedia("(display-mode: standalone)").matches||navigator.standalone===true;
const ios=/iphone|ipad|ipod/i.test(navigator.userAgent)||(navigator.platform==="MacIntel"&&navigator.maxTouchPoints>1);
let deferred=null;
if("serviceWorker" in navigator&&(location.protocol==="https:"||location.hostname==="localhost")){addEventListener("load",()=>navigator.serviceWorker.register("/sw.js").catch(()=>{}))}
const show=()=>{const can=!standalone()&&(deferred||ios);document.querySelectorAll("[data-install-app]").forEach(b=>{b.hidden=!can;if(!b.dataset.bound){b.dataset.bound="1";b.addEventListener("click",install)}})};
function iosSheet(){let d=document.getElementById("ios-install");if(!d){d=document.createElement("dialog");d.id="ios-install";d.className="ios-install";
 d.innerHTML='<h2>Install NTC 1.0</h2><ol><li>Tap the <b>Share</b> button <span aria-hidden="true">⬆︎</span> in Safari.</li><li>Choose <b>Add to Home Screen</b>.</li><li>Tap <b>Add</b>. The app opens full screen from your home screen.</li></ol><button type="button" class="btn">Got it</button>';
 d.querySelector("button").onclick=()=>d.close();d.addEventListener("click",e=>{if(e.target===d)d.close()});document.body.append(d)}d.showModal()}
async function install(){if(deferred){deferred.prompt();const r=await deferred.userChoice.catch(()=>null);deferred=null;show();return r}if(ios)iosSheet()}
addEventListener("beforeinstallprompt",e=>{e.preventDefault();deferred=e;show()});
addEventListener("appinstalled",()=>{deferred=null;show()});
new MutationObserver(()=>{if(document.querySelector("[data-install-app]:not([data-bound])"))show()}).observe(document.documentElement,{childList:true,subtree:true});
window.NTCInstall={install,available:()=>!standalone()&&!!(deferred||ios)};
addEventListener("DOMContentLoaded",show);show();
})();
