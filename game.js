import { flatTargets, planeJoint, contactPart, HEAD_R } from './flat-rig.mjs';
import { drawLeatherPuppet, drawTheatreTable } from './shadow-art.mjs';
import stageBackground from './stage-background.mjs';
import { GloveTracker, detectMarkers, HOLD_MS } from './glove-tracker.mjs';
// 皮影乒乓 · Shadow-puppet ping pong driven by in-browser 2D hand tracking (MediaPipe HandLandmarker).
const W = 1600, H = 900;
const TABLE = { x0: 430, x1: 1170, y: 650 };
const NET_X = 800, NET_TOP = 598;
const FLOOR = 872;
const G = 1400;
const BALL_R = 11, PADDLE_R = 34, HANDLE = 40;
const PS = 1.1;              // puppet drawing scale
const HIP_Y = 622;
const L1 = 112, L2 = 106;    // arm segment lengths (world units)
const WIN_SCORE = 7;
const INK = 'rgba(36,20,10,0.95)';
const INK2 = 'rgba(52,30,16,0.9)';
const CUT = 'rgba(255,232,180,0.55)';
const BRUSH = '"STKaiti","KaiTi","Kaiti SC","AR PL UKai CN","楷体",serif';
const FX = '"Palatino Linotype","Book Antiqua",Palatino,"URW Palladio L","Noto Serif","DejaVu Serif",Georgia,serif';
const MONO = 'ui-monospace,Menlo,Consolas,"Courier New",monospace';

const DIFF = [
  { name: '简单', en: 'Easy', speed: 800, err: 66, react: 0.30, pow: [0.08, 0.42], smart: 0.55 },
  { name: '普通', en: 'Normal', speed: 1200, err: 46, react: 0.18, pow: [0.2, 0.65], smart: 0.8 },
  { name: '困难', en: 'Hard', speed: 1900, err: 24, react: 0.07, pow: [0.35, 0.92], smart: 0.95 },
];
const ZONES = [
  { x0: 60, x1: 640, y0: 250, y1: 840, hip0: 90, hip1: TABLE.x0 - 30 },
  { x0: 960, x1: 1540, y0: 250, y1: 840, hip0: TABLE.x1 + 30, hip1: 1510 },
];
const PAL = [
  { d1: 'rgba(182,48,26,0.78)', d2: 'rgba(222,156,52,0.72)', d3: 'rgba(36,120,92,0.62)', rubber: 'rgba(190,40,24,0.6)' },
  { d1: 'rgba(36,92,160,0.72)', d2: 'rgba(222,156,52,0.72)', d3: 'rgba(128,40,112,0.6)', rubber: 'rgba(30,30,30,0.6)' },
];
const TAUNTS = ['Nyah nyah~', 'Is that all?', 'Come on!', 'Hehehe', 'Too slow!'];
const ANGRY = ['Hmph!', 'Argh!', 'Take this!', 'Not so fast!'];
const HAND_LINKS = [[0,1],[1,2],[2,3],[3,4],[0,5],[5,6],[6,7],[7,8],[5,9],[9,10],[10,11],[11,12],[9,13],[13,14],[14,15],[15,16],[13,17],[17,18],[18,19],[19,20],[0,17]];

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const rand = (a, b) => a + Math.random() * (b - a);
const pick = (arr) => arr[(Math.random() * arr.length) | 0];
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const $ = (id) => document.getElementById(id);

// ---------- One Euro filter (adaptive smoothing: steady when still, responsive when swinging) ----------
class OneEuro {
  constructor(minCut = 1.6, beta = 0.007, dCut = 1.2) { Object.assign(this, { minCut, beta, dCut }); this.reset(); }
  reset() { this.x = null; this.dx = 0; this.t = null; }
  a(cut, dt) { const tau = 1 / (2 * Math.PI * cut); return 1 / (1 + tau / dt); }
  filter(v, t) {
    if (this.x === null || t - this.t > 500) { this.x = v; this.dx = 0; this.t = t; return v; }
    const dt = Math.max(1e-3, (t - this.t) / 1000); this.t = t;
    const d = (v - this.x) / dt;
    this.dx = lerp(this.dx, d, this.a(this.dCut, dt));
    const cut = this.minCut + this.beta * Math.abs(this.dx);
    this.x = lerp(this.x, v, this.a(cut, dt));
    return this.x;
  }
}

// ---------- Audio ----------
const sfx = {
  ctx: null, master: null,
  init() {
    if (this.ctx) { this.ctx.resume?.(); return; }
    try {
      this.ctx = new (window.AudioContext || window.webkitAudioContext)();
      this.master = this.ctx.createGain(); this.master.gain.value = 0.55; this.master.connect(this.ctx.destination);
    } catch (e) { this.ctx = null; }
  },
  tone(f, dur, type = 'sine', vol = 0.3, f2 = null, delay = 0) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + delay, o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t);
    if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g); g.connect(this.master); o.start(t); o.stop(t + dur + 0.02);
  },
  noise(dur, vol, freq, delay = 0) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + delay, n = Math.floor(this.ctx.sampleRate * dur);
    const buf = this.ctx.createBuffer(1, n, this.ctx.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
    const s = this.ctx.createBufferSource(), f = this.ctx.createBiquadFilter(), g = this.ctx.createGain();
    s.buffer = buf; f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = 1.2; g.gain.value = vol;
    s.connect(f); f.connect(g); g.connect(this.master); s.start(t);
  },
  hit(p) { this.noise(0.05, 0.6 + p * 0.6, 2400); this.tone(560 + p * 340, 0.08, 'triangle', 0.32, 260); if (p > 0.75) this.tone(140, 0.25, 'sine', 0.35, 60); },
  bounce() { this.tone(1150, 0.05, 'sine', 0.22, 700); this.noise(0.02, 0.25, 3800); },
  net() { this.tone(190, 0.14, 'square', 0.1, 90); },
  floor() { this.tone(420, 0.05, 'sine', 0.12, 300); },
  drum(good) {
    // 板鼓 two strokes for a win, one low stroke for a loss
    if (good) { this.noise(0.06, 0.8, 900); this.tone(340, 0.09, 'triangle', 0.3, 200); this.noise(0.06, 0.8, 1100, 0.13); this.tone(420, 0.12, 'triangle', 0.3, 220, 0.13); }
    else { this.noise(0.1, 0.6, 400); this.tone(120, 0.35, 'sine', 0.45, 70); }
  },
  taunt() { this.tone(380, 0.12, 'triangle', 0.25, 900); this.tone(900, 0.18, 'triangle', 0.22, 300, 0.12); },
  gong() { this.tone(196, 2.2, 'sine', 0.4, 180); this.tone(392, 1.6, 'sine', 0.15, 360); this.noise(0.3, 0.3, 600); },
};

// ---------- Canvas & view ----------
const canvas = $('game'), ctx = canvas.getContext('2d');
const layer = document.createElement('canvas'), lctx = layer.getContext('2d');
const bg = document.createElement('canvas');
const stageImage = new Image();
stageImage.onload = () => buildBg();
stageImage.src = stageBackground;
let view = { s: 1, ox: 0, oy: 0 };
let lowQ = false, slowFrames = 0;

function mulberry32(a) { return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const cw = window.innerWidth, ch = window.innerHeight;
  canvas.width = Math.round(cw * dpr); canvas.height = Math.round(ch * dpr);
  canvas.style.width = cw + 'px'; canvas.style.height = ch + 'px';
  layer.width = canvas.width; layer.height = canvas.height;
  const portrait = canvas.height > canvas.width * 1.1;
  const s = Math.min(canvas.width / W, canvas.height / H);
  // Portrait phones: center the illuminated stage, with no live video tile.
  view = { s, ox: (canvas.width - W * s) / 2, oy: (canvas.height - H * s) / 2, portrait };
  if (!resize.done) game.showPanel = false;
  resize.done = true;
  buildBg();
}

function buildBg() {
  bg.width = canvas.width; bg.height = canvas.height;
  const b = bg.getContext('2d'), { s, ox, oy } = view;
  const cx=ox+800*s, cy=oy+420*s;
  b.fillStyle='#815127'; b.fillRect(0,0,bg.width,bg.height);
  if(stageImage.complete && stageImage.naturalWidth) {
    // One continuous theatre screen, even when the viewport is not 16:9.
    const k=Math.max(bg.width/stageImage.naturalWidth,bg.height/stageImage.naturalHeight);
    b.filter='saturate(.77)';
    b.drawImage(stageImage,(bg.width-stageImage.naturalWidth*k)/2,(bg.height-stageImage.naturalHeight*k)/2,stageImage.naturalWidth*k,stageImage.naturalHeight*k);
    b.filter='none';
  } else {
    const g=b.createRadialGradient(cx,cy,0,cx,cy,Math.max(bg.width,bg.height)*.67);
    g.addColorStop(0,'#fff8d6');g.addColorStop(.48,'#e7bc74');g.addColorStop(1,'#805026');
    b.fillStyle=g;b.fillRect(0,0,bg.width,bg.height);
  }
  // Real rear lighting: warm, almost-white core diffusing through the paper.
  const g=b.createRadialGradient(cx,cy,25*s,cx,cy,650*s);
  g.addColorStop(0,'rgba(255,255,232,.78)');g.addColorStop(.36,'rgba(255,248,210,.42)');
  g.addColorStop(.72,'rgba(255,231,176,.07)');g.addColorStop(1,'rgba(255,221,170,0)');
  b.fillStyle=g;b.fillRect(0,0,bg.width,bg.height);
}

// ---------- State ----------
function makePlayer(side) {
  const facing = side === 0 ? 1 : -1, home = { x: side ? 1125 : 475, y: 540 };
  const center={x:side?1280:320,y:520};
  const flat=flatTargets(center,null,null,facing,ZONES[side]);
  return {
    side, facing, ai: true, score: 0, home, center, centerTarget:null, flat, flatTarget:null, neutral:null, prevHead:{...flat.head}, headVel:{x:0,y:0}, headFlash:0, headServeArmed:false, mouseHead:null, headPaused:false,
    target: { ...home }, pad: { ...home }, prevPad: { ...home }, vel: { x: 0, y: 0 },
    angle: -Math.PI / 2 + 0.35 * facing, angleTarget: -Math.PI / 2 + 0.35 * facing,
    hip: { x: side ? 1300 : 300, y: HIP_Y }, hipVx: 0, walk: 0, lean: 0,
    shoulder: { x: 0, y: 0 }, elbow: { x: 0, y: 0 }, hand: { x: 0, y: 0 },
    tauntTime: 0, flash: 0, angry: 0, bubble: null,
    handSeen: 0, lost: true, fist: false, fistCount: 0, lastU: side ? 0.75 : 0.5, lastV: 0.5,
    fx: new OneEuro(), fy: new OneEuro(), rig: null, fingerSeen: 0, plan: null, planDelay: 0, serveArmed: false,
  };
}
const P = [makePlayer(0), makePlayer(1)];
const ball = { x: 400, y: 480, vx: 0, vy: 0, trail: [], rot: 0, spin: 0 };
const game = {
  mode: 'demo', input: 'none', difficulty: 1, state: 'serve', server: 0, serveTimer: 0, serveSpot: { x: 400, y: 480 },
  lastHitter: -1, bounces: [0, 0], netTouched: false, pointTimer: 0, rally: 0, rallyTime: 0, longest: 0,
  paused: false, time: 0, shake: 0, msg: null, floats: [], particles: [], log: [], showPanel: true, numPlayers: 0, trackStats: { frames: 0, found: 0 },
  trackingMode: 'bare', mirror: true, camChoice: localStorage.getItem('sp-cam') || 'default',
};
// deviceId -> true (color) / false (grey: depth or IR stream). Depth cameras like RealSense expose several
// streams under the same label, so we have to look at the pixels to find the usable color one.
const camColor = (() => { try { return JSON.parse(localStorage.getItem('sp-camcolor')) || {}; } catch (e) { return {}; } })();
window.__sp = { game, ball, P };

function log(s) { game.log.push(`${game.time.toFixed(1)}s ${s}`); if (game.log.length > 4) game.log.shift(); }
function showMsg(text, sub = '', dur = 1.5, color = INK) { game.msg = { text, sub, t: 0, dur, color }; }
function floatText(x, y, text, color = 'rgba(168,38,27,0.95)', size = 44) { game.floats.push({ x, y, text, color, size, t: 0, dur: 0.9 }); }
function nameOf(side) {
  if (game.mode === '2p') return side ? 'Right Player' : 'Left Player';
  return side ? 'CPU' : 'You';
}
function nameZh(side) {
  if (game.mode === '2p') return side ? '右边玩家' : '左边玩家';
  return side ? '电脑' : '你';
}

// ---------- Rules ----------
function setupServe() {
  game.state = 'serve'; game.serveTimer = 0; game.lastHitter = -1; game.bounces = [0, 0]; game.netTouched = false;
  game.rally = 0; game.rallyTime = 0;
  game.serveSpot = game.server === 0 ? { x: 400, y: 470 } : { x: 1200, y: 470 };
  ball.x = game.serveSpot.x; ball.y = game.serveSpot.y; ball.vx = ball.vy = 0; ball.trail = [];
  for (const p of P) { p.plan = null; p.serveArmed = false; p.headServeArmed = false; }
}

