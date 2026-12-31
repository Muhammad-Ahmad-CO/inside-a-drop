// All GLSL for INSIDE A DROP. Written as GLSL ES 1.0 style; three.js
// translates it for WebGL2. Colors are authored in linear space and
// tone-mapped + gamma-corrected once, in the final post pass.

export const COMMON = /* glsl */ `
#define PI 3.14159265359
float hash12(vec2 p){ vec3 p3=fract(vec3(p.xyx)*.1031); p3+=dot(p3,p3.yzx+33.33); return fract((p3.x+p3.y)*p3.z); }
float hash13(vec3 p3){ p3=fract(p3*.1031); p3+=dot(p3,p3.zyx+31.32); return fract((p3.x+p3.y)*p3.z); }
float vnoise(vec3 x){
  vec3 i=floor(x); vec3 f=fract(x); f=f*f*(3.-2.*f);
  return mix(mix(mix(hash13(i),hash13(i+vec3(1,0,0)),f.x),mix(hash13(i+vec3(0,1,0)),hash13(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(hash13(i+vec3(0,0,1)),hash13(i+vec3(1,0,1)),f.x),mix(hash13(i+vec3(0,1,1)),hash13(i+vec3(1,1,1)),f.x),f.y),f.z);
}
float fbm(vec3 p){ float a=.5,s=0.; for(int i=0;i<4;i++){ s+=a*vnoise(p); p=p*2.03+vec3(1.7,9.2,3.1); a*=.5; } return s; }
vec3 wrapPos(vec3 p, vec3 c, float S){ return c + mod(p - c + 0.5*S, S) - 0.5*S; }
`;

// Shared dawn sky (Sindh after rain): gradient, low sun, wet ground.
export const SKY = /* glsl */ `
uniform vec3 uSun;
vec3 skyBase(vec3 d){
  float h = d.y;
  vec3 zen = vec3(0.03,0.04,0.13);
  vec3 mid = vec3(0.30,0.17,0.25);
  vec3 hor = vec3(1.05,0.56,0.30);
  vec3 c = mix(hor, mid, smoothstep(0.0,0.16,h));
  c = mix(c, zen, smoothstep(0.05,0.34,h));
  float sd = max(dot(d,uSun),0.);
  c += vec3(1.0,0.55,0.25)*pow(sd,6.)*0.55;
  c += vec3(1.0,0.80,0.55)*pow(sd,60.)*1.4;
  c += vec3(1.0,0.92,0.78)*smoothstep(0.9993,0.9997,sd)*8.;
  // ground: flat wet plain of Sindh, faint mirror of the sky
  vec3 ground = mix(vec3(0.20,0.10,0.07), vec3(0.015,0.02,0.018), smoothstep(0.0,-0.18,h));
  ground += hor*0.25*pow(max(dot(normalize(vec3(d.x,-d.y,d.z)),uSun),0.),20.);
  if(h<0.){
    // standing rainwater in the fields holds a dim copy of the dawn sky
    vec2 gp = d.xz/(0.02-h);
    float wet = smoothstep(0.5,0.68, vnoise(vec3(gp.x*0.35, gp.y*1.4, 3.7)))*smoothstep(-0.2,-0.006,h);
    float mh = -h;
    vec3 ms = mix(hor, mid, smoothstep(0.0,0.16,mh));
    ms = mix(ms, zen, smoothstep(0.05,0.34,mh));
    ms += vec3(1.0,0.6,0.3)*pow(max(dot(normalize(vec3(d.x,mh,d.z)),uSun),0.),40.)*1.3;
    ground = mix(ground, ms*0.5, wet*0.75);
  }
  c = mix(c, ground, smoothstep(0.0,-0.012,h));
  c += hor*exp(-abs(h)*22.)*0.12;
  return c;
}
`;

// ---------------------------------------------------------------- background
export const bgVert = /* glsl */ `
varying vec2 vNdc;
void main(){ vNdc = position.xy; gl_Position = vec4(position.xy, 0.99999, 1.); }
`;

