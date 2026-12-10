/* ===== cursor: white ink that flows and fades (WebGL fluid) over the dotted background ===== */
(()=>{if(matchMedia("(pointer:coarse)").matches||matchMedia("(prefers-reduced-motion:reduce)").matches)return;
try{
const cv=document.getElementById("fx"),gl=cv.getContext("webgl2",{alpha:true,premultipliedAlpha:true,antialias:false,depth:false,stencil:false});
if(!gl||!gl.getExtension("EXT_color_buffer_float"))return;
const SIM=128,DYE=640,CURL=14,PRESS=.8,ITER=16,VDIS=.6,DDIS=1.7,RAD=.07,FORCE=3000;
const VS="#version 300 es\nprecision highp float;in vec2 p;out vec2 vUv,vL,vR,vT,vB;uniform vec2 ts;void main(){vUv=p*.5+.5;vL=vUv-vec2(ts.x,0.);vR=vUv+vec2(ts.x,0.);vT=vUv+vec2(0.,ts.y);vB=vUv-vec2(0.,ts.y);gl_Position=vec4(p,0.,1.);}";
const FH="#version 300 es\nprecision highp float;precision highp sampler2D;in vec2 vUv,vL,vR,vT,vB;out vec4 o;uniform vec2 ts;";
const sh=(t,s)=>{const x=gl.createShader(t);gl.shaderSource(x,s);gl.compileShader(x);if(!gl.getShaderParameter(x,gl.COMPILE_STATUS))throw new Error(gl.getShaderInfoLog(x));return x};
const mk=f=>{const pr=gl.createProgram();gl.attachShader(pr,sh(gl.VERTEX_SHADER,VS));gl.attachShader(pr,sh(gl.FRAGMENT_SHADER,FH+f));gl.bindAttribLocation(pr,0,"p");gl.linkProgram(pr);if(!gl.getProgramParameter(pr,gl.LINK_STATUS))throw new Error(gl.getProgramInfoLog(pr));const u={};return{pr,u:n=>u[n]||(u[n]=gl.getUniformLocation(pr,n))}};
const adv=mk("uniform sampler2D uV,uS;uniform float dt,dis;void main(){vec2 co=vUv-dt*texture(uV,vUv).xy*ts;o=texture(uS,co)/(1.+dis*dt);}");
const splat=mk("uniform sampler2D uT;uniform float ar,rad;uniform vec3 col;uniform vec2 pt;void main(){vec2 p=vUv-pt;p.x*=ar;o=vec4(texture(uT,vUv).xyz+exp(-dot(p,p)/rad)*col,1.);}");
const curl=mk("uniform sampler2D uV;void main(){float L=texture(uV,vL).y,R=texture(uV,vR).y,T=texture(uV,vT).x,B=texture(uV,vB).x;o=vec4(.5*(R-L-T+B),0.,0.,1.);}");
const vort=mk("uniform sampler2D uV,uC;uniform float cu,dt;void main(){float L=texture(uC,vL).x,R=texture(uC,vR).x,T=texture(uC,vT).x,B=texture(uC,vB).x,C=texture(uC,vUv).x;vec2 f=.5*vec2(abs(T)-abs(B),abs(R)-abs(L));f/=length(f)+.0001;f*=cu*C;f.y*=-1.;vec2 v=texture(uV,vUv).xy+f*dt;o=vec4(clamp(v,-1000.,1000.),0.,1.);}");
const div=mk("uniform sampler2D uV;void main(){float L=texture(uV,vL).x,R=texture(uV,vR).x,T=texture(uV,vT).y,B=texture(uV,vB).y;vec2 C=texture(uV,vUv).xy;if(vL.x<0.)L=-C.x;if(vR.x>1.)R=-C.x;if(vT.y>1.)T=-C.y;if(vB.y<0.)B=-C.y;o=vec4(.5*(R-L+T-B),0.,0.,1.);}");
const prs=mk("uniform sampler2D uP,uD;void main(){float L=texture(uP,vL).x,R=texture(uP,vR).x,T=texture(uP,vT).x,B=texture(uP,vB).x;o=vec4((L+R+B+T-texture(uD,vUv).x)*.25,0.,0.,1.);}");
const clr=mk("uniform sampler2D uT;uniform float v;void main(){o=v*texture(uT,vUv);}");
const gsub=mk("uniform sampler2D uP,uV;void main(){float L=texture(uP,vL).x,R=texture(uP,vR).x,T=texture(uP,vT).x,B=texture(uP,vB).x;o=vec4(texture(uV,vUv).xy-vec2(R-L,T-B),0.,1.);}");
const disp=mk("uniform sampler2D uT;void main(){vec3 c=texture(uT,vUv).rgb;float a=max(c.r,max(c.g,c.b));a=(1.-exp(-a*1.7))*.14;o=vec4(vec3(a),a);}");
gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,1,1]),gl.STATIC_DRAW);gl.enableVertexAttribArray(0);gl.vertexAttribPointer(0,2,gl.FLOAT,false,0,0);gl.disable(gl.BLEND);
const fbo=(w,h)=>{const t=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,t);[[gl.TEXTURE_MIN_FILTER,gl.LINEAR],[gl.TEXTURE_MAG_FILTER,gl.LINEAR],[gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE],[gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE]].forEach(q=>gl.texParameteri(gl.TEXTURE_2D,q[0],q[1]));
 gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA16F,w,h,0,gl.RGBA,gl.HALF_FLOAT,null);const f=gl.createFramebuffer();gl.bindFramebuffer(gl.FRAMEBUFFER,f);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,t,0);
 if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)throw new Error("fbo");gl.viewport(0,0,w,h);gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT);return{t,f,w,h}};