function startMatch() {
  P[0].ai = game.mode === 'demo';
  P[1].ai = game.mode !== '2p';
  for (const p of P) { p.score = 0; p.fx.reset(); p.fy.reset(); p.rig = null; p.neutral = null; p.flatTarget = null; p.centerTarget = null; p.mouseHead = null; p.headFlash = 0; p.headSnap=true; p.target = {...p.home}; p.pad = {...p.home}; p.headPaused = false; p.handSeen = 0; p.fingerSeen = 0; p.tauntTime = 0; p.bubble = null; p.lost = !p.ai && game.input === 'camera'; }
  game.server = 0; game.longest = 0; game.log = []; game.msg = null; game.floats = [];
  setupServe();
  if (game.input === 'camera' && game.trackingMode === 'glove') resetGloves();
  if (game.mode !== 'demo' && !(game.input === 'camera' && game.trackingMode === 'glove')) showMsg(game.input === 'camera' ? '伸开五指，唤醒皮影' : '开球！', game.input === 'camera' ? '拇指顶球 · 食指左臂 · 中指挥拍 · 无名指与小指控制双腿' : '鼠标控球拍 · 按住 Shift 控头顶球', 3.0);
  log('match start');
}

function canHit(p) {
  if (game.state === 'serve') return game.server === p.side;
  if (game.state !== 'rally') return false;
  if (game.lastHitter === p.side) return false;
  return p.side === 0 ? ball.x < NET_X : ball.x > NET_X;
}

function hitBall(p, power) {
  const dir = p.facing;
  const near = NET_X + dir * 70, far = (dir > 0 ? TABLE.x1 : TABLE.x0) - dir * 35;
  const f = clamp(0.25 + power * 0.55 + (Math.random() - 0.5) * 0.4, 0.04, 0.97);
  const xt = near + (far - near) * f, yt = TABLE.y - BALL_R;
  const x0 = ball.x, y0 = ball.y;
  let T = Math.abs(xt - x0) / lerp(520, 1250, power), vx = 0, vy = 0;
  // Solve the parabola that lands exactly at xt; lengthen the flight until it clears the net.
  for (let k = 0; k < 40; k++) {
    vx = (xt - x0) / T; vy = (yt - y0 - 0.5 * G * T * T) / T;
    const tn = (NET_X - x0) / vx;
    if (tn <= 0 || tn >= T) break;
    if (y0 + vy * tn + 0.5 * G * tn * tn < NET_TOP - BALL_R - 18) break;
    T *= 1.07;
  }
  ball.vx = vx; ball.vy = vy; ball.spin = dir * (6 + power * 16);
}

function doHit(p, part = 'paddle') {
  const inc = Math.hypot(ball.vx, ball.vy);
  let power;
  if (p.ai) { const d = DIFF[game.difficulty]; power = rand(d.pow[0], d.pow[1]); }
  else {
    const v = part === 'head' ? p.headVel : p.vel;
    const fwd = Math.max(0, v.x * p.facing), sp = Math.hypot(v.x, v.y);
    power = clamp(0.1 + fwd / 1500 + sp / 5000 + inc / 6000, 0, 1);
  }
  const wasServe = game.state === 'serve';
  hitBall(p, power);
  game.state = 'rally'; game.lastHitter = p.side; game.bounces = [0, 0]; game.netTouched = false;
  if (!wasServe) game.rally++;
  if(part === 'head') { p.headFlash = 1; if(game.mode !== 'demo') floatText(ball.x,ball.y-55,'头球！',INK,38); } else p.flash = 1;
  sfx.hit(power);
  spawnInk(ball.x, ball.y, 8 + Math.round(power * 12), p.facing);
  if (power > 0.74) { game.shake = 6 + 8 * power; floatText(ball.x, ball.y - 50, 'SMASH!'); }
  const who = game.mode === '2p' ? (p.side ? 'P2' : 'P1') : (p.ai ? 'CPU' : 'player');
  log(`${who} ${wasServe ? 'serve' : 'return'} ${part} ok  pow ${(power * 100) | 0}`);
  for (const q of P) if (q.ai && q !== p) { q.plan = null; q.planDelay = DIFF[game.difficulty].react; }
}

function endPoint(winner, why) {
  if (game.state !== 'rally') return;
  const loser = 1 - winner;
  game.state = 'point'; game.pointTimer = 1.7;
  P[winner].score++;
  game.longest = Math.max(game.longest, game.rally);
  const reason = nameOf(loser) + ({ miss: ' missed the ball', out: ' hit it out', net: ' hit the net', own: ' hit own side' })[why];
  const good = game.mode === '2p' || !P[winner].ai;
  if (game.mode !== 'demo') {
    if (game.mode === '2p') showMsg(`${nameOf(winner)} Scores!`, reason, 1.5, 'rgba(168,38,27,0.95)');
    else showMsg(good ? 'Point!' : 'Point Lost', reason, 1.5, good ? 'rgba(168,38,27,0.95)' : INK);
    sfx.drum(good);
  }
  if (P[winner].ai && Math.random() < 0.45) taunt(P[winner]);
  log(`point -> ${game.mode === '2p' ? (winner ? 'P2' : 'P1') : (P[winner].ai ? 'CPU' : 'player')} (${why})`);
}

function afterPoint() {
  if (P[0].score >= WIN_SCORE || P[1].score >= WIN_SCORE) {
    if (game.mode === 'demo') { P[0].score = P[1].score = 0; }
    else return gameOver();
  }
  game.server = Math.floor((P[0].score + P[1].score) / 2) % 2;
  setupServe();
}

function gameOver() {
  game.state = 'over';
  const w = P[0].score > P[1].score ? 0 : 1;
  let title;
  if (game.mode === '2p') title = `${nameZh(w)}获胜！`;
  else title = w === 0 ? '你赢了！' : '电脑赢了';
  $('overTitle').textContent = title;
  $('overStats').textContent = `比分 ${P[0].score} : ${P[1].score} · 最长回合 ${game.longest} 拍` + (game.mode !== '2p' ? ` · 难度 ${DIFF[game.difficulty].name}` : '');
  $('over').classList.remove('hidden');
  sfx.gong();
  if (w === 1 && P[1].ai) taunt(P[1]);
}

function taunt(p) {
  p.tauntTime = 1.4; p.bubble = { text: pick(TAUNTS), t: 0, dur: 1.6, delay: 0 }; sfx.taunt();
  const o = P[1 - p.side];
  o.angry = 1.8; o.bubble = { text: pick(ANGRY), t: 0, dur: 1.3, delay: 0.6 };
}

function spawnInk(x, y, n, dir) {
  for (let i = 0; i < n; i++) {
    const a = rand(-1.2, 1.2), sp = rand(120, 420);
    game.particles.push({ x, y, vx: Math.cos(a) * sp * dir, vy: Math.sin(a) * sp - 80, r: rand(1.5, 4.5), life: 1, decay: rand(1.2, 2.2) });
  }
}

// ---------- AI ----------
function planIntercept(p) {
  const z = ZONES[p.side], d = DIFF[game.difficulty];
  let x = ball.x, y = ball.y, vx = ball.vx, vy = ball.vy, bounced = false, fallback = null;
  const h = 1 / 240;
  for (let i = 0; i < 240 * 3; i++) {
    const py = y;
    vy += G * h; x += vx * h; y += vy * h;
    if (vy > 0 && y + BALL_R >= TABLE.y && py + BALL_R <= TABLE.y + 2 && x >= TABLE.x0 && x <= TABLE.x1) {
      y = TABLE.y - BALL_R; vy = -vy * 0.8; vx *= 0.98;
      const s = x < NET_X ? 0 : 1;
      if (s !== p.side) return { skip: true };
      if (bounced) break;
      bounced = true;
    }
    const inZone = x >= z.x0 && x <= z.x1 && y >= z.y0 && y <= z.y1;
    if (bounced && inZone) {
      if (!fallback) fallback = { x, y };
      const depth = (x - NET_X) * -p.facing;
      if (vy >= 0 || depth > TABLE.x1 - NET_X + 40) { fallback = { x, y }; break; }
    }
    if (!bounced && inZone && (x - (TABLE.x1 + 30)) * -p.facing > 0 && !fallback) fallback = { x, y, volley: true };
    if (y > FLOOR || x < -100 || x > W + 100) break;
  }
  if (!bounced && Math.random() < d.smart) return { skip: true };
  if (!fallback) return { skip: true };
  const sp = Math.hypot(ball.vx, ball.vy), e = d.err * (0.6 + sp / 1300), a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * e;
  return { x: fallback.x, y: fallback.y, ex: Math.cos(a) * r, ey: Math.sin(a) * r };
}

function aiUpdate(p, dt) {
  const d = DIFF[game.difficulty];
  let tx = p.home.x, ty = p.home.y;
  if (game.state === 'serve' && game.server === p.side) {
    if (game.serveTimer > 0.9) { tx = ball.x - p.facing * 10; ty = ball.y + 4; }
  } else if (game.state === 'rally' && game.lastHitter === 1 - p.side) {
    p.planDelay -= dt;
    if (p.planDelay <= 0 && !p.plan) p.plan = planIntercept(p);
    if (p.plan && !p.plan.skip) { tx = p.plan.x + p.plan.ex; ty = p.plan.y + p.plan.ey; }
  }
  const dx = tx - p.target.x, dy = ty - p.target.y, dd = Math.hypot(dx, dy), step = d.speed * dt;
  if (dd > step) { p.target.x += dx / dd * step; p.target.y += dy / dd * step; } else { p.target.x = tx; p.target.y = ty; }
  p.angleTarget = -Math.PI / 2 + 0.35 * p.facing + clamp(p.vel.x / 3000, -0.4, 0.4);
}

// ---------- Player / puppet kinematics ----------
function localToWorld(p, lx, ly) {
  const c = Math.cos(p.lean), s = Math.sin(p.lean);
  return { x: p.hip.x + (lx * c - ly * s) * PS * p.facing, y: p.hip.y + (lx * s + ly * c) * PS };
}

function updatePlayer(p, dt) {
  const z = ZONES[p.side];
  p.prevPad = { ...p.pad };
  const k = p.ai ? 1 : 1 - Math.exp(-30 * dt);
  p.pad.x += (p.target.x - p.pad.x) * k; p.pad.y += (p.target.y - p.pad.y) * k;
  p.pad.x = clamp(p.pad.x, z.x0, z.x1); p.pad.y = clamp(p.pad.y, p.flatTarget ? 145 : z.y0, z.y1);
  const ivx = (p.pad.x - p.prevPad.x) / dt, ivy = (p.pad.y - p.prevPad.y) / dt;
  p.vel.x = lerp(p.vel.x, ivx, 0.5); p.vel.y = lerp(p.vel.y, ivy, 0.5);
  p.angle += (p.angleTarget - p.angle) * (1 - Math.exp(-12 * dt));
  // The palm moves the whole puppet, but no individual finger drags the torso.
  // AI/mouse have a neutral spread stance and retain direct paddle steering.
  const fallbackCenter={x:clamp(p.pad.x-p.facing*158,z.x0+175,z.x1-175),y:clamp(p.pad.y+85,330,640)};
  const centerTarget=p.centerTarget||fallbackCenter, torsoK=1-Math.exp(-15*dt);
  p.center.x=lerp(p.center.x,centerTarget.x,torsoK);
  p.center.y=lerp(p.center.y,centerTarget.y,torsoK);
  p.hip={x:p.center.x,y:p.center.y+82};p.lean=0;
  const wanted=p.flatTarget||flatTargets(p.center,null,null,p.facing,z);
  if(p.mouseHead) wanted.head=p.mouseHead;
  p.prevHead={...p.flat.head};
  for(const name of ['head','back','footA','footB']){
    const point=p.flat[name], target=wanted[name];
    point.x=lerp(point.x,target.x,p.headSnap?1:k); point.y=lerp(point.y,target.y,p.headSnap?1:k);
  }
  p.flat.paddle={...p.pad};
  if(p.headSnap){p.prevHead={...p.flat.head};p.headSnap=false;}
  p.headVel={x:(p.flat.head.x-p.prevHead.x)/dt,y:(p.flat.head.y-p.prevHead.y)/dt};
  p.hand = { x: p.pad.x - Math.cos(p.angle) * HANDLE, y: p.pad.y - Math.sin(p.angle) * HANDLE };
  p.shoulder=localToWorld(p,18,-148);
  p.elbow=planeJoint(p.shoulder,p.hand,35*p.facing);
  p.headFlash=Math.max(0,p.headFlash-dt*3);
  p.flash = Math.max(0, p.flash - dt * 3);
  p.tauntTime = Math.max(0, p.tauntTime - dt);
  p.angry = Math.max(0, p.angry - dt);
  if (p.bubble) { if (p.bubble.delay > 0) p.bubble.delay -= dt; else { p.bubble.t += dt; if (p.bubble.t > p.bubble.dur) p.bubble = null; } }
}