export const bgFrag = /* glsl */ `
${COMMON}
${SKY}
uniform mat4 uInvProj; uniform mat4 uCamWorld;
uniform float uTime, uOcean, uDeep, uDawn, uPulse, uNucGlow, uRays, uStorm, uRain;
uniform vec3 uNucDir, uLight;
varying vec2 vNdc;

vec3 ajrak(vec2 uv){
  vec2 g = fract(uv)-0.5; float r=length(g); float a=atan(g.y,g.x);
  float star   = smoothstep(0.022,0.0,abs(r-(0.27+0.05*cos(a*8.))));
  float petals = smoothstep(0.02,0.0, r-(0.19*pow(abs(cos(a*4.)),0.6)));
  float inner  = smoothstep(0.012,0.0,abs(r-0.09));
  float dotc   = smoothstep(0.035,0.02,r);
  float lattice= smoothstep(0.018,0.0,abs(abs(g.x)+abs(g.y)-0.5));
  float corner = smoothstep(0.07,0.05,length(abs(g)-0.5));
  vec3 crimson = vec3(0.85,0.10,0.10), indigo = vec3(0.18,0.20,0.75), white = vec3(1.0,0.92,0.82);
  return crimson*(lattice*0.9+petals*0.35) + indigo*star + white*(inner*0.6+dotc+corner*0.7);
}

float frond(vec2 q, vec2 c, float ang, float L, float th, float droop){
  vec2 dir = vec2(cos(ang), sin(ang));
  vec2 dd = q-c;
  float s0 = dot(dd,dir);
  if(s0<0.||s0>L) return 0.;
  float t = s0/L;
  // the frond arches out, then hangs under its own weight (droop in world down)
  vec2 r = dd - dir*s0 + vec2(0., droop*t*t*L);
  float w = th*sin(PI*pow(t,0.55))*(0.7+0.3*abs(sin(t*70.))) + 0.0003;
  return 1.-smoothstep(w-0.0007, w+0.0007, length(r));
}
float palm(vec2 q, float x0, float h, float s){
  float lean = 0.10*s;
  float tx = x0 + lean*q.y + 0.004*s*sin(q.y/h*3.);
  float tw = (0.0024 - 0.0009*q.y/h)*s + 0.0004;
  float trunk = (1.-smoothstep(tw-0.0006, tw+0.0006, abs(q.x-tx))) * step(q.y, h) * step(-0.01, q.y);
  vec2 c = vec2(x0 + lean*h, h);
  float f = 0.;
  for(int k=0;k<9;k++){
    float fk = float(k)/8.;
    float ang = mix(0.05, 3.09, fk) + 0.035*sin(uTime*0.6+float(k));
    float L = (0.046 + 0.01*sin(float(k)*2.3))*s;
    f = max(f, frond(q, c, ang, L, 0.0042*s, 0.55 + 0.6*abs(cos(ang))));
  }
  f = max(f, 1.-smoothstep(0.004*s, 0.0055*s, length((q-c)*vec2(1.,1.4))));
  return max(trunk, f);
}

void main(){
  vec4 c4 = uInvProj * vec4(vNdc, 1., 1.);
  vec3 d = normalize(mat3(uCamWorld) * (c4.xyz / c4.w));

  // the void: near black with one distant warm light
  float l = max(dot(d,uLight),0.);
  vec3 col = vec3(0.003,0.005,0.011)*(0.7+0.3*d.y) + vec3(1.0,0.62,0.32)*(pow(l,400.)*0.8 + pow(l,12.)*0.02);

  // inner ocean
  vec3 oc = mix(vec3(0.0,0.012,0.032), vec3(0.02,0.13,0.18), smoothstep(-0.6,0.95,d.y));
  float phi = atan(d.x, d.z);
  float up = smoothstep(-0.25,0.85,d.y);
  float rays = vnoise(vec3(phi*9., uTime*0.07, 1.)) * vnoise(vec3(phi*23., -uTime*0.05, 4.));
  rays = pow(rays*1.7, 2.2);
  oc += vec3(0.30,0.65,0.75)*rays*0.22*up*uRays;
  float sh = fbm(vec3(d.xz/(d.y+1.2)*7., uTime*0.25));
  oc += vec3(0.25,0.6,0.7)*pow(max(d.y,0.),5.)*(0.25+0.6*sh)*uRays;
  vec3 deep = vec3(0.0,0.004,0.012) + vec3(0.02,0.03,0.09)*uPulse*0.35*(0.6+0.4*d.y);
  oc = mix(oc, deep, uDeep);
  float nd = max(dot(d,uNucDir),0.);
  oc += vec3(1.0,0.5,0.22)*(pow(nd,24.)*0.16 + pow(nd,6.)*0.012)*uNucGlow;
  col = mix(col, oc, uOcean);

  // dawn over Sindh, with ajrak light printed across the sky
  if(uDawn > 0.001){
    vec3 sky = skyBase(d);
    float h = d.y;
    vec2 suv = d.xz/(h+0.32)*1.1;
    float ca = cos(0.785), sa = sin(0.785);
    suv = mat2(ca,-sa,sa,ca)*suv + vec2(0., uTime*0.01);
    vec3 aj = ajrak(suv*2.2);
    float sd = max(dot(d,uSun),0.);
    float ajMask = smoothstep(0.06,0.3,h)*(1.-pow(sd,3.)*0.85);
    sky += aj*ajMask*0.06 + aj*ajMask*sky*0.9;
    // horizon silhouettes: low scrub line and a few date palms
    if(abs(h)<0.2){
      float ph = atan(d.x,-d.z);
      vec2 q = vec2(ph, h);
      float scrub = step(h, 0.004 + 0.007*vnoise(vec3(ph*40.,0.,0.)) + 0.004*vnoise(vec3(ph*130.,2.,0.)));
      float p = palm(q, 0.50, 0.052, 0.85);
      p = max(p, palm(q, 0.585, 0.038, 0.65));
      p = max(p, palm(q, 0.66, 0.045, 0.7));
      p = max(p, palm(q,-0.55, 0.040, 0.6));
      float sil = max(scrub*step(-0.002,h), p);
      sky = mix(sky, vec3(0.025,0.018,0.03)+sky*0.08, sil);
    }
    col = mix(col, sky, uDawn);
  }

  // monsoon sky over Sindh: heavy cloud, light breaking, rain
  if(uStorm > 0.001){
    float h = d.y;
    vec3 sc = mix(vec3(0.15,0.19,0.25), vec3(0.025,0.045,0.09), smoothstep(-0.1,0.65,h));
    sc = mix(vec3(0.07,0.08,0.07), sc, smoothstep(-0.35,0.02,h));
    vec2 cuv = d.xz/(abs(h)+0.45);
    float cl = fbm(vec3(cuv*1.6 + vec2(uTime*0.03,0.), 2.7));
    float cl2 = fbm(vec3(cuv*3.4 - vec2(uTime*0.05,0.), 8.1));
    float cloud = smoothstep(0.32,0.75,cl*0.7+cl2*0.45) * smoothstep(-0.05,0.25,h);
    sc = mix(sc, vec3(0.035,0.055,0.095), cloud*0.9);
    sc += vec3(0.55,0.62,0.72)*pow(smoothstep(0.55,0.95,cl2),2.)*0.22*smoothstep(0.,0.4,h);
    float sd2 = max(dot(d, normalize(vec3(-0.45,0.55,-0.6))),0.);
    sc += vec3(0.9,0.75,0.55)*(pow(sd2,18.)*0.35 + pow(sd2,90.)*0.8)*(1.-cloud*0.75);
    if(uRain > 0.001){
      vec2 ruv = vec2(vNdc.x*1.4 + vNdc.y*0.35, vNdc.y);
      float colId = floor(ruv.x*42.);
      float speed = 2.2 + hash12(vec2(colId,3.))*2.4;
      float yy = fract(ruv.y*1.6 + uTime*speed + hash12(vec2(colId,7.))*7.);
      float streak = smoothstep(0.02,0.0,abs(fract(ruv.x*42.)-0.5)/42.*8.) * smoothstep(0.0,0.12,yy)*smoothstep(0.85,0.45,yy);
      sc += vec3(0.65,0.8,0.95)*streak*uRain*(0.10+0.22*hash12(vec2(colId,11.)));
    }
    col = mix(col, sc, clamp(uStorm,0.,1.)*(1.-uDawn*0.55));
  }
  gl_FragColor = vec4(col,1.);
}
`;

