import * as THREE from 'three';
import * as S from './shaders.js';
import { SoundEngine } from './audio.js';

// ------------------------------------------------------------------ config
const CONFIG = {
  autoplaySeconds: 60,
  scrollScreens: 14,                     // page height in viewport heights
  dropDiameterMeters: 0.004,             // a 4 mm raindrop
};

const params = new URLSearchParams(location.search);
const rmQuery = matchMedia('(prefers-reduced-motion: reduce)');
let reducedMotion = rmQuery.matches || params.has('rm');
rmQuery.addEventListener?.('change', (e) => { reducedMotion = e.matches; });

const $ = (s) => document.querySelector(s);
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const band = (x, a, b, c, d) => smooth(a, b, x) * (1 - smooth(c, d, x));

// --------------------------------------------------------------- quality
const TIERS = {
  high: { plankton: 2600, dust: 9000, bubbles: 340, jelly: 22, orbiters: 70, ring: 6000, dpr: 2, bloom: true, taps: 16, seg: 96 },
  mid:  { plankton: 1600, dust: 5000, bubbles: 220, jelly: 16, orbiters: 50, ring: 3500, dpr: 1.5, bloom: true, taps: 12, seg: 64 },
  low:  { plankton: 750,  dust: 1800, bubbles: 110, jelly: 11,  orbiters: 30, ring: 1500, dpr: 1, bloom: false, taps: 8, seg: 48 },
};
function detectTier(gl) {
  const q = params.get('q');
  if (TIERS[q]) return q;
  const ua = navigator.userAgent;
  const mobile = /Android|iPhone|iPad|iPod|Mobile/i.test(ua) || (navigator.maxTouchPoints > 1 && matchMedia('(pointer:coarse)').matches);
  const cores = navigator.hardwareConcurrency || 4;
  let gpu = '';
  try { const ext = gl.getExtension('WEBGL_debug_renderer_info'); if (ext) gpu = gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || ''; } catch (e) { /* ignore */ }
  const weakGpu = /Mali-[GT][0-7]\d|Adreno \(TM\) [3-5]\d\d|PowerVR|SwiftShader|llvmpipe|Intel\(R\) HD Graphics [2-5]/i.test(gpu);
  if (mobile) { const mem = navigator.deviceMemory || 4; return (!weakGpu && mem >= 8 && cores >= 8) ? 'mid' : 'low'; }
  const mem = navigator.deviceMemory || 8;
  if (weakGpu) return 'low';
  return cores >= 8 && mem >= 8 ? 'high' : 'mid';
}

// ------------------------------------------------- monotone cubic spline
function monotone(xs, ys) {
  const n = xs.length, dx = [], m = [], sl = [];
  for (let i = 0; i < n - 1; i++) { dx[i] = xs[i + 1] - xs[i]; sl[i] = (ys[i + 1] - ys[i]) / dx[i]; }
  m[0] = sl[0]; m[n - 1] = sl[n - 2];
  for (let i = 1; i < n - 1; i++) m[i] = sl[i - 1] * sl[i] <= 0 ? 0 : (3 * (dx[i - 1] + dx[i])) / ((2 * dx[i] + dx[i - 1]) / sl[i - 1] + (dx[i] + 2 * dx[i - 1]) / sl[i]);
  return (x) => {
    if (x <= xs[0]) return ys[0];
    if (x >= xs[n - 1]) return ys[n - 1];
    let i = 0; while (x > xs[i + 1]) i++;
    const h = dx[i], t = (x - xs[i]) / h, t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * ys[i] + (t3 - 2 * t2 + t) * h * m[i] + (-2 * t3 + 3 * t2) * ys[i + 1] + (t3 - t2) * h * m[i + 1];
  };
}

// ---------------------------------------------------------------- journey
const NUC = new THREE.Vector3(0, 0, -215);
const DEPTH_SPAN = 216;                        // world units from the skin to the nucleus
const zDescent = monotone([0, 0.06, 0.14, 0.2, 0.23, 0.48, 0.7, 0.77, 0.78], [7.5, 6.9, 3.4, 1.0, -1.5, -89, -164, -194, -196]);
const zPull = monotone([0, 0.15, 0.5, 0.78, 0.86, 1], [-201, -198, -120, -3, 1.6, 6.4]);
const ORBIT_START = 0.78, ORBIT_END = 0.88, PULL_END = 0.955;

const CHAPTERS = [
  [0.00, 'Bab 1 · Badal', 'The Cloud'],
  [0.13, 'Bab 2 · Girna', 'The Fall'],
  [0.25, 'Bab 3 · Patta', 'The Leaf'],
  [0.37, 'Bab 4 · Satah', 'The Skin'],
  [0.48, 'Bab 5 · Andar ka Samandar', 'The Inner Ocean'],
  [0.62, 'Bab 6 · Gehrai', 'The Deep'],
  [0.74, 'Bab 7 · Markaz', 'The Core'],
  [0.86, 'Bab 8 · Bhaap', 'The Rising'],
];
const LINES = [
  { p: 0.05, w: 0.055, pos: 'top', kick: 'Bab 1 · Badal — The Cloud', big: 'Sindh ke aasmaan mein ek boond paida hui', small: 'In a monsoon cloud over Sindh, one drop is born.' },
  { p: 0.175, w: 0.045, pos: 'left', kick: 'Bab 2 · Girna — The Fall', big: 'Badal ne use chhor diya, wo girne lagi', small: 'The cloud let her go, and she began to fall.' },
  { p: 0.295, w: 0.045, pos: 'right', kick: 'Bab 3 · Patta — The Leaf', big: 'Neeche ek patta us ka intezaar kar raha tha', small: 'Below, a single leaf was waiting for her.' },
  { p: 0.41, w: 0.04, pos: 'left', kick: 'Bab 4 · Satah — The Skin', big: 'Ab hum us ki satah ke andar jaate hain', small: 'Now we pass through her skin, into the drop.' },
  { p: 0.525, w: 0.045, pos: 'right', kick: 'Bab 5 · Andar ka Samandar — The Inner Ocean', big: 'Andar wo samandar hai jo boond ko yaad hai: Sindhu', small: 'Inside is the water she remembers: the Indus.' },
  { p: 0.665, w: 0.04, pos: 'left', kick: 'Bab 6 · Gehrai — The Deep', big: 'Gehrai mein chhoti si zindagi chamakti hai', small: 'In the deep, the smallest life is luminous.' },
  { p: 0.78, w: 0.04, pos: 'right', kick: 'Bab 7 · Markaz — The Core', big: 'Sab se andar, zindagi ka beej roshan hai', small: 'At her centre, the seed of life is burning.' },
  { p: 0.945, w: 0.035, pos: 'left', kick: 'Bab 8 · Bhaap — The Rising', big: 'Dhoop ne use bhaap bana diya, wo uthne lagi', small: 'The sun turned her to vapour, and she rose.' },
  { p: 1.02, w: 0.06, pos: 'final', kick: 'Chakkar Mukammal — The Circle Closes', big: 'Boond wapis badal ban gayi', small: 'The drop became cloud again. One drop, one leaf, Sindh after the rain.' },
];
const STAGES = CHAPTERS.map(([p, name]) => [p, name]);
// story progress p -> original interior journey q
function journeyQ(p) {
  if (p < 0.37) return p * 0.43;
  if (p < 0.86) return lerp(0.16, 0.88, (p - 0.37) / 0.49);
  return p < 0.93 ? lerp(0.88, 0.965, (p - 0.86) / 0.07) : lerp(0.965, 1, (p - 0.93) / 0.07);
}