// ---------- Physics ----------
function onBounce(side) {
  sfx.bounce();
  if (game.state !== 'rally') return;
  const h = game.lastHitter;
  if (side === h) return endPoint(1 - h, game.netTouched ? 'net' : 'own');
  game.bounces[side]++;
  if (game.bounces[side] >= 2) endPoint(h, 'miss');
}
function onOut() {
  if (game.state !== 'rally') return;
  const h = game.lastHitter, r = 1 - h;
  if (game.bounces[r] >= 1) endPoint(h, 'miss');
  else endPoint(r, game.netTouched ? 'net' : 'out');
}

function physics(dt) {
  const N = 4, hh = dt / N;
  for (let i = 0; i < N; i++) {
    const s = (i + 1) / N, px = ball.x, py = ball.y;
    ball.vy += G * hh; ball.x += ball.vx * hh; ball.y += ball.vy * hh;
    if ((px - NET_X) * (ball.x - NET_X) <= 0 && px !== ball.x && ball.y > NET_TOP - BALL_R && ball.y < TABLE.y) {
      ball.x = NET_X - Math.sign(ball.vx) * (BALL_R + 3);
      ball.vx *= -0.25; ball.vy *= 0.4; game.netTouched = true; sfx.net();
      if (game.state === 'rally') { floatText(NET_X, NET_TOP - 40, 'NET', INK, 34); log('net'); }
    }
    if (ball.vy > 0 && ball.y + BALL_R >= TABLE.y && py + BALL_R <= TABLE.y + 2 && ball.x >= TABLE.x0 && ball.x <= TABLE.x1) {
      ball.y = TABLE.y - BALL_R; ball.vy = -ball.vy * 0.8; ball.vx *= 0.98;
      onBounce(ball.x < NET_X ? 0 : 1);
      if (game.state === 'rally') log('table contact');
    }
    if (ball.y + BALL_R >= FLOOR) {
      ball.y = FLOOR - BALL_R; ball.vy = -Math.abs(ball.vy) * 0.45; ball.vx *= 0.7;
      if (Math.abs(ball.vy) > 60) sfx.floor();
      onOut();
    }
    if (ball.x < -60 || ball.x > W + 60) onOut();
    if (game.state === 'rally') {
      for (const p of P) {
        if (!canHit(p)) continue;
        if(p.lost && !p.ai && game.input==='camera') continue;
        const part=contactPart(ball,p.pad,p.headPaused?null:p.flat.head,PADDLE_R+(p.ai?3:18),BALL_R,{paddle:p.prevPad,head:p.prevHead},s);
        if(part){doHit(p,part);break;}
      }
    }
  }
  ball.rot += ball.spin * dt;
}

function update(dt, now) {
  game.time += dt;
  for (const p of P) {
    if (p.ai) aiUpdate(p, dt);
    else if (game.input === 'camera') { p.lost = !p.handSeen || now - p.handSeen > (game.trackingMode === 'glove' ? HOLD_MS : 450) || (game.trackingMode === 'glove' && ['lost','calibrating'].includes(gloves[p.side].status)); if (now - p.fingerSeen > 650) { p.rig = null; p.headPaused=true; } }
    else p.lost = false;
  }
  for (const p of P) updatePlayer(p, dt);
  for (const q of game.particles) { q.vy += 900 * dt; q.x += q.vx * dt; q.y += q.vy * dt; q.life -= q.decay * dt; }
  game.particles = game.particles.filter((q) => q.life > 0);
  for (const f of game.floats) f.t += dt;
  game.floats = game.floats.filter((f) => f.t < f.dur);
  if (game.msg) { game.msg.t += dt; if (game.msg.t > game.msg.dur) game.msg = null; }
  game.shake *= Math.exp(-10 * dt);
  game.paused = game.input === 'camera' && P.some((p) => !p.ai && p.lost) && (game.trackingMode === 'glove' || game.state === 'rally');
  if (game.paused || game.state === 'over') return;
  if (game.state === 'serve') {
    const sp = P[game.server];
    game.serveTimer += dt;
    ball.x = game.serveSpot.x; ball.y = game.serveSpot.y + Math.sin(game.time * 3) * 10; ball.vx = ball.vy = 0;
    const d = dist(sp.pad, ball), r = PADDLE_R + BALL_R + (sp.ai ? 3 : 18);
    const hd=dist(sp.flat.head,ball),hr=HEAD_R+BALL_R;
    if (d > r + 25) sp.serveArmed = true;
    if (hd > hr+25) sp.headServeArmed=true;
    if (sp.ai) sp.serveArmed = true;
    if (game.serveTimer > 0.35 && !(game.input === 'camera' && sp.lost && !sp.ai)) {
      if(sp.serveArmed && d<r) doHit(sp,'paddle');
      else if(sp.headServeArmed && hd<hr && !sp.headPaused) doHit(sp,'head');
    }
  } else {
    physics(dt);
    if (game.state === 'rally') game.rallyTime += dt;
    if (game.state === 'point') { game.pointTimer -= dt; if (game.pointTimer <= 0) afterPoint(); }
  }
  ball.trail.push({ x: ball.x, y: ball.y }); if (ball.trail.length > 9) ball.trail.shift();
}

// ---------- Camera & tracking ----------
const video = $('cam');
const gloves = [new GloveTracker(), new GloveTracker()];
const markerCanvas = document.createElement('canvas');
const markerCtx = markerCanvas.getContext('2d', { willReadFrequently: true });
let markerSize = '';
function resetGloves() {
  for (const tracker of gloves) tracker.reset();
  for (const p of P) {
    if (p.ai) continue;
    p.handSeen = 0; p.fingerSeen = 0; p.lost = true; p.rig = null; p.neutral=null;p.flatTarget=null;p.centerTarget=null;p.headPaused=true;p.headSnap=true;
    p.fx.reset(); p.fy.reset(); p.target = { ...p.pad }; p.serveArmed = false;p.headServeArmed=false;
  }
}
function trackGloves(now) {
  if (!markerCtx || !video.videoWidth || !video.videoHeight) return;
  const w = Math.min(640, video.videoWidth), h = Math.round(w * video.videoHeight / video.videoWidth);
  const size = w + 'x' + h;
  if (size !== markerSize) {
    markerSize = size; markerCanvas.width = w; markerCanvas.height = h; resetGloves();
  }
  markerCtx.drawImage(video, 0, 0, w, h);
  const points = detectMarkers(markerCtx.getImageData(0, 0, w, h).data, w, h);
  for (const p of P) {
    if (p.ai) continue;
    const mine = game.mode === '2p' ? points.filter(q => (mirrorX(q.x / w) < .5) === (p.side === 0)) : points;
    const tracker = gloves[p.side], wasLost = p.lost;
    const lm = tracker.update(mine, now, w, h);
    if (!lm) {
      if (tracker.status === 'lost') { p.handSeen = 0; p.target = { ...p.pad }; }
      continue;
    }
    if (wasLost) {
      p.fx.reset(); p.fy.reset(); p.serveArmed = false; p.headServeArmed=false;
    }
    applyHand(p, { ...handInfo(lm), key: 'glove'+p.side, src: 'white markers' },
      game.mode === '2p' ? RANGE_2P[p.side] : RANGE_1P, now, []);
    // Resume without a synthetic high-speed paddle sweep after a long dropout.
    if (wasLost) { p.pad = { ...p.target }; p.prevPad = { ...p.pad }; p.vel = {x:0,y:0}; if(p.flatTarget){p.flat=structuredClone(p.flatTarget);p.prevHead={...p.flat.head};p.headVel={x:0,y:0};} }
  }
}
let handLm = null, poseLm = null, stream = null, lastVT = -1, inferMs = 0, trackCount = 0, trackHz = 0, frameNo = 0, needTap = false;
let lastHands = [], lastPoses = [], lastCands = [], handsFresh = false;
const UA = navigator.userAgent;
const IN_APP = /MicroMessenger/i.test(UA) ? '微信' : /xhsdiscover|XiaoHongShu/i.test(UA) ? '小红书' : /\bQQ\//.test(UA) ? 'QQ'
  : /Weibo/i.test(UA) ? '微博' : /DingTalk/i.test(UA) ? '钉钉' : /aweme|Douyin|BytedanceWebview/i.test(UA) ? '抖音' : /Lark|Feishu/i.test(UA) ? '飞书' : '';
const IS_IOS = /iPhone|iPad|iPod/.test(UA) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isTouch = matchMedia('(pointer:coarse)').matches || 'ontouchstart' in window;

// Heavy assets come from jsDelivr first: it serves them brotli-compressed (wasm 9.4MB -> 2MB) and is far
// faster than GitHub Pages from mainland China. Each source is abandoned if it stalls, then the next is tried.
const TV = '0.10.14';
const REV = '2270359891a5deec7d1db4b8d814e29ded0a8ce5';
// Phones get the lighter pose model; desktops get the full one, which held on to gloved hands slightly better.
const POSE_MODEL = isTouch ? 'pose_landmarker_lite' : 'pose_landmarker_full';
const modelSources = (name) => [
  `https://cdn.jsdelivr.net/gh/fruitrabbit/shadow-pong@${REV}/models/${name}.task`,
  `https://fastly.jsdelivr.net/gh/fruitrabbit/shadow-pong@${REV}/models/${name}.task`,
  new URL(`./models/${name}.task`, import.meta.url).href,
];
const SOURCES = {
  wasm: [`https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${TV}/wasm`, `https://fastly.jsdelivr.net/npm/@mediapipe/tasks-vision@${TV}/wasm`, `https://unpkg.com/@mediapipe/tasks-vision@${TV}/wasm`, new URL('./vendor/wasm', import.meta.url).href],
  hand: modelSources('hand_landmarker'),
  pose: modelSources(POSE_MODEL),
  bundle: [`https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${TV}/vision_bundle.mjs`, './vendor/vision_bundle.mjs'],
};
const progress = { wasm: [0, 9423986], hand: [0, 7819105], pose: [0, isTouch ? 5777746 : 9398198] };
function progressPct() { let d = 0, t = 0; for (const [a, b] of Object.values(progress)) { d += a; t += b; } return Math.min(99, Math.floor(d / t * 100)); }

async function fetchFirst(urls, key, stallMs = 12000) {
  let lastErr;
  for (const url of urls) {
    const ac = new AbortController();
    let timer = setTimeout(() => ac.abort(), stallMs);
    try {
      const res = await fetch(url, { signal: ac.signal });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const reader = res.body.getReader(), chunks = [];
      progress[key][0] = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        chunks.push(value); progress[key][0] += value.length;
        clearTimeout(timer); timer = setTimeout(() => ac.abort(), stallMs);
      }
      clearTimeout(timer);
      progress[key][0] = progress[key][1];
      return { url, data: new Blob(chunks) };
    } catch (e) { clearTimeout(timer); lastErr = e; console.warn('asset source failed', url, e); }
  }
  throw new Error('识别模型下载失败，请检查网络后刷新重试（' + (lastErr?.message || lastErr) + '）');
}

let assetsPromise = null;
function loadAssets() {
  if (assetsPromise) return assetsPromise;
  assetsPromise = (async () => {
    let mod;
    for (const u of SOURCES.bundle) { try { mod = await import(u); break; } catch (e) { console.warn('bundle source failed', u, e); } }
    if (!mod) throw new Error('识别程序加载失败，请刷新重试');
    const simd = await mod.FilesetResolver.isSimdSupported?.() ?? true;
    const name = simd ? 'vision_wasm_internal' : 'vision_wasm_nosimd_internal';
    const [wasm, hand, pose] = await Promise.all([
      fetchFirst(SOURCES.wasm.map((b) => `${b}/${name}.wasm`), 'wasm'),
      fetchFirst(SOURCES.hand, 'hand'),
      fetchFirst(SOURCES.pose, 'pose'),
    ]);
    const base = wasm.url.slice(0, wasm.url.lastIndexOf('/'));
    const fileset = {
      wasmLoaderPath: `${base}/${name}.js`,
      wasmBinaryPath: URL.createObjectURL(new Blob([wasm.data], { type: 'application/wasm' })),
    };
    const bytes = async (r) => new Uint8Array(await r.data.arrayBuffer());
    return { mod, fileset, hand: await bytes(hand), pose: await bytes(pose) };
  })();
  assetsPromise.catch(() => { assetsPromise = null; });
  return assetsPromise;
}

async function createTask(Cls, fileset, opts) {
  try { return await Cls.createFromOptions(fileset, { ...opts, baseOptions: { ...opts.baseOptions, delegate: 'GPU' } }); }
  catch (e) { console.warn('GPU delegate failed, using CPU', e); return Cls.createFromOptions(fileset, { ...opts, baseOptions: { ...opts.baseOptions, delegate: 'CPU' } }); }
}

