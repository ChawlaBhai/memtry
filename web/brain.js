// The picture of the brain: raw WebGL points and threads, with ordinary buttons on top for the names.
// It draws only while something moves, then stops completely.
import { h, still, ago, many, who } from './dom.js';

const calm = matchMedia('(prefers-reduced-motion: reduce)');
const FOV = Math.tan((38 * Math.PI) / 360);
const HEAD = 'precision highp float;';
const VS = `${HEAD}
attribute vec3 p; attribute vec4 a;
uniform mat4 vp; uniform vec3 fc; uniform vec4 fl[4]; uniform vec4 u; uniform vec4 w; uniform vec2 off;
varying vec4 c; varying float soft;
// a: size, heat, group, look (0 light, 1 borrowed, 2 brain, 3 glow)   u: time, scale, focus group, focus amount   w: spread, grow, hover, glow
void main(){
float s=fract(sin(dot(p,vec3(12.9,78.2,37.7)))*43758.5);
float mine=step(abs(a.z-u.z),.5);
vec3 q=mix(p,fc+(p-fc)*w.x,mine);
float g=clamp(w.y*1.7-s*.7,0.,1.); g=1.-pow(1.-g,3.);
q*=g;
vec4 v=vp*vec4(q,1.); v.xy+=off*v.w; gl_Position=v;
float f=0.; for(int i=0;i<4;i++) f+=(1.-step(.5,abs(fl[i].x-a.z)))*fl[i].y;
float hov=(1.-step(.5,abs(w.z-a.z)));
soft=a.w>2.5?1.:0.;
float brain=step(1.5,a.w)*(1.-soft);
float tw=.8+.2*sin(u.x*(.5+s*1.4)+s*44.);
float away=mix(1.,mix(brain>.5?.3:.09,1.,mine),u.w);
float size=a.x*u.y/v.w*(1.+f*(soft>.5?.35:.8));
float small=min(1.,size/1.7); size=max(size,1.7);
gl_PointSize=min(size,300.);
float near=smoothstep(-.75,.75,w.w-v.w);
vec3 ember=vec3(.62,.27,.07), amber=vec3(1.,.63,.1), cream=vec3(1.,.83,.55);
vec3 col=a.y<.5?mix(ember,amber,a.y*2.):mix(amber,cream,a.y*2.-1.);
if(a.w>.5&&a.w<1.5) col=mix(vec3(.2,.36,.7),vec3(.62,.78,1.),a.y);
float al=soft>.5?(.10+.16*a.y+f*.5+hov*.16):brain>.5?a.y*(.06+.62*near*near):(.42+.58*a.y+f+hov*.3)*(.55+.6*near);
c=vec4(col*(1.+f*.6),al*small*tw*away*g);
}`;
const FS = `${HEAD}
varying vec4 c; varying float soft;
void main(){
float d=length(gl_PointCoord-.5)*2.; if(d>1.) discard;
float e=1.-d,g=exp(-d*d*13.);
float k=soft>.5?e*e*.55:g+e*e*.16;
vec3 col=soft>.5?c.rgb:mix(c.rgb,vec3(1.,.9,.76),g*.45);
gl_FragColor=vec4(col*c.a*k,0.);
}`;
const LVS = `${HEAD} attribute vec3 p; attribute vec3 a; uniform mat4 vp; uniform vec4 u; uniform vec2 off; varying float o;
void main(){ vec4 v=vp*vec4(p*u.w,1.); v.xy+=off*v.w; gl_Position=v; float on=max(1.-step(.5,abs(a.x-u.x)),1.-step(.5,abs(a.y-u.x))); o=a.z*(u.x<-.5?1.:mix(.35,3.6,on))*u.y; }`;
const LFS = `${HEAD} varying float o; void main(){ gl_FragColor=vec4(vec3(1.,.68,.28)*o,0.); }`;
const SVS = `${HEAD} attribute vec2 p; uniform vec4 q; varying vec2 v; void main(){ v=p*4.; gl_Position=vec4(q.xy+p*q.zw,0.,1.); }`;
const SFS = `${HEAD} varying vec2 v; uniform vec3 u;
float H(vec3 p){ p=fract(p*.3183+.1); p*=17.; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
float N(vec3 x){ vec3 i=floor(x),f=fract(x); f=f*f*(3.-2.*f);
return mix(mix(mix(H(i),H(i+vec3(1,0,0)),f.x),mix(H(i+vec3(0,1,0)),H(i+vec3(1,1,0)),f.x),f.y),mix(mix(H(i+vec3(0,0,1)),H(i+vec3(1,0,1)),f.x),mix(H(i+vec3(0,1,1)),H(i+vec3(1,1,1)),f.x),f.y),f.z); }
void main(){
float r=length(v); if(r>4.) discard; vec3 col; float t=u.x*.22;
float disc=smoothstep(1.06,.86,r);
float z=sqrt(max(0.,1.-r*r));
vec3 g=vec3(v,z)*4.5; g+=1.6*vec3(N(g*.7+t),N(g*.7+9.-t),0.);
float n=N(g+t)*.5+N(g*2.3-t)*.3+N(g*5.1)*.2;
vec3 body=mix(vec3(1.,.42,.01),vec3(1.,.8,.42),smoothstep(.3,.72,n)*.7+z*z*.42);
vec2 d=v/max(r,.001);
float ray=N(vec3(d*2.6,r*.7-t*1.6))*.6+N(vec3(d*7.,r*1.4-t*2.4))*.4;
float fall=max(0.,1.-r/4.);
float cor=exp(-max(r-.96,0.)*2.6)*(.5+.75*ray)+fall*fall*fall*.2;
col=mix(vec3(1.,.56,.08)*cor,body,disc);
gl_FragColor=vec4(col*u.y*(1.+u.z*.5),0.);
}`;
const TVS = `${HEAD} attribute vec4 p; uniform vec3 s; varying float o; void main(){ gl_Position=vec4(p.x/s.x*2.-1.,1.-p.y/s.y*2.,0.,1.); gl_PointSize=p.z*s.z; o=p.w; }`;
const TFS = `${HEAD} varying float o; void main(){ float e=max(0.,1.-length(gl_PointCoord-.5)*2.); gl_FragColor=vec4((vec3(1.,.66,.16)*e*e*e+vec3(1.,.95,.8)*smoothstep(.62,.95,e))*o,0.); }`;

