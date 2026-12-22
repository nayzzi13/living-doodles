'use strict';
// Рендер на чистому WebGL2: тіні, вікно на папері, глибина різкості.
// Жодної картинки: папір, дерево й написи малюються кодом.

const M4 = {
  mul(a, b) {
    const o = new Float32Array(16);
    for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++)
      o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
    return o;
  },
  persp(fy, asp, n, f) {
    const t = 1 / Math.tan(fy / 2), o = new Float32Array(16);
    o[0] = t / asp; o[5] = t; o[10] = (f + n) / (n - f); o[11] = -1; o[14] = 2 * f * n / (n - f);
    return o;
  },
  ortho(l, r, b, t, n, f) {
    const o = new Float32Array(16);
    o[0] = 2 / (r - l); o[5] = 2 / (t - b); o[10] = -2 / (f - n); o[15] = 1;
    o[12] = -(r + l) / (r - l); o[13] = -(t + b) / (t - b); o[14] = -(f + n) / (f - n);
    return o;
  },
  view(e, x, y, z) {
    const d = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    return new Float32Array([x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -d(x, e), -d(y, e), -d(z, e), 1]);
  },
  inv(m) {
    const a = Array.from({ length: 4 }, (_, r) => [m[r], m[4 + r], m[8 + r], m[12 + r], +(r === 0), +(r === 1), +(r === 2), +(r === 3)]);
    for (let c = 0; c < 4; c++) {
      let p = c;
      for (let r = c + 1; r < 4; r++) if (Math.abs(a[r][c]) > Math.abs(a[p][c])) p = r;
      [a[c], a[p]] = [a[p], a[c]];
      const d = a[c][c] || 1e-9;
      for (let k = 0; k < 8; k++) a[c][k] /= d;
      for (let r = 0; r < 4; r++) if (r !== c) { const f = a[r][c]; for (let k = 0; k < 8; k++) a[r][k] -= f * a[c][k]; }
    }
    const o = new Float32Array(16);
    for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) o[c * 4 + r] = a[r][4 + c];
    return o;
  },
  ty(x, y, z, a = 0, s = 1) {
    const c = Math.cos(a) * s, q = Math.sin(a) * s;
    return new Float32Array([c, 0, -q, 0, 0, s, 0, 0, q, 0, c, 0, x, y, z, 1]);
  },
};

const cam = { yaw: 0, pitch: Math.PI / 2, dist: 30, t: [0, 0, 0], fov: .58, blur: 0 };