// ------------------------------------------------------------------ boot
const canvas = $('#gl');
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, stencil: false, powerPreference: 'high-performance' });
} catch (e) {
  showFallback();
  throw e;
}
const gl = renderer.getContext();
const tierName = detectTier(gl);
const tier = TIERS[tierName];
const adaptive = !params.has('noadapt');
let renderScale = 1;
renderer.autoClear = true;
renderer.setClearColor(0x000000, 1);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(50, innerWidth / innerHeight, 0.02, 600);
camera.position.set(0, 0.25, 7.5);

const halfOk = renderer.extensions.has('EXT_color_buffer_half_float') || renderer.extensions.has('EXT_color_buffer_float');
const rtType = halfOk ? THREE.HalfFloatType : THREE.UnsignedByteType;
const rtScene = new THREE.WebGLRenderTarget(4, 4, { type: rtType, depthBuffer: true });
const rtBloomA = new THREE.WebGLRenderTarget(4, 4, { type: rtType, depthBuffer: false });
const rtBloomB = new THREE.WebGLRenderTarget(4, 4, { type: rtType, depthBuffer: false });

const T = { value: 0 };
const RM = { value: reducedMotion ? 1 : 0 };
const PULSE = { value: 0 };
const CAM = { value: camera.position };
const SUN = { value: new THREE.Vector3(0.35, 0.06, -1).normalize() };
const LIGHT = { value: new THREE.Vector3(-0.6, 0.7, 0.4).normalize() };
const L0 = LIGHT.value.clone();
const PR = { value: 1 };

const rand = (() => { let s = 1234567; return () => ((s = (s * 16807) % 2147483647) / 2147483647); })();

function fsTriangle() {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  return g;
}

function instancedQuads(count, boxSize, seedFn) {
  const plane = new THREE.PlaneGeometry(1, 1);
  const g = new THREE.InstancedBufferGeometry();
  g.index = plane.index; g.setAttribute('position', plane.getAttribute('position'));
  const off = new Float32Array(count * 3), seed = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    off[i * 3] = (rand() - 0.5) * boxSize; off[i * 3 + 1] = (rand() - 0.5) * boxSize; off[i * 3 + 2] = (rand() - 0.5) * boxSize;
    const s = seedFn ? seedFn() : [rand(), rand(), rand(), rand()];
    seed.set(s, i * 4);
  }
  g.setAttribute('aOffset', new THREE.InstancedBufferAttribute(off, 3));
  g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seed, 4));
  g.instanceCount = count;
  g.userData.max = count;
  return g;
}

const additive = (uniforms, vertexShader, fragmentShader, extra = {}) => new THREE.ShaderMaterial({
  uniforms, vertexShader, fragmentShader, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, ...extra,
});

// background: void, ocean, deep, dawn sky with ajrak light
const bgMat = new THREE.ShaderMaterial({
  uniforms: {
    uTime: T, uInvProj: { value: camera.projectionMatrixInverse }, uCamWorld: { value: camera.matrixWorld },
    uOcean: { value: 0 }, uDeep: { value: 0 }, uDawn: { value: 0 }, uStorm: { value: 1 }, uRain: { value: 0 }, uPulse: PULSE, uNucGlow: { value: 0 }, uRays: { value: 0 },
    uNucDir: { value: new THREE.Vector3(0, 0, -1) }, uLight: LIGHT, uSun: SUN,
  },
  vertexShader: S.bgVert, fragmentShader: S.bgFrag, depthTest: false, depthWrite: false,
});
const bg = new THREE.Mesh(fsTriangle(), bgMat);
bg.frustumCulled = false; bg.renderOrder = -10;
scene.add(bg);

// the drop
const dropMat = new THREE.ShaderMaterial({
  uniforms: { uTime: T, uForm: { value: 0 }, uScale: { value: 0 }, uSquash: { value: 1 }, uWobble: { value: 1 }, uTear: { value: 1 }, uStretch: { value: 0 }, uStorm: bgMat.uniforms.uStorm, uLeaf: { value: 0 }, uDawn: bgMat.uniforms.uDawn,
    uOpacity: { value: 1 }, uRipple: { value: 1 }, uSkin: { value: 0 }, uLight: LIGHT, uSun: SUN },
  defines: { DISPERSION: tierName === 'low' ? 0 : 1 },
  vertexShader: S.dropVert, fragmentShader: S.dropFrag, side: THREE.DoubleSide, transparent: true,
});
const drop = new THREE.Mesh(new THREE.SphereGeometry(1, tier.seg, Math.round(tier.seg * 0.66)), dropMat);
drop.renderOrder = 1;
scene.add(drop);