async function startCamera(numPlayers, status) {
  if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) throw Object.assign(new Error('getUserMedia unavailable'), { name: 'Unsupported', camera: true });
  if (!stream || stream.choice !== game.camChoice || !stream.active) {
    status('正在打开摄像头…如有弹窗请点「允许」');
    await openStream(game.camChoice);
  }
  if (game.trackingMode === 'glove') return; // no model download required
  if (!handLm || !poseLm) {
    const tick = setInterval(() => status(`正在加载识别模型… ${progressPct()}%`), 250);
    try {
      const { mod, fileset, hand, pose } = await loadAssets();
      clearInterval(tick);
      status('正在初始化识别引擎…');
      // Thresholds sit below the 0.5 defaults: gloved hands score low, and stray detections are
      // filtered later by requiring them to sit on a pose wrist.
      handLm = await createTask(mod.HandLandmarker, fileset, { baseOptions: { modelAssetBuffer: hand }, runningMode: 'VIDEO', numHands: 2 * numPlayers, minHandDetectionConfidence: 0.35, minHandPresenceConfidence: 0.35, minTrackingConfidence: 0.35 });
      poseLm = await createTask(mod.PoseLandmarker, fileset, { baseOptions: { modelAssetBuffer: pose }, runningMode: 'VIDEO', numPoses: numPlayers, minPoseDetectionConfidence: 0.4, minPosePresenceConfidence: 0.4, minTrackingConfidence: 0.4 });
      game.numPlayers = numPlayers;
    } finally { clearInterval(tick); }
  } else if (game.numPlayers !== numPlayers) {
    await handLm.setOptions({ numHands: 2 * numPlayers }); await poseLm.setOptions({ numPoses: numPlayers }); game.numPlayers = numPlayers;
  }
}

function videoConstraints(choice) {
  const v = { width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 30 } };
  if (choice.startsWith('id:')) v.deviceId = { exact: choice.slice(3) };
  else if (choice === 'environment') v.facingMode = { ideal: 'environment' };
  else v.facingMode = 'user';
  return v;
}
function gum(video, ms) {
  const p = navigator.mediaDevices.getUserMedia({ video, audio: false });
  let timer;
  const t = new Promise((_, rej) => {
    timer = setTimeout(() => {
      p.then((s) => s.getTracks().forEach((tr) => tr.stop()), () => {});
      rej(Object.assign(new Error('getUserMedia timeout'), { name: 'TimeoutError' }));
    }, ms);
  });
  return Promise.race([p, t]).finally(() => clearTimeout(timer));
}
// Phones and webviews reject constraint sets they do not like (size, frame rate, a stale deviceId),
// so step down to looser requests before giving up. Permission problems are final.
async function getCamera(choice) {
  const tries = [videoConstraints(choice)];
  if (choice.startsWith('id:')) tries.push({ deviceId: choice.slice(3) });
  tries.push(choice === 'environment' ? { facingMode: 'environment' } : { facingMode: 'user' }, true);
  let last;
  for (const v of tries) {
    try { return await gum(v, 45000); }
    catch (e) {
      last = e; console.warn('getUserMedia failed', JSON.stringify(v), e.name, e.message);
      if (['NotAllowedError', 'PermissionDeniedError', 'SecurityError', 'TimeoutError'].includes(e.name)) break;
    }
  }
  throw last;
}
async function playVideo() {
  video.muted = true; video.playsInline = true;
  try { await video.play(); needTap = false; }
  catch (e) { console.warn('video.play failed', e); needTap = true; toast('点一下屏幕，开始读取摄像头画面'); }
}
async function openStream(choice) {
  if (stream) for (const tr of stream.getTracks()) tr.stop();
  stream = null;
  let s;
  try { s = await getCamera(choice); } catch (e) { e.camera = true; throw e; }
  s.choice = choice; stream = s;
  s.getVideoTracks()[0]?.addEventListener('ended', () => { if (stream === s) toast('摄像头断开了，可点「切换摄像头」重新连接'); });
  video.srcObject = s;
  lastVT = -1; lastHands = []; lastPoses = []; lastCands = [];
  await playVideo();
  const id = s.getVideoTracks()[0]?.getSettings?.().deviceId;
  if (game.trackingMode === 'glove') { resetGloves(); await populateCams(); return; }
  const color = await isColorFeed();
  if (id && color !== null) { camColor[id] = color; localStorage.setItem('sp-camcolor', JSON.stringify(camColor)); }
  if (color === false && !choice.startsWith('id:') && !openStream.searching) {
    openStream.searching = true;
    try {
      for (const d of await listCams()) {
        if (!d.deviceId || d.deviceId === id || camColor[d.deviceId] === false) continue;
        try { await openStream('id:' + d.deviceId); } catch (e) { continue; }
        if (camColor[d.deviceId]) { toast('已自动切换到彩色摄像头画面'); break; }
      }
    } finally { openStream.searching = false; }
    return;
  }
  if (color === false) toast('当前是黑白/深度画面，识别可能不准，可点「切换摄像头」');
  await populateCams();
}
function cameraErrorMsg(e) {
  const n = e?.name;
  const openInBrowser = IN_APP ? `请点右上角「…」选择「在浏览器打开」，用 Safari / Chrome 玩` : '请换用 Chrome / Safari / Edge 打开';
  if (!window.isSecureContext) return '页面不是 HTTPS 地址，浏览器禁止使用摄像头';
  if (!navigator.mediaDevices?.getUserMedia || n === 'Unsupported') return `${IN_APP ? IN_APP + '内置浏览器' : '这个浏览器'}不支持摄像头。${openInBrowser}`;
  if (n === 'NotAllowedError' || n === 'PermissionDeniedError' || n === 'SecurityError') {
    if (IN_APP) return `${IN_APP}没有给摄像头权限。${openInBrowser}`;
    if (IS_IOS) return '摄像头权限被拒绝：请到「设置 → Safari → 摄像头」改为「允许」（或点地址栏「大小」→ 网站设置），然后刷新页面';
    return '摄像头权限被拒绝：请点地址栏左侧的锁形图标，把摄像头改为「允许」，然后刷新页面';
  }
  if (n === 'NotFoundError' || n === 'OverconstrainedError' || n === 'DevicesNotFoundError') return '没有找到可用的摄像头';
  if (n === 'NotReadableError' || n === 'TrackStartError' || n === 'AbortError') return '摄像头被其他 App 占用了，请关掉视频通话、相机等 App 后重试';
  if (n === 'TimeoutError') return `等了很久也没打开摄像头。${IN_APP ? openInBrowser : '请刷新页面后重试，并在弹窗中点「允许」'}`;
  return `摄像头打开失败（${n || ''}: ${e?.message || e}）`;
}