const Render = (() => {
  let tq = null, tqs = [], gpu = 0, aa = 0, gl, cv, P = {}, T = {}, FB = {}, bw = 0, bh = 0, sq = 1, vp, ivp, eye = [0, 0, 0], aspect = 1;
  const SH = 2048, SUN = (() => { const v = [-.62, .86, .42], l = Math.hypot(...v); return v.map(a => a / l); })();
  const PAGE = { x0: -25.5, x1: 8.5, z0: -10.25, z1: 10.25, h: .6 };
  let props = [], pageMesh, partBuf, partVao, shm;

  // ---------- шейдери ----------
  const HEAD = `#version 300 es
precision highp float; precision highp int; precision highp sampler2DShadow;
`;
  const LIGHT = `
uniform vec3 uSun, uEye; uniform mat4 uSM; uniform sampler2DShadow uShadow; uniform float uT; uniform vec2 uFoc;
uniform vec4 uBlob[20]; uniform int uNB; uniform sampler2D uNz;
const vec3 SUNC=vec3(1.05,.90,.70)*.86, SKY=vec3(.37,.44,.57), BNC=vec3(.43,.42,.41);
// шум заздалегідь порахований у текстурі: так утричі швидше
float vn(vec2 p){ return texture(uNz,p/16.).g; }
float fbm(vec2 p){ return texture(uNz,p/16.).r; }
float sunSh(vec3 w, vec3 n){
  vec3 c=(uSM*vec4(w+n*.07,1.)).xyz;
  if(c.x<.004||c.y<.004||c.x>.996||c.y>.996) return 1.;
  float z=c.z-.0006; const float k=2.3/${SH}.;
  #define S(a,b) texture(uShadow,vec3(c.xy+vec2(a,b)*k,z))
  float s=S(-1.25,-.75)+S(.75,-1.25)+S(1.25,.75)+S(-.75,1.25);
  if(s<.001||s>3.999) return s*.25; // не край тіні, решту проб можна не робити
  return (s+S(-.25,-1.)+S(1.,-.25)+S(.25,1.)+S(-1.,.25)+S(0.,0.))/9.;
}
// сонце крізь шкільне вікно: рами й гілка за склом
float gobo(vec3 w){
  vec2 p=w.xz-uSun.xz/uSun.y*w.y-vec2(-3.,1.); p=mat2(.955,.296,-.296,.955)*p;
  vec2 g=p/vec2(14.5,17.5);
  vec2 e=smoothstep(vec2(0.),vec2(.9)/vec2(14.5,17.5),vec2(1.5,1.)-abs(g));
  float bx=min(abs(g.x-.5),abs(g.x+.5))*14.5, by=abs(g.y)*17.5;
  float s=e.x*e.y*smoothstep(.35,1.05,bx)*smoothstep(.45,1.2,by);
  float q=fbm(p*.42+vec2(sin(uT*.35)*.25,cos(uT*.27)*.2)+7.);
  float m=smoothstep(2.,-9.,p.y+p.x*.55-3.);
  return s*(1.-.8*smoothstep(.47,.60,q)*m);
}
float occl(vec3 w, vec3 n){
  float a=1.;
  for(int i=0;i<uNB;i++){ vec4 b=uBlob[i]; vec3 d=vec3(b.x,b.w,b.y)-w; float l=dot(d,d); float r=b.z*b.z;
    a*=1.-clamp(r/(l+.01)*clamp(dot(d,n)/sqrt(l+.01)*.8+.2,0.,1.),0.,.72); }
  return a;
}
// відблиск вікна на гладкому
float winR(vec3 r){
  vec3 f=normalize(vec3(-.62,.55,.56)); vec3 x=normalize(cross(vec3(0,1,0),f)), y=cross(f,x);
  float d=dot(r,f); if(d<.2) return 0.; vec2 q=vec2(dot(r,x),dot(r,y))/d;
  vec2 e=smoothstep(vec2(0.),vec2(.07),vec2(.40,.52)-abs(q));
  return e.x*e.y*smoothstep(.015,.055,abs(q.x))*smoothstep(.015,.055,abs(q.y-.06));
}
vec3 lit(vec3 a, vec3 N, vec3 V, vec3 w, float gloss, float wrap, float ao){
  float nl=dot(N,uSun), sh=nl>-wrap?gobo(w):0.; if(sh>.004) sh*=sunSh(w,N);
  float d=max(0.,(nl+wrap)/(1.+wrap)); d=mix(d,d*d,wrap*.6);
  vec3 c=a*(SUNC*d*sh+mix(BNC,SKY,N.y*.5+.5)*ao);
  if(gloss>0.){
    vec3 R=reflect(-V,N); float fr=.045+.7*pow(1.-max(dot(N,V),0.),5.);
    vec3 H=normalize(uSun+V); float nh=max(dot(N,H),0.);
    c+=gloss*(winR(R)*.34*ao + SUNC*pow(nh,70.)*.35*sh + mix(BNC,SKY*1.5,smoothstep(-.3,.6,R.y))*fr*ao*.55);
  }
  return c;
}
vec3 tone(vec3 c){ c=mix(c,.78+.22*(1.-exp(-(c-.78)/.22)),step(.78,c)); return pow(max(c,0.),vec3(1./2.2)); }
vec3 lin(vec3 c){ return pow(c,vec3(2.2)); }
vec4 fin(vec3 c){ float d=1./gl_FragCoord.w; return vec4(tone(c),.5+.5*clamp((d-uFoc.x)/d*uFoc.y,-1.,1.)); }
`;
  const CVS = `
layout(location=0) in vec3 aP; layout(location=1) in vec3 aN; layout(location=2) in vec4 aS;
uniform mat4 uVP,uM; uniform mat3 uNM; uniform vec2 uR[${Shape.MAX_LIMBS * 3}]; uniform vec4 uD[${Shape.MAX_LIMBS * 3}];
uniform vec4 uBody, uUV; uniform float uER[${Shape.MAX_EYES}]; uniform vec4 uEye2;
out vec3 vW,vN,vR,vE; out vec2 vU; flat out float vK;
void main(){
  vec3 p=aP,n=aN; float kind=aS.w; p.z*=uBody.x; vec3 r=vec3(1);
  int i=int(aS.x+.5)*3; float t=aS.y,w=aS.z;
  if(w>.001){
    vec2 r0=uR[i],r1=uR[i+1],r2=uR[i+2]; vec4 d0=uD[i],d1=uD[i+1],d2=uD[i+2];
    vec2 rp=mix(mix(r0,r1,t),mix(r1,r2,t),t), rt=normalize(mix(r1-r0,r2-r1,t)+1e-5), rn=vec2(-rt.y,rt.x);
    vec3 dp=mix(mix(d0.xyz,d1.xyz,t),mix(d1.xyz,d2.xyz,t),t), dt=normalize(mix(d1.xyz-d0.xyz,d2.xyz-d1.xyz,t)+1e-5);
    vec3 dn=normalize(cross(vec3(0,0,1),dt)+1e-5), dz=cross(dt,dn);
    vec2 o=p.xy-rp; float a=dot(o,rt), b=dot(o,rn), k=mix(1.,d1.w,4.*t*(1.-t));
    vec3 q=dp+dt*a+(dn*b+dz*p.z)*k, m=dt*dot(n.xy,rt)+dn*dot(n.xy,rn)+dz*n.z;
    p=mix(p,q,w); n=normalize(mix(n,m,w));
  }
  p.y+=uBody.y*(.5+.5*sin(p.x*uBody.z+uBody.w));
  vE=aN; vK=kind; vR=vec3(aP.xy,aN.z);
  if(kind>.5){ int e=int(mod(kind-.5,10.)); p+=n*uER[e]*uEye2.x; }
  else { n.z/=max(uBody.x,.05); n=normalize(n); }
  vec4 wp=uM*vec4(p,1.); vW=wp.xyz; vN=uNM*n; vU=(aP.xy-uUV.xy)/uUV.zw; gl_Position=uVP*wp;
}`;
  const CFS = `
in vec3 vW,vN,vR,vE; in vec2 vU; flat in float vK; out vec4 o;
uniform sampler2D uTex; uniform vec4 uLook, uMouth; uniform vec4 uEye2; uniform vec3 uCol; uniform vec2 uTalk;
void main(){
  vec3 N=normalize(vN),V=normalize(uEye-vW),a; float g=.8, wr=.35;
  if(vK>.5){
    vec3 e=normalize(vE); float sd=vK>10.?-1.:1.;
    vec3 L=normalize(vec3(uLook.xy,sd)); float c=dot(e,L), aa=fwidth(c)+.002;
    a=mix(vec3(.93),vec3(.008,.008,.014),smoothstep(uLook.z-aa,uLook.z+aa,c));
    float ld=smoothstep(-.02-fwidth(e.y),.02,e.y-uEye2.y); a=mix(a,uCol*.72,ld); g=1.5-ld; wr=.2;
    vec3 hl=normalize(L+vec3(-.32,.36,0.)); a=mix(a,vec3(1.35),(1.-ld)*smoothstep(.978,.985,dot(e,hl)));
  } else {
    a=lin(texture(uTex,vU).rgb);
    if(uMouth.z>0.&&vR.z*uMouth.w>.15){
      vec2 q=(vR.xy-uMouth.xy)/uMouth.z; float op=uTalk.x; float aa=fwidth(q.x)*1.2+.001;
      q.y-=.42*q.x*q.x*(1.-op*.6)-.12;
      float l=max(abs(q.x)-.92,0.); float line=1.-smoothstep(.10,.10+aa,length(vec2(l,q.y)));
      float el=length(q/vec2(.62+.2*op,.12+.95*op)+vec2(0.,.25*op)); float hole=(1.-smoothstep(1.-aa*2.,1.,el))*step(.04,op);
      vec3 in_=mix(vec3(.13,.006,.02),vec3(.78,.13,.17),smoothstep(-.1,-.5,q.y+.1*op)*step(length(q-vec2(0.,-.62*op-.1)),.5));
      a=mix(a,uCol*.18,line*(1.-smoothstep(.0,.25,op))); a=mix(a,in_,hole); g=mix(g,.3,hole);
    }
  }
  vec3 c=lit(a,N,V,vW,g,wr,1.);
  float rim=pow(1.-max(dot(N,V),0.),3.); c+=a*SKY*rim*.5; // м'яке просвічування по краю
  o=fin(c);
}`;
  const SVS = `
layout(location=0) in vec3 aP; layout(location=1) in vec3 aN; layout(location=2) in vec3 aC;
uniform mat4 uVP,uM; out vec3 vW,vN,vC,vL;
void main(){ vec4 w=uM*vec4(aP,1.); vW=w.xyz; vN=mat3(uM)*aN; vC=aC; vL=aP; gl_Position=uVP*w; }`;
  const PFS = `
in vec3 vW,vN,vC,vL; out vec4 o; uniform sampler2D uTex; uniform vec4 uDec; uniform float uGl; uniform vec3 uTint;
void main(){ vec3 N=normalize(vN),V=normalize(uEye-vW),a=vC.x<0.?lin(uTint):lin(vC);
  if(uDec.x>0.&&N.y>.6){ vec4 t=texture(uTex,vL.xz/uDec.xy+.5); a=mix(a,lin(t.rgb/max(t.a,.01)),t.a); }
  o=fin(lit(a,N,V,vW,uGl,.08,occl(vW,N)*.5+.5)); }`;
  const GFS = `
in vec3 vW,vN,vC,vL; out vec4 o; uniform sampler2D uInk,uDraw; uniform vec4 uDrawR; uniform float uFade; uniform sampler2D uAo;
float ln(float d,float h,float w){ return clamp((h-d)/w+.5,0.,1.)-clamp((-h-d)/w+.5,0.,1.); }
void main(){
  float k=vC.x; vec3 N=normalize(vN),V=normalize(uEye-vW),a; vec2 p=vW.xz; float g=0.,ao=1.;
  if(k<.5){ // парта
    float s=fbm(vec2(p.x*.045,p.y*.55)+3.); float gr=fbm(vec2(p.x*.22+s*3.,p.y*6.));
    float r=.5+.5*sin((p.y*.42+s*7.)*3.1);
    a=mix(vec3(.86,.60,.33),vec3(.70,.43,.20),r*.5+gr*.45); a*=.93+.14*vn(vec2(p.x*.7,p.y*24.));
    a=lin(a); g=.55; ao=texture(uAo,(p-vec2(-34.,-24.))/vec2(60.,42.)).r;
    vec2 q=max(vec2(${PAGE.x0},${PAGE.z0})-p,p-vec2(${PAGE.x1},${PAGE.z1})); float d=length(max(q,0.)); ao*=.45+.55*smoothstep(-.2,1.6,d);
  } else if(k<1.5){ // сторінка
    vec2 w=fwidth(p)+1e-4;
    a=vec3(.90,.915,.945)*(.975+.04*fbm(p*2.6));
    vec2 c=abs(fract(p/.5+.5)-.5)*.5; float l=max(ln(c.x,.013,w.x),ln(c.y,.013,w.y));
    a=mix(a,vec3(.36,.55,.88),l*.62);
    float m=max(ln(abs(p.x-6.5),.022,w.x),ln(abs(p.x+23.5),.022,w.x)); a=mix(a,vec3(.86,.16,.22),m*.8);
    vec4 i=texture(uInk,(p-vec2(${PAGE.x0},${PAGE.z0}))/vec2(${PAGE.x1 - PAGE.x0},${PAGE.z1 - PAGE.z0})); if(i.a>.003) a=mix(a,a*lin(i.rgb/i.a),i.a);
    vec2 u=(p-uDrawR.xy)/uDrawR.zw; if(all(greaterThan(u,vec2(0.)))&&all(lessThan(u,vec2(1.)))){ vec4 t=texture(uDraw,u); if(t.a>.003) a=mix(a,min(a*1.05,1.)*lin(t.rgb/t.a),t.a*uFade); }
    float s=p.x+8.5, b=abs(s); vec2 wv=(texture(uNz,p*.014).rg-.5)*.05; N=normalize(vec3(sign(s)*-.34*exp(-b/1.1)+wv.x,1.,wv.y));
    ao=texture(uAo,(p-vec2(-34.,-24.))/vec2(60.,42.)).r; a*=1.-.5*exp(-b/.12)-.14*exp(-b/1.2);
  } else { a=vec3(.80,.81,.84)*(.78+.22*step(.5,fract(vW.y*14.))); }
  o=fin(lit(a,N,V,vW,g,0.,ao));
}`;
  // м'які тіні під лапами: рахуємо раз у маленьку текстуру
  const AFS = `in vec2 vU; out vec4 o; void main(){ o=vec4(occl(vec3(vU.x*60.-34.,0.,vU.y*42.-24.),vec3(0,1,0)),0.,0.,1.); }`;
  const QVS = `const vec2 q[3]=vec2[3](vec2(-1,-1),vec2(3,-1),vec2(-1,3)); out vec2 vU; void main(){ vec2 p=q[gl_VertexID]; vU=p*.5+.5; gl_Position=vec4(p,0,1); }`;
  const DFS = `in vec2 vU; out vec4 o; uniform sampler2D uC; uniform vec2 uPx; uniform vec2 uB;
void main(){ vec4 c=texture(uC,vU); float cc=c.a*2.-1., cs=abs(cc)*uB.x; if(abs(cc)<.045){ o=c; return; } vec3 s=c.rgb; float n=1.,r=uB.y,a=0.;
  for(int i=0;i<30;i++){ if(r>=uB.x) break; vec4 t=texture(uC,vU+vec2(cos(a),sin(a))*uPx*r); float tc=t.a*2.-1., ts=abs(tc)*uB.x;
    if(tc>cc) ts=clamp(ts,0.,cs*2.); float m=smoothstep(r-1.,r+1.,ts); s+=mix(s/n,t.rgb,m); n+=1.; r+=uB.y/r*2.; a+=2.39996323; }
  o=vec4(s/n,c.a); }`;
  const FFS = `in vec2 vU; out vec4 o; uniform sampler2D uC,uB; uniform float uT,uV; uniform vec2 uPx;
// згладжування країв без важкого MSAA
vec3 fx(vec3 m){ const vec3 L=vec3(.299,.587,.114); float a=dot(texture(uC,vU-uPx).rgb,L), b=dot(texture(uC,vU+vec2(uPx.x,-uPx.y)).rgb,L), c=dot(texture(uC,vU+vec2(-uPx.x,uPx.y)).rgb,L), d=dot(texture(uC,vU+uPx).rgb,L), l=dot(m,L);
  float mn=min(l,min(min(a,b),min(c,d))), mx=max(l,max(max(a,b),max(c,d))); if(mx-mn<.035) return m;
  vec2 g=vec2((c+d)-(a+b),(a+c)-(b+d)); g=clamp(g/(min(abs(g.x),abs(g.y))+max((a+b+c+d)*.03,.008)),-7.,7.)*uPx;
  vec3 p=.5*(texture(uC,vU-g/6.).rgb+texture(uC,vU+g/6.).rgb), q=p*.5+.25*(texture(uC,vU-g*.5).rgb+texture(uC,vU+g*.5).rgb); float t=dot(q,L); return t<mn||t>mx?p:q; }
float h(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
void main(){ vec4 s=texture(uC,vU),b=texture(uB,vU); if(uPx.x>0.) s.rgb=fx(s.rgb); float k=smoothstep(.05,.32,abs(s.a*2.-1.)); vec3 c=mix(s.rgb,b.rgb,k);
  float l=dot(c,vec3(.3,.59,.11)); c=mix(vec3(l),c,1.12); c=mix(c,c*c*(3.-2.*c),.16);
  vec2 q=vU-.5; c*=1.-uV*smoothstep(.12,.62,dot(q,q)*1.35); c+=(h(gl_FragCoord.xy+fract(uT)*91.)-.5)/160.; o=vec4(c,1.); }`;
  const PVS = `layout(location=0) in vec4 aA; layout(location=1) in vec4 aB; layout(location=2) in vec2 aC; uniform mat4 uVP; uniform vec3 uX,uY;
out vec2 vU; out vec4 vC; flat out float vK;
void main(){ vec2 c=vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.; float s=sin(aC.y),k=cos(aC.y); vec2 q=mat2(k,s,-s,k)*c; vU=c; vC=aB; vK=aC.x; gl_Position=uVP*vec4(aA.xyz+(uX*q.x+uY*q.y)*aA.w,1.); }`;
  const PFS2 = `in vec2 vU; in vec4 vC; flat in float vK; out vec4 o; uniform vec2 uFoc;
void main(){ float a; vec2 p=vU;
  if(vK<.5) a=smoothstep(1.,.35,length(p));
  else if(vK<1.5) a=step(max(abs(p.x),abs(p.y)*1.8),1.);
  else { float t=atan(p.x,p.y), r=length(p); a=smoothstep(.04,-.04,r-.62-.3*cos(t*5.)); }
  a*=vC.a; if(a<.01) discard; float d=1./gl_FragCoord.w; o=vec4(vC.rgb,a); }`;

  const prog = (vs, fs) => {
    const p = gl.createProgram();
    for (const [t, s] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
      const h = gl.createShader(t); gl.shaderSource(h, HEAD + s); gl.compileShader(h);
      if (!gl.getShaderParameter(h, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(h));
      gl.attachShader(p, h);
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) { const a = gl.getActiveUniform(p, i).name.replace('[0]', ''); u[a] = gl.getUniformLocation(p, a); }
    return { p, u };
  };
  const mesh = (data, idx, sizes) => {
    const v = gl.createVertexArray(), b = gl.createBuffer(), e = gl.createBuffer(), st = sizes.reduce((a, c) => a + c) * 4;
    gl.bindVertexArray(v);
    gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, e); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
    let o = 0; sizes.forEach((s, i) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, s, gl.FLOAT, false, st, o); o += s * 4; });
    gl.bindVertexArray(null);
    return { v, b, e, n: idx.length, t: idx instanceof Uint32Array ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT };
  };
  const texOf = (c, flip, mip = true) => {
    const t = gl.createTexture(); upTex(t, c, flip, mip);
    return t;
  };
  const upTex = (t, c, flip, mip) => {
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, !!flip); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, c);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    for (const w of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, w, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mip ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
    if (mip) { gl.generateMipmap(gl.TEXTURE_2D); if (T.aniso) gl.texParameterf(gl.TEXTURE_2D, T.aniso.TEXTURE_MAX_ANISOTROPY_EXT, 4); }
  };

  // Будь-яку форму задаємо формулою відстані
  function solid(f, col, b, cell) {
    const n = [0, 1, 2].map(i => Math.ceil((b[i + 3] - b[i]) / cell) + 3), o = [0, 1, 2].map(i => b[i] - cell);
    const v = new Float32Array(n[0] * n[1] * n[2]);
    let q = 0;
    for (let k = 0; k < n[2]; k++) for (let j = 0; j < n[1]; j++) for (let i = 0; i < n[0]; i++) v[q++] = -f(o[0] + i * cell, o[1] + j * cell, o[2] + k * cell);
    const r = Shape.surfaceNets(v, ...n), d = new Float32Array(r.pos.length * 3), e = cell * .35;
    for (let i = 0; i < r.pos.length / 3; i++) {
      const x = o[0] + r.pos[i * 3] * cell, y = o[1] + r.pos[i * 3 + 1] * cell, z = o[2] + r.pos[i * 3 + 2] * cell;
      const g = [f(x + e, y, z) - f(x - e, y, z), f(x, y + e, z) - f(x, y - e, z), f(x, y, z + e) - f(x, y, z - e)], l = Math.hypot(...g) || 1;
      d.set([x, y, z, g[0] / l, g[1] / l, g[2] / l, ...col(x, y, z)], i * 9);
    }
    return mesh(d, new Uint32Array(r.idx), [3, 3, 3]);
  }
  const box = (x, y, z, a, b, c, r) => { const p = Math.abs(x) - a + r, q = Math.abs(y) - b + r, s = Math.abs(z) - c + r; return Math.hypot(Math.max(p, 0), Math.max(q, 0), Math.max(s, 0)) + Math.min(Math.max(p, q, s), 0) - r; };
  const rgb = h => { const n = parseInt(h.slice(1), 16); return [(n >> 16) / 255, (n >> 8 & 255) / 255, (n & 255) / 255]; };

  const deco = (w, h, s, f) => { const c = document.createElement('canvas'); c.width = w * s; c.height = h * s; const g = c.getContext('2d'); g.scale(s, s); f(g); return texOf(c); };
  const label = () => deco(4.8, 2, 90, g => { const s = tr('eraser'); g.fillStyle = 'rgba(255,255,255,.92)'; g.font = `700 ${s.length > 5 ? .7 : .78}px Arial`; g.textAlign = 'center'; g.fillText(s, 2.4, 1.28); });
  function relabel() { gl.deleteTexture(props[0].t); props[0].t = label(); }

  function buildProps() {
    const red = rgb('#d6453c'), blue = rgb('#2f62ae');
    const er = solid((x, y, z) => box(x - y * .35, y, z, 2.05, .62, .92, .2), x => x > .35 ? blue : red, [-2.6, -.7, -1, 2.6, .7, 1], .1);
    const hex = (y, z, r) => { const a = Math.abs(y), b = Math.abs(z); return Math.max(b, b * .5 + a * .866) - r; };
    const wood = rgb('#e9c48e'), dark = rgb('#26262c');
    const pencil = c => solid((x, y, z) => Math.max(hex(y, z, .36), Math.hypot(y, z) - (8.2 - x) * .2, -8 - x) - .02,
      (x, y, z) => x > 7.75 ? dark : Math.hypot(y, z) > (8.17 - x) * .2 - .035 && x > 5.6 && hex(y, z, .36) < -.03 ? wood : x < -7.4 ? rgb('#f2f2f2') : c, [-8.1, -.45, -.45, 8.3, .45, .45], .08);
    const felt = c => solid((x, y, z) => { const r = Math.hypot(y, z); return Math.min(Math.max(r - (x > 2.2 ? .56 : .5), Math.abs(x) - 6.4) - .06, Math.max(r - .3, Math.abs(x + 6.6) - .35) - .04); },
      x => x > 2.2 || x < -6.3 ? c : [.95, .95, .96], [-7.1, -.7, -.7, 6.6, .7, .7], .11);
    const rul = solid((x, y, z) => box(x, y, z, 15.6, .11, 1.6, .06), () => rgb('#f0c67c'), [-15.7, -.2, -1.7, 15.7, .2, 1.7], .2);
    const rt = deco(31.2, 3.2, 62, g => {
      g.fillStyle = '#2a2320'; g.textAlign = 'center'; g.font = '600 .72px Arial';
      for (let i = 0; i <= 300; i++) { const x = .6 + i / 10, l = i % 10 === 0 ? .78 : i % 5 === 0 ? .56 : .34; g.fillRect(x - .013, 3.2 - l, i % 10 ? .022 : .032, l); if (i % 10 === 0) g.fillText(i / 10, x, 2.1); }
    });
    props = [
      { n: 'eraser', m: er, gl: .15, dec: [4.8, 2], t: label() },
      { n: 'ruler', m: rul, gl: .8, dec: [31.2, 3.2], t: rt, M: M4.ty(-7.4, -.47, -13.4, .035) },
      { m: pencil(rgb('#1b8f86')), gl: .8, M: M4.ty(12.6, -.23, 2.2, 1.32) },
      { m: felt(rgb('#e8620c')), gl: 1, M: M4.ty(16.2, .02, -3.4, 1.86) },
      { m: felt(rgb('#7a35c4')), gl: 1, M: M4.ty(19.2, .02, 3.6, 1.15) },
      { m: felt(rgb('#1f8f4d')), gl: 1, M: M4.ty(-3, .02, 14.6, 3.36) },
    ];
    const penM = solid((x, y, z) => { const q = Math.hypot(x, z); return Math.min(Math.max(q - .5, -(y - 1.5), y - 13) - .06, Math.max(q - .27, Math.abs(y - 1.05) - .5) - .03, Math.max(q - .05 - y * .32, Math.abs(y - .4) - .36) - .02); },
      (x, y) => y < .68 || (y > 3 && y < 4.4) || y > 12.4 ? [-1, 0, 0] : [.95, .95, .97], [-.62, -.05, -.62, .62, 13.2, .62], .12);
    props.push({ n: 'pen', m: penM, gl: 1, hide: true });
    const v = [], id = [], quad = (a, b, c, d, n, k) => { const o = v.length / 9; for (const p of [a, b, c, d]) v.push(...p, ...n, k, 0, 0); id.push(o, o + 1, o + 2, o, o + 2, o + 3); };
    const { x0, x1, z0, z1, h } = PAGE;
    quad([-260, -h, 90], [260, -h, 90], [260, -h, -320], [-260, -h, -320], [0, 1, 0], 0);
    quad([x0, 0, z1], [x1, 0, z1], [x1, 0, z0], [x0, 0, z0], [0, 1, 0], 1);
    quad([x0, -h, z1], [x1, -h, z1], [x1, 0, z1], [x0, 0, z1], [0, 0, 1], 2);
    quad([x1, -h, z1], [x1, -h, z0], [x1, 0, z0], [x1, 0, z1], [1, 0, 0], 2);
    quad([x0, -h, z0], [x0, -h, z1], [x0, 0, z1], [x0, 0, z0], [-1, 0, 0], 2);
    quad([x1, -h, z0], [x0, -h, z0], [x0, 0, z0], [x1, 0, z0], [0, 0, -1], 2);
    pageMesh = mesh(new Float32Array(v), new Uint16Array(id), [3, 3, 3]);
  }

  // R: чотири октави, G: одна; плитка 16×16 клітинок
  function noiseTex() {
    const n = 256, d = new Uint8Array(n * n * 4), lat = m => { const a = new Float32Array(m * m); for (let i = 0; i < a.length; i++) a[i] = Math.random(); return a; };
    const oc = [16, 32, 64, 128].map(m => [m, lat(m)]), g = lat(16), s = t => t * t * (3 - 2 * t);
    const at = (a, m, x, y) => { const i = Math.floor(x), j = Math.floor(y), u = s(x - i), v = s(y - j), q = (p, r) => a[(r % m) * m + p % m]; return (q(i, j) * (1 - u) + q(i + 1, j) * u) * (1 - v) + (q(i, j + 1) * (1 - u) + q(i + 1, j + 1) * u) * v; };
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      let v = 0, k = .5; for (const [m, a] of oc) { v += k * at(a, m, x / n * m, y / n * m); k /= 2; }
      const o = (y * n + x) * 4; d[o] = v * 255; d[o + 1] = at(g, 16, x / n * 16, y / n * 16) * 255; d[o + 3] = 255;
    }
    T.noise = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, T.noise); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, n, n, 0, gl.RGBA, gl.UNSIGNED_BYTE, d); gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  }

  function init(canvas) {
    cv = canvas;
    gl = cv.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance' });
    if (!gl) return false;
    T.aniso = gl.getExtension('EXT_texture_filter_anisotropic'); tq = gl.getExtension('EXT_disjoint_timer_query_webgl2');
    P.crit = prog(CVS, LIGHT + CFS); P.critS = prog(CVS, 'void main(){}');
    P.prop = prog(SVS, LIGHT + PFS); P.propS = prog(SVS, 'void main(){}'); P.page = prog(SVS, LIGHT + GFS);
    P.ao = prog(QVS, LIGHT + AFS); P.dof = prog(QVS, DFS); P.fin = prog(QVS, FFS); P.part = prog(PVS, PFS2);
    noiseTex(); buildProps();
    T.sh = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, T.sh);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, SH, SH);
    for (const [a, b] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE], [gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL]]) gl.texParameteri(gl.TEXTURE_2D, a, b);
    FB.sh = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, FB.sh);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, T.sh, 0); gl.drawBuffers([gl.NONE]);
    { const t = gl.createTexture(), f = gl.createFramebuffer(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, 180, 126);
      for (const [a, b] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, a, b);
      gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); FB.ao = { f, t }; }
    partVao = gl.createVertexArray(); partBuf = gl.createBuffer(); gl.bindVertexArray(partVao); gl.bindBuffer(gl.ARRAY_BUFFER, partBuf); gl.bufferData(gl.ARRAY_BUFFER, 240 * 40, gl.DYNAMIC_DRAW);
    [[4, 0], [4, 16], [2, 32]].forEach(([n, o], i) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, 40, o); gl.vertexAttribDivisor(i, 1); });
    gl.bindVertexArray(null);
    FB.e = gl.createVertexArray();
    // камера сонця
    const z = SUN, up = [0, 0, -1], x = norm(cross(up, z)), y = cross(z, x);
    const lvp = M4.mul(M4.ortho(-23, 23, -17, 17, -50, 50), M4.view([-4, 1, 0], x, y, z));
    shm = { vp: lvp, sm: M4.mul(new Float32Array([.5, 0, 0, 0, 0, .5, 0, 0, 0, 0, .5, 0, .5, .5, .5, 1]), lvp) };
    return true;
  }
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const norm = a => { const l = Math.hypot(...a); return a.map(v => v / l); };

  function resize() {
    const r = cv.getBoundingClientRect(), d = Math.min(window.devicePixelRatio || 1, r.width < 700 ? 1.75 : 2) * sq;
    const w = Math.max(2, Math.round(r.width * d)), h = Math.max(2, Math.round(r.height * d));
    // Схована рамка має розмір 0×0. Її не міряємо, інакше камера відлетить у нескінченність.
    if (r.width > 1 && r.height > 1) aspect = r.width / r.height; else if (bw) return;
    if (w === bw && h === bh) return;
    bw = w; bh = h; cv.width = w; cv.height = h;
    for (const k of ['ms', 'full', 'half']) if (FB[k]) { gl.deleteFramebuffer(FB[k].f); (FB[k].r || []).forEach(a => gl.deleteRenderbuffer(a)); if (FB[k].t) gl.deleteTexture(FB[k].t); }
    const n = Math.min(aa, gl.getParameter(gl.MAX_SAMPLES)), z = gl.createRenderbuffer(), rb = (r, fmt) => { gl.bindRenderbuffer(gl.RENDERBUFFER, r); if (n) gl.renderbufferStorageMultisample(gl.RENDERBUFFER, n, fmt, w, h); else gl.renderbufferStorage(gl.RENDERBUFFER, fmt, w, h); };
    rb(z, gl.DEPTH_COMPONENT24); FB.ms = null;
    if (n) {
      const f = gl.createFramebuffer(), c = gl.createRenderbuffer(); rb(c, gl.RGBA8); gl.bindFramebuffer(gl.FRAMEBUFFER, f);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, c); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, z);
      FB.ms = { f, r: [c, z] };
    }
    for (const [k, a, b] of [['full', w, h], ['half', w >> 1, h >> 1]]) {
      const t = gl.createTexture(), q = gl.createFramebuffer();
      gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, a, b);
      for (const e of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, e, gl.LINEAR);
      for (const e of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, e, gl.CLAMP_TO_EDGE);
      gl.bindFramebuffer(gl.FRAMEBUFFER, q); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
      FB[k] = { f: q, t, w: a, h: b };
      if (k === 'full' && !n) { gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, z); FB.full.r = [z]; }
    }
  }

  function camera() {
    const cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch), sy = Math.sin(cam.yaw), cy = Math.cos(cam.yaw);
    const z = [sy * cp, sp, cy * cp], x = [cy, 0, -sy], y = cross(z, x);
    eye = [0, 1, 2].map(i => cam.t[i] + z[i] * cam.dist);
    vp = M4.mul(M4.persp(cam.fov, aspect, Math.max(.5, cam.dist * .12), cam.dist * 4 + 260), M4.view(eye, x, y, z)); ivp = M4.inv(vp);
    cam.x = x; cam.y = y; cam.z = z;
  }
  const unproj = (nx, ny, nz) => { const q = [nx, ny, nz, 1], o = [0, 0, 0, 0]; for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) o[r] += ivp[c * 4 + r] * q[c]; return [o[0] / o[3], o[1] / o[3], o[2] / o[3]]; };
  function ray(px, py) {
    const r = cv.getBoundingClientRect(), x = (px - r.left) / r.width * 2 - 1, y = 1 - (py - r.top) / r.height * 2;
    const a = unproj(x, y, -1), b = unproj(x, y, 1);
    return { o: a, d: norm([b[0] - a[0], b[1] - a[1], b[2] - a[2]]) };
  }
  function toScreen(p) {
    const o = [0, 1, 3].map(r => vp[r] * p[0] + vp[4 + r] * p[1] + vp[8 + r] * p[2] + vp[12 + r]), r = cv.getBoundingClientRect();
    return [r.left + (o[0] / o[2] * .5 + .5) * r.width, r.top + (.5 - o[1] / o[2] * .5) * r.height, o[2]];
  }

  const bind = (u, t, n) => { gl.activeTexture(gl.TEXTURE0 + n); gl.bindTexture(gl.TEXTURE_2D, t); gl.uniform1i(u, n); };
  function useLit(p, blobs, foc) {
    gl.useProgram(p.p); const u = p.u;
    gl.uniformMatrix4fv(u.uVP, false, vp); gl.uniform3fv(u.uSun, SUN); gl.uniform3fv(u.uEye, eye); gl.uniformMatrix4fv(u.uSM, false, shm.sm);
    gl.uniform1f(u.uT, W.t); gl.uniform2fv(u.uFoc, foc); bind(u.uShadow, T.sh, 7); bind(u.uNz, T.noise, 6);
    if (u.uNB) { gl.uniform1i(u.uNB, blobs.length / 4); if (blobs.length) gl.uniform4fv(u.uBlob, blobs); }
  }
  function drawCrit(c, p) {
    const u = p.u, b = c.b, k = TAU / Math.max(2.4, b.W * .8);
    if (!c.g) return;
    gl.uniformMatrix4fv(u.uM, false, c.M); if (u.uNM) gl.uniformMatrix3fv(u.uNM, false, c.N);
    if (b.limbs.length) { gl.uniform2fv(u.uR, c.uR); gl.uniform4fv(u.uD, c.uD); }
    gl.uniform4f(u.uBody, c.infl, b.type === 'worm' ? c.wv * Math.min(1.1, b.H * .55) : 0, k, -W.beat * TAU * b.fwd);
    gl.uniform1fv(u.uER, c.g.er); gl.uniform4f(u.uEye2, c.eyeS, lerp(1.2, -1.15, c.lid), 0, 0);
    if (u.uTex) {
      bind(u.uTex, c.g.tex, 0); gl.uniform4fv(u.uUV, b.uv); gl.uniform3fv(u.uCol, c.g.col); gl.uniform4f(u.uLook, c.look[0], c.look[1], c.pup, 0);
      const m = b.mouth; gl.uniform4f(u.uMouth, m ? m.x : 0, m ? m.y : 0, m && c.eyeS > .3 ? m.w : 0, 1);
      gl.uniform2f(u.uTalk, c.talk > 0 ? .25 + .75 * Math.abs(Math.sin(W.t * 19 + c.id)) : c.mode === 'held' ? .7 : 0, 0);
    }
    gl.bindVertexArray(c.g.m.v); gl.drawElements(gl.TRIANGLES, c.g.m.n, c.g.m.t, 0);
  }
  function upload(c) {
    const b = c.b, f = rgb(b.col.fill), er = new Float32Array(Shape.MAX_EYES); b.eyes.forEach((e, i) => er[i] = e.r);
    c.g = { m: mesh(b.V, b.I, [3, 3, 4]), tex: texOf(b.tex, true), col: f.map(v => Math.pow(v, 2.2)), er };
  }
  function drop(c) { if (!c.g) return; gl.deleteVertexArray(c.g.m.v); gl.deleteBuffer(c.g.m.b); gl.deleteBuffer(c.g.m.e); gl.deleteTexture(c.g.tex); c.g = null; }

  // справжній час відеокарти, якщо браузер його показує
  function clock() {
    while (tqs.length && gl.getQueryParameter(tqs[0], gl.QUERY_RESULT_AVAILABLE)) {
      const q = tqs.shift(), ms = gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6; gl.deleteQuery(q);
      if (!gl.getParameter(tq.GPU_DISJOINT_EXT) && ms > 0 && ms < 500) gpu = gpu ? gpu + (ms - gpu) * .1 : ms;
    }
    if (tqs.length > 5) return null;
    const q = gl.createQuery(); gl.beginQuery(tq.TIME_ELAPSED_EXT, q); return q;
  }

  function frame() {
    resize(); camera(); const tm = tq && clock();
    const E = W.eraser; props[0].M = M4.ty(E.x, .62 + E.y + W.ground(E.x, E.z), E.z, E.yaw); if (W.ruler) props[1].M = M4.ty(...W.ruler);
    { const p = props[props.length - 1], q = W.pen; p.hide = !q || !q.show; if (!p.hide) { const y = norm([.52, 1, .34]), x = norm(cross(y, [0, 0, 1])), z = cross(x, y); p.M = new Float32Array([...x, 0, ...y, 0, ...z, 0, q.x, q.y, q.z, 1]); } }
    // тінь
    gl.bindFramebuffer(gl.FRAMEBUFFER, FB.sh); gl.viewport(0, 0, SH, SH); gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.disable(gl.BLEND); gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1.6, 3); gl.disable(gl.CULL_FACE);
    gl.useProgram(P.critS.p); gl.uniformMatrix4fv(P.critS.u.uVP, false, shm.vp); for (const c of W.crits) if (c.infl > .1) drawCrit(c, P.critS);
    gl.useProgram(P.propS.p); gl.uniformMatrix4fv(P.propS.u.uVP, false, shm.vp);
    for (const p of props) { if (p.hide) continue; gl.uniformMatrix4fv(P.propS.u.uM, false, p.M); gl.bindVertexArray(p.m.v); gl.drawElements(gl.TRIANGLES, p.m.n, p.m.t, 0); }
    gl.uniformMatrix4fv(P.propS.u.uM, false, M4.ty(0, 0, 0)); gl.bindVertexArray(pageMesh.v); gl.drawElements(gl.TRIANGLES, 30, pageMesh.t, 12);
    gl.disable(gl.POLYGON_OFFSET_FILL);

    // сцена
    const blobs = [], foc = [cam.focus || cam.dist, cam.blur];
    for (const c of W.crits.slice(-16)) { const s = c.b.type === 'fly' ? .8 : 1, m = c.at(0, c.b.core[1], 0); blobs.push(m[0], m[2], Math.min(c.b.R * c.k, 1.9) * .95 * s * Math.max(.1, c.infl) * c.scale, m[1] * .8); }
    { const y = .7 + E.y + W.ground(E.x, E.z); blobs.push(E.x - Math.cos(E.yaw), E.z + Math.sin(E.yaw), .75, y, E.x + Math.cos(E.yaw), E.z - Math.sin(E.yaw), .75, y); }
    const bl = new Float32Array(blobs);
    gl.disable(gl.DEPTH_TEST); gl.bindFramebuffer(gl.FRAMEBUFFER, FB.ao.f); gl.viewport(0, 0, 180, 126); gl.useProgram(P.ao.p); gl.uniform1i(P.ao.u.uNB, bl.length / 4); gl.uniform4fv(P.ao.u.uBlob, bl); gl.bindVertexArray(FB.e); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.enable(gl.DEPTH_TEST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, (FB.ms || FB.full).f); gl.viewport(0, 0, bw, bh); gl.clearColor(.5, .35, .2, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.enable(gl.CULL_FACE);
    // спершу те, що ближче: закритий папір відеокарта вже не малюватиме
    let u; useLit(P.crit, bl, foc); for (const c of W.crits) drawCrit(c, P.crit);
    useLit(P.prop, bl, foc); u = P.prop.u;
    for (const p of props) { if (p.hide) continue; gl.uniformMatrix4fv(u.uM, false, p.M); gl.uniform1f(u.uGl, p.gl); if (p.n === 'pen') gl.uniform3fv(u.uTint, rgb(INKS[W.pen.c].ink)); gl.uniform4f(u.uDec, p.dec ? p.dec[0] : 0, p.dec ? p.dec[1] : 1, 0, 0); if (p.t) bind(u.uTex, p.t, 0); gl.bindVertexArray(p.m.v); gl.drawElements(gl.TRIANGLES, p.m.n, p.m.t, 0); }
    useLit(P.page, bl, foc); u = P.page.u; bind(u.uAo, FB.ao.t, 5);
    bind(u.uInk, Page.tInk, 0); bind(u.uDraw, Page.tDraw, 1); gl.uniform4f(u.uDrawR, Page.D.x, Page.D.z, Page.D.w, Page.D.h); gl.uniform1f(u.uFade, Page.fade);
    gl.uniformMatrix4fv(u.uM, false, M4.ty(0, 0, 0)); gl.bindVertexArray(pageMesh.v); gl.drawElements(gl.TRIANGLES, pageMesh.n, pageMesh.t, 0);
    gl.disable(gl.CULL_FACE);
    // частинки
    if (W.parts.length) {
      const n = Math.min(240, W.parts.length), d = new Float32Array(n * 10);
      for (let i = 0; i < n; i++) { const q = W.parts[i], k = q.t / q.ttl; d.set([q.x, q.y, q.z, q.s * (q.k ? 1 : .6 + k), q.c[0], q.c[1], q.c[2], q.k ? Math.min(1, (1 - k) * 3) : (1 - k) * .55, q.k, q.rot], i * 10); }
      gl.useProgram(P.part.p); u = P.part.u; gl.uniformMatrix4fv(u.uVP, false, vp); gl.uniform3fv(u.uX, cam.x); gl.uniform3fv(u.uY, cam.y);
      gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE); gl.depthMask(false);
      gl.bindBuffer(gl.ARRAY_BUFFER, partBuf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, d); gl.bindVertexArray(partVao); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n);
      gl.depthMask(true); gl.disable(gl.BLEND);
    }
    if (FB.ms) { gl.bindFramebuffer(gl.READ_FRAMEBUFFER, FB.ms.f); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, FB.full.f); gl.blitFramebuffer(0, 0, bw, bh, 0, 0, bw, bh, gl.COLOR_BUFFER_BIT, gl.NEAREST); }
    // різкість
    gl.disable(gl.DEPTH_TEST); gl.bindVertexArray(FB.e);
    const mx = bh * .02;
    gl.bindFramebuffer(gl.FRAMEBUFFER, FB.half.f); gl.viewport(0, 0, FB.half.w, FB.half.h); gl.useProgram(P.dof.p); bind(P.dof.u.uC, FB.full.t, 0);
    gl.uniform2f(P.dof.u.uPx, 1 / bw, 1 / bh); gl.uniform2f(P.dof.u.uB, mx, mx * mx / 84); gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, bw, bh); gl.useProgram(P.fin.p); u = P.fin.u; bind(u.uC, FB.full.t, 0); bind(u.uB, FB.half.t, 1);
    gl.uniform1f(u.uT, W.t); gl.uniform1f(u.uV, .3); gl.uniform2f(u.uPx, FB.ms ? 0 : 1 / bw, 1 / bh); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.bindVertexArray(null);
    if (tm) { gl.endQuery(tq.TIME_ELAPSED_EXT); tqs.push(tm); }
  }

  // скільки мілісекунд іде на кадр насправді
  function probe(n = 3) { const px = new Uint8Array(4), sync = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); frame(); sync(); const t = performance.now(); for (let i = 0; i < n; i++) { frame(); sync(); } return (performance.now() - t) / n; }

  return { init, frame, probe, relabel, ray, toScreen, upload, drop, texOf, upTex, rgb, camera, resize, get aspect() { return aspect; }, get canvas() { return cv; }, get gpu() { return gpu; }, set samples(n) { aa = n; bw = 0; }, set quality(q) { sq = q; gpu = 0; }, get quality() { return sq; }, get gl() { return gl; } };
})();