// the leaf in Sindh
const leafMat = new THREE.ShaderMaterial({
  uniforms: { uTime: T, uDawn: { value: 0 }, uSun: SUN, uLen: { value: 15 }, uWid: { value: 6.5 } },
  vertexShader: S.leafVert, fragmentShader: S.leafFrag, transparent: true, side: THREE.DoubleSide,
});
const leaf = new THREE.Mesh(new THREE.PlaneGeometry(1, 1, 60, 24), leafMat);
leaf.rotation.y = 0.45;
leaf.position.set(Math.cos(0.45) * 2.0, -0.81, -Math.sin(0.45) * 2.0);
leaf.frustumCulled = false;
scene.add(leaf);

// inner ocean fields
const PLANK_S = 40, DUST_S = 22, BUB_S = 26, JELLY_S = 46;
const planktonMat = additive({ uTime: T, uS: { value: PLANK_S }, uOpacity: { value: 0 }, uRM: RM, uCam: CAM }, S.planktonVert, S.planktonFrag);
const plankton = new THREE.Mesh(instancedQuads(tier.plankton, PLANK_S), planktonMat);
const bubbleMat = additive({ uTime: T, uS: { value: BUB_S }, uOpacity: { value: 0 }, uRM: RM, uCam: CAM }, S.bubbleVert, S.bubbleFrag);
const bubbles = new THREE.Mesh(instancedQuads(tier.bubbles, BUB_S), bubbleMat);

const vaporMat = additive({ uTime: T, uOpacity: { value: 0 }, uRM: RM }, S.vaporVert, S.vaporFrag);
const vapor = new THREE.Mesh(instancedQuads(tier.bubbles, 1), vaporMat);
vapor.frustumCulled = false; vapor.renderOrder = 3; scene.add(vapor);

const dustGeo = new THREE.BufferGeometry();
{
  const n = tier.dust, pos = new Float32Array(n * 3), sd = new Float32Array(n);
  for (let i = 0; i < n; i++) { pos[i * 3] = (rand() - 0.5) * DUST_S; pos[i * 3 + 1] = (rand() - 0.5) * DUST_S; pos[i * 3 + 2] = (rand() - 0.5) * DUST_S; sd[i] = rand(); }
  dustGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  dustGeo.setAttribute('aSeed', new THREE.BufferAttribute(sd, 1));
  dustGeo.userData.max = n;
}
const dustMat = additive({ uTime: T, uS: { value: DUST_S }, uOpacity: { value: 0 }, uPR: PR, uRM: RM, uCam: CAM, uWarm: { value: 0 } }, S.dustVert, S.dustFrag);
const dust = new THREE.Points(dustGeo, dustMat);

// jellyfish: instanced bells + instanced tentacle lines sharing per-instance attributes
const jellyGeo = (() => {
  const g = new THREE.InstancedBufferGeometry();
  const sph = new THREE.SphereGeometry(1, 28, 14, 0, Math.PI * 2, 0, Math.PI * 0.5);
  g.index = sph.index; g.setAttribute('position', sph.getAttribute('position')); g.setAttribute('normal', sph.getAttribute('normal'));
  return g;
})();
const tentGeo = (() => {
  const g = new THREE.InstancedBufferGeometry(); const p = [];
  const K = 12, ARMS = 4, SEG = 22;
  const push = (a, arm) => { for (let i = 0; i < SEG; i++) p.push(i / SEG, a, arm, (i + 1) / SEG, a, arm); };
  for (let k = 0; k < K; k++) push((k / K) * Math.PI * 2, 0);
  for (let k = 0; k < ARMS; k++) push((k / ARMS) * Math.PI * 2 + 0.4, 1);
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  return g;
})();
{
  const n = tier.jelly, off = new Float32Array(n * 3), seed = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    off.set([(rand() - 0.5) * JELLY_S, (rand() - 0.5) * JELLY_S, (rand() - 0.5) * JELLY_S], i * 3);
    seed.set([rand(), rand(), rand(), rand()], i * 4);
  }
  const ao = new THREE.InstancedBufferAttribute(off, 3), as = new THREE.InstancedBufferAttribute(seed, 4);
  [jellyGeo, tentGeo].forEach((g) => { g.setAttribute('aOffset', ao); g.setAttribute('aSeed', as); g.instanceCount = n; g.userData.max = n; });
}
const jellyU = { uTime: T, uS: { value: JELLY_S }, uOpacity: { value: 0 }, uPulse: PULSE, uRM: RM, uCam: CAM };
const bells = new THREE.Mesh(jellyGeo, additive(jellyU, S.bellVert, S.bellFrag, { side: THREE.DoubleSide }));
const tentacles = new THREE.LineSegments(tentGeo, additive(jellyU, S.tentVert, S.tentFrag));

// the core: a small sun and its system
const nucU = { uTime: T, uIntensity: { value: 0 }, uPulse: PULSE };
const nucleus = new THREE.Mesh(new THREE.SphereGeometry(2.4, 48, 32), new THREE.ShaderMaterial({ uniforms: nucU, vertexShader: S.nucVert, fragmentShader: S.nucFrag, transparent: true, blending: THREE.AdditiveBlending, depthWrite: true }));
nucleus.position.copy(NUC);
nucleus.renderOrder = 2;
const glowU = { uTime: T, uIntensity: { value: 0 }, uSize: { value: 26 } };
const glow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), additive(glowU, S.glowVert, S.glowFrag, { depthTest: true }));
glow.position.copy(NUC); glow.frustumCulled = false; glow.renderOrder = 1;

const orbGeo = (() => {
  const ico = new THREE.IcosahedronGeometry(1, 2);
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', ico.getAttribute('position'));
  const n = tier.orbiters, orbit = new Float32Array(n * 4), props = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const r = 5 + Math.pow(rand(), 0.8) * 19;
    orbit.set([r, (rand() - 0.5) * 0.5, rand() * Math.PI * 2, rand() * Math.PI * 2], i * 4);
    props.set([0.9 * Math.pow(r / 5, -1.5) * (0.6 + rand() * 0.6), 0.05 + Math.pow(rand(), 3) * (r > 12 ? 0.22 : 0.45), rand()], i * 3);
  }
  g.setAttribute('aOrbit', new THREE.InstancedBufferAttribute(orbit, 4));
  g.setAttribute('aProps', new THREE.InstancedBufferAttribute(props, 3));
  g.instanceCount = n; g.userData.max = n;
  return g;
})();
const orbU = { uTime: T, uRM: RM, uNuc: { value: NUC }, uVis: { value: 0 } };
const orbiters = new THREE.Mesh(orbGeo, new THREE.ShaderMaterial({ uniforms: orbU, vertexShader: S.orbVert, fragmentShader: S.orbFrag, transparent: true }));