// Returns true for a color picture, false for greyscale (depth/IR), null if undecided (e.g. still black).
async function isColorFeed() {
  const c = document.createElement('canvas'); c.width = 48; c.height = 36;
  const g = c.getContext('2d', { willReadFrequently: true });
  for (let k = 0; k < 15; k++) {
    await new Promise((r) => setTimeout(r, 100));
    if (video.readyState < 2) continue;
    g.drawImage(video, 0, 0, 48, 36);
    const px = g.getImageData(0, 0, 48, 36).data;
    let chroma = 0, lum = 0;
    for (let i = 0; i < px.length; i += 4) { chroma += Math.abs(px[i] - px[i + 1]) + Math.abs(px[i + 1] - px[i + 2]); lum += px[i] + px[i + 1] + px[i + 2]; }
    const n = px.length / 4;
    if (lum / n / 3 < 12) continue;
    return chroma / n > 3;
  }
  return null;
}
async function listCams() {
  if (!navigator.mediaDevices?.enumerateDevices) return [];
  return (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'videoinput');
}
async function populateCams() {
  const sel = $('camSel'), cams = await listCams();
  const cur = stream?.getVideoTracks()[0]?.getSettings?.().deviceId;
  const opts = [];
  if (cams.some((d) => d.label)) {
    const dup = (l) => cams.filter((d) => d.label === l).length > 1;
    cams.forEach((d, i) => {
      let l = camLabel(d, i);
      if (dup(d.label)) l += ` #${cams.filter((x, j) => j <= i && x.label === d.label).length}`;
      if (camColor[d.deviceId] === true) l += '（彩色）';
      if (camColor[d.deviceId] === false) l += '（黑白/深度）';
      opts.push([`id:${d.deviceId}`, l]);
    });
  } else {
    opts.push(['default', isTouch ? '前置摄像头' : '默认摄像头']);
    if (isTouch) opts.push(['environment', '后置摄像头']);
    if (!isTouch && cams.length > 1) cams.forEach((d, i) => d.deviceId && opts.push([`id:${d.deviceId}`, `摄像头 ${i + 1}`]));
  }
  sel.innerHTML = '';
  for (const [v, l] of opts) { const o = document.createElement('option'); o.value = v; o.textContent = l; sel.appendChild(o); }
  const want = cur ? `id:${cur}` : game.camChoice;
  if (opts.some(([v]) => v === want)) {
    sel.value = want;
    if (cur) {
      game.camChoice = want; if (stream) stream.choice = want;
      // Phones rotate deviceIds between visits, so only desktops remember a specific device.
      if (!isTouch) localStorage.setItem('sp-cam', want);
    }
  }
  $('camBtn').style.display = opts.length > 1 ? '' : 'none';
}
function camLabel(d, i) {
  const l = (d.label || '').replace(/\s*\([0-9a-f]{4}:[0-9a-f]{4}\)\s*$/i, '').replace(/\(R\)|\(TM\)/g, '').replace(/\s+/g, ' ').trim();
  if (/front|user|前置|facetime/i.test(l)) return `前置 · ${l}`;
  if (/back|rear|environment|后置/i.test(l)) return `后置 · ${l}`;
  return l || `摄像头 ${i + 1}`;
}
async function switchCamera() {
  const sel = $('camSel'), n = sel.options.length;
  if (n < 2) return toast('只检测到一个摄像头');
  sel.selectedIndex = (sel.selectedIndex + 1) % n;
  game.camChoice = sel.value;
  try { await openStream(game.camChoice); toast('已切换：' + sel.options[sel.selectedIndex].textContent); }
  catch (e) { toast('切换失败：' + cameraErrorMsg(e)); }
}
let toastTimer = 0;
function toast(msg) { const t = $('toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('on'), 3200); }

function trackCamera() {
  if (game.input !== 'camera' || video.readyState < 2 || !stream?.active) return;
  if (game.trackingMode !== 'glove' && (!poseLm || !handLm)) return;
  if (video.currentTime === lastVT) return;
  lastVT = video.currentTime;
  const t0 = performance.now();
  frameNo++;
  if (game.trackingMode === 'glove') {
    try { trackGloves(t0); } catch (e) { console.warn('marker tracking failed', e); }
    inferMs = lerp(inferMs, performance.now() - t0, .2);
    trackCount++;
    return;
  }
  try {
    lastPoses = poseLm.detectForVideo(video, t0).landmarks || [];
    // On slow devices the hand model runs every other frame; pose alone keeps the paddle moving in between.
    handsFresh = inferMs < 45 || frameNo % 2 === 0;
    if (handsFresh) lastHands = handLm.detectForVideo(video, t0).landmarks || [];
  } catch (e) { console.warn('tracking failed', e); return; }
  inferMs = lerp(inferMs, performance.now() - t0, 0.2);
  trackCount++;
  onTrack(t0);
}

// ---------- Fusing pose + hand landmarks ----------
// The hand model reads fingers and fails on most gloves; the pose model finds hands from the arm and body and
// does not care what the hand looks like. Pose decides where each hand is, the hand model refines it when it can.
const mirrorX = (x) => (game.mirror ? 1 - x : x);
function vidAspect() { return (video.videoWidth || 640) / (video.videoHeight || 480); }
function handInfo(lm) {
  const vw = video.videoWidth || 640, vh = video.videoHeight || 480;
  let cx = 0, cy = 0;
  for (const i of [0, 5, 9, 13, 17]) { cx += lm[i].x; cy += lm[i].y; }
  cx /= 5; cy /= 5;
  const dw = (i) => Math.hypot((lm[i].x - lm[0].x) * vw, (lm[i].y - lm[0].y) * vh);
  let folded = 0;
  for (const [tip, pip] of [[8, 6], [12, 10], [16, 14], [20, 18]]) if (dw(tip) < dw(pip) * 1.05) folded++;
  const m = game.mirror ? -1 : 1;
  const roll = Math.atan2((lm[9].y - lm[0].y) * vh, m * (lm[9].x - lm[0].x) * vw);
  return { u: mirrorX(cx), v: cy, fist: folded >= 3, roll, lm };
}
const poseOffset = {};
function buildCandidates() {
  const A = vidAspect(), m = game.mirror ? -1 : 1;
  const hands = lastHands.map(handInfo), used = new Set(), cands = [];
  lastPoses.forEach((pl, pi) => {
    const nose = pl[0], noseOk = (nose.visibility ?? 1) > 0.5;
    const owner = mirrorX((pl[11].x + pl[12].x) / 2);
    for (const [side, w, e, a, b] of [['L', 15, 13, 17, 19], ['R', 16, 14, 18, 20]]) {
      const vis = Math.min(pl[w].visibility ?? 1, pl[a].visibility ?? 1);
      if (vis < 0.25) continue;
      const rx = (pl[w].x + pl[a].x + pl[b].x) / 3, ry = (pl[w].y + pl[a].y + pl[b].y) / 3;
      if (rx < -0.02 || rx > 1.02 || ry < -0.02 || ry > 1.02) continue;
      const key = `p${pi}${side}`;
      const fore = Math.hypot((pl[w].x - pl[e].x) * A, pl[w].y - pl[e].y);
      const c = {
        key, owner, src: 'pose', fist: undefined, vis,
        u: mirrorX(rx), v: ry,
        roll: Math.atan2(pl[w].y - pl[e].y, m * (pl[w].x - pl[e].x) * A),
        raised: noseOk && pl[w].y < nose.y - 0.03,
      };
      let best = -1, bd = Math.max(0.07, fore * 0.9);
      hands.forEach((h, hi) => { if (used.has(hi)) return; const d = Math.hypot((h.u - c.u) * A, h.v - c.v); if (d < bd) { bd = d; best = hi; } });
      const off = poseOffset[key] || (poseOffset[key] = { du: 0, dv: 0 });
      if (best >= 0 && handsFresh) {
        const h = hands[best]; used.add(best);
        off.du = lerp(off.du, h.u - c.u, 0.3); off.dv = lerp(off.dv, h.v - c.v, 0.3);
        Object.assign(c, { u: h.u, v: h.v, roll: h.roll, fist: h.fist, src: 'hand+pose', lm: h.lm });
      } else {
        if (best >= 0) { used.add(best); c.fist = hands[best].fist; c.lm = hands[best].lm; }
        // keep the hand-model calibration so switching sources does not make the paddle jump
        c.u += off.du; c.v += off.dv;
        off.du *= 0.97; off.dv *= 0.97;
      }
      cands.push(c);
    }
  });
  hands.forEach((h, hi) => { if (!used.has(hi)) cands.push({ ...h, key: `h${hi}`, owner: h.u, src: 'hand' }); });
  return cands;
}
function pickFor(p, cands, now) {
  if (!cands.length) return null;
  const same = cands.find((c) => c.key === p.trackKey && c.key[0] === 'p');
  const highest = cands.reduce((a, c) => (c.v < a.v ? c : a));
  // Stay on the same arm, unless it dropped to rest and the other one is clearly up.
  if (same && !(same.v > 0.85 && highest.v < same.v - 0.25)) return same;
  if (now - p.handSeen < 600) {
    let best = null, bd = 0.3;
    for (const c of cands) { const d = Math.hypot(c.u - p.lastU, c.v - p.lastV); if (d < bd) { bd = d; best = c; } }
    if (best) return best;
  }
  return highest;
}

function applyHand(p, info, ur, now, others) {
  if (!info) return;
  const z = ZONES[p.side], vr = [0.12, 0.85];
  if(info.lm){
    if(p.lost||p.headPaused) p.headSnap=true;
    p.rig=makeFingerRig(info.lm);p.fingerSeen=now;p.headPaused=false;
    if(!p.neutral) p.neutral=structuredClone(p.rig.offsets);
    const palm=p.rig.palm;
    const nx=clamp((palm.x-ur[0])/(ur[1]-ur[0]),0,1),ny=clamp((palm.y-vr[0])/(vr[1]-vr[0]),0,1);
    p.centerTarget={x:lerp(z.x0+65,z.x1-65,nx),y:lerp(280,690,ny)};
    p.flatTarget=flatTargets(p.centerTarget,p.rig.offsets,p.neutral,p.facing,z);
    p.target.x=p.fx.filter(p.flatTarget.paddle.x,now);
    p.target.y=p.fy.filter(p.flatTarget.paddle.y,now);
  } else if (!p.flatTarget) {
    // Pose-only fallback can move the paddle, never invent five fingers.
    p.target.x=p.fx.filter(lerp(z.x0,z.x1,clamp((info.u-ur[0])/(ur[1]-ur[0]),0,1)),now);
    p.target.y=p.fy.filter(lerp(z.y0,z.y1,clamp((info.v-vr[0])/(vr[1]-vr[0]),0,1)),now);
    p.headPaused=true;
  }
  p.lastU = info.u; p.lastV = info.v; p.handSeen = now; p.lost = false; p.trackKey = info.key; p.src = info.src;
  p.angleTarget = clamp(info.roll, -Math.PI / 2 - 0.9, -Math.PI / 2 + 0.9) + 0.3 * p.facing + (p.rig?.frontArm.swing || 0);
  // Taunt: a fist (needs visible fingers) or, glove-friendly, the other hand raised above the head.
  const raise = others.some((c) => c.raised && c.key[0] === 'p' && c.key.slice(0, 2) === (info.key || '').slice(0, 2));
  p.fistCount = info.fist ? Math.min(p.fistCount + 1, 5) : Math.max(p.fistCount - 1, 0);
  p.raiseCount = raise ? Math.min((p.raiseCount || 0) + 1, 5) : Math.max((p.raiseCount || 0) - 1, 0);
  // Finger folding is a limb input now, not a taunt.
  const on = p.raiseCount >= 3, off = p.raiseCount === 0;
  if (!p.fist && on) { p.fist = true; p.gesture = p.fistCount >= 3 ? 'fist' : 'hand up'; taunt(p); }
  else if (p.fist && off) p.fist = false;
  if (p.fist) p.tauntTime = Math.max(p.tauntTime, 0.35);
}

// Independent five-finger puppet controls. Tip displacement is measured relative
// to its own knuckle, so bending one finger does not drag the other limbs.
function makeFingerRig(lm) {
  const at = (i) => ({ x: mirrorX(lm[i].x), y: lm[i].y });
  const wrist = at(0);
  const palm = {x:(wrist.x+at(5).x+at(17).x)/3,y:(wrist.y+at(5).y+at(17).y)/3};
  const width = Math.max(0.045, Math.hypot(at(5).x - at(17).x, at(5).y - at(17).y));
  const relative = (tip, base) => {
    const a = at(tip), b = at(base);
    return { x: clamp((a.x - b.x) / width, -2.2, 2.2),
             y: clamp((a.y - b.y) / width, -2.8, 2.8) };
  };
  const curl = (tip, pip, base) => {
    if (lm.markerCurl) return lm.markerCurl[tip] ?? 0;
    const a = at(tip), b = at(pip), m = at(base);
    const extension = Math.hypot(a.x - m.x, a.y - m.y);
    const proximal = Math.max(0.012, Math.hypot(b.x - m.x, b.y - m.y));
    return clamp((1.95 - extension / proximal) / 0.9, 0, 1);
  };
  const thumb = relative(4, 2), index = relative(8, 5), middle = relative(12, 9);
  const ring = relative(16, 13), pinky = relative(20, 17);
  const ringCurl = curl(16, 14, 13), pinkyCurl = curl(20, 18, 17);
  return {
    points: lm.map((q) => ({ x: mirrorX(q.x), y: q.y })), wrist,palm,
    offsets:{head:thumb,back:index,paddle:middle,footA:ring,footB:pinky},
    head: { x: clamp(thumb.x * 12, -22, 22), y: clamp(thumb.y * 10, -18, 20),
            tilt: clamp(thumb.x * 0.42 + thumb.y * 0.07, -0.6, 0.6) },
    backArm: { x: clamp(-48 + index.x * 35, -140, 55),
               y: clamp(-105 + index.y * 32, -225, 5) },
    frontArm: { swing: clamp(middle.x * 0.25, -0.5, 0.5) },
    legs: [
      { kick: clamp(ring.x * 48 + ringCurl * 55, -100, 125),
        lift: clamp(ringCurl * 135 + Math.max(0, -ring.y - 0.6) * 18, 0, 170) },
      { kick: clamp(pinky.x * 48 + pinkyCurl * 55, -100, 125),
        lift: clamp(pinkyCurl * 135 + Math.max(0, -pinky.y - 0.6) * 18, 0, 170) },
    ],
  };
}

const RANGE_1P = [0.15, 0.85], RANGE_2P = [[0.04, 0.48], [0.52, 0.96]];
function onTrack(now) {
  const cands = buildCandidates();
  lastCands = cands;
  game.trackStats.frames++; if (cands.length) game.trackStats.found++;
  if (game.mode === '2p') {
    for (const p of P) {
      const mine = cands.filter((c) => (c.owner < 0.5) === (p.side === 0));
      const pick = pickFor(p, mine, now);
      applyHand(p, pick, RANGE_2P[p.side], now, mine.filter((c) => c !== pick));
    }
  } else if (!P[0].ai) {
    const pick = pickFor(P[0], cands, now);
    applyHand(P[0], pick, RANGE_1P, now, cands.filter((c) => c !== pick));
  }
}
// ---------- Drawing: puppets ----------
function pin(c, x, y, r = 3.2) { c.fillStyle = CUT; c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill(); c.fillStyle = INK; c.beginPath(); c.arc(x, y, r * 0.4, 0, Math.PI * 2); c.fill(); }
function poly(c, pts) { c.beginPath(); c.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) c.lineTo(pts[i][0], pts[i][1]); c.closePath(); }
function strokePath(c, pts) { c.beginPath(); c.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) c.lineTo(pts[i][0], pts[i][1]); c.stroke(); }

function drawRods(c, p) {
  c.save(); c.strokeStyle = 'rgba(40,24,12,0.42)'; c.lineWidth = 1.6;
  const head = localToWorld(p, 6 + (p.rig?.head.x || 0), -270 + (p.rig?.head.y || 0)), back = localToWorld(p, -30, -66);
  for (const [a, off] of [[p.hand, -40], [head, 12], [back, -70]]) { c.beginPath(); c.moveTo(a.x, a.y); c.lineTo(a.x + off * p.facing, -20); c.stroke(); }
  c.restore();
}

function drawLegs(c, p, pal, t) {
  const footY = (FLOOR - 6 - p.hip.y) / PS;
  const bend = Math.max(0, 230 - footY) * 0.55;
  for (const [i, L] of [{ hx: -6, sw: Math.sin(p.walk + Math.PI) * 12, col: INK2 }, { hx: 12, sw: Math.sin(p.walk) * 12, col: INK }].entries()) {
    const leg = p.rig?.legs[i];
    const kx = L.hx + 14 + L.sw * 0.4 + bend + (leg?.kick || 0) * 0.43;
    const ky = footY * 0.47 - (leg?.lift || 0) * 0.30;
    const ax = L.hx + 6 + L.sw + (leg?.kick || 0), ay = footY - 14 - (leg?.lift || 0);
    c.lineCap = 'round'; c.lineJoin = 'round';
    c.strokeStyle = L.col; c.lineWidth = 24; strokePath(c, [[L.hx, 0], [kx, ky], [ax, ay]]);
    c.strokeStyle = pal.d2; c.lineWidth = 9; strokePath(c, [[L.hx, 10], [kx, ky], [ax, ay - 14]]);
    c.fillStyle = L.col;
    c.beginPath(); c.moveTo(ax - 13, ay - 12); c.lineTo(ax + 10, ay - 12); c.lineTo(ax + 22, ay + 2);
    c.quadraticCurveTo(ax + 44, ay + 4, ax + 52, ay - 6); c.quadraticCurveTo(ax + 54, ay + 12, ax + 44, ay + 14); c.lineTo(ax - 14, ay + 14); c.closePath(); c.fill();
    c.fillStyle = CUT; c.fillRect(ax - 8, ay + 4, 40, 2.5);
    pin(c, kx, ky);
  }
}

function drawSkirt(c, p, pal, t) {
  const sway = Math.sin(t * 2.2 + p.side) * 3 - clamp(p.hipVx * 0.012, -10, 10);
  const hem = 112, w = (74 + 62) / 6;
  c.fillStyle = INK; c.beginPath(); c.moveTo(-34, -16); c.lineTo(36, -16); c.quadraticCurveTo(58, 40, 72 + sway, hem);
  for (let i = 0; i < 6; i++) { const x0 = 72 + sway - i * w; c.quadraticCurveTo(x0 - w / 2, hem + 16, x0 - w, hem); }
  c.quadraticCurveTo(-52, 40, -34, -16); c.closePath(); c.fill();
  c.fillStyle = pal.d1; c.beginPath(); c.moveTo(-24, -6); c.lineTo(26, -6); c.lineTo(56 + sway, hem - 12); c.lineTo(-48 + sway, hem - 12); c.closePath(); c.fill();
  c.strokeStyle = CUT; c.lineWidth = 2;
  for (let r = 0; r < 3; r++) {
    const y = 18 + r * 30, xl = -30 - r * 7 + sway * r / 3, xr = 32 + r * 8 + sway * r / 3;
    c.beginPath(); for (let x = xl; x < xr; x += 14) { c.moveTo(x, y); c.quadraticCurveTo(x + 7, y - 9, x + 14, y); } c.stroke();
  }
  c.fillStyle = pal.d2; c.fillRect(-40 + sway, hem - 14, 110, 5);
}