// --------------------------------------------------------------------- drop
export const dropVert = /* glsl */ `
${COMMON}
uniform float uTime, uForm, uScale, uSquash, uWobble, uDawn, uTear, uStretch;
varying vec3 vWP, vN, vObj;
void main(){
  vec3 p = position;
  float st = 1.-uForm;
  p.y += max(p.y,0.)*st*1.1;
  p.xz *= 1. - max(p.y,0.)*st*0.35;
  // true teardrop: round belly, tapering point above
  float ty = clamp(p.y, 0., 1.);
  float taper = mix(1., pow(max(1.-ty,0.), 0.5)*0.9 + 0.1, uTear*step(0.,p.y));
  p.xz *= taper;
  p.y += ty*ty*0.55*uTear;
  p.y *= 1. + 0.3*uStretch; p.xz /= 1. + 0.13*uStretch;
  float w = vnoise(position*1.6 + vec3(0.,uTime*0.5,uTime*0.3)) - 0.5;
  p += normal*w*0.06*uWobble;
  p.y *= uSquash*mix(1.,0.86,uDawn); p.xz /= sqrt(uSquash); p.xz *= mix(1.,1.05,uDawn);
  p.y = mix(p.y, -0.8 + max(p.y+0.8, (p.y+0.8)*0.2), uDawn);
  p *= uScale;
  vObj = position;
  vN = normalize(mat3(modelMatrix)*normal);
  vec4 wp = modelMatrix*vec4(p,1.);
  vWP = wp.xyz;
  gl_Position = projectionMatrix*viewMatrix*wp;
}
`;

export const dropFrag = /* glsl */ `
${COMMON}
${SKY}
uniform float uTime, uForm, uDawn, uOpacity, uRipple, uSkin, uStorm, uLeaf;
uniform vec3 uLight;
varying vec3 vWP, vN, vObj;
const vec3 WARM = vec3(1.0,0.62,0.32);
vec3 voidEnv(vec3 d){
  float l = max(dot(d,uLight),0.);
  // faint far bokeh so the lens has something to bend
  float bk = smoothstep(0.78,0.95,vnoise(d*7.+vec3(3.1,1.7,0.)))*0.05 + smoothstep(0.86,0.97,vnoise(d*15.+vec3(9.,2.,5.)))*0.04;
  return vec3(0.004,0.007,0.014)*(0.6+0.4*d.y) + vec3(0.25,0.55,0.7)*bk
       + WARM*(pow(l,120.)*7. + pow(l,8.)*0.12) + vec3(0.08,0.22,0.32)*pow(max(d.y,0.),3.)*0.05;
}
vec3 dawnEnv(vec3 d){
  vec3 s = skyBase(d);
  vec3 leafC = vec3(0.03,0.085,0.025)*(1.+1.5*pow(max(dot(normalize(vec3(d.x,-d.y,d.z)),uSun),0.),4.));
  s = mix(s*mix(0.55,0.8,smoothstep(-0.1,0.3,d.y)), leafC, smoothstep(0.2,-0.45,d.y));
  return s;
}
vec3 stormEnv(vec3 d){
  vec3 c = mix(vec3(0.03,0.05,0.07), vec3(0.16,0.26,0.38), smoothstep(-0.2,0.8,d.y));
  float cl = fbm(vec3(d.xz/(abs(d.y)+0.5)*2.2, 4.2));
  c = mix(c, vec3(0.06,0.09,0.14), smoothstep(0.4,0.8,cl)*smoothstep(-0.1,0.4,d.y)*0.8);
  float sd = max(dot(d, normalize(vec3(-0.45,0.55,-0.6))),0.);
  c += vec3(1.0,0.82,0.6)*(pow(sd,24.)*0.9 + pow(sd,160.)*3.5);
  vec3 leafC = vec3(0.02,0.10,0.03);
  c = mix(c, leafC, smoothstep(0.05,-0.5,d.y)*uLeaf);
  return c;
}
vec3 env(vec3 d){ vec3 e = mix(voidEnv(d), stormEnv(d), clamp(uStorm,0.,1.)); return mix(e, dawnEnv(d), uDawn); }
vec3 lens(vec3 V, vec3 T, float k){ return normalize(-V + (T+V)*k); }
void main(){
  vec3 N = normalize(vN);
  vec3 V = normalize(cameraPosition - vWP);
  bool inside = !gl_FrontFacing;
  if(inside) N = -N;
  float e = 0.1; vec3 q = vObj*5. + vec3(uTime*0.3);
  vec3 g = vec3(vnoise(q+vec3(e,0,0))-vnoise(q-vec3(e,0,0)), vnoise(q+vec3(0,e,0))-vnoise(q-vec3(0,e,0)), vnoise(q+vec3(0,0,e))-vnoise(q-vec3(0,0,e)));
  N = normalize(N + g*0.35*uRipple);
  float ndv = clamp(dot(N,V),0.,1.);
  float fres = 0.02 + 0.98*pow(1.-ndv,5.);
  vec3 R = reflect(-V,N);
  if(inside){
    float rim = pow(1.-ndv,3.);
    gl_FragColor = vec4(env(R)*0.25 + vec3(0.35,0.75,0.95)*rim*0.45, uOpacity*0.6);
    return;
  }
  float K = mix(2.6, 1.5, uDawn);
#if DISPERSION
  vec3 refr = vec3(env(lens(V, refract(-V,N,1./1.331), K)).r,
                   env(lens(V, refract(-V,N,1./1.337), K*1.05)).g,
                   env(lens(V, refract(-V,N,1./1.345), K*1.1)).b);
#else
  vec3 refr = env(lens(V, refract(-V,N,0.75), K));
#endif
  // the dark band near the silhouette, where light inside the drop is totally reflected
  float edge = smoothstep(0.5,0.97,1.-ndv);
  refr *= mix(1., 0.18, edge) * vec3(0.86,0.96,1.0);
  vec3 o = normalize(vObj);
  // the drop works as a lens: the warm light gathers on its far side
  float foc = pow(max(dot(o,-uLight),0.),7.);
  vec3 col = refr*(1.-fres) + env(R)*fres;
  col += WARM*foc*(0.9 - 0.5*uDawn)*(1.-edge);
  // suspended specks hint at the world inside
  float sp = smoothstep(0.935,0.975,vnoise(vObj*34.+vec3(0.,uTime*0.05,0.)))*(1.-edge)*(1.-uDawn)*(1.-uSkin);
  col += vec3(0.4,0.85,1.0)*sp*0.3;
  // the skin: a thin iridescent film that shows only up close
  vec3 film = 0.5+0.5*cos(6.2831*(vec3(0.,0.33,0.67) + (1.-ndv)*1.8 + vnoise(vObj*3.+uTime*0.1)));
  col += film*pow(1.-ndv,1.5)*0.12*uSkin;
  float rl = max(dot(R,uLight),0.);
  col += WARM*(pow(rl,900.)*16. + pow(rl,60.)*0.45);
  col += vec3(0.4,0.75,1.0)*smoothstep(0.9,1.,1.-ndv)*0.25*(1.-uDawn*0.6);
  col += vec3(0.55,0.8,1.0)*pow(1.-ndv,2.5)*0.5*clamp(uStorm,0.,1.);
  col += vec3(0.25,0.55,0.75)*pow(ndv,3.)*0.07*clamp(uStorm,0.,1.)*(1.-edge);
  gl_FragColor = vec4(col, uOpacity);
}
`;