const hash = (s) => { let x = 2166136261; for (let i = 0; i < s.length; i++) x = Math.imul(x ^ s.charCodeAt(i), 16777619); return x >>> 0; };
const rng = (s) => () => ((s = (s + 0x6d2b79f5) | 0), (((Math.imul(s ^ (s >>> 15), 1 | s) ^ (s >>> 7)) >>> 0) % 100000) / 100000);
const lerp = (a, b, k) => a + (b - a) * k;
const ease = (k) => (k < 0.5 ? 4 * k * k * k : 1 - (-2 * k + 2) ** 3 / 2);
const days = (t) => (t ? Math.max(0, (Date.now() - new Date(t)) / 864e5) : 400);
const warm = (t) => 1 / (1 + (days(t) / 9) ** 0.8); // 1 today, about half after nine days

/** Lights strung along the folds of a brain: two halves, a lower lobe each side, the small brain at the back, the stem. Front is -z. */
function folds(count, small) {
  const R = rng(11), out = [];
  const LOBES = [
    { c: [0, 0.05, 0], r: [0.74, 0.62, 1], share: 0.8 },
    { c: [0.42, -0.23, -0.2], r: [0.27, 0.19, 0.5], share: 0.1 },
    { c: [0.17, -0.29, 0.62], r: [0.33, 0.18, 0.25], share: 0.1, fine: true }];
  const within = (l, x, y, z) => ((Math.abs(x) - l.c[0]) / l.r[0]) ** 2 + ((y - l.c[1]) / (l === LOBES[0] && y < 0.05 ? l.r[1] * 0.6 : l.r[1])) ** 2 + ((z - l.c[2]) / l.r[2]) ** 2;
  for (const l of LOBES) {
    const fold = l.fine ? (x, y, z) => Math.sin(y * 21 + Math.sin(z * 3 + x) * 0.9)
      : (x, y, z, s) => Math.sin(9.5 * x + 2.2 * Math.sin(7 * y + 1.3) + 2 * Math.sin(7.6 * z + s)) + Math.sin(10.5 * z + 2.3 * Math.sin(6.6 * y + s) + 1.9 * Math.sin(7.2 * x));
    for (let i = 0, tries = 0; i < count * l.share && tries < count * 9; tries++) {
      const v = 1 - 2 * R(), a = R() * 6.2832, q = Math.sqrt(1 - v * v); let d = [q * Math.cos(a), v, q * Math.sin(a)];
      const side = d[0] < 0 ? -1 : 1, loose = R() < 0.13;
      // Walk to the nearest fold line, so the lights draw lines and not fog.
      if (!loose) { let f = 1; for (let k = 0; k < 7; k++) { f = fold(...d, side); const e = 0.004, g = [0, 1, 2].map((c) => { const t = [...d]; t[c] += e; return (fold(...t, side) - f) / e; }), n = g[0] ** 2 + g[1] ** 2 + g[2] ** 2 + 0.5, m = f / n; d = d.map((x, c) => x - g[c] * m); const h2 = Math.hypot(...d); d = d.map((x) => x / h2); } if (Math.abs(f) > 0.08) continue; }
      if (d[0] * side < 0) continue;
      let x = l.c[0] * side + d[0] * l.r[0], y = l.c[1] + d[1] * l.r[1] * (l === LOBES[0] && d[1] < 0 ? 0.6 : 1), z = l.c[2] + d[2] * l.r[2];
      if (LOBES.some((o) => o !== l && within(o, x, y, z) < 0.97)) continue;
      if (!l.c[0]) { x += side * 0.045; z *= 1 - 0.09 * Math.exp(-((x / 0.13) ** 2)); if (d[1] > 0) y -= 0.12 * Math.exp(-((x / 0.1) ** 2)); if (z < 0) y -= 0.09 * z * z; }
      const j = loose ? 0 : 0.006; i++;
      out.push(x + (R() - 0.5) * j, y + (R() - 0.5) * j, z + (R() - 0.5) * j, loose ? 0.009 : (small ? 0.016 : 0.0115) + 0.005 * R(), loose ? 0.3 : (small ? 0.72 : 0.5) + 0.4 * R(), -1, 2);
    }
  }
  // The long split between the two halves, which is what makes it a brain from above.
  for (let i = 0; i < count * 0.06; i++) { const a = -1.5 + 3.05 * R(), s = i % 2 ? 1 : -1, y = Math.cos(a) * 0.62, z = Math.sin(a) * 0.93; out.push(s * (0.034 + 0.012 * Math.sin(a * 9 + s)) + (R() - 0.5) * 0.008, 0.05 + y - 0.07 - (z < 0 ? 0.09 * z * z : 0), z, (small ? 0.016 : 0.0115) + 0.005 * R(), (small ? 0.8 : 0.5) + 0.4 * R(), -1, 2); }
  for (let i = 0; i < count * 0.018; i++) { const a = R() * 6.28, k = R(); out.push(Math.cos(a) * 0.075, -0.4 - k * 0.36, 0.34 + Math.sin(a) * 0.075 + k * 0.09, 0.011, 0.6 * (1 - k), -1, 2); }
  return out;
}