const ringGeo = new THREE.BufferGeometry();
{
  const n = tier.ring, pos = new Float32Array(n * 3), sd = new Float32Array(n);
  const bands = [[7, 9], [10.5, 11.5], [13, 17], [19, 23]];
  for (let i = 0; i < n; i++) {
    const b = bands[Math.floor(rand() * bands.length)];
    pos.set([lerp(b[0], b[1], rand()), rand() * Math.PI * 2, (rand() - 0.5) * 0.3], i * 3); sd[i] = rand();
  }
  ringGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  ringGeo.setAttribute('aSeed', new THREE.BufferAttribute(sd, 1));
  ringGeo.userData.max = n;
}
const ringU = { uTime: T, uPR: PR, uRM: RM, uNuc: { value: NUC }, uVis: { value: 0 } };
const ring = new THREE.Points(ringGeo, additive(ringU, S.ringVert, S.ringFrag));

const linesGeo = new THREE.BufferGeometry();
{
  const p = [];
  [6, 9, 12.5, 16, 20].forEach((r, k) => {
    const inc = 0.32 + (k - 2) * 0.04, N = 160;
    for (let i = 0; i < N; i++) {
      for (const j of [i, i + 1]) {
        const a = (j / N) * Math.PI * 2; const x = Math.cos(a) * r, z = Math.sin(a) * r;
        p.push(x, -z * Math.sin(inc), z * Math.cos(inc));
      }
    }
  });
  linesGeo.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
}
const orbitLinesU = { uNuc: { value: NUC }, uVis: { value: 0 } };
const orbitLines = new THREE.LineSegments(linesGeo, additive(orbitLinesU, S.lineVert, S.lineFrag));

[plankton, bubbles, dust, bells, tentacles, orbiters, ring, orbitLines].forEach((o, i) => { o.frustumCulled = false; o.renderOrder = 2 + i; scene.add(o); });
scene.add(nucleus); scene.add(glow);

// post-processing
const postScene = new THREE.Scene();
const postCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
const postMat = new THREE.ShaderMaterial({
  defines: { TAPS: reducedMotion ? 0 : tier.taps },
  uniforms: {
    tScene: { value: rtScene.texture }, tBloom: { value: rtBloomB.texture }, uRes: { value: new THREE.Vector2(1, 1) },
    uTime: T, uMembrane: { value: 0 }, uCross: { value: 0 }, uWarp: { value: 0 }, uPulse: PULSE, uFade: { value: 0 },
    uBloom: { value: tier.bloom ? 0.55 : 0 }, uGrain: { value: 0.035 }, uExposure: { value: 1.25 },
  },
  vertexShader: S.fsVert, fragmentShader: S.postFrag, depthTest: false, depthWrite: false,
});
const postQuad = new THREE.Mesh(fsTriangle(), postMat); postQuad.frustumCulled = false; postScene.add(postQuad);
const blurMat = new THREE.ShaderMaterial({
  uniforms: { tSrc: { value: null }, uDir: { value: new THREE.Vector2() }, uThresh: { value: 0 } },
  vertexShader: S.fsVert, fragmentShader: S.blurFrag, depthTest: false, depthWrite: false,
});
const blurScene = new THREE.Scene(); const blurQuad = new THREE.Mesh(fsTriangle(), blurMat); blurQuad.frustumCulled = false; blurScene.add(blurQuad);

// --------------------------------------------------------------- sizing
const spacer = $('#scroll-spacer');
let lastW = 0, lastH = 0;
function resize(force) {
  const w = innerWidth, h = innerHeight;
  const dpr = Math.min(devicePixelRatio || 1, tier.dpr) * renderScale;
  renderer.setPixelRatio(dpr);
  renderer.setSize(w, h);
  const bw = Math.max(2, Math.floor(w * dpr)), bh = Math.max(2, Math.floor(h * dpr));
  rtScene.setSize(bw, bh);
  rtBloomA.setSize(Math.max(2, bw >> 2), Math.max(2, bh >> 2));
  rtBloomB.setSize(Math.max(2, bw >> 2), Math.max(2, bh >> 2));
  postMat.uniforms.uRes.value.set(bw, bh);
  PR.value = dpr;
  camera.aspect = w / h; camera.updateProjectionMatrix();
  // only rebuild the scroll length on real layout changes; mobile URL bars resize height constantly
  if (force || Math.abs(w - lastW) > 2 || Math.abs(h - lastH) > lastH * 0.25) {
    const keep = progress.target;
    spacer.style.height = `${Math.round(h * CONFIG.scrollScreens)}px`;
    lastW = w; lastH = h;
    window.scrollTo(0, keep * maxScroll());
  }
}
let resizeTimer = 0;
addEventListener('resize', () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(() => resize(false), 120); });

// --------------------------------------------------------------- progress
const progress = { target: 0, cur: 0 };
const maxScroll = () => Math.max(1, document.documentElement.scrollHeight - innerHeight);
function readScroll() { if (!autoplay.on) progress.target = clamp(scrollY / maxScroll()); }
addEventListener('scroll', readScroll, { passive: true });

const autoplay = { on: false, start: 0, p0: 0 };
function startAutoplay() {
  if (progress.cur > 0.985) { replay(true); return; }
  autoplay.on = true; autoplay.start = performance.now(); autoplay.p0 = progress.target;
  document.body.classList.add('autoplaying');
  $('#btn-play').setAttribute('aria-pressed', 'true');
  $('#btn-play .label').textContent = 'Pause';
}
function stopAutoplay() {
  if (!autoplay.on) return;
  autoplay.on = false;
  document.body.classList.remove('autoplaying');
  $('#btn-play').setAttribute('aria-pressed', 'false');
  $('#btn-play .label').textContent = 'Auto-play';
}
function tickAutoplay(now) {
  if (!autoplay.on) return;
  const dur = CONFIG.autoplaySeconds * 1000 * (1 - autoplay.p0);
  const t = clamp((now - autoplay.start) / Math.max(dur, 1));
  const p = lerp(autoplay.p0, 1, t);
  progress.target = p;
  window.scrollTo(0, p * maxScroll());
  if (t >= 1) stopAutoplay();
}
const cancelers = ['wheel', 'touchstart'];
cancelers.forEach((ev) => addEventListener(ev, () => stopAutoplay(), { passive: true }));
addEventListener('keydown', (e) => {
  if (e.target.closest && e.target.closest('button')) return;
  if (['ArrowDown', 'ArrowUp', 'PageDown', 'PageUp', ' ', 'Home', 'End'].includes(e.key)) stopAutoplay();
});