// --------------------------------------------------- instanced billboard quads
export const planktonVert = /* glsl */ `
${COMMON}
attribute vec3 aOffset; attribute vec4 aSeed;
uniform float uTime, uS, uOpacity, uRM; uniform vec3 uCam;
varying vec2 vUv; varying vec4 vSeed; varying float vAlpha;
void main(){
  float t = uTime*mix(1.,0.35,uRM);
  float ph = aSeed.z*6.2831;
  vec3 drift = vec3(sin(t*0.13+ph), sin(t*0.11+ph*1.7)*0.6 + t*0.04, cos(t*0.09+ph*2.3))*1.3;
  vec3 wp = wrapPos(aOffset + drift, uCam, uS);
  vec4 mv = viewMatrix*vec4(wp,1.);
  float size = mix(0.06, 0.4, aSeed.y*aSeed.y);
  float ang = ph + t*0.25*(aSeed.w-0.5);
  vec2 qd = mat2(cos(ang),-sin(ang),sin(ang),cos(ang))*position.xy;
  mv.xy += qd*size;
  gl_Position = projectionMatrix*mv;
  float dist = length(wp-uCam);
  vAlpha = uOpacity*(1.-smoothstep(0.3*uS,0.5*uS,dist))*smoothstep(0.15,1.0,dist);
  vUv = position.xy*2.; vSeed = aSeed;
}
`;
export const planktonFrag = /* glsl */ `
uniform float uTime;
varying vec2 vUv; varying vec4 vSeed; varying float vAlpha;
void main(){
  float r = length(vUv); if(r>1. || vAlpha<0.002) discard;
  float a = atan(vUv.y,vUv.x);
  float core = exp(-r*r*22.), halo = exp(-r*r*4.5)*0.3;
  float m;
  if(vSeed.x<0.45){ m = core*1.2 + halo; }
  else if(vSeed.x<0.78){
    float ring = smoothstep(0.07,0.0,abs(r-0.55));
    float spokes = smoothstep(0.55,1.,cos(a*floor(5.+vSeed.w*7.)))*smoothstep(0.55,0.15,r);
    m = ring*0.75 + spokes*0.45 + core*0.6 + halo*0.6;
  } else {
    vec2 u = vUv*vec2(1.0,3.2);
    float body = exp(-dot(u,u)*2.5);
    float cilia = smoothstep(0.6,1.,cos(a*14.+uTime*3.))*smoothstep(0.75,0.35,r)*0.35;
    m = body + cilia + core*0.4;
  }
  vec3 c1=vec3(0.25,0.9,1.0), c2=vec3(0.35,1.0,0.72), c3=vec3(0.55,0.68,1.0);
  vec3 col = mix(mix(c1,c2,smoothstep(0.,.6,vSeed.w)), c3, smoothstep(.6,1.,vSeed.w));
  float tw = 0.6+0.4*sin(uTime*(0.8+vSeed.z*2.)+vSeed.z*40.);
  gl_FragColor = vec4(col*m*vAlpha*tw*1.3, 1.);
}
`;

export const bubbleVert = /* glsl */ `
${COMMON}
attribute vec3 aOffset; attribute vec4 aSeed;
uniform float uTime, uS, uOpacity, uRM; uniform vec3 uCam;
varying vec2 vUv; varying float vAlpha;
void main(){
  float t = uTime*mix(1.,0.4,uRM);
  float ph = aSeed.z*6.2831;
  float speed = 0.5 + aSeed.y*1.6;
  vec3 p = aOffset + vec3(sin(t*1.3+ph)*0.12, t*speed, cos(t*1.1+ph)*0.12);
  vec3 wp = wrapPos(p, uCam, uS);
  vec4 mv = viewMatrix*vec4(wp,1.);
  float size = mix(0.03,0.22,pow(aSeed.x,3.));
  mv.xy += position.xy*size*vec2(1.,1.+0.06*sin(t*8.+ph));
  gl_Position = projectionMatrix*mv;
  float dist = length(wp-uCam);
  vAlpha = uOpacity*(1.-smoothstep(0.3*uS,0.5*uS,dist))*smoothstep(0.1,0.8,dist);
  vUv = position.xy*2.;
}
`;
export const bubbleFrag = /* glsl */ `
varying vec2 vUv; varying float vAlpha;
void main(){
  float r = length(vUv); if(r>1. || vAlpha<0.002) discard;
  float ring = smoothstep(0.72,0.93,r)*smoothstep(1.0,0.93,r);
  float hl = exp(-dot(vUv-vec2(-0.38,0.38),vUv-vec2(-0.38,0.38))*30.);
  float m = ring*0.7 + hl*0.9 + 0.04;
  gl_FragColor = vec4(vec3(0.55,0.85,1.0)*m*vAlpha, 1.);
}
`;