/** Where each repo sits: nearer the sun the more recently it was used, pushed apart so names don't pile up. */
function place(repos, links, tall) {
  const n = repos.length, P = repos.map((r, i) => {
    const R = rng(hash(r.slug)), v = 1 - (2 * (i + 0.5)) / n, a = i * 2.39996 + R() * 0.5, q = Math.sqrt(1 - v * v), far = 0.5 + 0.34 * (1 - warm(r.used || r.updated));
    return tall ? [q * Math.cos(a) * 0.6 * far * 1.25, (R() - 0.35) * 0.4, v * 0.98 * far * 1.1] : [(R() - 0.4) * 0.7, v * 0.5 * far * 1.1, q * Math.cos(a) * 0.98 * far * 1.2];
  });
  const at = Object.fromEntries(repos.map((r, i) => [r.slug, i])), W = tall ? [1, 0.25, 1] : [0.3, 1.15, 1], need = Math.min(0.5, 1.28 / Math.sqrt(n + 2));
  for (let k = 0; k < 260; k++) {
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        const d = [0, 1, 2].map((c) => (P[i][c] - P[j][c]) * W[c]), l = Math.hypot(...d) || 0.01;
        if (l < need) for (let c = 0; c < 3; c++) { const s = ((need - l) / l) * d[c] * 0.4; P[i][c] += s; P[j][c] -= s; }
      }
      const s = [P[i][0] * W[0], P[i][1] * W[1] - (tall ? 0 : 0.09), P[i][2] * W[2] + (tall ? 0.09 : 0)], l = Math.hypot(...s) || 0.01; // names hang below, so keep more room above the sun
      if (l < 0.45) for (let c = 0; c < 3; c++) P[i][c] += (s[c] / l) * (0.45 - l) * 0.5;
      const e = Math.hypot(P[i][0] / 0.6, (P[i][1] - 0.04) / (P[i][1] < 0 ? 0.36 : 0.52), P[i][2] / 0.86);
      if (e > 1) for (let c = 0; c < 3; c++) P[i][c] /= lerp(1, e, 0.6);
    }
    for (const { a, b } of links) if (at[a] != null && at[b] != null) for (let c = 0; c < 3; c++) { const s = (P[at[b]][c] - P[at[a]][c]) * 0.004; P[at[a]][c] += s; P[at[b]][c] -= s; }
  }
  return P;
}