function drawBackArm(c, p, pal, t) {
  const wav = Math.sin(t * 1.3 + p.side * 2) * 6 + (p.tauntTime > 0 ? Math.sin(t * 18) * 10 : 0);
  const sh = [-14, -152];
  const hd = p.rig ? [p.rig.backArm.x, p.rig.backArm.y] : [-26 + wav, -64];
  const el = p.rig ? [(sh[0] + hd[0]) * 0.54 - 16, (sh[1] + hd[1]) * 0.5 - 5] : [-44, -106 + wav * 0.3];
  c.lineCap = 'round'; c.strokeStyle = INK2; c.lineWidth = 17; strokePath(c, [sh, el, hd]);
  c.fillStyle = INK2; poly(c, [[el[0] + 6, el[1] - 4], [el[0] - 26, el[1] + 44], [el[0] - 4, el[1] + 52], [el[0] + 14, el[1] + 20]]); c.fill();
  c.strokeStyle = pal.d3; c.lineWidth = 6; strokePath(c, [sh, el]);
  c.fillStyle = INK2; c.beginPath(); c.arc(hd[0], hd[1], 8, 0, Math.PI * 2); c.fill();
  pin(c, el[0], el[1]); pin(c, sh[0], sh[1]);
}

function drawTorso(c, p, pal) {
  c.fillStyle = INK; c.beginPath(); c.moveTo(-30, -12); c.bezierCurveTo(-44, -60, -40, -120, -26, -158);
  c.quadraticCurveTo(0, -178, 26, -162); c.bezierCurveTo(40, -120, 40, -60, 32, -12); c.closePath(); c.fill();
  c.fillStyle = pal.d1; c.beginPath(); c.moveTo(-22, -40); c.bezierCurveTo(-32, -70, -30, -118, -18, -146);
  c.quadraticCurveTo(0, -160, 18, -148); c.bezierCurveTo(30, -118, 30, -70, 24, -40); c.closePath(); c.fill();
  c.strokeStyle = CUT; c.lineWidth = 1.8;
  for (let r = 0; r < 5; r++) {
    const y = -60 - r * 18; c.beginPath();
    for (let x = -20 + (r % 2) * 6; x < 20; x += 12) { c.moveTo(x, y); c.arc(x + 6, y, 6, Math.PI, 0); }
    c.stroke();
  }
  c.fillStyle = pal.d2; c.fillRect(-34, -34, 68, 14);
  c.fillStyle = CUT; for (let x = -28; x < 30; x += 10) { c.beginPath(); c.arc(x, -27, 2.2, 0, Math.PI * 2); c.fill(); }
  c.strokeStyle = pal.d2; c.lineWidth = 3; c.beginPath(); c.arc(16, -110, 11, 0, Math.PI * 2); c.stroke();
  c.fillStyle = CUT; c.beginPath(); c.arc(16, -110, 4, 0, Math.PI * 2); c.fill();
  c.fillStyle = INK; c.beginPath(); c.ellipse(4, -166, 26, 9, 0, 0, Math.PI * 2); c.fill();
  c.strokeStyle = pal.d2; c.lineWidth = 2.5; c.beginPath(); c.ellipse(4, -166, 20, 5, 0, 0, Math.PI * 2); c.stroke();
}

function drawHead(c, p, pal, t) {
  const taunt = clamp(p.tauntTime / 0.3, 0, 1);
  c.save(); c.translate(8 + (p.rig?.head.x || 0), -174 + (p.rig?.head.y || 0));
  c.rotate((p.rig?.head.tilt || 0) + (taunt > 0 ? Math.sin(t * 16) * 0.12 : Math.sin(t * 1.1 + p.side) * 0.03));
  // halo fan behind the head
  const fanC = [-14, -70];
  for (let i = 0; i < 13; i++) {
    const a = -Math.PI * 0.98 + i * (Math.PI * 0.8 / 12), r = 62 + (i % 2) * 8;
    const tip = [fanC[0] + Math.cos(a) * r, fanC[1] + Math.sin(a) * r];
    c.fillStyle = INK; c.beginPath(); c.moveTo(fanC[0], fanC[1]);
    c.quadraticCurveTo(fanC[0] + Math.cos(a - 0.12) * r * 0.7, fanC[1] + Math.sin(a - 0.12) * r * 0.7, tip[0], tip[1]);
    c.quadraticCurveTo(fanC[0] + Math.cos(a + 0.12) * r * 0.7, fanC[1] + Math.sin(a + 0.12) * r * 0.7, fanC[0], fanC[1]); c.fill();
    c.fillStyle = i % 2 ? pal.d2 : pal.d1; c.beginPath(); c.arc(tip[0] - Math.cos(a) * 9, tip[1] - Math.sin(a) * 9, 3.6, 0, Math.PI * 2); c.fill();
  }
  if (p.side === 0) {
    // 翎子: two long pheasant plumes
    const sw = Math.sin(t * 1.7) * 10 + (taunt ? Math.sin(t * 16) * 14 : 0);
    for (const [ex, ey, w] of [[-170, -178, 5], [-150, -206, 4]]) {
      c.strokeStyle = INK; c.lineCap = 'round';
      for (let k = 0; k < 3; k++) { c.lineWidth = w - k * 1.4; c.beginPath(); c.moveTo(0, -96); c.bezierCurveTo(-20, -190, -90 + sw * 0.5, -230, ex + sw, ey + sw * 0.3); c.stroke(); }
      c.strokeStyle = pal.d2; c.lineWidth = 1.4; c.beginPath(); c.moveTo(-2, -100); c.bezierCurveTo(-20, -186, -88 + sw * 0.5, -224, ex + sw, ey + sw * 0.3); c.stroke();
    }
  } else {
    // 纱帽翅 side wings
    c.strokeStyle = INK; c.lineWidth = 3; c.beginPath(); c.moveTo(-14, -74); c.lineTo(-56, -92); c.stroke();
    c.fillStyle = INK; c.beginPath(); c.ellipse(-62, -95, 15, 9, -0.4, 0, Math.PI * 2); c.fill();
    c.strokeStyle = CUT; c.lineWidth = 1.5; c.beginPath(); c.ellipse(-62, -95, 9, 5, -0.4, 0, Math.PI * 2); c.stroke();
  }
  // neck + head
  c.fillStyle = INK; c.fillRect(-7, -10, 16, 14);
  c.beginPath(); c.moveTo(-14, -6); c.bezierCurveTo(-34, -20, -34, -58, -12, -66); c.lineTo(14, -64); c.quadraticCurveTo(22, -56, 22, -48);
  c.lineTo(32, -36); c.lineTo(23, -31); c.quadraticCurveTo(26, -26, 23, -22); c.quadraticCurveTo(22, -12, 8, -6); c.closePath(); c.fill();
  // open (carved-out) face
  c.fillStyle = p.angry > 0 ? 'rgba(235,120,90,0.75)' : 'rgba(252,228,182,0.62)';
  c.beginPath(); c.moveTo(0, -58); c.lineTo(13, -59); c.quadraticCurveTo(19, -54, 18, -47); c.lineTo(27, -36); c.lineTo(19, -33);
  c.quadraticCurveTo(21, -27, 18, -24); c.quadraticCurveTo(16, -15, 6, -12); c.quadraticCurveTo(-3, -28, 0, -58); c.closePath(); c.fill();
  c.strokeStyle = INK; c.lineWidth = 2.4; c.lineCap = 'round';
  c.beginPath(); c.moveTo(4, -45); c.quadraticCurveTo(10, -49, 17, -44); c.quadraticCurveTo(10, -41, 4, -45); c.stroke();
  c.fillStyle = INK; c.beginPath(); c.arc(11, -45, 1.8, 0, Math.PI * 2); c.fill();
  c.lineWidth = 3.2; c.beginPath();
  if (p.angry > 0) { c.moveTo(3, -56); c.lineTo(18, -50); } else { c.moveTo(2, -51); c.quadraticCurveTo(10, -57, 19, -51); }
  c.stroke();
  c.fillStyle = 'rgba(180,30,24,0.9)'; c.beginPath(); c.arc(20, -26, 2.4, 0, Math.PI * 2); c.fill();
  if (p.side === 1) {
    // 髯口 beard
    c.strokeStyle = INK; c.lineWidth = 2;
    for (let i = 0; i < 6; i++) { const x = 6 + i * 3, sw = Math.sin(t * 2 + i) * 3; c.beginPath(); c.moveTo(x, -22); c.quadraticCurveTo(x + sw, 10, x - 4 + sw, 34 + i * 2); c.stroke(); }
  }
  if (taunt > 0) {
    // the signature move: a long wagging tongue
    const L = 58 * taunt, w = Math.sin(t * 22) * 6;
    c.fillStyle = 'rgba(196,34,30,0.95)'; c.beginPath(); c.moveTo(20, -29);
    c.bezierCurveTo(20 + L * 0.4, -35 + w, 20 + L * 0.7, -17 - w, 20 + L, -24 + w * 0.6);
    c.bezierCurveTo(20 + L * 0.7, -11 - w, 20 + L * 0.4, -27 + w, 20, -21); c.closePath(); c.fill();
    c.strokeStyle = 'rgba(120,16,14,0.9)'; c.lineWidth = 1.2; c.beginPath(); c.moveTo(22, -25); c.lineTo(18 + L * 0.8, -24 + w * 0.3); c.stroke();
  }
  // helmet + crown
  c.fillStyle = INK; c.beginPath(); c.moveTo(-26, -56); c.quadraticCurveTo(-22, -86, 4, -88); c.quadraticCurveTo(22, -84, 20, -60); c.closePath(); c.fill();
  c.fillStyle = pal.d2; c.beginPath(); c.moveTo(-24, -62); c.quadraticCurveTo(-2, -70, 20, -64); c.lineTo(20, -58); c.quadraticCurveTo(-2, -64, -25, -56); c.closePath(); c.fill();
  c.fillStyle = INK;
  const spikes = p.side === 0 ? 5 : 7;
  for (let i = 0; i < spikes; i++) {
    const x = -20 + i * (38 / (spikes - 1)), hgt = p.side === 0 ? 20 + (i % 2) * 8 : 28 + Math.sin(i * 1.3) * 10;
    poly(c, [[x - 5, -82], [x + 5, -84], [x, -84 - hgt]]); c.fill();
  }
  c.fillStyle = pal.d1; c.beginPath(); c.arc(0, p.side === 0 ? -110 : -120, 6, 0, Math.PI * 2); c.fill();
  c.strokeStyle = CUT; c.lineWidth = 1.5; c.beginPath(); c.arc(-2, -76, 5, 0, Math.PI * 2); c.stroke();
  c.restore();
}

function drawFrontArm(c, p, pal) {
  const S = p.shoulder, E = p.elbow, Hd = p.hand;
  c.lineCap = 'round'; c.lineJoin = 'round';
  c.strokeStyle = INK; c.lineWidth = 21; strokePath(c, [[S.x, S.y], [E.x, E.y]]);
  c.lineWidth = 15; strokePath(c, [[E.x, E.y], [Hd.x, Hd.y]]);
  c.strokeStyle = pal.d1; c.lineWidth = 8; strokePath(c, [[S.x, S.y], [E.x, E.y]]);
  c.strokeStyle = pal.d2; c.lineWidth = 5; strokePath(c, [[E.x, E.y], [lerp(E.x, Hd.x, 0.75), lerp(E.y, Hd.y, 0.75)]]);
  const a = Math.atan2(Hd.y - E.y, Hd.x - E.x), cx = lerp(E.x, Hd.x, 0.82), cy = lerp(E.y, Hd.y, 0.82);
  c.fillStyle = INK; poly(c, [[cx + Math.cos(a + 1.9) * 15, cy + Math.sin(a + 1.9) * 15], [cx + Math.cos(a - 1.9) * 15, cy + Math.sin(a - 1.9) * 15], [cx + Math.cos(a) * 10, cy + Math.sin(a) * 10]]); c.fill();
  c.beginPath(); c.arc(Hd.x, Hd.y, 9, 0, Math.PI * 2); c.fill();
  pin(c, S.x, S.y, 3.6); pin(c, E.x, E.y, 3.6);
}

function drawPaddle(c, p, pal) {
  c.strokeStyle = INK; c.lineWidth = 8; c.lineCap = 'round';
  const ex = p.pad.x - Math.cos(p.angle) * (PADDLE_R - 4), ey = p.pad.y - Math.sin(p.angle) * (PADDLE_R - 4);
  c.beginPath(); c.moveTo(p.hand.x, p.hand.y); c.lineTo(ex, ey); c.stroke();
  c.fillStyle = INK; c.beginPath(); c.arc(p.pad.x, p.pad.y, PADDLE_R, 0, Math.PI * 2); c.fill();
  c.fillStyle = pal.rubber; c.beginPath(); c.arc(p.pad.x, p.pad.y, PADDLE_R - 6, 0, Math.PI * 2); c.fill();
  c.strokeStyle = CUT; c.lineWidth = 1.6; c.beginPath(); c.arc(p.pad.x, p.pad.y, PADDLE_R - 13, 0, Math.PI * 2); c.stroke();
  if (p.flash > 0) { c.strokeStyle = `rgba(255,200,80,${p.flash})`; c.lineWidth = 5; c.beginPath(); c.arc(p.pad.x, p.pad.y, PADDLE_R + 6 + (1 - p.flash) * 14, 0, Math.PI * 2); c.stroke(); }
}