// ------------------------------------------------------------ camera path
const _v = new THREE.Vector3(), _dir = new THREE.Vector3(), _dirB = new THREE.Vector3();
const aspK = () => (camera.aspect < 1 ? Math.pow(clamp(1 / camera.aspect, 1, 2.4), 0.75) : 1);
function orbitPos(p, out) {
  const u = clamp((p - ORBIT_START) / (ORBIT_END - ORBIT_START));
  const e = u * u * (3 - 2 * u);
  // portrait screens orbit wider so the nucleus and its planets fit the frame
  const k = Math.min(aspK(), 1.6);
  const a = e * 0.95, r = lerp(19, 14, u) * k, h = lerp(0, 4.2, e) * k;
  return out.set(NUC.x + Math.sin(a) * r, NUC.y + h, NUC.z + Math.cos(a) * r);
}
const endPos = new THREE.Vector3(), endPos2 = new THREE.Vector3(), dropTarget = new THREE.Vector3(0, -0.2, 0);
function cameraAt(p, t, pos, dir) {
  const k = aspK();
  if (p < 0.37) {
    // outside the drop: cloud -> fall -> leaf, camera follows her down
    const fall = smooth(0.13, 0.25, p), land = smooth(0.25, 0.33, p);
    const z = lerp(lerp(7.4, 5.6, fall), 4.3, land) * Math.min(k, 1.5) - smooth(0.33, 0.37, p) * 1.7;
    const y = lerp(lerp(1.05, 0.55, fall), 0.18, land);
    const sway = reducedMotion ? 0 : 1;
    pos.set(Math.sin(t * 0.18) * 0.12 * sway + fall * 0.25, y + Math.sin(t * 0.23) * 0.05 * sway, z);
    dir.copy(dropTarget).sub(pos).normalize();
    return;
  }
  p = journeyQ(p);
  endPos.set(0, 0.85 * Math.min(k, 1.4), 6.4 * k); endPos2.set(0.28, 0.72 * Math.min(k, 1.4), 5.8 * k);
  const sway = reducedMotion ? 0 : 1;
  if (p < ORBIT_START) {
    let z = zDescent(p);
    if (z > 1) z = 1 + (z - 1) * k;
    const inside = smooth(0.2, 0.26, p);
    pos.set(Math.sin(t * 0.21) * 0.35 * inside * sway, lerp(0.25, 0, smooth(0.0, 0.2, p)) + Math.sin(t * 0.17) * 0.25 * inside * sway, z);
    _dirB.set(-pos.x * 0.02, -pos.y * 0.02, -1);
    dir.copy(pos).negate().normalize().lerp(_dirB.normalize(), inside).normalize();
    // gently lean into the warm sun once it appears
    _v.copy(NUC).sub(pos).normalize();
    dir.lerp(_v, smooth(0.62, 0.78, p)).normalize();
  } else if (p < ORBIT_END) {
    orbitPos(p, pos);
    dir.copy(NUC).sub(pos).normalize();
  } else if (p < PULL_END) {
    const u = (p - ORBIT_END) / (PULL_END - ORBIT_END);
    orbitPos(ORBIT_END, _v);
    const settle = smooth(0.86, 1.0, u);
    const back = 1 - smooth(0, 0.5, u); // fall back onto the axis, then rise to the leaf view
    pos.set(lerp(_v.x * back, endPos.x, settle), lerp(_v.y * back, endPos.y, settle), lerp(zPull(u), endPos.z, settle));
    dir.copy(NUC).sub(pos).normalize();
    dir.lerp(_dirB.set(0, 0, -1), smooth(0.3, 0.7, u));
    _v.copy(dropTarget).sub(endPos).normalize();
    dir.lerp(_v, smooth(0.8, 1.0, u)).normalize();
  } else {
    const u = smooth(PULL_END, 1.0, p);
    pos.copy(endPos).lerp(endPos2, u);
    if (sway) { pos.x += Math.sin(t * 0.2) * 0.04; pos.y += Math.sin(t * 0.15) * 0.03; }
    dir.copy(dropTarget).sub(pos).normalize();
  }
}

// ------------------------------------------------------------------- UI
const linesRoot = $('#lines');
const lineEls = LINES.map((l) => {
  const el = document.createElement('div');
  el.className = `line pos-${l.pos}`;
  el.innerHTML = `${l.kick ? '<p class="kick"></p>' : ''}<p class="big"></p>${l.small ? '<p class="small"></p>' : ''}`;
  if (l.kick) el.querySelector('.kick').textContent = l.kick;
  el.querySelector('.big').textContent = l.big;
  if (l.small) el.querySelector('.small').textContent = l.small;
  el.setAttribute('aria-hidden', 'true');
  linesRoot.appendChild(el);
  return { el, l, last: -1 };
});
const depthNum = $('#depth-num'), depthStage = $('#depth-stage'), meterFill = $('#meter-fill'), meterTick = $('#meter-tick');
const chapterEl = $('#chapter');
for (const [cp] of CHAPTERS) { const s = document.createElement('span'); s.className = 'meter-dot'; s.style.top = `${cp * 100}%`; $('#meter').appendChild(s); }
const hint = $('#scroll-hint'), endEl = $('#end');
let lastDepthText = '', lastStage = '', endShown = false, introTime = -1;