// ----------------------------------------------------------------- dust points
export const dustVert = /* glsl */ `
${COMMON}
attribute float aSeed;
uniform float uTime, uS, uOpacity, uPR, uRM; uniform vec3 uCam;
varying float vAlpha; varying float vSeed;
void main(){
  float t = uTime*mix(1.,0.35,uRM);
  vec3 p = position + vec3(sin(t*0.3+aSeed*30.), cos(t*0.23+aSeed*17.), sin(t*0.27+aSeed*11.))*0.25;
  vec3 wp = wrapPos(p, uCam, uS);
  vec4 mv = viewMatrix*vec4(wp,1.);
  gl_Position = projectionMatrix*mv;
  float size = (0.6 + aSeed*1.8)*uPR*(14./max(-mv.z,0.1));
  gl_PointSize = clamp(size, 1., 8.*uPR);
  float dist = length(wp-uCam);
  vAlpha = uOpacity*(1.-smoothstep(0.32*uS,0.5*uS,dist))*smoothstep(0.1,0.6,dist);
  vSeed = aSeed;
}
`;
export const dustFrag = /* glsl */ `
uniform float uWarm;
varying float vAlpha; varying float vSeed;
void main(){
  vec2 c = gl_PointCoord-0.5; float r = length(c); if(r>0.5) discard;
  float m = smoothstep(0.5,0.0,r);
  vec3 cool = mix(vec3(0.35,0.75,0.85), vec3(0.6,0.8,1.0), vSeed);
  vec3 col = mix(cool, vec3(1.0,0.7,0.42), uWarm*smoothstep(0.2,0.9,vSeed));
  gl_FragColor = vec4(col*m*vAlpha*0.6, 1.);
}
`;

// ------------------------------------------------------------------ jellyfish
const JELLY = /* glsl */ `
attribute vec3 aOffset; attribute vec4 aSeed;
uniform float uTime, uS, uOpacity, uPulse, uRM; uniform vec3 uCam;
vec3 rotXZ(vec3 p, float ax, float az){
  float c=cos(ax), s=sin(ax); p = vec3(p.x, c*p.y-s*p.z, s*p.y+c*p.z);
  c=cos(az); s=sin(az); return vec3(c*p.x-s*p.y, s*p.x+c*p.y, p.z);
}
float jT(){ return uTime*mix(1.,0.4,uRM); }
float jPhase(){ return jT()*0.85 + aSeed.y*6.2831; }
float jContract(){ return pow(0.5+0.5*sin(jPhase()),2.); }
vec3 jCenter(){
  float t = jT(); float ph = jPhase();
  vec3 drift = vec3(sin(t*0.07+aSeed.y*9.)*2., t*0.3 - 0.35*cos(ph), cos(t*0.05+aSeed.z*7.)*2.);
  return wrapPos(aOffset + drift, uCam, uS);
}
float jSize(){ return 1.1 + aSeed.x*2.2; }
float jFade(vec3 c){ float d = length(c-uCam); return uOpacity*(1.-smoothstep(0.3*uS,0.48*uS,d))*smoothstep(1.,4.,d); }
`;

export const bellVert = /* glsl */ `
${COMMON}
${JELLY}
varying vec3 vNv, vView; varying float vY, vAng, vAlpha, vHue;
void main(){
  float c = jContract();
  vec3 p = position;
  float rim = 1.-clamp(p.y,0.,1.);
  float ang = atan(p.z,p.x);
  p.xz *= 1. - 0.22*c*rim + 0.04*sin(ang*8.+jT()*2.)*rim*rim;
  p.y *= 0.72 + 0.16*c;
  float sz = jSize();
  p *= sz;
  float ax = (aSeed.w-0.5)*0.9, az = (aSeed.z-0.5)*0.7;
  p = rotXZ(p, ax, az);
  vec3 n = rotXZ(normal, ax, az);
  vec3 cen = jCenter();
  vec3 wp = cen + p;
  vec4 mv = viewMatrix*vec4(wp,1.);
  gl_Position = projectionMatrix*mv;
  vNv = (viewMatrix*vec4(n,0.)).xyz; vView = -mv.xyz;
  vY = position.y; vAng = ang; vAlpha = jFade(cen); vHue = aSeed.z;
}
`;
export const bellFrag = /* glsl */ `
uniform float uPulse, uTime;
varying vec3 vNv, vView; varying float vY, vAng, vAlpha, vHue;
vec3 jcol(float h){ return mix(mix(vec3(0.35,0.55,1.0), vec3(0.75,0.4,1.0), smoothstep(0.,.5,h)), vec3(0.25,1.0,0.9), smoothstep(.5,1.,h)); }
void main(){
  if(vAlpha<0.002) discard;
  float f = 1.-abs(dot(normalize(vNv),normalize(vView)));
  float fres = pow(f,2.2);
  float stripes = pow(0.5+0.5*cos(vAng*8.),8.);
  float rimGlow = smoothstep(0.22,0.0,vY)*(0.5+1.1*uPulse);
  float organs = exp(-pow((vY-0.72)/0.14,2.))*(0.5+0.5*pow(0.5+0.5*cos(vAng*4.),3.));
  vec3 jc = jcol(vHue);
  vec3 col = jc*(fres*0.6 + stripes*(0.12+fres*0.45) + organs*0.4 + 0.015) + mix(jc,vec3(1.),0.25)*rimGlow*0.8;
  col *= 0.8 + 0.6*uPulse;
  gl_FragColor = vec4(col*vAlpha, 1.);
}
`;