function drawPuppet(c, p, t) {
  const pal = PAL[p.side];
  drawRods(c, p);
  c.save(); c.translate(p.hip.x, p.hip.y); c.scale(p.facing * PS, PS);
  drawLegs(c, p, pal, t);
  c.rotate(p.lean);
  drawBackArm(c, p, pal, t);
  drawSkirt(c, p, pal, t);
  drawTorso(c, p, pal);
  drawHead(c, p, pal, t);
  c.restore();
  drawFrontArm(c, p, pal);
  drawPaddle(c, p, pal);
}

function drawTable(c) {
  const { x0, x1, y } = TABLE;
  c.fillStyle = INK2;
  for (const lx of [x0 + 80, x1 - 80]) { poly(c, [[lx - 8, y + 30], [lx + 8, y + 30], [lx + 5, FLOOR - 8], [lx - 5, FLOOR - 8]]); c.fill(); }
  c.fillStyle = INK;
  c.fillRect(x0 - 14, y, x1 - x0 + 28, 12);
  c.fillRect(x0 + 4, y + 12, x1 - x0 - 8, 26);
  c.fillStyle = CUT;
  for (let x = x0 + 24; x < x1 - 14; x += 34) { c.beginPath(); c.ellipse(x, y + 25, 9, 5, 0, 0, Math.PI * 2); c.fill(); }
  c.fillStyle = INK;
  for (const lx of [x0 + 18, x1 - 18]) {
    c.beginPath(); c.moveTo(lx - 11, y + 36); c.lineTo(lx + 11, y + 36); c.lineTo(lx + 6, FLOOR - 14);
    c.quadraticCurveTo(lx + 8, FLOOR - 2, lx + 20, FLOOR); c.lineTo(lx - 20, FLOOR); c.quadraticCurveTo(lx - 8, FLOOR - 2, lx - 6, FLOOR - 14); c.closePath(); c.fill();
  }
  c.fillRect(x0 + 18, FLOOR - 74, x1 - x0 - 36, 9);
  c.fillStyle = CUT; for (let x = x0 + 40; x < x1 - 30; x += 46) c.fillRect(x, FLOOR - 71, 22, 3);
  // net
  c.fillStyle = INK; c.fillRect(NET_X - 3, NET_TOP - 6, 6, y - NET_TOP + 6);
  c.beginPath(); c.arc(NET_X, NET_TOP - 7, 5, 0, Math.PI * 2); c.fill();
  c.strokeStyle = INK; c.lineWidth = 1.5;
  for (let ny = NET_TOP + 2; ny < y; ny += 6) { c.beginPath(); c.moveTo(NET_X - 9, ny); c.lineTo(NET_X + 9, ny); c.stroke(); }
}

function drawBall(c) {
  if (ball.x > TABLE.x0 && ball.x < TABLE.x1 && ball.y < TABLE.y) {
    const hgt = TABLE.y - ball.y, k = clamp(1 - hgt / 420, 0, 1);
    c.fillStyle = `rgba(30,15,5,${0.28 * k})`; c.beginPath(); c.ellipse(ball.x, TABLE.y - 1, 6 + 10 * k, 2.5, 0, 0, Math.PI * 2); c.fill();
  }
  const n = ball.trail.length;
  for (let i = 0; i < n - 1; i++) {
    const q = ball.trail[i], f = (i + 1) / n;
    c.fillStyle = `rgba(36,20,10,${0.18 * f})`; c.beginPath(); c.arc(q.x, q.y, BALL_R * (0.45 + 0.55 * f), 0, Math.PI * 2); c.fill();
  }
  c.fillStyle = INK; c.beginPath(); c.arc(ball.x, ball.y, BALL_R, 0, Math.PI * 2); c.fill();
  c.strokeStyle = CUT; c.lineWidth = 2; c.beginPath(); c.arc(ball.x, ball.y, BALL_R - 4, ball.rot, ball.rot + 1.6); c.stroke();
}

// ---------- HUD ----------
function drawHUD(c, now) {
  const demo = game.mode === 'demo';
  if (!demo) {
    c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillStyle = INK; c.font = `700 66px ${FX}`;
    c.fillText(`${P[0].score} : ${P[1].score}`, 800, 70);
    c.font = `700 28px ${FX}`;
    c.textAlign = 'right'; c.fillText(nameOf(0), 690, 74);
    c.textAlign = 'left'; c.fillText(nameOf(1) + (P[1].ai ? ` · ${DIFF[game.difficulty].en}` : ''), 910, 74);
    if (game.rally >= 3 && game.state === 'rally') { c.textAlign = 'center'; c.font = `italic 600 24px ${FX}`; c.fillStyle = 'rgba(168,38,27,0.9)'; c.fillText(`Rally × ${game.rally}`, 800, 118); }
  }
  // ready ring around human paddles when the ball is theirs
  for (const p of P) {
    if (p.ai || demo) continue;
    const mine = canHit(p) && (game.state === 'serve' || ball.vx * p.facing < 0);
    c.save(); c.setLineDash([6, 7]); c.lineDashOffset = -now * 0.03;
    c.strokeStyle = mine ? 'rgba(100,74,38,0.65)' : 'rgba(40,24,12,0.2)'; c.lineWidth = mine ? 2 : 1.5;
    c.beginPath(); c.arc(p.pad.x, p.pad.y, PADDLE_R + 12, 0, Math.PI * 2); c.stroke(); c.restore();
  }
  // speech bubbles
  for (const p of P) {
    const b = p.bubble; if (!b || b.delay > 0) continue;
    const pos = localToWorld(p, 30, -330), a = clamp(Math.min(b.t * 6, (b.dur - b.t) * 4), 0, 1);
    c.save(); c.globalAlpha = a; c.font = `700 30px ${FX}`;
    const w = c.measureText(b.text).width + 28, x = clamp(pos.x - w / 2, 10, W - w - 10), y = Math.max(game.showPanel && !view.portrait && p.side === 1 ? 290 : 140, pos.y) - 22;
    c.fillStyle = 'rgba(255,246,222,0.95)'; c.strokeStyle = INK; c.lineWidth = 2.5;
    c.beginPath(); c.rect(x, y, w, 46); c.fill(); c.stroke();
    c.fillStyle = INK; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(b.text, x + w / 2, y + 24);
    c.restore();
  }
  for (const f of game.floats) {
    const k = f.t / f.dur;
    c.save(); c.globalAlpha = 1 - k * k; c.fillStyle = f.color; c.font = `700 ${f.size * (1 + k * 0.3)}px ${FX}`;
    c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(f.text, f.x, f.y - k * 40); c.restore();
  }
  if (game.msg) {
    const m = game.msg, a = clamp(Math.min(m.t * 5, (m.dur - m.t) * 3), 0, 1);
    c.save(); c.globalAlpha = a; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.font = `700 ${92 + (1 - Math.min(1, m.t * 4)) * 30}px ${FX}`; c.fillStyle = m.color; c.fillText(m.text, 800, 290);
    if (m.sub) { c.font = `italic 600 30px ${FX}`; c.fillStyle = INK; c.fillText(m.sub, 800, 360); }
    c.restore();
  }
  if (!demo && game.state === 'serve' && !P[game.server].ai && !game.msg) {
    c.textAlign = 'center'; c.font = `600 30px ${FX}`; c.fillStyle = 'rgba(36,20,10,0.85)';
    const lost = game.input === 'camera' && P[game.server].lost;
    const who = game.mode === '2p' ? `${nameOf(game.server)} serves` : 'Your serve';
    c.fillText(lost ? 'Raise your palm in front of the camera' : `${who}: tap the ball with your paddle or head`, 800, 200);
  }
  if (!demo && game.input === 'camera' && game.trackingMode === 'glove') {
    c.save(); c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = '600 25px system-ui';
    for (const p of P) {
      if (p.ai) continue;
      const g = gloves[p.side], x = game.mode === '2p' ? (p.side ? 1200 : 400) : 800;
      const status = g.status === 'calibrating' ? '五指校准 ' + Math.round(g.progress * 100) + '%' :
        p.lost ? '标记丢失 · 请回到上次位置' : g.status === 'occluded' ? '短时遮挡补偿' : '白点追踪已锁定';
      c.fillStyle = p.lost ? '#a8261b' : '#365c42'; c.fillText(status, x, 150);
    }
    c.restore();
  }
  if (game.paused) {
    c.fillStyle = 'rgba(30,14,4,0.35)'; c.fillRect(0, 0, W, H);
    c.textAlign = 'center'; c.fillStyle = 'rgba(255,240,210,0.98)'; c.font = `700 64px ${FX}`; c.fillText(game.trackingMode === 'glove' ? (P.some(p => !p.ai && gloves[p.side].status === 'calibrating') ? '五指校准' : '追踪暂停') : 'Hand Out of View', 800, 380);
    c.font = `italic 600 30px ${FX}`; c.fillText(game.trackingMode === 'glove' ? '手背朝镜头 · 五指朝上张开 · 保持静止约 1 秒' : 'Bring your palm back to the camera to continue', 800, 450);
    if (game.trackingMode === 'glove') c.fillText('无法恢复时，点击「重新校准」；比分保留', 800, 500);
  }
  // Camera inference stays offscreen: no live video tile or diagnostics.
}

function previewRect() {
  const vw = video.videoWidth || 640, vh = video.videoHeight || 480;
  if (view.portrait) {
    const below = (canvas.height - view.oy - H * view.s) / view.s - 30;
    if (below > 160) { const h = below, w = Math.min(W * 0.7, h * vw / vh); return { x: (W - w) / 2, y: H + 15, w, h: w * vh / vw }; }
  }
  const w = vh > vw ? 150 : 236;
  return { x: 16, y: 16, w, h: w * vh / vw };
}
function drawCamPreview(c) {
  const { x, y, w, h } = previewRect();
  c.save();
  c.fillStyle = 'rgba(8,12,14,0.8)'; c.fillRect(x - 3, y - 3, w + 6, h + 6);
  c.save();
  if (game.mirror) { c.translate(x + w, y); c.scale(-1, 1); } else c.translate(x, y);
  c.globalAlpha = 0.85;
  try { c.drawImage(video, 0, 0, w, h); } catch (e) { /* video not ready */ }
  c.restore();
  const r = game.mode === '2p' ? RANGE_2P : [RANGE_1P];
  c.strokeStyle = 'rgba(80,230,210,0.5)'; c.lineWidth = 1; c.setLineDash([4, 4]);
  for (const ur of r) c.strokeRect(x + ur[0] * w, y + 0.12 * h, (ur[1] - ur[0]) * w, 0.73 * h);
  c.setLineDash([]);
  c.save(); c.beginPath(); c.rect(x, y, w, h); c.clip();
  const line = (pts) => { c.beginPath(); c.moveTo(pts[0][0], pts[0][1]); for (const q of pts.slice(1)) c.lineTo(q[0], q[1]); c.stroke(); };
  for (const pl of lastPoses) {
    const pt = (i) => [x + mirrorX(pl[i].x) * w, y + pl[i].y * h];
    c.strokeStyle = 'rgba(255,190,80,0.9)'; c.lineWidth = 2;
    line([pt(15), pt(13), pt(11), pt(12), pt(14), pt(16)]);
    line([pt(11), pt(23)]); line([pt(12), pt(24)]);
  }
  for (const lm of lastHands) {
    const pt = (i) => [x + mirrorX(lm[i].x) * w, y + lm[i].y * h];
    c.strokeStyle = 'rgba(80,240,220,0.95)'; c.lineWidth = 1.5;
    for (const [a, b] of HAND_LINKS) line([pt(a), pt(b)]);
  }
  for (const cd of lastCands) {
    const active = P.some((p) => !p.ai && p.trackKey === cd.key);
    c.fillStyle = active ? 'rgba(240,50,60,0.95)' : 'rgba(255,255,255,0.7)';
    c.beginPath(); c.arc(x + cd.u * w, y + cd.v * h, active ? 7 : 4, 0, Math.PI * 2); c.fill();
  }
  c.restore();
  const lost = P.some((p) => !p.ai && p.lost);
  c.font = `600 13px ${MONO}`; c.textAlign = 'left'; c.textBaseline = 'top';
  c.fillStyle = lost ? 'rgba(255,110,110,0.95)' : 'rgba(120,250,230,0.95)';
  c.fillText(lost ? '[..] searching hand' : `[ok] tracked · ${P.find((p) => !p.ai)?.src || ''}`, x + 6, y + h - 18);
  c.restore();
}