function updateUI(p, dz) {
  for (const o of lineEls) {
    const { l } = o;
    let a = smooth(l.p - l.w, l.p - l.w + 0.025, p) * (1 - smooth(l.p + l.w - 0.025, l.p + l.w, p));
    if (l.p < 0.06) a *= smooth(0.4, 1.4, introTime); // opening line waits for the drop
    a = Math.round(a * 100) / 100;
    if (a !== o.last) {
      o.last = a;
      o.el.style.opacity = a;
      const y = reducedMotion ? 0 : (l.p - p) * 260;
      o.el.style.transform = `translate3d(0, ${y.toFixed(1)}px, 0)`;
      o.el.style.visibility = a > 0 ? 'visible' : 'hidden';
      o.el.setAttribute('aria-hidden', a > 0.5 ? 'false' : 'true');
    }
  }
  const meters = (dz / DEPTH_SPAN) * CONFIG.dropDiameterMeters;
  const txt = `${meters > 0.000005 ? '\u2212' : meters < -0.000005 ? '+' : '\u2002'}${Math.abs(meters).toFixed(5)} m`;
  if (txt !== lastDepthText) { depthNum.textContent = txt; lastDepthText = txt; }
  let st = STAGES[0][1], ci = 0; STAGES.forEach(([sp, name], i) => { if (p >= sp) { st = name; ci = i; } });
  if (st !== lastStage) { depthStage.textContent = st; lastStage = st; if (chapterEl) chapterEl.textContent = `${CHAPTERS[ci][1]} — ${CHAPTERS[ci][2]}`; }
  meterFill.style.transform = `scaleY(${p.toFixed(4)})`;
  meterTick.style.transform = `translateY(${(p * 100).toFixed(2)}%)`;
  hint.style.opacity = (1 - smooth(0.005, 0.03, p)) * smooth(2.5, 3.5, introTime);
  const showEnd = p > 0.982;
  if (showEnd !== endShown) { endShown = showEnd; endEl.classList.toggle('visible', showEnd); endEl.setAttribute('aria-hidden', String(!showEnd)); endEl.inert = !showEnd; document.body.classList.toggle('ending', showEnd); }
}

const sound = new SoundEngine();
function setSoundButton() {
  const b = $('#btn-sound');
  b.setAttribute('aria-pressed', String(!sound.muted));
  b.setAttribute('aria-label', sound.muted ? 'Turn sound on' : 'Mute sound');
  b.classList.toggle('off', sound.muted);
}
$('#btn-sound').addEventListener('click', () => {
  if (!sound.ctx) { sound.muted = false; sound.start(); } else sound.setMuted(!sound.muted);
  setSoundButton();
});
$('#btn-play').addEventListener('click', () => (autoplay.on ? stopAutoplay() : startAutoplay()));
const fsBtn = $('#btn-fs');
if (!document.fullscreenEnabled && !document.webkitFullscreenEnabled) fsBtn.hidden = true;
fsBtn.addEventListener('click', () => {
  const d = document;
  if (d.fullscreenElement || d.webkitFullscreenElement) (d.exitFullscreen || d.webkitExitFullscreen).call(d);
  else { const el = d.documentElement; (el.requestFullscreen || el.webkitRequestFullscreen).call(el); }
});
document.addEventListener('fullscreenchange', () => fsBtn.classList.toggle('on', !!document.fullscreenElement));

const fadeEl = $('#fade');
function replay(thenAutoplay) {
  stopAutoplay();
  fadeEl.classList.add('on');
  setTimeout(() => {
    window.scrollTo(0, 0);
    progress.target = progress.cur = 0;
    introTime = 0;
    snapCamera();
    fadeEl.classList.remove('on');
    if (thenAutoplay) startAutoplay();
  }, 700);
}
$('#btn-replay').addEventListener('click', () => replay(false));
$('#btn-share').addEventListener('click', async () => {
  const url = location.origin + location.pathname;
  let ok = false;
  try { await navigator.clipboard.writeText(url); ok = true; } catch (e) {
    const ta = document.createElement('textarea'); ta.value = url; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select();
    try { ok = document.execCommand('copy'); } catch (e2) { ok = false; }
    ta.remove();
  }
  const toast = $('#toast');
  toast.textContent = ok ? 'Link copied' : url;
  toast.classList.add('on');
  setTimeout(() => toast.classList.remove('on'), 2200);
});

document.addEventListener('visibilitychange', () => { if (document.hidden) sound.pause(); else { sound.resume(); last = performance.now(); } });
canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); showFallback('The graphics context was lost. Reload the page to continue.'); });

function showFallback(msg) {
  const f = $('#fallback');
  if (msg) f.querySelector('p').textContent = msg;
  f.hidden = false;
  $('#loader')?.classList.add('done');
}

// ---------------------------------------------------------------- frame
const camPos = new THREE.Vector3(), camDir = new THREE.Vector3(), prevPos = new THREE.Vector3(0, 0.25, 7.5);
let last = performance.now(), warp = 0, prevDropDist = 99, started = false;
const fpsWin = { t: 0, n: 0, low: 0, high: 0 };
const state = { dz: 0 };

function beatPulse(t) {
  const b = (t % 1.4) / 1.4;
  return Math.exp(-Math.pow(b / 0.06, 2)) + 0.6 * Math.exp(-Math.pow((b - 0.2) / 0.06, 2)) + Math.exp(-Math.pow((b - 1) / 0.06, 2));
}

function snapCamera() {
  cameraAt(progress.cur, T.value, camPos, camDir);
  prevPos.copy(camPos); warp = 0; prevDropDist = camPos.length();
}