export function makeBrain({ onopen }) {
  const canvas = h('canvas', { 'aria-hidden': 'true' }), names = h('div', 'names'), line = h('p', { class: 'told', role: 'status' }), ports = h('div', { class: 'ports', role: 'group', label: 'Agents' });
  const el = h('div', 'sky', canvas, names, h('div', 'foot', line, ports));
  const small = Math.min(innerWidth, innerHeight) < 600;
  const gl = canvas.getContext('webgl', { alpha: false, antialias: false, depth: false, powerPreference: 'low-power' });
  let map = null, list = [], pos = [], you = null, prog, buf = {}, counts = { pts: 0, lines: 0 }, W = 0, H = 0, dpr = 1, tall = false, lost = !gl;
  let raf = 0, last = 0, time = 0, pace = 0, awake = 0, grow = 0, on = true, hover = -1, fpsAcc = 0, fpsN = 0, cap = Math.min(devicePixelRatio || 1, small ? 1.75 : 2);
  let focus = -1, inside = 0, spread = 1, glowSun = 0, pulses = [], flash = [], labelTick = 0;
  const cam = { yaw: 0, pitch: 0, dist: 4, x: 0, y: 0, z: 0 }, home = { ...cam }, from = { ...cam }, to = { ...cam }; let fly = 1, flyMs = 1;
  const drag = { yaw: 0, pitch: 0, zoom: 1, vy: 0 };
  const M = new Float32Array(16), off = [0, 0], goalOff = [0, 0]; let cards = 0;
  let space = { left: 0, bottom: 0 }, ties = [];

  function shader(vs, fs) {
    const p = gl.createProgram();
    for (const [t, s] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); gl.attachShader(p, o); }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) || 'The picture could not start');
    const u = {}, a = {};
    for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) { const n = gl.getActiveUniform(p, i).name; u[n.replace('[0]', '')] = gl.getUniformLocation(p, n); }
    for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_ATTRIBUTES); i++) { const n = gl.getActiveAttrib(p, i).name; a[n] = gl.getAttribLocation(p, n); }
    return { p, u, a };
  }
  function start() {
    prog = { pts: shader(VS, FS), line: shader(LVS, LFS), sun: shader(SVS, SFS), pulse: shader(TVS, TFS) };
    for (const k of ['pts', 'line', 'quad', 'pulse']) buf[k] = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf.quad); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.clearColor(20 / 255, 13 / 255, 8 / 255, 1);
  }
  if (gl) try { start(); } catch { lost = true; }
  const hear = (...a) => canvas.addEventListener(...a);
  hear('webglcontextlost', (e) => { e.preventDefault(); lost = true; });
  hear('webglcontextrestored', () => { lost = false; start(); build(); wake(); });

  function build() {
    if (!map) return;
    you = map.repos.find((r) => r.kind === 'you') || null;
    list = map.repos.filter((r) => r !== you).sort((a, b) => b.count - a.count || (a.slug < b.slug ? -1 : 1));
    const key = tall + list.map((r) => r.slug).sort().join('|');
    if (key !== placed.key) { placed = { key, at: {} }; place(list, map.links, tall).forEach((p, i) => { placed.at[list[i].slug] = p; }); }
    pos = list.map((r) => placed.at[r.slug]);
    const pts = folds(small ? 5600 : 10500, small), total = map.repos.reduce((n, r) => n + r.count, 0), most = Math.min(400, Math.max(40, 6000 / (list.length + 1)));
    list.forEach((r, i) => {
      const R = rng(hash(r.slug) + 5), [x, y, z] = pos[i], heat = warm(r.used || r.updated), blue = r.borrowed ? 1 : 0;
      r.rad = Math.min(0.26, 0.035 + 0.024 * Math.cbrt(r.count));
      pts.push(x, y, z, r.rad * 4.6, heat, i, 3);
      const n = Math.min(r.ages.length, most);
      for (let k = 0; k < n; k++) {
        const v = 1 - 2 * R(), a = R() * 6.2832, q = Math.sqrt(1 - v * v), d = r.rad * Math.pow(R(), 0.55);
        pts.push(x + q * Math.cos(a) * d, y + v * d, z + q * Math.sin(a) * d, 0.02 + 0.014 * R(), Math.min(1, 0.12 + 0.5 * heat + 0.5 * warm(r.ages[k]) * R()), i, blue);
      }
      if (!n) pts.push(x, y, z, 0.03, 0.15, i, blue);
    });
    sun.r = 0.06 + 0.017 * Math.log10(total + 1);
    if (you) { const R = rng(3), n = Math.min(you.count, 160); for (let k = 0; k < n; k++) { const a = R() * 6.2832, d = sun.r * (1.5 + R() * 0.9), t = (R() - 0.5) * 0.7; pts.push(Math.cos(a) * d, Math.sin(a) * d * 0.35 + t * 0.1, Math.sin(a) * d, 0.018 + 0.01 * R(), 0.6 + 0.4 * R(), 900, 0); } }
    const lines = [], idx = Object.fromEntries(list.map((r, i) => [r.slug, i])), S = 18;
    const curve = (A, B, i, j, o) => {
      const m = [0, 1, 2].map((c) => ((A[c] + B[c]) / 2) * 0.72), at = (k) => [0, 1, 2].map((c) => (1 - k) ** 2 * A[c] + 2 * k * (1 - k) * m[c] + k * k * B[c]);
      for (let s = 0; s < S; s++) for (const k of [s / S, (s + 1) / S]) lines.push(...at(k), i, j, o * (0.35 + 0.65 * Math.sin(k * Math.PI)));
    };
    for (const l of map.links) if (idx[l.a] != null && idx[l.b] != null) curve(pos[idx[l.a]], pos[idx[l.b]], idx[l.a], idx[l.b], 0.2 + 0.05 * Math.min(4, l.why.length));
    list.forEach((r, i) => { const t = warm(r.used || r.updated); if (t > 0.3) curve([0, 0, 0], pos[i], i, i, 0.12 * t); });
    counts = { pts: pts.length / 7, lines: lines.length / 6 };
    if (!lost) { gl.bindBuffer(gl.ARRAY_BUFFER, buf.pts); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(pts), gl.STATIC_DRAW); gl.bindBuffer(gl.ARRAY_BUFFER, buf.line); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(lines), gl.STATIC_DRAW); }
    label();
  }
  const sun = { r: 0.12 }; let placed = {};
  const spot = (i) => (i >= 0 && i !== 900 ? pos[i] : [0, 0, 0]);

  const tags = new Map();
  function label() {
    const all = [...list, you].filter(Boolean);
    for (const r of all) {
      const i = list.indexOf(r), id = () => list.findIndex((x) => x.slug === r.slug);
      let t = tags.get(r.slug);
      if (!t) { t = { b: h('b'), n: h('i'), up: false, shown: false }; t.el = h('button', { class: 'name', 'data-slug': r.slug, onclick: () => onopen(r.slug), onfocus: () => over(id()), onblur: () => over(-1), onpointerenter: () => over(id()), onpointerleave: () => over(-1) }, t.b, t.n); t.el.style.opacity = '0'; tags.set(r.slug, t); }
      t.b.textContent = r.kind === 'you' ? 'You' : r.name; t.n.textContent = r.count; t.w = 0; r.i = i; r.t = t;
      t.el.classList.toggle('me', i < 0); t.el.classList.toggle('tied', tied(r)); t.el.setAttribute('aria-label', `${r.name}, ${many(r.count, 'memory', 'memories')}, last used ${ago(r.used || r.updated)}`);
    }
    if (names.children.length !== all.length || all.some((r, i) => names.children[i] !== r.t.el)) names.replaceChildren(...all.map((r) => r.t.el));
    const seen = [...map.agents].filter((a) => a.connected).sort((a, b) => (a.seen < b.seen ? 1 : -1));
    ports.replaceChildren(...seen.slice(0, small ? 4 : 7).map((a) => h('a', { class: 'port', href: '#/agents', 'data-agent': a.id }, h('span', 'dot'), a.name)));
  }
  function over(i) {
    if (hover === i) return; hover = i; wake(3000); tell();
  }
  function tell(text) {
    if (text) { line.textContent = text; line.dataset.live = Date.now(); return; }
    if (hover >= 0 && focus < 0) {
      const r = list[hover], near = map.links.filter((l) => l.a === r.slug || l.b === r.slug).slice(0, 2).map((l) => { const o = map.repos.find((x) => x.slug === (l.a === r.slug ? l.b : l.a)); return `${l.why.slice(0, 2).join(' and ')} ${l.why[0].includes(' mentions ') ? '' : `with ${o?.name}`}`.trim(); });
      line.textContent = near.length && W > 800 ? (near[0].includes(' mentions ') ? near[0] : `${r.name} shares ${near.join(', and ')}`) : `${r.name}, last used ${ago(r.used || r.updated)}`; return;
    }
    line.textContent = ''; // what agents do is told by the trail beside the brain, in full
  }
  const nameOf = (s) => map.repos.find((r) => r.slug === s)?.name || s;

  function size() {
    const r = el.getBoundingClientRect(); if (!r.width) return;
    const was = tall, had = W; W = r.width; H = r.height; dpr = cap;
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    // With nothing in it yet, the brain steps aside for the words: to the right on a desk, to the top on a phone.
    const bare = !!map && !map.repos.some((r) => r.count), wide = W > 800, left = bare && wide ? W * 0.44 : space.left, w = W - left; tall = w < (H - space.bottom) * 0.95;
    const top = wide ? 64 : 48, bottom = bare && !wide ? Math.min(H * 0.62, 440) : space.bottom ? space.bottom + 26 : small ? 118 : 104, room = Math.max(120, H - top - bottom), hw = tall ? 0.76 : 1.1, hh = tall ? 1.06 : 0.72;
    Object.assign(home, { yaw: tall ? 0 : 1.3, pitch: tall ? 1.16 : 0.17, x: 0, y: tall ? 0 : 0.07, z: 0 });
    home.dist = Math.max(hh / FOV / (room / H), hw / FOV / (w / H) / (small ? 1 : 0.94)) + 0.3;
    goalOff[0] = left / W; goalOff[1] = (bottom - top) / H;
    if (focus < 0) { Object.assign(to, home); if (fly >= 1) Object.assign(cam, home); off[0] = goalOff[0]; off[1] = goalOff[1]; }
    if (map && (was !== tall || !had)) build();
    wake(1500);
  }
  function go(target, ms) { Object.assign(from, cam); Object.assign(to, target); fly = calm.matches ? 1 : 0; flyMs = ms; if (fly === 1) Object.assign(cam, to); wake(ms + 4000); }
  function matrix() {
    const yaw = cam.yaw + drag.yaw + (inside > 0.5 ? 0.06 : 0.15) * Math.sin(time * 0.14) + cards * 0.5, pitch = Math.max(-1.45, Math.min(1.5, cam.pitch + drag.pitch + 0.035 * Math.sin(time * 0.19))), d = cam.dist * drag.zoom;
    const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch), f = [-cp * sy, -sp, -cp * cy], r = [cy, 0, -sy], u = [-sp * sy, cp, -sp * cy];
    const e = [cam.x - f[0] * d, cam.y - f[1] * d, cam.z - f[2] * d], sx = 1 / (FOV * (W / H)), s1 = 1 / FOV, dot = (a) => a[0] * e[0] + a[1] * e[1] + a[2] * e[2];
    for (let c = 0; c < 3; c++) { M[c * 4] = r[c] * sx; M[c * 4 + 1] = u[c] * s1; M[c * 4 + 2] = 0; M[c * 4 + 3] = f[c]; }
    M[12] = -dot(r) * sx; M[13] = -dot(u) * s1; M[14] = 0; M[15] = -dot(f);
  }
  function seen(p, g = 1) {
    const x = p[0] * g, y = p[1] * g, z = p[2] * g, w = M[3] * x + M[7] * y + M[11] * z + M[15];
    return [((M[0] * x + M[4] * y + M[8] * z + M[12]) / w + off[0] + 1) * 0.5 * W, (1 - (M[1] * x + M[5] * y + M[9] * z + M[13]) / w - off[1]) * 0.5 * H, w];
  }
  const px = (r, w) => (r / w / FOV) * H * 0.5;

  const tied = (r) => ties.some((t) => t.slug === r.slug);
  function lay() {
    const all = you ? [you, ...list] : list, boxes = [], away = inside > 0.02 || grow < 0.75;
    if (away !== names.hidden) names.hidden = away;
    if (away) return;
    const rank = [...all].sort((a, b) => (b.i === hover) - (a.i === hover) || (b === you) - (a === you) || tied(b) - tied(a) || b.count - a.count), fresh = labelTick++ % 8 === 0;
    const c = seen([0, 0, 0]), S = px(sun.r, c[2]), clear = (b, m) => b[1] > 62 && b[3] < H - (space.bottom ? space.bottom + 24 : 92) && b[0] > space.left && !boxes.some((o) => o[0] < b[2] + m && o[2] > b[0] - m && o[1] < b[3] + m && o[3] > b[1] - m);
    for (const r of rank) {
      const t = r.t, me = r === you, [x, y, w] = me ? c : seen(pos[r.i]), R = me ? S + 6 : px(r.rad, w) * (small ? 0.72 : 0.6) + 2;
      if (!t.w) t.w = t.el.offsetWidth || 60;
      const quiet = W <= 800 && ties.length && !me && !tied(r); const X = Math.max(t.w / 2 + 6, Math.min(W - t.w / 2 - 6, x)), at = (up) => { const Y = up ? y - R - 24 : y + R; return [X - t.w / 2, Y, X + t.w / 2, Y + 24]; };
      // Under its lights if there is room, else above, else it waits for a turn of the head.
      if (quiet) t.shown = false; else if (fresh || r.i === hover) { const m = t.shown ? 0 : 4; if (clear(at(t.up), m) || me || (W <= 800 && tied(r)) || (r.i === hover && hover >= 0)) t.shown = true; else if (clear(at(!t.up), 4)) { t.up = !t.up; t.shown = true; } else t.shown = false; } t.el.classList.toggle('off', !t.shown);
      const b = at(t.up); if (t.shown) boxes.push(b); if (me) boxes.push([c[0] - S, c[1] - S, c[0] + S, c[1] + S]);
      t.el.style.transform = `translate(${b[0].toFixed(1)}px,${b[1].toFixed(1)}px)`; t.el.style.opacity = t.shown ? '' : '0';
    }
  }

  function attr(p, name, n, stride, at) { gl.enableVertexAttribArray(p.a[name]); gl.vertexAttribPointer(p.a[name], n, gl.FLOAT, false, stride * 4, at * 4); }
  function draw() {
    gl.viewport(0, 0, canvas.width, canvas.height); gl.clear(gl.COLOR_BUFFER_BIT);
    const F = spot(focus), scale = (canvas.height * 0.5) / FOV;
    let p = prog.line; gl.useProgram(p.p); gl.bindBuffer(gl.ARRAY_BUFFER, buf.line); attr(p, 'p', 3, 6, 0); attr(p, 'a', 3, 6, 3);
    gl.uniformMatrix4fv(p.u.vp, false, M); gl.uniform2fv(p.u.off, off); gl.uniform4f(p.u.u, hover, (1 - inside * 0.9) * Math.max(0, grow * 2 - 1), 0, Math.min(1, grow)); gl.drawArrays(gl.LINES, 0, counts.lines);
    p = prog.sun; gl.useProgram(p.p); gl.bindBuffer(gl.ARRAY_BUFFER, buf.quad); attr(p, 'p', 2, 2, 0);
    const [x, y, w] = seen([0, 0, 0]), R = px(sun.r * (1 + glowSun * 0.12), Math.max(0.2, w)) * 4 * lerp(1.5, 1, grow);
    if (w > 0.1) { gl.uniform4f(p.u.q, (x / W) * 2 - 1, 1 - (y / H) * 2, (R / W) * 2, (R / H) * 2); gl.uniform3f(p.u.u, time, (1 - inside * (focus === 900 ? 0.74 : 0.72)), glowSun + (1 - grow) * 1.2); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); }
    p = prog.pts; gl.useProgram(p.p); gl.bindBuffer(gl.ARRAY_BUFFER, buf.pts); attr(p, 'p', 3, 7, 0); attr(p, 'a', 4, 7, 3);
    gl.uniformMatrix4fv(p.u.vp, false, M); gl.uniform2fv(p.u.off, off); gl.uniform3fv(p.u.fc, F);
    gl.uniform4f(p.u.u, time, scale, focus >= 0 ? focus : -9, inside); gl.uniform4f(p.u.w, spread, grow, hover < 0 ? -9 : hover, cam.dist * drag.zoom);
    const f = new Float32Array(16).fill(-9); flash.slice(-4).forEach((x, i) => { f[i * 4] = x.i; f[i * 4 + 1] = x.v; }); for (let i = 0; i < 4; i++) if (f[i * 4] === -9) f[i * 4 + 1] = 0;
    gl.uniform4fv(p.u.fl, f); gl.drawArrays(gl.POINTS, 0, counts.pts);
    if (pulses.length || (ties.length && inside < 0.9)) {
      const d = []; strands(d);
      for (const q of pulses) if (q.k > 0) {
        const [a, b] = ends(q), dx = b[0] - a[0], dy = b[1] - a[1], mx = (a[0] + b[0]) / 2 - dy * q.bend, my = (a[1] + b[1]) / 2 + dx * q.bend;
        for (let s = 0; s < 22; s++) { const k = ease(Math.min(1, q.k)) - s * 0.013 * (1 - Math.abs(q.k - 0.5)); if (k < 0) break; d.push((1 - k) ** 2 * a[0] + 2 * k * (1 - k) * mx + k * k * b[0], (1 - k) ** 2 * a[1] + 2 * k * (1 - k) * my + k * k * b[1], s ? 11 - s * 0.36 : 26, (s ? 0.5 * (1 - s / 22) : 1) * Math.min(1, (1 - q.k) * 8)); }
      }
      if (d.length) { p = prog.pulse; gl.useProgram(p.p); gl.bindBuffer(gl.ARRAY_BUFFER, buf.pulse); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(d), gl.DYNAMIC_DRAW); attr(p, 'p', 4, 4, 0); gl.uniform3f(p.u.s, W, H, dpr); gl.drawArrays(gl.POINTS, 0, d.length / 4); }
    }
  }
  /** A string of small lights from each project on the desk to its place in the brain: that is the "where". */
  function strands(d) {
    const s = el.getBoundingClientRect(), show = Math.max(0, grow * 2 - 1) * (1 - inside);
    for (const t of ties) {
      const i = list.findIndex((r) => r.slug === t.slug), e = t.el.isConnected && t.el.getBoundingClientRect(); if (i < 0 || !e || !e.width || e.bottom < s.top) continue;
      const up = !space.left, A = up ? [e.left + 14 - s.left, e.top - s.top - 4] : [e.right - s.left + 14, e.top + e.height / 2 - s.top], C = seen(pos[i]), on = hover === i, dx = C[0] - A[0], dy = C[1] - A[1];
      const P = up ? [A, [A[0], A[1] + dy * 0.6], [C[0], C[1] - dy * 0.3], C] : [A, [A[0] + dx * 0.45, A[1]], [C[0] - dx * 0.35, C[1]], C], n = Math.min(90, Math.round(Math.hypot(dx, dy) / 9)), run = (time * 0.16 + i * 0.37) % 1.3;
      for (let k = 0; k <= n; k++) {
        const q = k / n, m = 1 - q, w = [m * m * m, 3 * m * m * q, 3 * m * q * q, q * q * q], near = t.open ? Math.max(0, 1 - Math.abs(q - run) * 9) : 0;
        d.push(w.reduce((x, v, c) => x + v * P[c][0], 0), w.reduce((x, v, c) => x + v * P[c][1], 0), (on ? 7 : 5.4) + near * 4, show * ((t.open ? 0.55 : 0.16) + (on ? 0.4 : 0) + near * 0.5));
      }
      if (t.open) for (let k = 0; k < 40; k++) { const a = k / 40 * 6.2832, r = px(list[i].rad, C[2]) * 1.02 + 5; d.push(C[0] + Math.cos(a) * r, C[1] + Math.sin(a) * r, on ? 5.5 : 4, show * (on ? 0.75 : 0.36)); }
    }
  }
  function ends(q) {
    const s = el.getBoundingClientRect(), t = [...ports.children].find((x) => x.dataset.agent === q.agent), b = (t?.offsetWidth ? t.firstChild : line).getBoundingClientRect();
    const A = [b.left + b.width / 2 - s.left, b.top + b.height / 2 - s.top], C = seen(q.i < 0 ? [0, 0, 0] : pos[q.i]);
    return q.out ? [C, A] : [A, C];
  }
  function frame(now) {
    raf = 0; if (!on || lost || !W) return;
    const dt = Math.min(50, last ? now - last : 16);
    if (last && now - last < 250) { fpsAcc += now - last; if (++fpsN >= 45) { if (fpsAcc / fpsN > 26 && cap > 1) { cap = Math.max(1, cap - 0.35); size(); } fpsAcc = fpsN = 0; } }
    last = now;
    pace += ((now < awake ? 1 : 0) - pace) * Math.min(1, dt / 700); if (calm.matches) pace = 0;
    time += (dt / 1000) * pace;
    grow = calm.matches ? 1 : Math.min(1, grow + dt / 1900);
    if (fly < 1) { fly = Math.min(1, fly + dt / flyMs); const k = ease(fly); for (const c in cam) cam[c] = lerp(from[c], to[c], k); }
    const goal = focus >= 0 ? 1 : 0, step = calm.matches ? 1 : Math.min(1, dt / 260);
    inside = Math.abs(goal - inside) < 0.004 ? goal : lerp(inside, goal, step); spread = 1 + inside * 1.5;
    for (const c of [0, 1]) off[c] = lerp(off[c], focus >= 0 ? 0 : goalOff[c], step);
    if (!drag.held && drag.vy) { drag.yaw += drag.vy * dt; drag.vy *= 0.94 ** (dt / 16); if (Math.abs(drag.vy) < 1e-5) drag.vy = 0; }
    for (const q of pulses) q.k += dt / 1500;
    for (const q of pulses) if (q.k >= 1 && !q.done) { q.done = true; if (q.out) lit(q.agent); else hit(q.i); }
    pulses = pulses.filter((q) => q.k < 1); glowSun *= 0.96 ** (dt / 16); if (glowSun < 0.01) glowSun = 0;
    for (const f of flash) f.v *= 0.972 ** (dt / 16); flash = flash.filter((f) => f.v > 0.015);
    matrix(); draw(); lay();
    if (pace > 0.01 || now < awake || fly < 1 || grow < 1 || pulses.length || flash.length || glowSun || inside !== goal || drag.vy) next(); else { last = 0; tell(); }
  }
  const next = () => { if (!raf && on && !document.hidden) raf = requestAnimationFrame(frame); };
  function wake(ms = 14000) { awake = Math.max(awake, performance.now() + (calm.matches ? 60 : ms)); if (!raf) last = 0; next(); }
  const hit = (i) => { if (i < 0) glowSun = 1; else flash.push({ i, v: 1 }); };
  const lit = (id) => { const t = [...ports.children].find((x) => x.dataset.agent === id); if (t) { t.classList.add('lit'); setTimeout(() => t.classList.remove('lit'), 1400); } };

  const touch = new Map(); let moved = 0, pinch = 0;
  hear('pointerdown', (e) => { canvas.setPointerCapture(e.pointerId); touch.set(e.pointerId, [e.clientX, e.clientY]); if (touch.size === 1) moved = 0; drag.held = true; drag.vy = 0; pinch = 0; wake(); });
  hear('pointermove', (e) => {
    const p = touch.get(e.pointerId);
    if (!p) { if (e.pointerType === 'mouse' && focus < 0) { const i = near(e, 14); canvas.style.cursor = i > -2 ? 'pointer' : ''; over(Math.max(-1, i)); } return; }
    const dx = e.clientX - p[0], dy = e.clientY - p[1]; touch.set(e.pointerId, [e.clientX, e.clientY]); moved += Math.abs(dx) + Math.abs(dy);
    if (touch.size === 2) { const [a, b] = [...touch.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (pinch) zoom(pinch / d); pinch = d; }
    else if (moved > 5) { drag.yaw -= dx * 0.005; drag.pitch = Math.max(-1.2, Math.min(1.2, drag.pitch + dy * 0.004)); drag.vy = lerp(drag.vy, (-dx * 0.005) / 16, 0.4); }
    wake();
  });
  const up = (e) => { if (!touch.delete(e.pointerId)) return; drag.held = touch.size > 0; if (e.type === 'pointerup' && !touch.size && moved < 8 && focus < 0) { const i = near(e, 26); if (i >= 0) onopen(list[i].slug); else if (i === -1 && you) onopen(you.slug); } };
  hear('pointerup', up); hear('pointercancel', up);
  hear('pointerleave', () => over(-1));
  hear('wheel', (e) => { e.preventDefault(); zoom(Math.exp(Math.max(-60, Math.min(60, e.deltaY)) * 0.0022)); wake(3000); }, { passive: false });
  const zoom = (k) => { drag.zoom = Math.max(0.35, Math.min(1.5, drag.zoom * k)); };
  /** Repo under the pointer; -1 is the sun, -2 is nothing. */
  function near(e, slack) {
    const b = el.getBoundingClientRect(), X = e.clientX - b.left, Y = e.clientY - b.top; let best = -2, d = 1e9;
    const s = seen([0, 0, 0]), ds = Math.hypot(s[0] - X, s[1] - Y); if (ds < px(sun.r, s[2]) + slack * 0.4) { best = -1; d = ds; }
    list.forEach((r, i) => { const [x, y, w] = seen(pos[i]), k = Math.hypot(x - X, y - Y); if (w > 0 && k < px(r.rad, w) + slack && k < d) { d = k; best = i; } });
    return best;
  }

  const ro = new ResizeObserver(size); ro.observe(el);
  document.addEventListener('visibilitychange', () => { if (document.hidden) { cancelAnimationFrame(raf); raf = 0; last = 0; } else wake(4000); });
  if (lost) el.classList.add('plain');

  return {
    el, get asleep() { return !raf; }, get ok() { return !lost; },
    set(m) {
      const open = focus === 900 ? you?.slug : list[focus]?.slug, held = document.activeElement?.dataset?.slug; map = m;
      if (W) { size(); build(); }
      if (open) { const i = list.findIndex((r) => r.slug === open); focus = i >= 0 ? i : you?.slug === open ? 900 : -1; }
      if (held && document.activeElement?.dataset?.slug !== held) tags.get(held)?.el.focus(still);
      tell(); wake(2500);
    },
    event(e) {
      if (!map || !map.repos.some((r) => r.slug === e.repo)) return;
      const i = e.repo === you?.slug ? -1 : list.findIndex((r) => r.slug === e.repo), read = e.type === 'recall';
      if (read) map.last = e;
      if (calm.matches) { hit(i); wake(); return; }
      if (read) hit(i); else lit(e.agent);
      const n = Math.min(5, e.n || 1); if (pulses.length < 24) for (let k = 0; k < n; k++) pulses.push({ agent: e.agent, i, out: read, k: -k * 0.13, bend: (i % 2 ? 0.16 : -0.16) + (k - (n - 1) / 2) * 0.05 });
      wake(6000);
    },
    open(slug) {
      if (!map || !W) return;
      const i = list.findIndex((r) => r.slug === slug); Object.assign(drag, { yaw: 0, pitch: 0, zoom: 1, vy: 0 }); over(-1);
      focus = i >= 0 ? i : 900;
      const [x, y, z] = spot(focus);
      go({ yaw: home.yaw + 0.5, pitch: home.pitch * 0.7, dist: Math.max(0.5, (i < 0 ? sun.r * 1.6 : list[i].rad) * 4.2), x, y, z }, 1300);
    },
    shut() { focus = -1; cards = 0; Object.assign(drag, { yaw: 0, pitch: 0, zoom: 1, vy: 0 }); go(home, 1100); },
    /** What lies over the picture, so the brain can stand beside it. */
    fit(o) { if (o.left === space.left && Math.abs(o.bottom - space.bottom) < 2) return; space = o; el.style.setProperty('--left', o.left + 'px'); el.style.setProperty('--bottom', o.bottom + 'px'); size(); wake(4000); },
    tie(l) { ties = l; for (const r of list) r.t?.el.classList.toggle('tied', tied(r)); wake(4000); }, point(slug) { over(slug ? list.findIndex((r) => r.slug === slug) : -1); },
    drift(k) { cards = k; wake(1200); },
    show() { on = true; size(); wake(9000); }, hide() { on = false; cancelAnimationFrame(raf); raf = 0; last = 0; },
  };
}
