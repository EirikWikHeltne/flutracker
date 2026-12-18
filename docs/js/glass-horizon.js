/* Karo Healthcare: GlassHorizon. A slow, grainy horizon of light behind a glass panel, drawn with WebGL.
   Needs tokens.css (colours) and bundle.css (.k-glass-horizon, .k-glass). See components/GlassHorizon/README.md. */
(function(){
// palettes name Karo colour tokens. Order: sky, deep, body, glow, light
const PALETTES={
 horizon:['navy','navy-tint-1','lavender','peach','mint-tint-3'],
 mint:['navy','navy','navy-tint-1','mint','mint-tint-3'],
 plum:['navy','plum','plum-tint-1','peach','peach-tint-3'],
 pale:['lavender','navy-tint-3','lavender-tint-3','peach','white']};
const VS='attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}';
const FS=`precision highp float;
uniform vec2 R;uniform float T,K,W,G,F,E,A,H;uniform vec3 C[5];uniform vec4 B,D;
#define ss smoothstep
float h(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
// a soft band; bl widens and dims it, which is an exact blur
float b(float d,float w,float bl){float v=w*w+bl*bl;return w/sqrt(v)*exp(-d*d/v);}
vec3 scene(vec2 f,float bl){
 float x=f.x/R.x*mix(1.,min(R.x/R.y,1.8),.6),y=f.y/R.y;
 float s1=sin(T),c1=cos(T),s2=sin(T+2.1);
 float w=W*(.085*sin(x*2.3+1.1*s1)+.05*sin(x*4.1+.9*c1)+.02*sin(x*7.+1.3*s2));
 float v=y+w+.015*s1,k=mix(.35,1.8,K);
 vec3 c=mix(C[0],C[1],ss(.04-bl,.34+bl,v));
 c=mix(c,C[2],ss(.2-bl,.62+bl,v));
 c=mix(c,C[1],.7*ss(.72-bl,1.12+bl,v+.06*sin(x*2.+c1)));
 c=mix(c,C[2]*1.15,.5*b(v-.27-.04*c1*sin(x*1.6),.06*k,bl));
 float a=.62+.38*sin(x*2.6+1.4*s2),a2=.6+.4*sin(x*2.1-1.2*c1+1.);
 c=mix(c,mix(C[2],C[4],.55),.8*b(v-.56-.02*s2,.085*k,bl));
 c=mix(c,C[4],(.25+.65*a)*b(v-.535-.015*c1,.034*k,bl));
 return min(mix(c,C[3],(.35+.63*a2)*b(v-.43-.018*s1,.034*k,bl)),1.);}
void main(){
 vec2 f=vec2(gl_FragCoord.x,R.y-gl_FragCoord.y);
 vec3 c=scene(f,0.);
 float gr=1.;
 if(B.z>0.){
  vec2 o=f-B.xy,bd=abs(o)-B.zw+A,sg=vec2(o.x<0.?-1.:1.,o.y<0.?-1.:1.);
  float sd=length(max(bd,0.))+min(max(bd.x,bd.y),0.)-A,g=1.-ss(-.8,.8,sd);
  // soft contact shadow, slightly below the panel
  vec2 bs=abs(o-vec2(0.,10.*E))-B.zw+A;float sh=length(max(bs,0.))+min(max(bs.x,bs.y),0.)-A;
  c*=1.-.2*exp(-max(sh,0.)/(22.*E));
  if(g>0.){
   vec2 n=max(bd.x,bd.y)>0.?normalize(max(bd,0.)+1e-4)*sg:(bd.x>bd.y?vec2(sg.x,0.):vec2(0.,sg.y));
   // the edge is a lens: it bends the picture, and red and blue bend a little differently
   float t=clamp(1.+sd/(24.*E),0.,1.),m=t*t*t*70.*E,bl=mix(.02,.11,H)*(1.-.75*t);
   vec3 q=vec3(scene(f-n*m*.86,bl).r,scene(f-n*m,bl).g,scene(f-n*m*1.14,bl).b);
   q=mix(q,vec3(dot(q,vec3(.3,.59,.11))),-.25);
   q=mix(q,D.rgb,D.a*(1.-.5*t*t));
   // light from the top left: a thin bright rim there, a fainter one opposite
   float l=dot(n,normalize(vec2(-.6,-1.))),rim=1.-ss(.4*E,1.7*E,abs(sd+E));
   q+=rim*(.10+.75*pow(max(l,0.),1.5)+.35*pow(max(-l,0.),2.));
   q+=.07*t*max(l,0.)+.05*ss(.5,0.,(f.y-B.y+B.w)/(2.*B.w)+.35*(f.x-B.x+B.z)/(2.*B.z));
   c=mix(c,q,g);gr=1.-.72*g;}
 }
 float n=h(gl_FragCoord.xy+F*37.)+h(gl_FragCoord.yx+F*91.+7.)-1.,l=dot(c,vec3(.3,.59,.11));
 c+=n*G*gr*(.07+.22*l*(1.-.5*l));
 gl_FragColor=vec4(c,1.);}`;

const DEFAULTS={palette:'horizon',thickness:68,wave:30,grain:45,motion:40,frost:40,phase:.8};
// root: an element with class k-glass-horizon. An optional .k-glass inside it becomes the panel.
// Returns {set(options), stop()}.
function glassHorizon(root,options){
 const o=Object.assign({},DEFAULTS,options),css=getComputedStyle(root);
 const cv=document.createElement('canvas');cv.setAttribute('aria-hidden','true');root.prepend(cv);
 const gl=cv.getContext('webgl',{antialias:false});
 if(!gl){cv.remove();return{set(){},stop(){}}} // bundle.css shows a still gradient instead
 root.classList.add('is-live');
 const rgb=t=>{const h=css.getPropertyValue('--'+t).trim();
  if(!/^#[0-9a-f]{6}$/i.test(h))throw new Error('GlassHorizon: colour token --'+t+' is missing. Load tokens.css first.');
  return[1,3,5].map(i=>parseInt(h.slice(i,i+2),16)/255)};
 const sh=(t,s)=>{const x=gl.createShader(t);gl.shaderSource(x,s);gl.compileShader(x);return x};
 const U={};
 const init=()=>{
  const g=gl.createProgram();gl.attachShader(g,sh(gl.VERTEX_SHADER,VS));gl.attachShader(g,sh(gl.FRAGMENT_SHADER,FS));gl.linkProgram(g);
  if(!gl.getProgramParameter(g,gl.LINK_STATUS)&&!gl.isContextLost())throw new Error('GlassHorizon: '+gl.getProgramInfoLog(g));
  gl.useProgram(g);gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,3,-1,-1,3]),gl.STATIC_DRAW);
  const p=gl.getAttribLocation(g,'p');gl.enableVertexAttribArray(p);gl.vertexAttribPointer(p,2,gl.FLOAT,false,0,0);
  for(const n of 'RTKWGFECBDAH')U[n]=gl.getUniformLocation(g,n)};
 init();
 const lost=e=>e.preventDefault(),back=()=>{init();draw(0)};
 cv.addEventListener('webglcontextlost',lost);cv.addEventListener('webglcontextrestored',back);
 let ph=o.phase,raf=0,last=0;
 const draw=t=>{
  const w=root.clientWidth,z=root.clientHeight;if(!w||!z)return;
  const d=Math.min(devicePixelRatio||1,1.5),W=Math.round(w*d),Z=Math.round(z*d),u=(parseFloat(css.getPropertyValue('--k-s'))||1)*d;
  if(cv.width!==W||cv.height!==Z){cv.width=W;cv.height=Z;gl.viewport(0,0,W,Z)}
  gl.uniform2f(U.R,W,Z);gl.uniform1f(U.T,ph);gl.uniform1f(U.K,o.thickness/100);gl.uniform1f(U.W,o.wave/50);gl.uniform1f(U.G,o.grain/60);
  gl.uniform1f(U.F,Math.floor(t/70)%64);gl.uniform1f(U.E,u);gl.uniform1f(U.H,o.frost/100);
  gl.uniform3fv(U.C,(PALETTES[o.palette]||PALETTES.horizon).flatMap(rgb));
  const p=root.querySelector('.k-glass');
  if(p){
   const a=root.getBoundingClientRect(),b=p.getBoundingClientRect(),c=rgb(p.dataset.tone==='navy'?'navy':'white');
   gl.uniform4f(U.B,(b.left-a.left+b.width/2)*d,(b.top-a.top+b.height/2)*d,b.width/2*d,b.height/2*d);
   gl.uniform1f(U.A,parseFloat(getComputedStyle(p).borderTopLeftRadius)*d);
   gl.uniform4f(U.D,c[0],c[1],c[2],.46+.0038*o.frost);
  }else gl.uniform4f(U.B,0,0,0,0);
  gl.drawArrays(gl.TRIANGLES,0,3)};
 const still=matchMedia('(prefers-reduced-motion:reduce)');
 const frame=t=>{raf=requestAnimationFrame(frame);ph=(ph+Math.min((t-last)/1000,.1)*o.motion/100*1.3)%6.28318530718;last=t;draw(t)};
 // runs only while on screen, and never when the viewer asks for reduced motion or motion is 0
 let seen=true;
 const go=()=>{cancelAnimationFrame(raf);raf=0;if(seen&&!still.matches&&o.motion>0){last=performance.now();raf=requestAnimationFrame(frame)}else draw(0)};
 const io=new IntersectionObserver(e=>{seen=e[e.length-1].isIntersecting;go()});io.observe(root);
 const ro=new ResizeObserver(()=>draw(0));ro.observe(root);
 still.addEventListener('change',go);go();
 return{set(n){Object.assign(o,n);go()},
  stop(){cancelAnimationFrame(raf);io.disconnect();ro.disconnect();still.removeEventListener('change',go);cv.remove();root.classList.remove('is-live')}}}
window.Karo=Object.assign(window.Karo||{},{glassHorizon});
})();