function update(dt, now) {
  T.value += dt;
  const t = T.value;
  tickAutoplay(now);
  const k = reducedMotion ? 6 : 2.6;
  progress.cur += (progress.target - progress.cur) * (1 - Math.exp(-dt * k));
  if (Math.abs(progress.target - progress.cur) < 1e-5) progress.cur = progress.target;
  const p = progress.cur;
  if (introTime >= 0) introTime += dt;

  cameraAt(p, t, camPos, camDir);
  const speed = camPos.distanceTo(prevPos) / Math.max(dt, 1e-3);
  prevPos.copy(camPos);
  const warpTarget = reducedMotion ? 0 : clamp((speed - 18) / 70);
  warp += (warpTarget - warp) * (1 - Math.exp(-dt * 6));
  camera.position.copy(camPos);
  camera.fov = 50 + warp * 16;
  camera.updateProjectionMatrix();
  camera.lookAt(_v.copy(camPos).add(camDir));
  camera.updateMatrixWorld();

  const dz = 1 - camPos.z;       // depth below the skin, in world units
  state.dz = dz;
  const dropDist = camPos.length();
  const q = journeyQ(p);
  const dawn = smooth(0.938, 0.985, q);
  const storm = (1 - smooth(0.3, 0.42, p)) + smooth(0.94, 1.0, p) * 0.75;
  bgMat.uniforms.uStorm.value = clamp(storm);
  bgMat.uniforms.uRain.value = band(p, 0.1, 0.17, 0.27, 0.34) * (reducedMotion ? 0.4 : 1);
  const ocean = smooth(-0.8, 2.2, dz) * (1 - dawn) * smooth(0.36, 0.44, p);
  const deep = smooth(80, 135, dz);
  const pulseAmt = band(dz, 90, 120, 178, 200) + 0.25 * smooth(170, 195, dz);
  const pulse = beatPulse(sound.time) * pulseAmt;
  const coreVis = smooth(168, 192, dz) * (1 - dawn);

  PULSE.value = pulse;
  bgMat.uniforms.uOcean.value = ocean;
  bgMat.uniforms.uDeep.value = deep;
  bgMat.uniforms.uDawn.value = dawn;
  bgMat.uniforms.uRays.value = 1 - smooth(30, 95, dz);
  bgMat.uniforms.uNucGlow.value = smooth(100, 180, dz);
  bgMat.uniforms.uNucDir.value.copy(NUC).sub(camPos).normalize();
  LIGHT.value.copy(L0).lerp(SUN.value, dawn).normalize();

  // the drop forms on arrival, then wobbles with surface tension
  const ft = Math.max(introTime, 0);
  const form = reducedMotion ? 1 : smooth(0, 2.4, ft);
  dropMat.uniforms.uForm.value = form;
  const sc = reducedMotion ? smooth(0, 0.8, ft) : (ft < 2.2 ? 1 - Math.pow(1 - clamp(ft / 2.2), 3) * 1 : 1);
  dropMat.uniforms.uScale.value = sc * (1 + (reducedMotion ? 0 : 0.06 * Math.sin(ft * 6.5) * Math.exp(-ft * 1.2))) * (1 - 0.38 * smooth(0.9, 0.99, p));
  dropMat.uniforms.uSquash.value = (reducedMotion ? 1 : 1 + 0.07 * Math.sin((ft - 1.6) * 10) * Math.exp(-Math.max(ft - 1.6, 0) * 2.2) * (ft > 1.6 ? 1 : 0))
    * (1 - 0.15 * Math.exp(-Math.pow((p - 0.29) / 0.016, 2))) * (1 + 0.1 * Math.exp(-Math.pow((p - 0.325) / 0.02, 2)));
  dropMat.uniforms.uWobble.value = reducedMotion ? 0.3 : 1;
  dropMat.uniforms.uRipple.value = 0.25 + 0.75 * smooth(4, 1.2, dropDist);
  dropMat.uniforms.uSkin.value = smooth(3.8, 1.25, dropDist) * (1 - dawn);
  const dropOpacity = smooth(0.62, 0.98, dropDist);
  dropMat.uniforms.uOpacity.value = dropOpacity;
  drop.visible = dropOpacity > 0.002;
  dropMat.uniforms.uTear.value = (1 - smooth(0.23, 0.30, p)) * (1 - dawn) + smooth(0.94, 1.0, p) * 0.35;
  drop.position.y = -0.24 * clamp((1 - smooth(0.37, 0.43, p)) * smooth(0.24, 0.32, p) + dawn);
  dropMat.uniforms.uStretch.value = band(p, 0.13, 0.19, 0.24, 0.28);
  const leafAmt = Math.max(band(p, 0.17, 0.27, 0.38, 0.45), dawn);
  leafMat.uniforms.uDawn.value = leafAmt;
  dropMat.uniforms.uLeaf.value = leafAmt;
  leaf.position.y = lerp(-3.4, -0.81, smooth(0.15, 0.28, p)) * (1 - dawn) + (-0.81) * dawn;
  dropMat.depthWrite = dropOpacity > 0.99;
  leaf.visible = leafAmt > 0.002;

  // crossing the skin
  const membrane = Math.exp(-Math.pow((dropDist - 0.95) / 0.28, 2)) * (reducedMotion ? 0.35 : 1);
  postMat.uniforms.uMembrane.value = membrane * (dz > -3 ? 1 : 0);
  postMat.uniforms.uCross.value = clamp((1.3 - dropDist) / 0.6);
  if (prevDropDist > 1 && dropDist <= 1) sound.plunge(true);
  if (prevDropDist <= 1 && dropDist > 1 && p > 0.5) sound.plunge(false);
  prevDropDist = dropDist;

  planktonMat.uniforms.uOpacity.value = band(dz, 0, 10, 80, 108) * (1 - dawn);
  bubbleMat.uniforms.uOpacity.value = band(dz, 0, 6, 60, 92) * (1 - dawn);
  dustMat.uniforms.uOpacity.value = smooth(-0.5, 4, dz) * (1 - dawn) * (0.8 - 0.3 * smooth(120, 170, dz) + 0.4 * smooth(175, 200, dz));
  dustMat.uniforms.uWarm.value = smooth(150, 200, dz);
  jellyU.uOpacity.value = band(dz, 82, 108, 160, 185) * (1 - dawn);
  const nucI = smooth(95, 185, dz) * (1 - dawn);
  nucU.uIntensity.value = smooth(135, 185, dz) * (1 - dawn) + 0.0;
  const far = 1 - smooth(135, 180, dz);
  glowU.uIntensity.value = nucI * (0.8 + pulse * 0.15) * (1 + far * 0.6);
  glowU.uSize.value = lerp(10, 30, smooth(130, 195, dz));
  nucleus.visible = glow.visible = nucI > 0.003;
  nucleus.material.depthWrite = nucU.uIntensity.value > 0.6;
  orbU.uVis.value = coreVis; ringU.uVis.value = coreVis; orbitLinesU.uVis.value = coreVis;
  orbiters.visible = ring.visible = orbitLines.visible = coreVis > 0.003;
  vaporMat.uniforms.uOpacity.value = band(p, 0.85, 0.91, 0.995, 1.01);
  vapor.visible = vaporMat.uniforms.uOpacity.value > 0.003;
  plankton.visible = planktonMat.uniforms.uOpacity.value > 0.003;
  bubbles.visible = bubbleMat.uniforms.uOpacity.value > 0.003;
  dust.visible = dustMat.uniforms.uOpacity.value > 0.003;
  bells.visible = tentacles.visible = jellyU.uOpacity.value > 0.003;

  postMat.uniforms.uWarp.value = warp;
  postMat.uniforms.uExposure.value = lerp(1.25, 1.0, dawn);
  postMat.uniforms.uGrain.value = lerp(0.032, 0.018, dawn);

  updateUI(p, dz);
  sound.update({
    rain: (1 - smooth(0.3, 0.42, p)) * 0.9 + smooth(0.94, 1.0, p) * 0.25,
    ocean, bubbles: bubbleMat.uniforms.uOpacity.value, deep: band(dz, 70, 120, 185, 205) * (1 - dawn),
    pulse: pulseAmt * (1 - dawn), core: coreVis, dawn, warp,
  }, dt);
}