const dbl=(w,h)=>{let a=fbo(w,h),b=fbo(w,h);return{rd:()=>a,wr:()=>b,sw(){const q=a;a=b;b=q},w,h}};
const res=n=>{const a=innerWidth/innerHeight;return a>=1?[Math.round(n*a),n]:[n,Math.round(n/a)]};
let vel,dye,dvg,crl,pr2;
function init(){const s=res(SIM),d=res(DYE);vel=dbl(s[0],s[1]);dye=dbl(d[0],d[1]);dvg=fbo(s[0],s[1]);crl=fbo(s[0],s[1]);pr2=dbl(s[0],s[1]);cv.width=d[0];cv.height=d[1]}
init();
const bind=(P,n,t,u)=>{gl.activeTexture(gl.TEXTURE0+u);gl.bindTexture(gl.TEXTURE_2D,t.t);gl.uniform1i(P.u(n),u)};
const go=(P,t,set)=>{gl.useProgram(P.pr);if(t){gl.viewport(0,0,t.w,t.h);gl.bindFramebuffer(gl.FRAMEBUFFER,t.f);gl.uniform2f(P.u("ts"),1/t.w,1/t.h)}else{gl.viewport(0,0,cv.width,cv.height);gl.bindFramebuffer(gl.FRAMEBUFFER,null)}set&&set();gl.drawArrays(gl.TRIANGLE_STRIP,0,4)};
const addSplat=(x,y,dx,dy,k)=>{const ar=innerWidth/innerHeight;let r=RAD/100;if(ar>1)r*=ar;
 go(splat,vel.wr(),()=>{bind(splat,"uT",vel.rd(),0);gl.uniform1f(splat.u("ar"),ar);gl.uniform2f(splat.u("pt"),x,y);gl.uniform3f(splat.u("col"),dx,dy,0);gl.uniform1f(splat.u("rad"),r)});vel.sw();
 go(splat,dye.wr(),()=>{bind(splat,"uT",dye.rd(),0);gl.uniform1f(splat.u("ar"),ar);gl.uniform2f(splat.u("pt"),x,y);gl.uniform3f(splat.u("col"),k,k,k);gl.uniform1f(splat.u("rad"),r)});dye.sw()};
function step(dt){
 go(curl,crl,()=>bind(curl,"uV",vel.rd(),0));
 go(vort,vel.wr(),()=>{bind(vort,"uV",vel.rd(),0);bind(vort,"uC",crl,1);gl.uniform1f(vort.u("cu"),CURL);gl.uniform1f(vort.u("dt"),dt)});vel.sw();
 go(div,dvg,()=>bind(div,"uV",vel.rd(),0));
 go(clr,pr2.wr(),()=>{bind(clr,"uT",pr2.rd(),0);gl.uniform1f(clr.u("v"),PRESS)});pr2.sw();
 for(let i=0;i<ITER;i++){go(prs,pr2.wr(),()=>{bind(prs,"uP",pr2.rd(),0);bind(prs,"uD",dvg,1)});pr2.sw()}
 go(gsub,vel.wr(),()=>{bind(gsub,"uP",pr2.rd(),0);bind(gsub,"uV",vel.rd(),1)});vel.sw();
 go(adv,vel.wr(),()=>{bind(adv,"uV",vel.rd(),0);bind(adv,"uS",vel.rd(),1);gl.uniform1f(adv.u("dt"),dt);gl.uniform1f(adv.u("dis"),VDIS)});vel.sw();
 gl.useProgram(adv.pr);gl.uniform2f(adv.u("ts"),1/vel.w,1/vel.h);
 go(adv,dye.wr(),()=>{gl.uniform2f(adv.u("ts"),1/vel.w,1/vel.h);bind(adv,"uV",vel.rd(),0);bind(adv,"uS",dye.rd(),1);gl.uniform1f(adv.u("dt"),dt);gl.uniform1f(adv.u("dis"),DDIS)});dye.sw();
 go(disp,null,()=>bind(disp,"uT",dye.rd(),0))}
function wipe(){[vel.rd(),vel.wr(),dye.rd(),dye.wr(),pr2.rd(),pr2.wr()].forEach(t=>{gl.bindFramebuffer(gl.FRAMEBUFFER,t.f);gl.viewport(0,0,t.w,t.h);gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT)});gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.viewport(0,0,cv.width,cv.height);gl.clear(gl.COLOR_BUFFER_BIT)}
let lx=-1,ly=0,lastMove=0,last=0,raf=0,pend=[];
function frame(now){const ar=innerWidth/innerHeight;
 if(document.hidden||now-lastMove>3200){wipe();raf=0;return}
 pend.forEach(q=>{let dx=q[2],dy=q[3];if(ar<1)dx*=ar;else dy/=ar;const sp=Math.hypot(q[2],q[3]);addSplat(q[0],q[1],dx*FORCE,dy*FORCE,Math.min(.3,.05+sp*14))});pend=[];
 step(Math.min((now-last)/1000||.016,.033));last=now;raf=requestAnimationFrame(frame)}
addEventListener("pointermove",e=>{if(e.pointerType==="touch")return;const x=e.clientX/innerWidth,y=1-e.clientY/innerHeight;
 if(lx>=0){const dx=x-lx,dy=y-ly,n=Math.max(1,Math.ceil(Math.hypot(dx,dy)/.012));for(let i=1;i<=n;i++)pend.push([lx+dx*i/n,ly+dy*i/n,dx/n,dy/n])}
 lx=x;ly=y;lastMove=performance.now();if(!raf){last=lastMove;raf=requestAnimationFrame(frame)}},{passive:true});
document.documentElement.addEventListener("mouseleave",()=>{lx=-1});
let rt;addEventListener("resize",()=>{clearTimeout(rt);rt=setTimeout(init,250)});
}catch(err){console.warn("ink effect off:",err)}})();