export const tentVert = /* glsl */ `
${COMMON}
${JELLY}
varying float vT, vAlpha, vHue, vArm;
void main(){
  float t = position.x, a = position.y, arm = position.z;
  float c = jContract(); float sz = jSize();
  float r = (arm>0.5 ? 0.16 : 0.8)*sz*(1.-0.2*c);
  float L = sz*(arm>0.5 ? 2.0 : 3.2 + 1.4*fract(a*3.7));
  float tt = jT();
  vec3 p = vec3(cos(a)*r*(1.-t*0.25), -0.04*sz - t*L*(1.-0.12*c), sin(a)*r*(1.-t*0.25));
  float amp = (arm>0.5?0.22:0.45)*sz;
  p.x += sin(t*4.2 - tt*1.4 + a*3.)*amp*t;
  p.z += cos(t*3.6 - tt*1.1 + a*2.)*amp*t;
  p.y += 0.35*sz*t*t*c;
  p = rotXZ(p, (aSeed.w-0.5)*0.9, (aSeed.z-0.5)*0.7);
  vec3 cen = jCenter();
  gl_Position = projectionMatrix*viewMatrix*vec4(cen+p,1.);
  vT = t; vAlpha = jFade(cen); vHue = aSeed.z; vArm = arm;
}
`;
export const tentFrag = /* glsl */ `
uniform float uPulse;
varying float vT, vAlpha, vHue, vArm;
void main(){
  vec3 jc = mix(mix(vec3(0.35,0.55,1.0), vec3(0.75,0.4,1.0), smoothstep(0.,.5,vHue)), vec3(0.25,1.0,0.9), smoothstep(.5,1.,vHue));
  float m = pow(1.-vT,1.6)*(vArm>0.5?0.7:0.45)*(0.7+0.6*uPulse);
  gl_FragColor = vec4(jc*m*vAlpha, 1.);
}
`;

// ------------------------------------------------------------------ nucleus
export const nucVert = /* glsl */ `
varying vec3 vObj, vN, vWP;
void main(){
  vObj = position; vN = normalize(mat3(modelMatrix)*normal);
  vec4 wp = modelMatrix*vec4(position,1.); vWP = wp.xyz;
  gl_Position = projectionMatrix*viewMatrix*wp;
}
`;
export const nucFrag = /* glsl */ `
${COMMON}
uniform float uTime, uIntensity, uPulse;
varying vec3 vObj, vN, vWP;
void main(){
  vec3 V = normalize(cameraPosition-vWP);
  float ndv = max(dot(normalize(vN),V),0.);
  vec3 p = normalize(vObj);
  vec3 w = p + 0.25*vec3(fbm(p*2.+uTime*0.05), fbm(p*2.+7.+uTime*0.05), fbm(p*2.+13.));
  float n = fbm(w*3.2 + vec3(0.,uTime*0.10,uTime*0.06));
  float gran = vnoise(p*38. + vec3(uTime*0.4)) * vnoise(p*19. - vec3(uTime*0.25));
  float heat = clamp(n*0.85 + gran*0.55 - 0.15, 0., 1.);
  vec3 col = mix(vec3(0.95,0.32,0.08), vec3(1.25,0.78,0.38), smoothstep(0.15,0.55,heat));
  col = mix(col, vec3(1.45,1.2,0.9), smoothstep(0.55,0.95,heat));
  // limb darkening into a red-orange rim, like a real photosphere
  float limb = pow(ndv, 0.55);
  col *= mix(0.35, 1.0, limb);
  col = mix(vec3(0.9,0.28,0.08)*0.8, col, smoothstep(0.0,0.45,ndv));
  gl_FragColor = vec4(col*uIntensity*(0.95+uPulse*0.2), 1.);
}
`;

export const glowVert = /* glsl */ `
uniform float uSize;
varying vec2 vUv;
void main(){
  vec4 mv = modelViewMatrix*vec4(0.,0.,0.,1.);
  mv.xy += position.xy*uSize;
  gl_Position = projectionMatrix*mv;
  vUv = position.xy*2.;
}
`;
export const glowFrag = /* glsl */ `
uniform float uIntensity, uTime;
varying vec2 vUv;
void main(){
  float r = length(vUv); if(r>1.) discard;
  float a = atan(vUv.y,vUv.x);
  float g = exp(-r*6.)*0.7 + exp(-r*18.)*1.6 + exp(-r*2.5)*0.015;
  float streak = (pow(abs(cos(a*3.+uTime*0.03)),80.)*0.06 + pow(abs(cos(a*1.+0.6)),200.)*0.05)*exp(-r*3.);
  vec3 col = vec3(1.0,0.58,0.26)*(g+streak)*(1.-smoothstep(0.7,1.,r));
  gl_FragColor = vec4(col*uIntensity, 1.);
}
`;

export const orbVert = /* glsl */ `
attribute vec4 aOrbit; attribute vec3 aProps;
uniform float uTime, uRM; uniform vec3 uNuc;
varying vec3 vN, vWP; varying float vHue;
void main(){
  float ang = aOrbit.w + uTime*aProps.x*mix(1.,0.3,uRM);
  vec3 o = vec3(cos(ang)*aOrbit.x, 0., sin(ang)*aOrbit.x);
  float ci=cos(aOrbit.y), si=sin(aOrbit.y);
  o = vec3(o.x, o.z*si, o.z*ci);
  float cn=cos(aOrbit.z), sn=sin(aOrbit.z);
  o = vec3(cn*o.x+sn*o.z, o.y, -sn*o.x+cn*o.z);
  vec3 wp = uNuc + o + position*aProps.y;
  vN = position; vWP = wp; vHue = aProps.z;
  gl_Position = projectionMatrix*viewMatrix*vec4(wp,1.);
}
`;
export const orbFrag = /* glsl */ `
${COMMON}
uniform vec3 uNuc; uniform float uVis;
varying vec3 vN, vWP; varying float vHue;
void main(){
  vec3 N = normalize(vN); vec3 L = normalize(uNuc-vWP); vec3 V = normalize(cameraPosition-vWP);
  float nl = dot(N,L);
  float diff = smoothstep(-0.25,1.,nl);
  float fres = pow(1.-max(dot(N,V),0.),3.);
  float band = vnoise(vec3(N.y*(6.+vHue*10.)+vHue*20., vHue*5., N.x*1.5)) * 0.7 + vnoise(vec3(N*8.+vHue*9.))*0.3;
  vec3 a1 = mix(vec3(0.16,0.28,0.46), vec3(0.42,0.30,0.26), step(0.6,vHue));
  vec3 a2 = mix(vec3(0.58,0.66,0.74), vec3(0.78,0.66,0.52), step(0.6,vHue));
  vec3 base = mix(a1, a2, band);
  vec3 col = base*diff*vec3(1.0,0.74,0.5)*1.6 + base*0.03;
  col += vec3(1.0,0.7,0.45)*fres*smoothstep(-0.2,0.6,nl)*0.5;
  col += vec3(0.25,0.5,0.9)*fres*0.25*(1.-diff);
  gl_FragColor = vec4(col, uVis);
}
`;