function render() {
  renderer.setRenderTarget(rtScene);
  renderer.render(scene, camera);
  if (tier.bloom && postMat.uniforms.uBloom.value > 0) {
    blurMat.uniforms.tSrc.value = rtScene.texture; blurMat.uniforms.uThresh.value = 0.75;
    blurMat.uniforms.uDir.value.set(1 / rtBloomA.width, 0);
    renderer.setRenderTarget(rtBloomA); renderer.render(blurScene, postCam);
    blurMat.uniforms.tSrc.value = rtBloomA.texture; blurMat.uniforms.uThresh.value = 0;
    blurMat.uniforms.uDir.value.set(0, 1 / rtBloomB.height);
    renderer.setRenderTarget(rtBloomB); renderer.render(blurScene, postCam);
  }
  renderer.setRenderTarget(null);
  renderer.render(postScene, postCam);
}

function adapt(dt) {
  if (!adaptive) return;
  fpsWin.t += dt; fpsWin.n++;
  if (fpsWin.t < 2) return;
  const fps = fpsWin.n / fpsWin.t; fpsWin.t = 0; fpsWin.n = 0;
  if (fps < 45) {
    fpsWin.high = 0;
    if (renderScale > 0.6) { renderScale = Math.max(0.55, renderScale - 0.15); resize(false); }
    else {
      for (const g of [plankton.geometry, bubbles.geometry, orbGeo]) g.instanceCount = Math.max(Math.floor(g.userData.max * 0.25), Math.floor(g.instanceCount * 0.7));
      dustGeo.setDrawRange(0, Math.max(Math.floor(dustGeo.userData.max * 0.25), Math.floor((dustGeo.drawRange.count === Infinity ? dustGeo.userData.max : dustGeo.drawRange.count) * 0.7)));
      if (tier.bloom) postMat.uniforms.uBloom.value = 0;
    }
  } else if (fps > 58 && renderScale < 1) {
    if (++fpsWin.high >= 3) { fpsWin.high = 0; renderScale = Math.min(1, renderScale + 0.1); resize(false); }
  }
  if (params.has('debug')) $('#debug').textContent = `${fps.toFixed(0)} fps  tier ${tierName}  scale ${renderScale.toFixed(2)}`;
}

function frame(now) {
  requestAnimationFrame(frame);
  if (document.hidden) return;
  const dt = Math.min((now - last) / 1000, 0.1); last = now;
  update(dt, now);
  render();
  if (started) adapt(dt);
}

// ----------------------------------------------------------------- loader
async function boot() {
  const bar = $('#load-fill'), pct = $('#load-pct');
  const setP = (v) => { bar.style.transform = `scaleX(${v})`; pct.textContent = `${Math.round(v * 100)}%`; };
  setP(0.1);
  resize(true);
  const fontWait = document.fonts ? Promise.race([document.fonts.ready, new Promise((r) => setTimeout(r, 2500))]) : Promise.resolve();
  await fontWait; setP(0.35);
  await new Promise((r) => requestAnimationFrame(r));
  // compile every program up front so the journey never hitches on a new shader
  const vis = scene.children.map((o) => o.visible);
  scene.children.forEach((o) => { o.visible = true; });
  try {
    if (renderer.compileAsync) await renderer.compileAsync(scene, camera); else renderer.compile(scene, camera);
    renderer.compile(postScene, postCam); renderer.compile(blurScene, postCam);
  } catch (e) { console.warn('precompile', e); }
  setP(0.7);
  scene.children.forEach((o, i) => { o.visible = vis[i]; });
  for (const p of [0.1, 0.35, 0.6, 0.82, 0.99]) { progress.cur = progress.target = p; update(0.016, performance.now()); render(); await new Promise((r) => requestAnimationFrame(r)); }
  progress.cur = progress.target = 0;
  snapCamera();
  setP(1);
  document.body.classList.add('ready');
  $('#tier').textContent = tierName;

  const startP = parseFloat(params.get('p'));
  if (!Number.isNaN(startP)) { // test / deep-link hook: ?p=0.4 jumps straight to a depth without sound
    enter(false);
    introTime = 5;
    progress.cur = progress.target = clamp(startP);
    window.scrollTo(0, progress.target * maxScroll());
    snapCamera();
  }
  requestAnimationFrame(frame);
}

function enter(withSound) {
  if (started) return;
  started = true;
  if (withSound) { sound.muted = false; sound.start(); } else sound.muted = true;
  setSoundButton();
  introTime = 0;
  progress.cur = progress.target = 0;
  window.scrollTo(0, 0);
  document.body.classList.add('entered');
  $('#loader').classList.add('done');
  fpsWin.t = 0; fpsWin.n = 0;
}
$('#btn-enter').addEventListener('click', () => enter(true));
$('#btn-enter-muted').addEventListener('click', () => enter(false));

if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
window.scrollTo(0, 0);

// small API for automated tests and screenshots
window.__drop = {
  setProgress(p) { stopAutoplay(); progress.cur = progress.target = clamp(p); window.scrollTo(0, progress.target * maxScroll()); snapCamera(); },
  state: () => ({ p: progress.cur, target: progress.target, dz: state.dz, tier: tierName, renderScale, autoplay: autoplay.on, muted: sound.muted, audio: sound.ctx ? sound.ctx.state : 'none', halfFloat: halfOk }),
  startAutoplay, stopAutoplay,
};

boot().catch((e) => { console.error(e); showFallback(); });