function drawPanel(c) {
  const x = 1318, y = 16, w = 266, lh = 19;
  const status = game.paused ? 'lost_' : game.state === 'serve' ? 'serve_' : game.state === 'rally' ? (game.lastHitter === 0 ? 'send_' : 'receive_') : game.state + '_';
  const p0 = P[0];
  const rows = [
    ['render / track', `${fpsShown | 0} / ${trackHz | 0} Hz`],
    ['inference', game.input === 'camera' ? `${inferMs.toFixed(1)} ms` : '--'],
    ['tracker', game.input === 'camera' ? (p0.lost ? 'searching' : p0.src || '--') : 'mouse'],
    ['bodies / hands', game.input === 'camera' ? `${lastPoses.length} / ${lastHands.length}` : '--'],
    ['gesture', p0.fist ? `${p0.gesture} (taunt)` : 'palm'],
    ['paddle speed', `${Math.hypot(p0.vel.x, p0.vel.y) | 0} px/s`],
    ['returns', `${game.rally}`],
    ['rally time', `${game.rallyTime.toFixed(1)} s`],
  ];
  const hgt = 46 + rows.length * lh + 10 + game.log.length * 17 + 8;
  c.save();
  c.fillStyle = 'rgba(8,12,14,0.74)'; c.fillRect(x, y, w, hgt);
  c.strokeStyle = 'rgba(120,250,230,0.35)'; c.lineWidth = 1; c.strokeRect(x + 0.5, y + 0.5, w - 1, hgt - 1);
  c.font = `600 13px ${MONO}`; c.textBaseline = 'top'; c.textAlign = 'left';
  c.fillStyle = 'rgba(255,110,200,0.95)'; c.fillText('puppet@local:~$', x + 10, y + 8);
  c.fillStyle = 'rgba(220,240,235,0.95)'; c.fillText('watch', x + 132, y + 8);
  c.fillStyle = 'rgba(120,250,230,0.95)'; c.fillText(`status: ${status}`, x + 10, y + 26);
  rows.forEach(([k, v], i) => {
    const yy = y + 48 + i * lh;
    c.fillStyle = 'rgba(200,215,210,0.85)'; c.textAlign = 'left'; c.fillText(k, x + 10, yy);
    c.fillStyle = 'rgba(235,245,240,0.95)'; c.textAlign = 'right'; c.fillText(v, x + w - 10, yy);
  });
  c.textAlign = 'left'; c.font = `12px ${MONO}`;
  const ly = y + 48 + rows.length * lh + 6;
  c.fillStyle = 'rgba(120,250,230,0.25)'; c.fillRect(x + 10, ly - 3, w - 20, 1);
  game.log.forEach((s, i) => { c.fillStyle = 'rgba(160,200,195,0.9)'; c.fillText('$ ' + s, x + 10, ly + 4 + i * 17); });
  c.restore();
}

// A little of the five fingers shines through the parchment, as soft shadows.
function drawFingerShadows(c) {
  if (game.input !== 'camera') return;
  const chains = [[0,1,2,3,4],[0,5,6,7,8],[0,9,10,11,12],[0,13,14,15,16],[0,17,18,19,20]];
  c.save();
  c.lineCap = 'round'; c.lineJoin = 'round';
  for (const p of P) {
    if (p.ai || !p.rig || p.lost) continue;
    const ox = p.side ? 1260 : 340, oy = 445, w = p.rig.wrist, zoom = 960;
    const pos = (i) => ({ x: ox + (p.rig.points[i].x - w.x) * zoom,
                         y: oy + (p.rig.points[i].y - w.y) * zoom });
    const palm = [0,1,5,9,13,17].map(pos);
    c.save(); c.globalAlpha = 0.13; c.filter = 'blur(16px)';
    c.fillStyle = '#4c2a13'; c.beginPath();
    palm.forEach((v,i) => i ? c.lineTo(v.x,v.y) : c.moveTo(v.x,v.y));
    c.closePath(); c.fill();
    c.strokeStyle = '#3d3021';
    for (const [finger,chain] of chains.entries()) {
      for (let k=1;k<chain.length;k++){
        const a=pos(chain[k-1]), b=pos(chain[k]);
        c.lineWidth=(finger===0?42:37)*(1-(k-1)*.13);
        c.beginPath();c.moveTo(a.x,a.y);c.lineTo(b.x,b.y);c.stroke();
      }
    }
    c.restore();
  }
  c.restore();
}

// ---------- Render ----------
let fpsShown = 60;
function render(now) {
  const { s, ox, oy } = view, t = game.time;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.drawImage(bg, 0, 0);
  ctx.setTransform(s, 0, 0, s, ox, oy);
  const fl = 0.5 + 0.5 * Math.sin(now * 0.0031) * Math.sin(now * 0.0017 + 1);
  const lg = ctx.createRadialGradient(800, 360, 0, 800, 360, 720);
  lg.addColorStop(0, `rgba(255,236,190,${0.12 + 0.07 * fl})`); lg.addColorStop(1, 'rgba(255,236,190,0)');
  ctx.fillStyle = lg; ctx.fillRect(-400, -200, 2400, 1300);
  drawFingerShadows(ctx);

  const shx = (Math.random() - 0.5) * game.shake, shy = (Math.random() - 0.5) * game.shake;
  lctx.setTransform(1, 0, 0, 1, 0, 0); lctx.clearRect(0, 0, layer.width, layer.height);
  lctx.setTransform(s, 0, 0, s, ox + shx * s, oy + shy * s);
  drawTheatreTable(lctx, TABLE, NET_X, NET_TOP, FLOOR);
  for (const p of P) drawLeatherPuppet(lctx, p, t, {scale: PS, floor: FLOOR, paddleRadius: PADDLE_R});
  drawBall(lctx);
  for (const q of game.particles) { lctx.fillStyle = `rgba(36,20,10,${0.8 * q.life})`; lctx.beginPath(); lctx.arc(q.x, q.y, q.r, 0, Math.PI * 2); lctx.fill(); }

  ctx.setTransform(1, 0, 0, 1, 0, 0);
  if (!lowQ) { ctx.shadowColor = 'rgba(43,27,14,0.40)'; ctx.shadowBlur = 4 * s; }
  ctx.drawImage(layer, 0, 0);
  ctx.shadowBlur = 0; ctx.shadowColor = 'transparent';
  ctx.setTransform(s, 0, 0, s, ox, oy);
  drawHUD(ctx, now);
}

// ---------- Loop ----------
let last = performance.now(), statT = performance.now(), frames = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const raw = (now - last) / 1000; last = now;
  const dt = Math.min(Math.max(raw, 0.001), 1 / 30);
  trackCamera();
  update(dt, now);
  render(now);
  frames++;
  if (now - statT > 1000) {
    fpsShown = frames * 1000 / (now - statT); trackHz = trackCount * 1000 / (now - statT);
    frames = 0; trackCount = 0; statT = now;
    // shadow blur over the full layer is the most expensive step on weak GPUs
    if (fpsShown < 40) { if (++slowFrames >= 2) lowQ = true; } else slowFrames = 0;
  }
}

// ---------- Input & UI ----------
function toWorld(e) { const dpr = canvas.width / canvas.clientWidth; return { x: (e.clientX * dpr - view.ox) / view.s, y: (e.clientY * dpr - view.oy) / view.s }; }
// Fingers hide whatever is under them, so on touch the paddle floats a bit above the fingertip.
function pointerAim(e) {
  if (game.input !== 'mouse' || P[0].ai) return;
  const w = toWorld(e), lift = e.pointerType === 'touch' ? 70 : 0;
  if(e.shiftKey){const z=ZONES[0];P[0].mouseHead={x:clamp(w.x,z.x0,z.x1),y:clamp(w.y,120,z.y1)};return;}
  P[0].mouseHead=null;
  P[0].target.x = w.x; P[0].target.y = w.y - lift;
  P[0].angleTarget = -Math.PI / 2 + 0.35 + clamp(P[0].vel.x / 2500, -0.5, 0.5);
}
canvas.addEventListener('pointermove', pointerAim);
canvas.addEventListener('pointerdown', (e) => { sfx.init(); pointerAim(e); });
window.addEventListener('keydown', (e) => {
  if ((e.code === 'Space' || e.key === 't') && game.mode !== 'demo' && !P[0].ai) { taunt(P[0]); e.preventDefault(); }
  if (e.key === 'h') game.showPanel = !game.showPanel;
  if (e.key === 'Escape') toMenu();
});
window.addEventListener('resize', resize);

const statusEl = $('status');
function status(msg, err = false) { statusEl.textContent = msg; statusEl.classList.toggle('err', err); }
document.querySelectorAll('.diff button').forEach((b) => b.addEventListener('click', () => {
  document.querySelectorAll('.diff button').forEach((x) => x.classList.remove('on')); b.classList.add('on'); game.difficulty = +b.dataset.d;
}));
function setBusy(v) { for (const id of ['b1p', 'b2p', 'bmouse', 'trackingMode']) $(id).disabled = v; }

async function begin(mode) {
  sfx.init();
  if (mode === 'mouse') { game.mode = 'mouse'; game.input = 'mouse'; enterGame(); return; }
  game.trackingMode = $('trackingMode').value;
  setBusy(true);
  try {
    await startCamera(mode === '2p' ? 2 : 1, status);
    game.mode = mode; game.input = 'camera'; status('');
    enterGame();
  } catch (e) {
    console.error(e);
    const name = e && e.name;
    const msg = e?.camera ? cameraErrorMsg(e) : (e?.message || String(e));
    status(msg + '。也可以先用鼠标 / 手指玩。', true);
  }
  setBusy(false);
}
function enterGame() {
  $('menu').classList.add('hidden'); $('over').classList.add('hidden'); $('toolbar').classList.remove('hidden');
  $('camBtn').classList.toggle('hidden', game.input !== 'camera');
  $('recalibrateBtn').classList.toggle('hidden', game.input !== 'camera');
  startMatch();
}
function toMenu() {
  game.mode = 'demo'; game.input = 'none';
  $('over').classList.add('hidden'); $('menu').classList.remove('hidden'); $('toolbar').classList.add('hidden');
  startMatch();
}
async function toggleFullscreen() {
  const d = document, el = d.documentElement;
  try {
    if (d.fullscreenElement || d.webkitFullscreenElement) await (d.exitFullscreen || d.webkitExitFullscreen).call(d);
    else {
      await (el.requestFullscreen || el.webkitRequestFullscreen).call(el);
      if (isTouch) await screen.orientation?.lock?.('landscape').catch(() => {});
    }
  } catch (e) { toast('当前浏览器不支持全屏，可以把手机横过来玩'); }
}
$('b1p').addEventListener('click', () => begin('1p'));
$('b2p').addEventListener('click', () => begin('2p'));
$('bmouse').addEventListener('click', () => begin('mouse'));
$('again').addEventListener('click', () => { sfx.init(); enterGame(); });
$('toMenu').addEventListener('click', toMenu);
$('menuBtn').addEventListener('click', toMenu);
$('camBtn').addEventListener('click', switchCamera);
$('recalibrateBtn').addEventListener('click', resetGloves);
$('trackingMode').addEventListener('change', e => $('gloveHelp').classList.toggle('hidden', e.target.value !== 'glove'));
$('fsBtn').addEventListener('click', toggleFullscreen);
$('camSel').addEventListener('change', (e) => { game.camChoice = e.target.value; });
$('mirror').addEventListener('change', (e) => { game.mirror = e.target.checked; for (const p of P) { p.fx.reset(); p.fy.reset(); p.neutral=null; } });
navigator.mediaDevices?.addEventListener?.('devicechange', () => populateCams().catch(() => {}));
// iOS blocks video.play() outside a tap in some cases, and pauses the camera when the page is backgrounded.
document.addEventListener('pointerdown', () => { if (needTap) playVideo(); }, true);
document.addEventListener('visibilitychange', () => { if (!document.hidden && stream?.active && video.paused) playVideo(); });
if (isTouch && game.camChoice.startsWith('id:')) game.camChoice = 'default';
if (IN_APP) {
  const el = $('inapp');
  el.textContent = navigator.mediaDevices?.getUserMedia
    ? `你正在${IN_APP}里打开。如果摄像头打不开，请点右上角「…」→「在浏览器打开」。`
    : `${IN_APP}内置浏览器不支持摄像头，请点右上角「…」→「在浏览器打开」，或先用手指玩。`;
  el.classList.remove('hidden');
}
if (!document.fullscreenEnabled && !document.webkitFullscreenEnabled) $('fsBtn').style.display = 'none';
populateCams().catch(() => {});
Object.assign(window.__sp, { begin, toMenu, enterGame });
Object.defineProperties(window.__sp, { handLm: { get: () => handLm }, poseLm: { get: () => poseLm }, cands: { get: () => lastCands } });

resize();
startMatch();
requestAnimationFrame(frame);
// Start the ~8MB download while the player reads the menu; skip it when the device has no camera API at all.
if (window.isSecureContext && navigator.mediaDevices?.getUserMedia) setTimeout(() => loadAssets().catch(() => {}), 600);