export const ringVert = /* glsl */ `
attribute float aSeed;
uniform float uTime, uPR, uRM; uniform vec3 uNuc;
varying float vR; varying float vSeed;
void main(){
  float r = position.x;
  float sp = 0.9*pow(r/7.,-1.5);
  float ang = position.y + uTime*sp*0.25*mix(1.,0.3,uRM);
  vec3 p = vec3(cos(ang)*r, position.z, sin(ang)*r);
  float ct=cos(0.32), st=sin(0.32);
  p = vec3(p.x, p.y*ct - p.z*st, p.y*st + p.z*ct);
  vec4 mv = viewMatrix*vec4(uNuc+p,1.);
  gl_Position = projectionMatrix*mv;
  gl_PointSize = clamp((0.5+aSeed*1.5)*uPR*(16./max(-mv.z,0.1)), 1., 6.*uPR);
  vR = r; vSeed = aSeed;
}
`;
export const ringFrag = /* glsl */ `
uniform float uVis;
varying float vR; varying float vSeed;
void main(){
  vec2 c = gl_PointCoord-0.5; float r = length(c); if(r>0.5) discard;
  vec3 col = mix(vec3(1.0,0.66,0.38), vec3(0.45,0.7,1.0), smoothstep(8.,22.,vR));
  gl_FragColor = vec4(col*smoothstep(0.5,0.,r)*uVis*(0.35+0.4*vSeed), 1.);
}
`;

export const lineVert = /* glsl */ `
uniform vec3 uNuc; varying float vR;
void main(){ vR = length(position.xz); gl_Position = projectionMatrix*viewMatrix*vec4(uNuc+position,1.); }
`;
export const lineFrag = /* glsl */ `
uniform float uVis; varying float vR;
void main(){ gl_FragColor = vec4(mix(vec3(1.0,0.6,0.35),vec3(0.4,0.6,1.0),smoothstep(6.,20.,vR))*0.10*uVis, 1.); }
`;

// --------------------------------------------------------------------- leaf
export const leafVert = /* glsl */ `
uniform float uLen, uWid, uTime;
varying vec2 vL; varying vec3 vWP; varying vec3 vNrm;
float leafH(vec2 c){
  float x = c.x*uLen*0.5;
  return -pow(abs(c.y),2.)*0.9 - 0.012*pow(x+2.0,2.) + sin(uTime*0.7 + c.x*2.)*0.015*abs(c.x);
}
void main(){
  vec2 c = uv*2.-1.;
  vec3 p = vec3(c.x*uLen*0.5, leafH(c), c.y*uWid*0.5);
  float ex = 0.01;
  float dhx = (leafH(c+vec2(ex,0.))-leafH(c-vec2(ex,0.)))/(2.*ex*uLen*0.5);
  float dhz = (leafH(c+vec2(0.,ex))-leafH(c-vec2(0.,ex)))/(2.*ex*uWid*0.5);
  vNrm = normalize(mat3(modelMatrix)*normalize(vec3(-dhx,1.,-dhz)));
  vL = c;
  vec4 wp = modelMatrix*vec4(p,1.); vWP = wp.xyz;
  gl_Position = projectionMatrix*viewMatrix*wp;
}
`;
export const leafFrag = /* glsl */ `
${COMMON}
uniform float uDawn, uTime; uniform vec3 uSun;
varying vec2 vL; varying vec3 vWP; varying vec3 vNrm;
float leafW(float u){ return pow(max(1.-u*u,0.),0.6)*mix(1.,0.45,smoothstep(0.15,1.,u)); }
void main(){
  float u = vL.x, v = vL.y;
  float w = leafW(u);
  float av = abs(v)/max(w,1e-3);
  float edge = 1.-smoothstep(0.95,1.0,av);
  if(edge<=0.01 || uDawn<0.002) discard;
  vec3 base = mix(vec3(0.05,0.13,0.035), vec3(0.015,0.05,0.02), smoothstep(0.,1.,av));
  float midrib = smoothstep(0.03,0.,abs(v));
  float lat = abs(fract(u*6.5 + av*1.6) - 0.5);
  float vein = smoothstep(0.045,0.,lat)*smoothstep(0.05,0.2,av)*(1.-av*0.7);
  base += vec3(0.12,0.20,0.05)*midrib*0.7 + vec3(0.04,0.08,0.02)*vein*0.7;
  base *= 0.8 + 0.35*vnoise(vec3(vL*vec2(40.,18.),0.));
  base *= mix(1., 0.55, smoothstep(0.75,1.,av));
  vec3 N = normalize(vNrm + vec3(0.,0.,(vein-0.3)*0.06));
  vec3 V = normalize(cameraPosition-vWP);
  vec3 H = normalize(uSun+V);
  float spec = pow(max(dot(N,H),0.),70.);
  float diff = max(dot(N,uSun),0.)*0.6+0.25;
  float trans = pow(max(dot(-V,uSun),0.),2.)*0.7;
  vec3 col = base*(diff*vec3(1.0,0.72,0.5) + vec3(0.2,0.25,0.45)*0.35) + vec3(0.5,0.6,0.15)*trans*base*2.2 + vec3(1.0,0.75,0.5)*spec*0.9;
  // beads of rain on the leaf
  vec2 g = vL*vec2(30.,13.) + vec2(0., floor(vL.x*30.)*0.37); vec2 id = floor(g); vec2 f = fract(g)-0.5;
  float rnd = hash12(id);
  if(rnd>0.86){
    vec2 o = (vec2(hash12(id+3.1),hash12(id+7.7))-0.5)*0.55;
    float rad = 0.05+0.22*pow(hash12(id+1.3),2.);
    float rr = length((f-o)*vec2(1.,0.9));
    float dm = smoothstep(rad,rad*0.7,rr);
    col = mix(col, col*0.45 + vec3(0.01,0.02,0.01), dm*0.55);
    col += vec3(1.0,0.84,0.66)*smoothstep(rad*0.32,0.,length(f-o-vec2(0.3,0.38)*rad))*dm*1.3;
    col += vec3(0.6,0.75,0.3)*smoothstep(rad*0.9,rad*0.3,rr)*smoothstep(0.,rad*0.6,rr)*dm*0.08;
  }
  // contact shadow and the warm caustic the main drop focuses onto the leaf
  float dd = length(vWP.xz);
  col *= 1. - 0.55*smoothstep(1.25,0.55,dd);
  vec2 fc = vWP.xz - vec2(-0.25,0.85);
  col += vec3(1.0,0.72,0.38)*exp(-dot(fc,fc)*7.)*1.4;
  float dist = length(vWP-cameraPosition);
  col = mix(col, vec3(0.6,0.36,0.26), smoothstep(5.,16.,dist)*0.55);
  gl_FragColor = vec4(col, edge*uDawn);
}
`;

// --------------------------------------------------------------------- post
export const fsVert = /* glsl */ `
varying vec2 vUv;
void main(){ vUv = position.xy*0.5+0.5; gl_Position = vec4(position.xy,0.,1.); }
`;

export const blurFrag = /* glsl */ `
uniform sampler2D tSrc; uniform vec2 uDir; uniform float uThresh;
varying vec2 vUv;
vec3 pf(vec3 c){ return uThresh>0. ? max(c-uThresh,0.) : c; }
void main(){
  vec3 c = pf(texture2D(tSrc,vUv).rgb)*0.227;
  c += (pf(texture2D(tSrc,vUv+uDir*1.38).rgb)+pf(texture2D(tSrc,vUv-uDir*1.38).rgb))*0.316;
  c += (pf(texture2D(tSrc,vUv+uDir*3.23).rgb)+pf(texture2D(tSrc,vUv-uDir*3.23).rgb))*0.070;
  gl_FragColor = vec4(c,1.);
}
`;

export const postFrag = /* glsl */ `
${COMMON}
uniform sampler2D tScene, tBloom;
uniform vec2 uRes;
uniform float uTime, uMembrane, uCross, uWarp, uPulse, uFade, uBloom, uGrain, uExposure;
varying vec2 vUv;
void main(){
  vec2 uv = vUv;
  vec2 d = uv-0.5; float asp = uRes.x/uRes.y;
  float r = length(d*vec2(asp,1.));
  float m = uMembrane;
  if(m>0.001){
    float rip = sin(r*42.-uTime*4.5)*exp(-r*1.2);
    float n = vnoise(vec3(uv*6.,uTime*0.6))-0.5;
    uv += (normalize(d+1e-5)*rip*0.008 + vec2(n,-n)*0.014)*m;
  }
  float ca = m*0.006 + uWarp*0.010;
  vec3 col;
#if TAPS > 0
  if(uWarp>0.002){
    vec3 acc = vec3(0.); float tot = 0.;
    for(int i=0;i<TAPS;i++){
      float f = float(i)/float(TAPS);
      vec2 u2 = 0.5+(uv-0.5)*(1.-f*uWarp*0.22);
      float w = 1.-f*0.6;
      acc.r += texture2D(tScene,0.5+(u2-0.5)*(1.-ca)).r*w;
      acc.g += texture2D(tScene,u2).g*w;
      acc.b += texture2D(tScene,0.5+(u2-0.5)*(1.+ca)).b*w;
      tot += w;
    }
    col = acc/tot;
  } else
#endif
  {
    col.r = texture2D(tScene,0.5+(uv-0.5)*(1.-ca)).r;
    col.g = texture2D(tScene,uv).g;
    col.b = texture2D(tScene,0.5+(uv-0.5)*(1.+ca)).b;
  }
  col += texture2D(tBloom,uv).rgb*uBloom;
  // crossing the skin: a ring of light sweeps across the frame, through a pale veil
  float ringR = mix(1.15, -0.1, uCross);
  float ring = exp(-pow((r-ringR)/0.07,2.))*m;
  vec3 film = 0.5+0.5*cos(6.2831*(vec3(0.,0.33,0.67)+r*3.+vnoise(vec3(uv*4.,uTime*0.3))));
  col = mix(col, vec3(0.32,0.55,0.62), m*0.22);
  col += (film*0.5+vec3(0.6,0.85,1.0)*0.5)*ring*0.55 + vec3(0.7,0.9,1.0)*pow(m,5.)*0.12;
  col *= uExposure*(1.+uPulse*0.12);
  col = clamp((col*(2.51*col+0.03))/(col*(2.43*col+0.59)+0.14),0.,1.);
  col = pow(col, vec3(1./2.2));
  col *= mix(1., smoothstep(1.15,0.25,r), 0.5);
  col += (hash12(vUv*uRes + fract(uTime)*137.)-0.5)*uGrain;
  col *= 1.-uFade;
  gl_FragColor = vec4(col,1.);
}
`;

// --------------------------------------------------------------------- vapour
export const vaporVert = /* glsl */ `
attribute vec3 aOffset; attribute vec4 aSeed;
uniform float uTime, uOpacity, uRM;
varying vec2 vUv; varying float vA;
void main(){
  float t = uTime*mix(1.,0.4,uRM);
  float rise = fract(aSeed.x + t*(0.05+aSeed.y*0.05));
  vec3 c = vec3((aSeed.z-0.5)*1.1 + sin(t*0.7+aSeed.w*20.+rise*5.)*0.35*rise,
                0.55 + rise*3.4,
                (aSeed.w-0.5)*0.7);
  vec4 mv = viewMatrix*vec4(c,1.);
  float size = mix(0.35,1.5,rise)*(0.6+aSeed.y*0.7);
  mv.xy += position.xy*size;
  gl_Position = projectionMatrix*mv;
  vUv = position.xy*2.;
  vA = uOpacity*sin(rise*3.14159)*0.16;
}
`;
export const vaporFrag = /* glsl */ `
${COMMON}
uniform float uTime;
varying vec2 vUv; varying float vA;
void main(){
  float r = length(vUv); if(r>1. || vA<0.002) discard;
  float n = fbm(vec3(vUv*2.2, uTime*0.15));
  float m = smoothstep(1.,0.15,r)*smoothstep(0.25,0.75,n);
  gl_FragColor = vec4(vec3(0.85,0.8,0.78)*m*vA, 1.);
}
`;
