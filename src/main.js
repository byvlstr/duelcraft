import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
// Safety net: one invalid pixel (NaN/Inf) would be smeared over the whole screen by the glow pass
const SanitizeShader = {
  uniforms: { tDiffuse: { value: null } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: 'uniform sampler2D tDiffuse; varying vec2 vUv; void main(){ vec4 c = texture2D(tDiffuse, vUv); bvec4 bad = bvec4(!(c.r == c.r) || abs(c.r) > 6.0e4, !(c.g == c.g) || abs(c.g) > 6.0e4, !(c.b == c.b) || abs(c.b) > 6.0e4, false); c.rgb = vec3(bad.r ? 0.0 : c.r, bad.g ? 0.0 : c.g, bad.b ? 0.0 : c.b); gl_FragColor = vec4(min(c.rgb, vec3(64.0)), 1.0); }',
};
import BUILTIN_CONFIG from '../config.json';
import { buildWorld } from './world.js';
import { ringArena, builtArena, equalizeLights } from './arena.js';
import { mapList, loadBuiltMap, prefetchMap } from './maps/registry.js';
import { buildWizard3 } from './wizard3.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { loadModel, instantiate, animateRig } from './rig.js';
import { AreaFX } from './areafx.js';
import { Particles, makeBoltMesh, animateBolt, makeShield, makeBeam, placeBeam, glowSprite, Sfx } from './fx.js';
import { SoundBank, Music } from './sound.js';

const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const rand = (a, b) => a + Math.random() * (b - a);

let CFG = null;
const MODEL_SRC = {};       // wizard id -> { scene, animations }

// ================= renderer & scene =================
const canvas = $('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.shadowMap.autoUpdate = false;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
let world, particles;
// the battlefield in use (see arena.js); the Ring is built at start, other maps when first chosen
let arena = null, ringA = null, ringEnv = null;
const builtMaps = new Map();   // map id -> arena, kept for rematches; at most one besides the Ring
const sfx = new Sfx();
// every sound goes through the sound table (config.json -> sounds); these are the generated fallbacks
const music = new Music(sfx);   // menu music: plays in every menu, stops when a duel starts
const bank = new SoundBank(sfx, {
  cast: o => sfx.cast(o.spell), hit: o => sfx.impact(o.big), thud: () => sfx.thud(), kill: () => sfx.kill(), roll: () => sfx.roll(),
  countdown: () => sfx.countdown(false), countdownGo: () => sfx.countdown(true), victory: () => sfx.fanfare(),
  strugglePress: o => sfx.push(o.p ?? 0.5), struggleStart: () => sfx.clash(),
  protectoRaise: () => sfx.cast('protecto'), protectoBlock: () => sfx.block(),
  infernotus: () => sfx.cast('infernotus'), finisAnima: () => sfx.cast('finisanima'),
  bregoDru: () => sfx.area('earthquake'), caladgur: () => sfx.area('thunder'),
});
// which sound event a spell uses for a moment ('cast', 'impact', 'hold', 'block', 'release'), with a default
const snd = (sp, key, def) => (sp && sp.sounds && key in sp.sounds) ? sp.sounds[key] : def;
const _lr = new THREE.Vector3(), _lv = new THREE.Vector3();
bank.listener = pos => {
  // one view: pan by where the sound is on screen, a little quieter far away; split screen: centred
  if (S.mode === 'pvp' || S.phase === 'menu' || !views[0]) return { pan: 0, gain: 1 };
  const cam = views[0].cam;
  _lr.set(1, 0, 0).applyQuaternion(cam.quaternion);
  _lv.set(pos.x, pos.y ?? 1, pos.z).sub(cam.position);
  const dist = _lv.length() || 1;
  return { pan: Math.max(-1, Math.min(1, _lv.dot(_lr) / dist)) * 0.8, gain: Math.max(0.45, Math.min(1, 1.15 - dist / 40)) };
};
sfx.onReady = () => { if (!bank.loop('ambience', { fadeIn: 2 })) sfx.startAmbience(); };
const motes = [];
const moteCol = new THREE.Color(1.0, 0.8, 0.4), moteCol2 = new THREE.Color(0.6, 1.0, 0.5);

// ================= state =================
const S = {
  mode: 'ai', pick: [null, null], diff: 1, padSwap: false, quality: 'high', map: 'ring',
  phase: 'loading', time: 0, phaseT: 0, slow: 1, duel: null, duelCooldown: 0, winner: null, paused: false,
};
const players = [];
const projectiles = [];
const views = [];
let menuCam;
const SPELL = id => CFG.spells[id];
const SHIELD = () => Object.values(CFG.spells).find(s => s.kind === 'shield') || { color: '#fff1b0', radius: 1.35, duration: 1, cooldown: 3 };
let areaFx, smokeParticles;
const WIZ = id => CFG.wizards.find(w => w.id === id) || CFG.wizards[0];
const AI = () => CFG.ai[Math.min(S.diff, CFG.ai.length - 1)];

function makePlayer(idx, wizId, human) {
  const wcfg = WIZ(wizId);
  const w = instantiate(MODEL_SRC[wcfg.id], wcfg);
  scene.add(w.root);
  const shield = makeShield(SHIELD().color);
  scene.add(shield);
  const spells = (wcfg.spells || []).slice(0, 4).filter(id => CFG.spells[id]);
  return {
    idx, wcfg, w, human, spells, shield,
    color: new THREE.Color(wcfg.color || '#ffffff'),
    cam: new THREE.PerspectiveCamera(58, 1, 0.1, 600),
    cd: spells.map(() => 0), castLock: 0, castT: 0, pending: null,
    pos: new THREE.Vector3(), vel: new THREE.Vector3(), kb: new THREE.Vector3(), move: new THREE.Vector3(),
    fwd: new THREE.Vector3(0, 0, 1), hp: CFG.game.maxHp, hitT: 0,
    slowT: 0, slowAmt: 0, burn: null, disarmT: 0, staggerT: 0, frozenT: 0, shieldT: 0, shieldA: 0,
    rollT: 0, rollCd: 0, rollDir: new THREE.Vector3(), rollAxis: new THREE.Vector3(1, 0, 0), inv: false,
    anim: newAnim(),
    camPos: new THREE.Vector3(), camLook: new THREE.Vector3(), shake: 0, inCover: false, dead: false, deathT: 0,
    ai: { strafe: 1, flipT: 1, state: 'fight', stateT: 0, losT: 0, seen: new Map(), cover: null, next: 0 },
    hud: null,
  };
}

function setupPlayers() {
  for (const p of players) { scene.remove(p.w.root); scene.remove(p.shield); if (p.shieldLoop) { p.shieldLoop.stop(); p.shieldLoop = null; } }
  players.length = 0;
  players.push(makePlayer(0, S.pick[0], true));
  players.push(makePlayer(1, S.pick[1], S.mode === 'pvp'));
  resetPositions();
}

function resetPositions() {
  const spawn = arena.spawns;
  players.forEach((p, i) => {
    p.pos.copy(spawn[i]); p.vel.set(0, 0, 0); p.kb.set(0, 0, 0);
    p.hp = CFG.game.maxHp; p.cd = p.spells.map(() => 0.4); p.castLock = 0; p.castT = 0; p.pending = null;
    p.hitT = 0; p.dead = false; p.deathT = 0; p.slowT = 0; p.burn = null; p.disarmT = 0; p.staggerT = 0; p.frozenT = 0; p.shieldT = 0; p.shieldA = 0; p.shieldSlot = null;
    p.rollT = 0; p.rollCd = 0; p.inv = false; p.rollQueued = false;
    if (p.shieldLoop) { p.shieldLoop.stop(); p.shieldLoop = null; }
    p.ai.state = 'fight'; p.ai.seen.clear();
  });
  for (const pr of projectiles) scene.remove(pr.mesh);
  projectiles.length = 0;
  particles.clear();
  smokeParticles && smokeParticles.clear();
  areaFx && areaFx.clear();
  updateFacing(1);
  players.forEach(p => snapCamera(p));
}

// ================= views / composers =================
function makeComposer(cam, w, h) {
  const pr = renderer.getPixelRatio();
  const c = new EffectComposer(renderer, new THREE.WebGLRenderTarget(Math.max(1, w * pr), Math.max(1, h * pr), { type: THREE.HalfFloatType, samples: S.quality === 'high' ? 4 : 0 }));
  c.addPass(new RenderPass(scene, cam));
  c.addPass(new ShaderPass(SanitizeShader));
  if (S.quality === 'high') { c.bloom = new UnrealBloomPass(new THREE.Vector2(w, h), 0.75, 0.55, 0.8); c.addPass(c.bloom); }
  c.addPass(new OutputPass());
  c.setSize(w, h);
  return c;
}
function applyQuality() {
  const test = /[?&]test/.test(location.search);
  const pr = test ? (+new URLSearchParams(location.search).get('pr') || 0.35) : null;
  renderer.setPixelRatio(pr ?? (S.quality === 'high' ? Math.min(window.devicePixelRatio || 1, 1.5) : 0.8));
  renderer.setSize(innerWidth, innerHeight);
}
function setupViews() {
  applyQuality();
  for (const p of players) if (p.cam.far !== arena.far) { p.cam.far = arena.far; p.cam.updateProjectionMatrix(); }
  for (const v of views) v.composer.dispose();
  views.length = 0;
  const W = innerWidth, H = innerHeight;
  if (S.phase === 'menu' || S.phase === 'loading') {
    menuCam.aspect = W / H; menuCam.updateProjectionMatrix();
    views.push({ cam: menuCam, x: 0, w: W, h: H, composer: makeComposer(menuCam, W, H), player: null });
  } else if (S.mode === 'pvp') {
    const hw = Math.floor(W / 2);
    players.forEach((p, i) => {
      const vw = i ? W - hw : hw;
      p.cam.aspect = vw / H; p.cam.fov = vw / H < 1 ? 66 : 58; p.cam.updateProjectionMatrix();
      views.push({ cam: p.cam, x: i * hw, w: vw, h: H, composer: makeComposer(p.cam, vw, H), player: p });
    });
  } else {
    const p = players[0];
    p.cam.aspect = W / H; p.cam.fov = W / H < 1 ? 68 : 58; p.cam.updateProjectionMatrix();
    views.push({ cam: p.cam, x: 0, w: W, h: H, composer: makeComposer(p.cam, W, H), player: p });
  }
  buildHud();
}
addEventListener('resize', () => { if (CFG) setupViews(); });

// ================= input =================
const keys = new Set();
const keyEdges = new Set();
const GAME_KEYS = new Set(['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Enter', 'NumpadEnter', 'ShiftLeft', 'ShiftRight']);
const PAD_LABEL = { 0: 'Ⓐ', 1: 'Ⓑ', 2: 'Ⓧ', 3: 'Ⓨ', 4: 'L1', 5: 'R1', 6: 'L2', 7: 'R2' };
function keyLabel(code) {
  if (!code) return '';
  if (code.startsWith('Digit')) return code.slice(5);
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Numpad')) return 'Num' + code.slice(6);
  return ({ ShiftLeft: 'LShift', ShiftRight: 'RShift', ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Space: 'Space', Enter: 'Enter' })[code] || code;
}

addEventListener('keydown', e => {
  if (GAME_KEYS.has(e.code)) e.preventDefault();
  if (e.repeat) return;
  keys.add(e.code); keyEdges.add(e.code);
  sfx.init();
  if (M.hasPad) { M.hasPad = false; if (M.scr === 'pick') renderSides(); syncMenu(); }
  const ev = KEY_EVENTS[e.code];
  if (S.phase === 'menu') {
    if (ev) { e.preventDefault(); menuEvent(ev); }
    return;
  }
  if (S.paused) { if (e.code === 'Escape' || e.code === 'KeyP') togglePause(); else if (ev) { e.preventDefault(); menuEvent(ev); } return; }
  if (e.code === 'Escape' || e.code === 'KeyP') { togglePause(); return; }
  if (S.phase === 'over' && S.phaseT > 1.5) {
    if (e.code === 'KeyR') { startMatch(); return; }
    if (e.code === 'KeyM') { toMenu(); return; }
    if (ev) menuEvent(ev);
  }
});
addEventListener('keyup', e => keys.delete(e.code));
addEventListener('blur', () => keys.clear());
// audio may only start after a user gesture: any click/tap anywhere (menus included) or a gamepad press switches it on
addEventListener('pointerdown', () => sfx.init(), { capture: true });

const padPrev = {};
const padNav = {};
const virtualPads = [];   // test hook: objects shaped like Gamepad
function readPads() {
  const out = [];
  const real = navigator.getGamepads ? Array.from(navigator.getGamepads()).filter(Boolean) : [];
  const list = real.concat(virtualPads);
  const G = CFG.controls.gamepad;
  list.forEach((gp, n) => {
    const key = gp.index ?? ('v' + n);
    const prev = padPrev[key] || [];
    const b = gp.buttons.map(x => x.pressed || x.value > 0.5);
    const edge = i => b[i] && !prev[i];
    let x = gp.axes[0] || 0, y = gp.axes[1] || 0;
    if (Math.hypot(x, y) < 0.2) { x = 0; y = 0; }
    if (b[14]) x = -1; if (b[15]) x = 1; if (b[12]) y = -1; if (b[13]) y = 1;
    const r2 = gp.buttons[G.castHold] && (gp.buttons[G.castHold].pressed || gp.buttons[G.castHold].value > 0.3);
    const slotEdges = G.slots.map(bi => edge(bi));
    const slotHeld = G.slots.map(bi => r2 && b[bi]);
    // menu navigation: stick or d-pad, first step then auto-repeat
    const ax = gp.axes[0] || 0, ay = gp.axes[1] || 0;
    let dir = null;
    if (b[14]) dir = 'left'; else if (b[15]) dir = 'right'; else if (b[12]) dir = 'up'; else if (b[13]) dir = 'down';
    else if (Math.max(Math.abs(ax), Math.abs(ay)) > 0.55) dir = Math.abs(ax) > Math.abs(ay) ? (ax < 0 ? 'left' : 'right') : (ay < 0 ? 'up' : 'down');
    const ns = padNav[key] || (padNav[key] = { dir: null, t: 0 });
    const now = performance.now();
    let nav = null;
    if (dir && dir !== ns.dir) { nav = dir; ns.t = now + 380; } else if (dir && now > ns.t) { nav = dir; ns.t = now + 150; }
    ns.dir = dir;
    const any = b.some(Boolean) || Math.abs(ax) > 0.5 || Math.abs(ay) > 0.5;
    out.push({ x, y, r2, slotEdges, slotHeld, dodge: !r2 && edge(G.dodge), start: edge(G.pause), a: edge(0), b: edge(1), bx: edge(2), l1: edge(4), r1: edge(5), nav, any });
    padPrev[key] = b;
  });
  return out;
}

function kbFor(map) {
  const d = c => map[c].some(k => keys.has(k));
  return {
    x: (d('right') ? 1 : 0) - (d('left') ? 1 : 0), y: (d('down') ? 1 : 0) - (d('up') ? 1 : 0),
    slots: map.slots.map(list => list.some(k => keyEdges.has(k))),
    held: map.slots.map(list => list.some(k => keys.has(k))),
    dodge: map.dodge.some(k => keyEdges.has(k)),
  };
}

function gatherInput() {
  const pads = readPads();
  if (pads.length) updatePadStatus(pads.length);
  const mk = () => ({ x: 0, y: 0, cast: -1, dodge: false, mash: new Set(), held: new Set() });
  const inputs = [mk(), mk()];
  const K = CFG.controls.keyboard;
  const k1 = kbFor(K.p1), k2 = kbFor(K.p2);
  const apply = (inp, k) => {
    inp.x += k.x; inp.y += k.y;
    k.slots.forEach((on, s) => { if (on) { inp.cast = s; inp.mash.add(s); } });
    k.held.forEach((on, s) => { if (on) inp.held.add(s); });
    if (k.dodge) inp.dodge = true;
  };
  if (S.mode === 'pvp') { apply(inputs[0], k1); apply(inputs[1], k2); }
  else { apply(inputs[0], k1); apply(inputs[0], k2); }
  let padFor = S.mode === 'pvp' ? (S.padSwap ? [1, 0] : [0, 1]) : [0, 0];
  pads.forEach((pd, i) => {
    if (S.mode === 'pvp' && i > 1) return;
    const inp = inputs[S.mode === 'ai' ? 0 : padFor[i]];
    inp.x += pd.x; inp.y += pd.y;
    pd.slotEdges.forEach((on, s) => { if (on) { inp.mash.add(s); if (pd.r2) inp.cast = s; } });
    pd.slotHeld.forEach((on, s) => { if (on) inp.held.add(s); });
    if (pd.dodge) inp.dodge = true;
  });
  keyEdges.clear();
  for (const pd of pads) {
    if (pd.any && (!sfx.ctx || sfx.ctx.state !== 'running')) sfx.init();
    if (pd.any && !M.hasPad) { M.hasPad = true; if (M.scr === 'pick') renderSides(); syncMenu(); }
    const inMenu = S.phase === 'menu' || S.paused || S.phase === 'over';
    if (!S.paused && ['play', 'duel', 'countdown'].includes(S.phase)) { if (pd.start) togglePause(); continue; }
    if (S.paused && pd.start) { togglePause(); continue; }
    if (!inMenu) continue;
    if (pd.nav) menuEvent(pd.nav);
    for (const ev of ['a', 'b', 'l1', 'r1', 'start']) if (pd[ev]) menuEvent(ev);
    if (pd.bx) menuEvent('x');
  }
  for (const i of inputs) { const l = Math.hypot(i.x, i.y); if (l > 1) { i.x /= l; i.y /= l; } }
  return inputs;
}

// ================= helpers =================
const tmpV = new THREE.Vector3(), tmpV2 = new THREE.Vector3(), tmpV3 = new THREE.Vector3();
function hasLOS(a, b) { return !arena.segBlocked(a.pos.x, a.pos.z, b.pos.x, b.pos.z, 0.05); }

function updateFacing(k) {
  for (const p of players) {
    const o = players[1 - p.idx];
    tmpV.subVectors(o.pos, p.pos); tmpV.y = 0;
    if (tmpV.lengthSq() > 1e-4) { tmpV.normalize(); p.fwd.lerp(tmpV, k).normalize(); }
    if (!p.dead) p.w.root.rotation.y = Math.atan2(p.fwd.x, p.fwd.z);
  }
}
function burst(pos, color, n, speed, size, life, grav = 0) {
  for (let i = 0; i < n; i++) {
    tmpV2.set(Math.random() - 0.5, Math.random() - 0.3, Math.random() - 0.5).normalize().multiplyScalar(speed * (0.3 + Math.random()));
    particles.emit(pos, tmpV2, color.clone().multiplyScalar(0.6 + Math.random() * 0.8), size * (0.5 + Math.random()), life * (0.5 + Math.random()), 0.2, grav);
  }
}

const projLights = [];
const beams = [makeBeam(0xffffff), makeBeam(0xffffff)];
let clashOrb, clashLight;

// ================= spells =================
function castSlot(p, slot) {
  const id = p.spells[slot]; if (!id) return false;
  const sp = SPELL(id);
  if (p.dead || p.cd[slot] > 0 || p.castLock > 0 || p.rollT > 0 || p.pending || p.disarmT > 0 || p.staggerT > 0) return false;
  p.cd[slot] = sp.cooldown + (p.human ? 0 : AI().extraCooldown * (sp.kind === 'bolt' ? 1 : 0));
  p.castLock = CFG.game.castLock;
  p.castT = 0.4;
  if (sp.kind === 'shield') {
    // held shield: stays up while the button is held, up to maxHold seconds; the cooldown starts on release
    const maxHold = sp.maxHold ?? sp.duration ?? 1;
    p.shieldT = p.human ? maxHold : Math.min(maxHold, rand(0.6, 1.3));
    p.shieldAge = 0; p.shieldSlot = slot; p.cd[slot] = 1e6;
    bank.play(snd(sp, 'cast', 'protectoRaise'), { pos: p.pos, spell: id });
    if (p.shieldLoop) p.shieldLoop.stop();
    p.shieldLoop = bank.loop(snd(sp, 'hold', 'protectoHold'), { pos: p.pos, fadeIn: 0.25 });
    burst(tmpV.copy(p.pos).setY(1), new THREE.Color(sp.color), 30, 4, 0.3, 0.4);
  } else {
    p.pending = { slot, t: 0.13 + (sp.windup || 0) };
  }
  return true;
}

function fire(p, slot) {
  const id = p.spells[slot], sp = SPELL(id);
  const o = players[1 - p.idx];
  const start = p.w.tipWorld(new THREE.Vector3());
  const lead = p.human ? 0.45 : AI().lead;
  const dist = start.distanceTo(o.pos);
  const target = o.pos.clone().addScaledVector(o.vel, lead * dist / sp.speed);
  target.y = 1.25;
  if (!p.human) { const j = AI().jitter; target.x += (Math.random() - 0.5) * j; target.z += (Math.random() - 0.5) * j; }
  const dir = target.sub(start).normalize();
  const mesh = makeBoltMesh(sp);
  mesh.position.copy(start);
  mesh.lookAt(start.clone().add(dir));
  scene.add(mesh);
  projectiles.push({ owner: p, id, sp, slot, color: new THREE.Color(sp.color), core: new THREE.Color(sp.core || '#fff'), pos: start, vel: dir.multiplyScalar(sp.speed), mesh, life: 2.6, uid: Math.random(), born: S.time });
  burst(start, new THREE.Color(sp.color), 18, 3, 0.35, 0.35);
  p.anim.kick = p.fwd.clone().multiplyScalar(-0.6).setY(0.15);
  bank.play(snd(sp, 'cast', 'cast'), { pos: start, spell: id });
}

function removeProjectile(i) { scene.remove(projectiles[i].mesh); projectiles.splice(i, 1); }

function spellImpact(pos, sp, color, big) {
  impact(pos, color, big);
  bank.play(snd(sp, 'impact', ''), { pos });
  if (sp && sp.impact && sp.impact !== 'burst') areaFx.trigger(sp.impact, pos, sp.color);
}
function impact(pos, color, big) {
  burst(pos, color, big ? 90 : 45, big ? 9 : 6, big ? 0.6 : 0.4, 0.7, -3);
  burst(pos, new THREE.Color(1, 1, 1), big ? 25 : 10, 3, 0.8, 0.25);
}

function endShield(p) {
  if (p.shieldSlot == null) { p.shieldT = 0; return; }
  const sp = SPELL(p.spells[p.shieldSlot]);
  p.shieldT = 0; p.cd[p.shieldSlot] = sp ? sp.cooldown : 3; p.shieldSlot = null;
  if (p.shieldLoop) { p.shieldLoop.stop(0.12); p.shieldLoop = null; }
  bank.play(snd(sp, 'release', 'protectoRelease'), { pos: p.pos });
}
function damage(p, amount, fromDir, big, kill = false, killName = '', chip = false) {
  if (p.dead) return;
  p.hp = kill ? 0 : Math.max(0, p.hp - amount);
  p.hitT = chip ? 0.35 : 1; p.shake = big || kill ? 1 : chip ? 0.2 : 0.55;
  p.kb.addScaledVector(fromDir, kill ? 12 : big ? 9 : chip ? 1.5 : 5);
  p.anim.kick = fromDir.clone().multiplyScalar(big || kill ? 1.2 : 0.7).setY(0.2);
  if (kill) bank.play('kill', { pos: p.pos }); else if (!chip) bank.play('hit', { pos: p.pos, big });
  flashHud(p);
  if (p.hp <= 0) {
    p.dead = true; p.deathT = 0; p.burn = null;
    S.winner = players[1 - p.idx];
    if (S.duel) endDuelVisuals();
    setPhase('over');
    S.slow = 0.25;
    if (kill) showBanner(`${killName || 'Finis'}!`, 1.6, Object.values(CFG.spells).find(s => s.kill)?.color);
  }
}

function applySpellHit(target, sp, dir, big, minDamage = 0) {
  if (sp.kill) { damage(target, target.hp, dir, true, true, sp.name); return; }
  damage(target, Math.max(sp.damage || 0, minDamage), dir, big);
  if (sp.hitMark === 'blood' && areaFx) areaFx.blood(target.pos);   // only when it actually hits a wizard
  const e = sp.effect;
  if (!e || target.dead) return;
  if (e.type === 'slow') { target.slowT = e.duration; target.slowAmt = e.amount; }
  if (e.type === 'disarm') { target.disarmT = Math.max(target.disarmT, e.duration); target.pending = null; if (target.shieldT > 0) endShield(target); }
  if (e.type === 'freeze') { target.staggerT = Math.max(target.staggerT, e.duration || 1.5); target.frozenT = Math.max(target.frozenT || 0, e.duration || 1.5); target.pending = null; target.rollT = 0; target.inv = false; target.vel.set(0, 0, 0); if (target.shieldT > 0) endShield(target); }
  if (e.type === 'knockback') { if (e.freeze) { target.frozenT = Math.max(target.frozenT || 0, e.stagger || 0.5); if (target.shieldT > 0) endShield(target); } target.kb.addScaledVector(dir, e.force || 14); target.staggerT = Math.max(target.staggerT, e.stagger || 0.5); target.pending = null; target.rollT = 0; target.inv = false; }
  if (e.type === 'burn') target.burn = { left: e.ticks, timer: e.interval, interval: e.interval, dmg: e.damagePerTick };
}

function startRoll(p) {
  const D = CFG.dodge;
  if (p.dead || p.pending || p.staggerT > 0) return false;
  if (p.rollT > 0) { p.rollQueued = true; return false; }   // pressed during a roll: chain another as soon as this one ends
  if (p.rollCd > 0) return false;
  let dir = p.move.clone().setY(0);
  if (dir.lengthSq() < 0.04) {
    if (p.rollChain) dir.copy(p.rollDir);
    else dir.set(-p.fwd.z, 0, p.fwd.x).multiplyScalar(Math.random() < 0.5 ? 1 : -1);
  }
  dir.normalize();
  p.rollDir.copy(dir);
  p.rollT = D.duration; p.rollCd = D.cooldown + D.duration;
  // roll axis in the model's local frame
  const world = new THREE.Vector3(0, 1, 0).cross(dir);
  const yaw = Math.atan2(p.fwd.x, p.fwd.z);
  p.rollAxis.copy(world).applyAxisAngle(new THREE.Vector3(0, 1, 0), -yaw);
  bank.play('roll', { pos: p.pos });
  return true;
}

function updateStatus(p, dt) {
  const D = CFG.dodge;
  if (p.rollT > 0) {
    p.rollT -= dt;
    const el = D.duration - p.rollT;
    p.inv = el >= D.invulnerableFrom && el <= D.invulnerableTo;
    if (p.rollT <= 0) {
      p.rollT = 0; p.inv = false; p.rollCd = 0;
      if (p.rollQueued && !p.dead) { p.rollQueued = false; p.rollChain = true; startRoll(p); p.rollChain = false; }
    }
  }
  p.rollCd = Math.max(0, p.rollCd - dt);
  p.disarmT = Math.max(0, p.disarmT - dt); p.staggerT = Math.max(0, p.staggerT - dt); p.frozenT = Math.max(0, (p.frozenT || 0) - dt);
  if (p.w.grey) p.w.grey.value += ((p.frozenT > 0 ? 1 : 0) - p.w.grey.value) * Math.min(1, dt * 12);   // frozen: the body turns grey
  if (p.disarmT > 0 && Math.random() < 0.4) particles.emit(tmpV.copy(p.w.tipWorld()), tmpV2.set(rand(-0.3, 0.3), -0.4, rand(-0.3, 0.3)), new THREE.Color(0.9, 0.2, 0.25), 0.12, 0.5, 1, -2);
  if (p.staggerT > 0) for (let k = 0; k < 2; k++) { const a = S.time * 8 + k * 3.14; particles.emit(tmpV.set(p.pos.x + Math.cos(a) * 0.35, 2.05, p.pos.z + Math.sin(a) * 0.35), tmpV2.set(0, 0, 0), new THREE.Color(0.6, 0.8, 1), 0.12, 0.25, 1, 0); }
  p.slowT = Math.max(0, p.slowT - dt);
  if (p.slowT > 0 && Math.random() < 0.5) {
    particles.emit(tmpV.copy(p.pos).add(tmpV3.set(rand(-0.4, 0.4), rand(0.1, 1.8), rand(-0.4, 0.4))), tmpV2.set(0, -0.3, 0), new THREE.Color(0.6, 0.9, 1), 0.12, 0.8, 1, 0);
  }
  if (p.burn && !p.dead) {
    p.burn.timer -= dt;
    for (let k = 0; k < 2; k++) particles.emit(tmpV.copy(p.pos).add(tmpV3.set(rand(-0.3, 0.3), rand(0.2, 1.6), rand(-0.3, 0.3))), tmpV2.set(0, 1.5, 0), new THREE.Color(1, 0.4, 0.08), 0.35, 0.5, 0.6, 1);
    if (p.burn.timer <= 0) {
      p.burn.timer += p.burn.interval; p.burn.left--;
      p.hp = Math.max(0, p.hp - p.burn.dmg); p.hitT = Math.max(p.hitT, 0.4);
      if (p.hp <= 0) { const b = p.burn; p.burn = null; p.hp = 1; damage(p, 1, tmpV.set(0, 0, 0), false); }
      if (p.burn && p.burn.left <= 0) p.burn = null;
    }
  }
  if (p.shieldT > 0) { p.shieldT -= dt; p.shieldAge = (p.shieldAge || 0) + dt; if (p.shieldT <= 0) endShield(p); }
  const want = p.shieldT > 0 ? 1 : 0;
  p.shieldA += (want - p.shieldA) * Math.min(1, dt * (want ? 18 : 8));
  const sp = SHIELD();
  p.shield.visible = p.shieldA > 0.02;
  if (p.shield.visible) {
    const r = (sp?.radius || 1.35) * (0.85 + 0.15 * p.shieldA);
    p.shield.position.set(p.pos.x, 1.0, p.pos.z);
    p.shield.scale.set(r, r * 1.05, r);
    p.shield.material.uniforms.uAlpha.value = p.shieldA * (p.shieldT > 0 && p.shieldT < 0.6 ? 0.55 + 0.45 * Math.abs(Math.sin(S.time * 22)) : 1);
    if (p.shieldLoop && p.shieldT > 0 && p.shieldT < 0.6) p.shieldLoop.setGain(0.45 + 0.55 * Math.abs(Math.sin(S.time * 22)));
    p.shield.material.uniforms.uTime.value = S.time;
  }
}

// Fast beams move in small sub-steps (at most 0.3 m each) so hits, shields, trees and mid-air clashes are never skipped.
function updateProjectiles(dt) {
  let vmax = 0;
  for (const pr of projectiles) vmax = Math.max(vmax, pr.vel.length());
  const n = Math.max(1, Math.min(12, Math.ceil(vmax * dt / 0.3)));
  for (let k = 0; k < n; k++) { stepProjectiles(dt / n, k === n - 1 ? dt : 0); if (S.phase !== 'play' && S.phase !== 'over') break; }
}
function stepProjectiles(dt, trailDt) {
  for (let i = projectiles.length - 1; i >= 0; i--) {
    const pr = projectiles[i];
    pr.pos.addScaledVector(pr.vel, dt);
    pr.life -= dt;
    pr.mesh.position.copy(pr.pos);
    if (trailDt) animateBolt(pr.mesh, S.time, pr.id);
    if (trailDt) for (let k = 0; k < 3; k++) {
      const tr = pr.sp.trail || 'spark';
      tmpV2.set((Math.random() - 0.5) * (tr === 'electric' ? 3 : 0.5), (Math.random() - 0.5) * (tr === 'electric' ? 3 : 0.5) + (tr === 'fire' ? 0.8 : tr === 'dust' ? -0.6 : 0), (Math.random() - 0.5) * (tr === 'electric' ? 3 : 0.5));
      tmpV3.copy(pr.pos).addScaledVector(pr.vel, -trailDt * Math.random() * 2);
      particles.emit(tmpV3, tmpV2, pr.color.clone().multiplyScalar(0.7 + Math.random() * 0.6), tr === 'fire' ? 0.5 : tr === 'dust' ? 0.42 : tr === 'electric' ? 0.18 : 0.28, tr === 'electric' ? 0.18 : 0.4, 0.3, tr === 'fire' ? 1.2 : tr === 'dust' ? -1.5 : -0.6);
    }
    let dead = pr.life <= 0;
    if (!dead && arena.spellHit(pr.pos)) { spellImpact(pr.pos, pr.sp, pr.color, false); bank.play('thud', { pos: pr.pos }); dead = true; }
    if (!dead) {
      const o = players[1 - pr.owner.idx];
      // Protego bubble
      if (o.shieldT > 0 && pr.sp.blockable !== false) {
        const r = SHIELD().radius || 1.35;
        if (tmpV.set(o.pos.x, 1.0, o.pos.z).distanceToSquared(pr.pos) < r * r) {
          burst(pr.pos, new THREE.Color(SHIELD().color), 50, 6, 0.35, 0.5);
          burst(pr.pos, pr.color, 20, 4, 0.3, 0.4);
          bank.play(snd(SHIELD(), 'block', 'protectoBlock'), { pos: o.pos }); dead = true;
          const chipDmg = SHIELD().chipDamage ?? 0;
          if (chipDmg > 0) damage(o, chipDmg, tmpV2.copy(pr.vel).setY(0).normalize(), false, false, '', true);
        }
      }
      const dx = pr.pos.x - o.pos.x, dz = pr.pos.z - o.pos.z;
      if (!dead && !o.dead && !o.inv && dx * dx + dz * dz < 0.62 ** 2 && pr.pos.y < 2.1) {
        spellImpact(pr.pos, pr.sp, pr.color, pr.sp.kill);
        applySpellHit(o, pr.sp, tmpV.copy(pr.vel).setY(0).normalize(), false);
        dead = true;
      }
    }
    if (dead) removeProjectile(i);
  }
  if (S.phase === 'play' && S.duelCooldown <= 0) {
    const cd2 = CFG.struggle.clashDistance ** 2;
    for (let i = 0; i < projectiles.length; i++) for (let j = i + 1; j < projectiles.length; j++) {
      const a = projectiles[i], b = projectiles[j];
      if (a.owner === b.owner) continue;
      if (a.pos.distanceToSquared(b.pos) < cd2) { startDuel(a, b); return; }
    }
  }
  projLights.forEach((L, k) => {
    const pr = projectiles[projectiles.length - 1 - k];
    if (pr) { L.position.copy(pr.pos); L.color.copy(pr.color); L.intensity = 14; } else L.intensity = 0;
  });
}

// ================= beam struggle =================
// Priorem Incantato sound: both beams looping, beating against each other in a wave that speeds up and
// swells with the tension; the side that is pushing gets louder; a low growl sits where the beams meet.
let duelAudio = null;
function duelAudioStart() {
  bank.play('struggleStart');
  const a = bank.loop('struggleBeamA', { pan: -0.6, fadeIn: 0.3 }), b = bank.loop('struggleBeamB', { pan: 0.6, fadeIn: 0.3 });
  if (!a || !b) { a && a.stop(); b && b.stop(); sfx.beamStart(); duelAudio = { old: true }; return; }
  duelAudio = { a, b, growl: bank.growl(), ph: 0 };
}
function duelAudioUpdate(d, dt) {
  if (!duelAudio) return;
  const pos = Math.max(-1, Math.min(1, (d.t - 0.5) * 2)), ten = Math.abs(pos);    // pos > 0: player 1 (left) is winning
  if (duelAudio.old) { sfx.beamSet(ten); return; }
  duelAudio.ph += dt * 2 * Math.PI * (2 + 9 * ten);
  const wave = 0.55 + 0.45 * Math.sin(duelAudio.ph);
  duelAudio.a.setGain((0.6 + 0.4 * (pos > 0 ? ten : 0)) * wave);
  duelAudio.b.setGain((0.6 + 0.4 * (pos < 0 ? ten : 0)) * (1 - 0.6 * wave));
  if (duelAudio.growl) duelAudio.growl.set(62 + 70 * ten, (0.1 + 0.3 * ten) * wave * 0.5, pos * 0.6);
}
function duelAudioStop() {
  if (!duelAudio) return;
  if (duelAudio.old) sfx.beamStop();
  else { duelAudio.a.stop(0.3); duelAudio.b.stop(0.3); duelAudio.growl && duelAudio.growl.stop(); }
  duelAudio = null;
}
function startDuel(a, b) {
  const C = CFG.struggle;
  const pa = a.owner.idx === 0 ? a : b, pb = pa === a ? b : a;    // pa from player 0
  let t0 = 0.5;
  if (pa.born < pb.born) t0 += C.firstCastAdvantage;            // player 0 launched first: point starts nearer player 1
  else if (pb.born < pa.born) t0 -= C.firstCastAdvantage;
  const point = a.pos.clone().lerp(b.pos, 0.5);
  for (let i = projectiles.length - 1; i >= 0; i--) removeProjectile(i);
  setPhase('duel');
  S.duel = {
    t: t0, t0, timer: 0, flash: 1, acc: [0, 0], presses: [0, 0],
    slot: [pa.slot, pb.slot], spell: [pa.sp, pb.sp], color: [pa.color.clone(), pb.color.clone()],
    first: pa.born < pb.born ? 0 : pb.born < pa.born ? 1 : -1,
  };
  players.forEach(p => { p.vel.set(0, 0, 0); p.castT = 0; p.pending = null; p.rollT = 0; p.inv = false; if (p.shieldT > 0) endShield(p); });
  impact(point, pa.color, true); impact(point, pb.color, true);
  duelAudioStart();
  beams[0].userData.mat.uniforms.uColor.value.copy(pa.color);
  beams[1].userData.mat.uniforms.uColor.value.copy(pb.color);
  beams.forEach(bm => bm.visible = true);
  clashOrb.visible = true;
  buildDuelPrompts();
}

function updateDuel(dt, inputs) {
  const C = CFG.struggle, d = S.duel;
  d.timer += dt;
  d.flash = Math.max(0, d.flash - dt * 2);
  const ready = d.timer > C.graceTime;
  const esc = 1 + Math.max(0, d.timer - C.escalateAfter) * C.escalatePerSecond;
  let pushed = false;
  for (let i = 0; i < 2; i++) {
    const p = players[i];
    let press = 0;
    if (p.human) press = inputs[i].mash.has(d.slot[i]) ? 1 : 0;
    else {
      d.acc[i] += dt * AI().mash * rand(0.75, 1.25);
      while (d.acc[i] >= 1) { d.acc[i] -= 1; press++; }
    }
    if (ready && press) {
      for (let n = 0; n < press; n++) d.t += (i === 0 ? 1 : -1) * C.basePush * rand(C.pushRandomMin, C.pushRandomMax) * esc;
      d.presses[i] += press;
      bank.play('strugglePress', { p: i === 0 ? d.t : 1 - d.t });
      pushed = true;
    }
  }
  const a = players[0].w.tipWorld(new THREE.Vector3()), b = players[1].w.tipWorld(new THREE.Vector3());
  const pt = a.clone().lerp(b, d.t);
  pt.y += Math.sin(S.time * 9) * 0.05;
  placeBeam(beams[0], a, pt, 0.11, S.time);
  placeBeam(beams[1], b, pt, 0.11, S.time);
  clashOrb.position.copy(pt);
  if (pushed) d.flash = Math.min(1, d.flash + 0.35);
  clashOrb.scale.setScalar(2.4 + Math.sin(S.time * 37) * 0.4 + d.flash * 2.5);
  const mix = d.color[0].clone().lerp(d.color[1], 1 - d.t);
  clashOrb.material.color.copy(mix).multiplyScalar(1.5);
  clashLight.position.copy(pt); clashLight.color.copy(mix); clashLight.intensity = 40 + Math.random() * 15;
  for (let k = 0; k < (pushed ? 14 : 4); k++) {
    tmpV2.set(Math.random() - 0.5, Math.random() * 0.8, Math.random() - 0.5).normalize().multiplyScalar(4 + Math.random() * 4);
    particles.emit(pt, tmpV2, d.color[Math.random() < 0.5 ? 0 : 1].clone().multiplyScalar(1.3), 0.25, 0.5, 0.3, -6);
  }
  duelAudioUpdate(d, dt);
  players.forEach(p => p.shake = Math.max(p.shake, 0.12));
  if (d.t >= C.winAt) endDuel(players[1], pt);
  else if (d.t <= 1 - C.winAt) endDuel(players[0], pt);
}

function endDuelVisuals() {
  beams.forEach(b => b.visible = false);
  clashOrb.visible = false; clashLight.intensity = 0;
  duelAudioStop();
  S.duel = null;
}
function endDuel(loser, pt) {
  const d = S.duel;
  const winner = players[1 - loser.idx];
  const sp = d.spell[winner.idx], col = d.color[winner.idx];
  S.lastDuel = { winner: winner.idx, seconds: +d.timer.toFixed(2), start: d.t0, presses: d.presses.slice() };
  endDuelVisuals();
  bank.play('struggleEnd', { pos: pt });
  spellImpact(loser.pos.clone().setY(1.2), sp, col, true);
  impact(pt, col, true);
  S.duelCooldown = 1.6;
  players.forEach(p => { p.castLock = 0.6; });
  setPhase('play');
  showBanner(`${winner.wcfg.name.split(' ')[0]} wins the struggle`, 1.4, sp.color);
  applySpellHit(loser, sp, tmpV.subVectors(loser.pos, winner.pos).setY(0).normalize(), true, CFG.struggle.winDamage);
}

// ================= AI =================
function updateAI(p, dt) {
  const D = AI();
  const o = players[1 - p.idx];
  const ai = p.ai;
  ai.stateT -= dt; ai.flipT -= dt;
  const toO = tmpV.subVectors(o.pos, p.pos).setY(0);
  const dist = toO.length(); toO.normalize();
  const right = tmpV2.set(-toO.z, 0, toO.x);
  const move = p.move.set(0, 0, 0);
  const los = hasLOS(p, o);
  if (ai.flipT <= 0) { ai.strafe *= -1; ai.flipT = 0.8 + Math.random() * 1.8; }

  if (ai.state === 'fight') {
    move.addScaledVector(right, ai.strafe * 0.85);
    move.addScaledVector(toO, THREE.MathUtils.clamp((dist - 11) / 5, -1, 1));
    if (!los) move.addScaledVector(right, ai.strafe * 0.6);
    if (ai.stateT <= 0 && (Math.random() < D.cover * dt * 2 || (p.hp < o.hp - 10 && Math.random() < dt))) {
      let best = null, bd = 1e9;
      for (const t of arena.cover) { const dd = Math.hypot(t.x - p.pos.x, t.z - p.pos.z); if (dd < bd && dd < 12) { bd = dd; best = t; } }
      if (best) { ai.state = 'cover'; ai.cover = best; ai.stateT = 1.4 + Math.random() * 1.8; }
    }
  } else {
    const t = ai.cover;
    const away = tmpV3.set(t.x - o.pos.x, 0, t.z - o.pos.z).normalize();
    const target = new THREE.Vector3(t.x + away.x * (t.r + 0.9), 0, t.z + away.z * (t.r + 0.9));
    const to = target.sub(p.pos).setY(0);
    if (to.length() > 0.3) move.add(to.normalize());
    if (ai.stateT <= 0) { ai.state = 'fight'; ai.stateT = 2 + Math.random() * 2; }
  }

  // threats: decide once per incoming spell between Protego, roll, or a sidestep
  const shieldSlot = p.spells.findIndex(id => SPELL(id).kind === 'shield');
  for (const pr of projectiles) {
    if (pr.owner === p) continue;
    const rel = tmpV3.subVectors(p.pos, pr.pos).setY(0);
    const vdir = pr.vel.clone().setY(0).normalize();
    const along = rel.dot(vdir);
    const look = Math.max(11, pr.sp.speed * 0.46);   // ~0.46 s of warning, as at the original speed
    if (along < 0 || along > look) continue;
    const perp = rel.x * vdir.z - rel.z * vdir.x;
    if (Math.abs(perp) > 1.3) continue;
    const eta = along / pr.sp.speed;
    if (!ai.seen.has(pr.uid)) {
      let plan = 'none';
      const canShield = shieldSlot >= 0 && pr.sp.blockable !== false && p.cd[shieldSlot] <= 0;
      if (canShield && Math.random() < D.shield) plan = 'shield';
      else if (p.rollCd <= 0 && Math.random() < D.roll + (pr.sp.kill ? 0.25 : 0)) plan = 'roll';
      else if (Math.random() < D.dodge + (pr.sp.kill ? 0.15 : 0)) plan = 'step';
      ai.seen.set(pr.uid, { plan, at: D.react * rand(0.6, 1.1) });
    }
    const pl = ai.seen.get(pr.uid);
    const reactNow = eta < 0.5 || (look - along) / pr.sp.speed > pl.at;
    if (!reactNow) continue;
    if (pl.plan === 'shield' && eta < 0.45) { if (castSlot(p, shieldSlot)) pl.plan = 'done'; }
    else if (pl.plan === 'roll' && eta < 0.35) {
      move.set(vdir.z, 0, -vdir.x).multiplyScalar(perp >= 0 ? 1 : -1);
      if (startRoll(p)) pl.plan = 'done';
    } else if (pl.plan === 'step') {
      const side = new THREE.Vector3(vdir.z, 0, -vdir.x).multiplyScalar(perp >= 0 ? 1 : -1);
      move.multiplyScalar(0.2).addScaledVector(side, 1.4);
    }
  }
  if (ai.seen.size > 60) ai.seen.clear();

  move.add(arena.aiInward(p.pos, tmpV3));
  if (move.lengthSq() > 1) move.normalize();

  // attacking
  if (los && !o.dead) ai.losT += dt; else ai.losT = 0;
  ai.next -= dt;
  if (ai.losT > D.react && ai.state === 'fight' && ai.next <= 0) {
    const attacks = p.spells.map((id, s) => ({ id, s })).filter(x => SPELL(x.id).kind === 'bolt' && p.cd[x.s] <= 0);
    if (attacks.length) {
      const kill = attacks.find(x => SPELL(x.id).kill);
      let pick = kill && Math.random() < (D.killSpell ?? D.deadus ?? 0.3) ? kill : null;
      if (!pick) { const normal = attacks.filter(x => !SPELL(x.id).kill); pick = normal[Math.floor(Math.random() * normal.length)] || null; }
      if (pick && castSlot(p, pick.s)) ai.next = D.castDelay ?? 0.6;   // pause between AI casts, per level (config ai[].castDelay)
    }
  }
}

// ================= movement =================
function applyHumanInput(p, inp) {
  if (p.shieldT > 0 && p.shieldSlot != null && !(inp.held && inp.held.has(p.shieldSlot)) && (p.shieldAge || 0) > 0.25) endShield(p);
  if (p.staggerT > 0) { p.move.set(0, 0, 0); return; }
  const right = tmpV2.set(-p.fwd.z, 0, p.fwd.x);
  p.move.set(0, 0, 0).addScaledVector(p.fwd, -inp.y).addScaledVector(right, inp.x);
  if (inp.dodge) startRoll(p);
  if (inp.cast >= 0) castSlot(p, inp.cast);
}
function integrate(p, dt) {
  if (p.staggerT > 0) p.move.set(0, 0, 0);
  if (p.rollT > 0) {
    p.vel.copy(p.rollDir).multiplyScalar(CFG.dodge.distance / CFG.dodge.duration);
  } else {
    const spd = CFG.game.moveSpeed * (p.slowT > 0 ? 1 - p.slowAmt : 1);
    const target = tmpV.copy(p.move).multiplyScalar(p.dead ? 0 : spd);
    p.vel.lerp(target, 1 - Math.exp(-dt * 10));
  }
  p.pos.addScaledVector(p.vel, dt).addScaledVector(p.kb, dt);
  p.kb.multiplyScalar(Math.exp(-dt * 6));
  arena.collideMove(p.pos, 0.42);
}
function separate() {
  const a = players[0], b = players[1];
  const dx = b.pos.x - a.pos.x, dz = b.pos.z - a.pos.z; const d = Math.hypot(dx, dz);
  if (d < 1.1 && d > 1e-4) {
    const push = (1.1 - d) / 2;
    a.pos.x -= dx / d * push; a.pos.z -= dz / d * push; b.pos.x += dx / d * push; b.pos.z += dz / d * push;
  }
}

// ================= camera =================
function cameraTarget(p, outPos, outLook) {
  const right = tmpV2.set(-p.fwd.z, 0, p.fwd.x);
  outPos.copy(p.pos).addScaledVector(p.fwd, -5.4).addScaledVector(right, 1.1).add(tmpV3.set(0, 2.9, 0));
  for (const t of arena.camBlockers) {
    const dx = outPos.x - t.x, dz = outPos.z - t.z; const d = Math.hypot(dx, dz); const m = t.r + 0.6;
    if (d < m) { outPos.x = t.x + dx / d * m; outPos.z = t.z + dz / d * m; }
  }
  // pull the camera in front of any trunk that would hide the wizard
  {
    const ax = p.pos.x, az = p.pos.z, dx = outPos.x - ax, dz = outPos.z - az; const L2 = dx * dx + dz * dz || 1;
    let best = 1;
    for (const t of arena.camBlockers) {
      const fx = ax - t.x, fz = az - t.z, R = t.r + 0.35;
      const B = fx * dx + fz * dz, Cc = fx * fx + fz * fz - R * R, disc = B * B - L2 * Cc;
      if (disc < 0 || Cc < 0) continue;
      const u = (-B - Math.sqrt(disc)) / L2;
      if (u > 0 && u < best) best = u;
    }
    if (best < 1) { const k = Math.max(0.3, best - 0.04); outPos.x = ax + dx * k; outPos.z = az + dz * k; outPos.y = 1.6 + (outPos.y - 1.6) * (0.6 + 0.4 * k); }
  }
  { // walls a camera must not go behind (e.g. the Courtyard arcades): pull it in front, on the wizard's side
    const t = arena.camWallT(p.pos.x, p.pos.z, outPos.x, outPos.z);
    if (t < 1) { const k = Math.max(0.25, t - 0.02); outPos.x = p.pos.x + (outPos.x - p.pos.x) * k; outPos.z = p.pos.z + (outPos.z - p.pos.z) * k; outPos.y = 1.6 + (outPos.y - 1.6) * (0.6 + 0.4 * k); }
  }
  arena.clampCamera(outPos);
  outPos.y += arena.groundY(p.pos.x, p.pos.z);
  outLook.copy(p.pos).addScaledVector(p.fwd, 8).addScaledVector(right, 0.4).setY(1.0);
}
function snapCamera(p) { cameraTarget(p, p.camPos, p.camLook); p.cam.position.copy(p.camPos); p.cam.lookAt(p.camLook); }
function updateCamera(p, dt) {
  const tp = new THREE.Vector3(), tl = new THREE.Vector3();
  cameraTarget(p, tp, tl);
  if (S.phase === 'over' && S.winner) {
    const a = S.phaseT * 0.35 + p.idx * Math.PI;
    tp.set(S.winner.pos.x + Math.sin(a) * 5, 2.4, S.winner.pos.z + Math.cos(a) * 5);
    tl.copy(S.winner.pos).setY(1.4);
  }
  const k = 1 - Math.exp(-dt * 6);
  p.camPos.lerp(tp, k); p.camLook.lerp(tl, k);
  p.cam.position.copy(p.camPos);
  p.shake = Math.max(0, p.shake - dt * 2.2);
  if (p.shake > 0) { const s = p.shake * p.shake * 0.25; p.cam.position.add(tmpV.set((Math.random() - 0.5) * s, (Math.random() - 0.5) * s, (Math.random() - 0.5) * s)); }
  p.cam.lookAt(p.camLook);
}

// ================= HUD =================
const EMBLEMS = {
  flame: '<path d="M20 4c3 7 10 10 10 19a10 10 0 0 1-20 0c0-5 3-7 4-11 2 3 3 4 5 4-1-5 0-8 1-12z" fill="currentColor"/>',
  monocle: '<circle cx="17" cy="16" r="9" stroke="currentColor" stroke-width="3" fill="none"/><path d="M17 25c0 6 4 8 10 12" stroke="currentColor" stroke-width="2" fill="none" stroke-dasharray="2 2"/>',
  helm: '<path d="M10 36V20c0-7 4-12 10-12s10 5 10 12v16l-10 3z" fill="currentColor"/><path d="M13 21h14" stroke="#000" stroke-width="2.5"/><path d="M12 10l-3-7 6 5M20 7V1M28 10l3-7-6 5" stroke="currentColor" stroke-width="2" fill="none"/>',
  scarf: '<path d="M8 10c8 6 16 6 24 0l2 6c-3 3-6 4-9 5l3 15h-6l-2-14-2 14H12l3-15c-3-1-6-2-9-5z" fill="currentColor"/>',
  quill: '<path d="M33 4C20 8 12 18 9 31l3 1c2-4 5-8 9-11-2 0-4 0-6 1 4-3 9-6 12-11-2 0-4 1-6 1 5-3 9-5 12-8z" fill="currentColor"/><path d="M9 31l-3 6" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>',
  pendant: '<path d="M6 6c3 12 9 17 14 17s11-5 14-17" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/><path d="M20 22l5 7-5 8-5-8z" fill="currentColor"/>',
  crystal: '<circle cx="20" cy="13" r="8" fill="currentColor"/><path d="M12 10c0 9 4 12 8 13 4-1 8-4 8-13M20 23v14" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>',
  witchhat: '<path d="M21 4c-2 8-6 16-8 23h14c-1-6-2-12-1-17 1-3 3-4 5-4-3-2-7-3-10-2z" fill="currentColor"/><path d="M4 29c5-3 27-3 32 0-5 3-27 3-32 0z" fill="currentColor"/>',
  snowflake: '<path d="M20 3v34M5 11.5l30 17M5 28.5l30-17M20 3l-4 4M20 3l4 4M20 37l-4-4M20 37l4-4" stroke="currentColor" stroke-width="3" fill="none" stroke-linecap="round"/>',
};
function emblem(w) {
  const e = EMBLEMS[w.emblem];
  return `<svg viewBox="0 0 40 40" aria-hidden="true">${e || `<text x="20" y="27" text-anchor="middle" font-size="20" fill="currentColor" font-family="Cinzel,serif">${esc((w.name || '?')[0])}</text>`}</svg>`;
}
// Spell icons: simple white glyphs drawn for this game (config 'icon' can pick one by name)
const ICONS = {
  fire: '<path d="M32 8c4 9 14 13 14 26a14 14 0 0 1-28 0c0-7 4-10 6-15 2 4 4 6 7 6-2-7 0-12 1-17z" fill="#fff"/><path d="M32 30c2 5 7 7 7 13a7 7 0 0 1-14 0c0-4 3-6 4-9 1 2 2 3 3 3z" fill="var(--sc)" opacity=".8"/>',
  disarm: '<path d="M14 50 L40 24" stroke="#fff" stroke-width="5" stroke-linecap="round"/><path d="M44 20l6-6" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-dasharray="3 4"/><path d="M38 40l12 12M50 40L38 52" stroke="#fff" stroke-width="4" stroke-linecap="round"/><circle cx="47" cy="17" r="3" fill="#fff"/>',
  push: '<path d="M20 22c0-3 4-3 4 0v12M24 20c0-3 4-3 4 0v14M28 21c0-3 4-3 4 0v13M32 24c0-3 4-3 4 0v14c0 8-4 12-10 12s-10-4-11-10l-3-8c-1-3 3-4 4-2l3 5V26" fill="none" stroke="#fff" stroke-width="3" stroke-linejoin="round"/><path d="M42 26h12M44 33h14M42 40h12" stroke="#fff" stroke-width="3" stroke-linecap="round"/><path d="M50 22l5 4-5 4M52 29l6 4-6 4" fill="none" stroke="#fff" stroke-width="2.5"/>',
  star: '<path d="M32 8l5 17 17 7-17 7-5 17-5-17-17-7 17-7z" fill="#fff"/><circle cx="49" cy="15" r="3" fill="#fff"/><circle cx="15" cy="49" r="2" fill="#fff"/>',
  quake: '<path d="M8 40h48" stroke="#fff" stroke-width="3"/><path d="M14 40l6-14 6 8 6-16 8 14 4-6 6 14" fill="#fff" opacity=".9"/><path d="M30 40l-3 7 5 3-3 8M40 40l3 6-4 4" stroke="#fff" stroke-width="2.5" fill="none" stroke-linejoin="round"/>',
  bolt: '<path d="M36 6L18 36h12l-6 22 22-32H34l8-20z" fill="#fff"/>',
  skull: '<path d="M32 10c-11 0-18 8-18 18 0 6 3 10 7 12v7h22v-7c4-2 7-6 7-12 0-10-7-18-18-18z" fill="#fff"/><circle cx="25" cy="29" r="5" fill="var(--sc)"/><circle cx="39" cy="29" r="5" fill="var(--sc)"/><path d="M27 47v6M32 47v6M37 47v6" stroke="#fff" stroke-width="3"/>',
  shield: '<path d="M32 8l20 7v14c0 13-9 22-20 27-11-5-20-14-20-27V15z" fill="none" stroke="#fff" stroke-width="4" stroke-linejoin="round"/><path d="M32 18v30M20 29c4 3 20 3 24 0" stroke="#fff" stroke-width="2.5" fill="none" opacity=".7"/>',
  roll: '<path d="M44 20a16 16 0 1 0 4 16" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round"/><path d="M40 12l8 8-10 4z" fill="#fff"/>',
  slash: '<path d="M14 50L50 14" stroke="#fff" stroke-width="6" stroke-linecap="round"/><path d="M22 54L54 22" stroke="#fff" stroke-width="3" stroke-linecap="round" opacity=".7"/><path d="M18 22c0 4-3 6-3 9a3 3 0 0 0 6 0c0-3-3-5-3-9z" fill="var(--sc)" stroke="#fff" stroke-width="1.5"/>',
  chain: '<g fill="none" stroke="#fff" stroke-width="5"><rect x="8" y="22" width="26" height="16" rx="8" transform="rotate(-30 21 30)"/><rect x="30" y="26" width="26" height="16" rx="8" transform="rotate(-30 43 34)"/></g>',
  blast: '<path d="M32 6l5 15 13-8-6 14 15 3-14 6 9 12-14-4-2 15-6-13-9 11 1-15-14 2 10-11-12-9 15 0z" fill="#fff"/><circle cx="32" cy="32" r="7" fill="var(--sc)"/>',
  stun: '<path d="M32 32m0-4a4 4 0 1 1-4 4 8 8 0 0 1 8-8 12 12 0 0 1 12 12 16 16 0 0 1-16 16 20 20 0 0 1-20-20" fill="none" stroke="#fff" stroke-width="4.5" stroke-linecap="round"/><path d="M50 10l2 5 5 1-4 3 1 5-4-3-5 2 2-5-3-4 5 0z" fill="#fff"/>',
  spark: '<circle cx="32" cy="32" r="8" fill="#fff"/><path d="M32 10v10M32 44v10M10 32h10M44 32h10" stroke="#fff" stroke-width="3" stroke-linecap="round"/>',
};
const SPELL_ICON = { sanguisecta: 'slash', ferrocorpus: 'chain', fragoro: 'blast', stultifico: 'stun', infernotus: 'fire', exarmare: 'disarm', lanthir: 'star', impellere: 'push', bregodru: 'quake', caladgur: 'bolt', finisanima: 'skull', protecto: 'shield' };
function spellIcon(id, sp) {
  const name = (sp && sp.icon) || SPELL_ICON[id] || (id === 'roll' ? 'roll' : sp && sp.kind === 'shield' ? 'shield' : 'spark');
  return `<svg viewBox="0 0 64 64" aria-hidden="true">${ICONS[name] || ICONS.spark}</svg>`;
}
function keymapFor(p) { return CFG.controls.keyboard[S.mode === 'pvp' && p.idx === 1 ? 'p2' : 'p1']; }
function slotLabels(p, s) {
  const km = keymapFor(p), G = CFG.controls.gamepad;
  return { key: keyLabel(km.slots[s]?.[0]), pad: PAD_LABEL[G.slots[s]] ?? ('B' + G.slots[s]) };
}
function buildHud() {
  const hud = $('hud');
  hud.innerHTML = '';
  players.forEach(p => p.hud = null);
  if (S.phase === 'menu' || S.phase === 'loading') return;
  for (const v of views) {
    const p = v.player, o = players[1 - p.idx];
    const km = keymapFor(p);
    const el = document.createElement('div');
    el.className = 'view' + (S.mode === 'pvp' ? ' split' : '');
    el.style.left = v.x + 'px'; el.style.width = v.w + 'px';
    el.style.setProperty('--me', p.wcfg.color); el.style.setProperty('--foe', o.wcfg.color);
    // diamond of spells around an R2 badge; each spell sits on the side of its gamepad button
    const POS = { 0: 'b', 1: 'r', 2: 'l', 3: 't' };
    const slots = p.spells.map((id, s) => {
      const sp = SPELL(id), L = slotLabels(p, s), pos = POS[CFG.controls.gamepad.slots[s]] || 'b';
      return `<div class="gem ${pos}" style="--sc:${esc(sp.color)}" title="${esc(sp.name)}"><div class="face">${spellIcon(id, sp)}<em></em></div><span class="kk">${esc(L.key)}</span><span class="nm2">${esc(sp.name)}</span></div>`;
    }).join('');
    el.innerHTML = `
      <div class="foe"><span class="nm">${esc(o.wcfg.name)}</span><div class="bar"><i></i><b></b></div><div class="fx"></div></div>
      <div class="me">
        <div class="crest">${emblem(p.wcfg)}</div>
        <div class="meinfo">
          <div class="nmrow"><span class="nm">${esc(p.wcfg.name)}</span><span class="hpn">100</span></div>
          <div class="bar big"><i></i><b></b></div>
          <div class="sub"><span class="state"></span><span class="cover">In cover</span></div>
        </div>
      </div>
      <div class="wheel">${slots}<div class="hub">R2</div></div>
      <div class="duelui"><div class="mash"></div><div class="tug"><i class="l"></i><i class="r"></i><b></b></div></div>
      <div class="flash"></div>`;
    hud.appendChild(el);
    p.hud = {
      el, foeBar: el.querySelector('.foe .bar i'), foeGhost: el.querySelector('.foe .bar b'), foeFx: el.querySelector('.foe .fx'),
      bar: el.querySelector('.me .bar i'), ghost: el.querySelector('.me .bar b'), hpn: el.querySelector('.hpn'),
      state: el.querySelector('.state'), cover: el.querySelector('.cover'), duel: el.querySelector('.duelui'), mash: el.querySelector('.mash'),
      tugL: el.querySelector('.tug .l'), tugR: el.querySelector('.tug .r'), tugMark: el.querySelector('.tug b'),
      slots: [...el.querySelectorAll('.wheel .gem')], roll: el.querySelector('.gem.roll'), flash: el.querySelector('.flash'), ghostHp: 100, foeGhostHp: 100,
    };
  }
}
function buildDuelPrompts() {
  const d = S.duel;
  for (const p of players) {
    if (!p.hud) continue;
    const L = slotLabels(p, d.slot[p.idx]);
    const sp = d.spell[p.idx];
    const pad = PAD_LABEL[CFG.controls.gamepad.slots[d.slot[p.idx]]];
    p.hud.mash.innerHTML = `Priorem Incantato!<small>Mash <kbd>${esc(pad)}</kbd> or <kbd>${esc(L.key)}</kbd> · ${esc(sp.name)}</small>`;
    p.hud.tugL.style.background = `linear-gradient(90deg, ${d.color[0].getStyle()}, ${d.color[0].clone().lerp(new THREE.Color(1, 1, 1), 0.4).getStyle()})`;
    p.hud.tugR.style.background = `linear-gradient(90deg, ${d.color[1].clone().lerp(new THREE.Color(1, 1, 1), 0.4).getStyle()}, ${d.color[1].getStyle()})`;
  }
}
function flashHud(p) { if (p.hud) { p.hud.flash.classList.remove('on'); void p.hud.flash.offsetWidth; p.hud.flash.classList.add('on'); } }
function statusText(p) {
  const s = [];
  if (p.shieldT > 0) s.push(SHIELD().name || 'Shield');
  if (p.slowT > 0) s.push('Frozen');
  if (p.burn) s.push('Burning');
  if (p.disarmT > 0) s.push('Disarmed');
  if (p.frozenT > 0) s.push('Frozen'); else if (p.staggerT > 0) s.push('Staggered');
  if (p.rollT > 0) s.push('Rolling');
  return s.join(' · ');
}
function updateHud(dt) {
  for (const p of players) {
    const h = p.hud; if (!h) continue;
    const o = players[1 - p.idx], max = CFG.game.maxHp;
    h.ghostHp += (p.hp - h.ghostHp) * Math.min(1, dt * 3);
    h.foeGhostHp += (o.hp - h.foeGhostHp) * Math.min(1, dt * 3);
    h.bar.style.width = (p.hp / max * 100) + '%'; h.ghost.style.width = (h.ghostHp / max * 100) + '%';
    h.foeBar.style.width = (o.hp / max * 100) + '%'; h.foeGhost.style.width = (h.foeGhostHp / max * 100) + '%';
    h.hpn.textContent = Math.ceil(p.hp);
    h.state.textContent = statusText(p);
    h.foeFx.textContent = statusText(o);
    p.spells.forEach((id, s) => {
      const sp = SPELL(id), el = h.slots[s];
      // fraction of the reload still to go (a spell with no reload never darkens; guards against 0 / 0)
      const f = p.cd[s] > 1e5 || !(sp.cooldown > 0) ? 0 : Math.max(0, p.cd[s]) / sp.cooldown;
      el.querySelector('em').style.height = (Math.min(1, f) * 100) + '%';
      el.classList.toggle('ready', p.cd[s] <= 0 && p.disarmT <= 0);
      el.classList.toggle('active', sp.kind === 'shield' && p.shieldT > 0);
      el.classList.toggle('off', p.disarmT > 0);
    });
    const rs = h.roll;
    if (rs) {
    rs.querySelector('em').style.height = (Math.min(1, p.rollCd / (CFG.dodge.cooldown + CFG.dodge.duration)) * 100) + '%';
    rs.classList.toggle('ready', p.rollCd <= 0 || p.rollT > 0);
    rs.classList.toggle('active', p.rollT > 0);
    }
    h.cover.classList.toggle('on', p.inCover && S.phase === 'play');
    h.duel.classList.toggle('on', S.phase === 'duel');
    if (S.duel) {
      const t = S.duel.t;
      h.tugL.style.width = (t * 100) + '%'; h.tugR.style.width = ((1 - t) * 100) + '%';
      h.tugMark.style.left = (t * 100) + '%';
    }
  }
}
let bannerT = 0;
function showBanner(text, dur, color) {
  const b = $('banner');
  b.textContent = text;
  b.style.setProperty('--glow', color || '#ffd38a');
  b.classList.add('on');
  bannerT = dur;
}
function updatePadStatus(n) { const el = $('padstatus'); if (el) el.textContent = n === 1 ? '1 gamepad connected' : `${n} gamepads connected`; }

// ================= phases =================
function setPhase(ph) { S.phase = ph; S.phaseT = 0; }
let lastCount = -1;
function startMatch() {
  sfx.init();
  if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
  endDuelVisuals();
  S.duelCooldown = 0; S.winner = null; S.slow = 1; S.paused = false;
  setupPlayers();
  setPhase('countdown');
  ['menu', 'over', 'pause'].forEach(id => $(id).classList.remove('on'));
  setupViews();
  lastCount = -1;
  M.overF = 0; M.pauseF = 0; M.modal = null;
}
function toMenu() {
  endDuelVisuals();
  S.paused = false;
  setArena(ringA);   // the menu always stands in the Ring
  setupPlayers();
  players.forEach(p => p.human = false);
  setPhase('menu');
  ['over', 'pause'].forEach(id => $(id).classList.remove('on'));
  // back on the wizard screen with the same picks, so a new matchup is two presses away
  M.modal = null; M.scr = 'pick'; M.step = 0; M.endF = 1;
  renderSides(); setPreview(0, S.pick[0], 1, false); setPreview(1, S.pick[1], 1, false);
  $('menu').classList.add('on');
  setupViews();
  syncMenu(); placeSideLabels();
}
function togglePause() {
  if (!['play', 'duel', 'countdown'].includes(S.phase) && !S.paused) return;
  S.paused = !S.paused;
  M.pauseF = 0;
  $('pause').classList.toggle('on', S.paused);
  syncMenu();
}

// ================= loop =================
let lastT = performance.now();
function frame() {
  requestAnimationFrame(frame);
  const nowT = performance.now(); const rdt = Math.min((nowT - lastT) / 1000, 0.05); lastT = nowT;
  const inputs = gatherInput();
  if (!S.paused) update(rdt, inputs);
  music.tick(S.phase === 'menu');
  renderAll();
}
function update(rdt, inputs) {
  S.slow += (1 - S.slow) * Math.min(1, rdt * 0.8);
  const dt = rdt * (S.phase === 'over' ? S.slow : 1);
  S.time += dt; S.phaseT += rdt;
  arena.update(S.time, dt);
  if (bannerT > 0) { bannerT -= rdt; if (bannerT <= 0) $('banner').classList.remove('on'); }

  updateShowcase(rdt);
  if (S.phase === 'menu') {
    players.forEach(p => { p.move.set(0, 0, 0); integrate(p, dt); });
    updateFacing(1);
  } else if (S.phase === 'countdown') {
    const n = 3 - Math.floor(S.phaseT / 0.8);
    if (n !== lastCount) {
      lastCount = n;
      if (n > 0) { showBanner(String(n), 0.75); bank.play('countdown'); }
      else { showBanner('Duel!', 0.9); bank.play('countdownGo'); setPhase('play'); }
    }
    updateFacing(1);
  } else if (S.phase === 'play') {
    S.duelCooldown -= dt;
    players.forEach((p, i) => { if (p.human) applyHumanInput(p, inputs[i]); else updateAI(p, dt); });
    players.forEach(p => integrate(p, dt));
    separate();
    updateFacing(1 - Math.exp(-dt * 12));
  } else if (S.phase === 'duel') {
    players.forEach(p => { p.move.set(0, 0, 0); p.vel.set(0, 0, 0); });
    updateFacing(1 - Math.exp(-dt * 8));
    updateDuel(dt, inputs);
  } else if (S.phase === 'over') {
    players.forEach(p => { p.move.set(0, 0, 0); p.rollT = 0; integrate(p, dt); });
    if (S.phaseT > 1.2 && !$('over').classList.contains('on')) showOver();
  }

  for (const p of players) {
    for (let s = 0; s < p.cd.length; s++) p.cd[s] -= dt;
    p.castLock -= dt;
    if (p.castT > 0) p.castT -= dt;
    if (p.pending) { p.pending.t -= dt; if (p.pending.t <= 0) { const sl = p.pending.slot; p.pending = null; if (S.phase === 'play') fire(p, sl); } }
    p.hitT = Math.max(0, p.hitT - dt * 3.5);
    if (S.phase === 'play' || S.phase === 'over' || S.phase === 'duel') updateStatus(p, dt);
    else p.shield.visible = false;
    const a = p.anim;
    a.moveSpeed = p.rollT > 0 ? 0 : Math.min(1, p.vel.length() / CFG.game.moveSpeed);
    a.leanF = p.vel.dot(p.fwd) / CFG.game.moveSpeed;
    a.vel = p.vel; a.castT = p.castT; a.hitT = p.hitT; a.rollT = p.rollT; a.rollDur = CFG.dodge.duration; a.rollAxis.copy(p.rollAxis);
    a.frost = p.slowT > 0 || p.frozenT > 0 ? 1 : 0;
    a.duelPose += ((S.phase === 'duel' ? 1 : 0) - a.duelPose) * Math.min(1, dt * 10);
    if (p.dead) { p.deathT += dt; a.deathK = Math.min(1, p.deathT / 0.9); } else a.deathK = 0;
    p.w.root.position.set(p.pos.x, S.phase === 'menu' ? -120 : arena.groundY(p.pos.x, p.pos.z), p.pos.z);   // parked under the ground in the menu (kept in the scene so the light count never changes)
    animateRig(p.w, a, dt, S.time);
    p.inCover = !hasLOS(players[1 - p.idx], p);
  }

  updateProjectiles(dt);

  if (arena === ringA) for (const m of motes) {
    m.ph += dt;
    if (Math.random() < 0.08) particles.emit(tmpV.set(m.p.x + Math.sin(m.ph) * 0.5, m.p.y + Math.sin(m.ph * 0.7) * 0.4, m.p.z + Math.cos(m.ph) * 0.5), tmpV2.set(0, 0.1, 0), m.ph % 2 > 1 ? moteCol : moteCol2, 0.12, 1.2, 1, 0);
  }
  for (const b of arena.braziers) for (let k = 0; k < 2; k++) {
    tmpV2.set((Math.random() - 0.5) * 0.6, 1.4 + Math.random() * 1.4, (Math.random() - 0.5) * 0.6);
    particles.emit(tmpV.copy(b).add(tmpV3.set((Math.random() - 0.5) * 0.5, 0, (Math.random() - 0.5) * 0.5)), tmpV2, new THREE.Color(1, 0.35 + Math.random() * 0.3, 0.08).multiplyScalar(1.2), 0.5 + Math.random() * 0.4, 0.7, 0.6, 0.8);
  }
  areaFx.update(dt);
  particles.update(dt);
  smokeParticles.update(dt);
  if (S.phase !== 'menu') players.forEach(p => updateCamera(p, rdt));
  updateHud(rdt);
}
function renderAll() {
  if (window.__camHook && views[0]) window.__camHook(views[0].cam);
  renderer.shadowMap.needsUpdate = true;
  renderer.setScissorTest(true);
  for (const v of views) {
    particles.mat.uniforms.uScale.value = (v.h * renderer.getPixelRatio()) / (2 * Math.tan(THREE.MathUtils.degToRad(v.cam.fov) / 2));
    smokeParticles.mat.uniforms.uScale.value = particles.mat.uniforms.uScale.value;
    renderer.setViewport(v.x, 0, v.w, v.h);
    renderer.setScissor(v.x, 0, v.w, v.h);
    arena.perView(v.cam);
    v.composer.render();
  }
  renderer.setScissorTest(false);
}
function showOver() {
  const w = S.winner;
  $('overTitle').textContent = `${w.wcfg.name} is victorious`;
  $('overSub').textContent = S.mode === 'ai'
    ? (w.idx === 0 ? `You defeated the ${AI().name.toLowerCase()} with ${Math.ceil(w.hp)} HP to spare.` : `The ${AI().name.toLowerCase()} bested you. Try again?`)
    : `Player ${w.idx + 1} wins with ${Math.ceil(w.hp)} HP to spare.`;
  $('over').style.setProperty('--glow', w.wcfg.color);
  M.overF = 0; syncMenu();
  $('over').classList.add('on');
  bank.play('victory');
}

// ================= menu (Duelcraft) =================
// Screens: 'mode' (two heraldic shields) -> 'pick' (FIFA-style: your wizard, then the opponent, then Begin).
// Modals: 'help' (spellbook / rules / controls) and 'settings'. Everything works with gamepad, keyboard or mouse.
const M = { scr: 'mode', modal: null, modeF: 1, cornerF: 1, row: 0, step: 0, endF: 1, helpTab: 0, setF: 0, overF: 0, pauseF: 0, hasPad: false, mapF: 0 };
const MODE_F = ['pvp', 'ai'];
const HELP_TABS = ['Spellbook', 'Rules', 'Controls'];

// ---- 3D showcase: the chosen wizards stand in the middle of the ring ----
const SHOW = { c: new THREE.Vector3(0, 0, 0), d: new THREE.Vector3(1, 0, 1).normalize(), r: new THREE.Vector3(1, 0, -1).normalize(), spread: 1.35, k: 0 };
const previewCache = {};
const preview = [{ cur: null, out: [] }, { cur: null, out: [] }];
let showSpot, showRim;
function newAnim() {
  return { moveSpeed: 0, walkPhase: 0, seed: Math.random() * 10, leanF: 0, castT: 0, hitT: 0, duelPose: 0, rollT: 0, rollDur: 1, rollAxis: new THREE.Vector3(1, 0, 0), deathK: 0, frost: 0, vel: new THREE.Vector3() };
}
function previewRig(slot, id) {
  const key = slot + ':' + id;
  if (!previewCache[key]) {
    const wc = WIZ(id);
    const w = instantiate(MODEL_SRC[wc.id], wc);
    // no point light per preview: a changing light count would recompile every shader
    if (w.staffLight && w.staffLight.parent) w.staffLight.parent.remove(w.staffLight);
    w.staffLight = { intensity: 0 };
    w.root.visible = false;
    scene.add(w.root);
    previewCache[key] = { id, slot, w, wc, anim: newAnim(), t: 0, dir: 1, leaving: false };
  }
  return previewCache[key];
}
function setPreview(slot, id, dir = 1, burst = true) {
  const P = preview[slot];
  if (P.cur && P.cur.id === id) return;
  if (P.cur) { P.cur.leaving = true; P.cur.t = 0; P.cur.dir = dir; P.out.push(P.cur); }
  const e = previewRig(slot, id);
  P.out = P.out.filter(o => o !== e);
  e.leaving = false; e.t = 0; e.dir = dir; e.anim.castT = 0;
  P.cur = e;
  if (burst) previewBurst(slot, e.wc.color, 46);
}
function slotBase(slot, v = new THREE.Vector3()) { return v.copy(SHOW.c).addScaledVector(SHOW.r, (slot ? 1 : -1) * SHOW.spread); }
function previewBurst(slot, color, n) {
  if (S.phase !== 'menu' || M.scr !== 'pick') return;
  const base = slotBase(slot, new THREE.Vector3());
  const col = new THREE.Color(color || '#ffd77a');
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2, rr = 0.35 + Math.random() * 0.45;
    tmpV.set(base.x + Math.cos(a) * rr, 0.05 + Math.random() * 2.0, base.z + Math.sin(a) * rr);
    tmpV2.set(Math.cos(a) * 0.4, 0.8 + Math.random() * 1.6, Math.sin(a) * 0.4);
    particles.emit(tmpV, tmpV2, col.clone().multiplyScalar(1.3), 0.05 + Math.random() * 0.07, 0.7 + Math.random() * 0.6, 1.5, -0.4);
  }
}
function lockFlourish(slot) {
  const e = preview[slot].cur; if (!e) return;
  e.anim.castT = 0.4;
  const tip = e.w.tipWorld(new THREE.Vector3());
  const col = new THREE.Color(e.wc.color || '#ffd77a');
  for (let i = 0; i < 40; i++) {
    tmpV2.set((Math.random() - 0.5) * 3, Math.random() * 2.5, (Math.random() - 0.5) * 3);
    particles.emit(tip, tmpV2, col.clone().multiplyScalar(1.6), 0.05 + Math.random() * 0.06, 0.45 + Math.random() * 0.4, 2, 0);
  }
  previewBurst(slot, e.wc.color, 30);
  const sid = e.wc.spells?.[0]; if (sid) bank.play(snd(CFG.spells[sid], 'cast', 'cast'), { spell: sid });
}
const ease = t => t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
function updateShowcase(rdt) {
  const want = S.phase === 'menu' && M.scr === 'pick' ? 1 : 0;
  SHOW.k += (want - SHOW.k) * Math.min(1, rdt * 3.2);
  if (Math.abs(want - SHOW.k) < 0.002) SHOW.k = want;
  const k = ease(SHOW.k);
  // camera: orbit the ring on the mode screen, glide down to the two wizards on the pick screen
  const aspect = innerWidth / Math.max(1, innerHeight);
  const fovS = 38, tv = Math.tan(THREE.MathUtils.degToRad(fovS / 2));
  SHOW.spread = aspect < 1.25 ? 0.95 : 1.35;
  const dist = Math.max(4.35, (SHOW.spread + 0.95) / (tv * aspect));
  const a = S.time * 0.08;
  const oP = tmpV.set(Math.sin(a) * 15.6, 5.2 + Math.sin(a * 0.7) * 0.8, Math.cos(a) * 15.6);
  const sP = tmpV2.copy(SHOW.c).addScaledVector(SHOW.d, dist); sP.y = 1.2;
  menuCam.position.lerpVectors(oP, sP, k);
  const look = tmpV3.set(0, 1.6, 0).lerp(new THREE.Vector3(SHOW.c.x, 0.55, SHOW.c.z), k);
  menuCam.fov = 50 + (fovS - 50) * k;
  menuCam.aspect = aspect; menuCam.updateProjectionMatrix();
  menuCam.lookAt(look);
  if (showSpot) { showSpot.intensity = 34 * k; showRim.intensity = 12 * k; }
  renderer.toneMappingExposure = (arena.exposure ?? 1.05) + 0.2 * k;   // the wizard screen is a touch brighter than the duel
  const bl = arena.bloom || { strength: 0.75, threshold: 0.8 };
  for (const v of views) if (v.composer.bloom) { v.composer.bloom.strength = bl.strength - 0.5 * k; v.composer.bloom.threshold = bl.threshold + 0.4 * k; }

  // previews: slide in from the side you pushed toward, the old one slides out the other way
  const vis = S.phase === 'menu' && SHOW.k > 0.05;
  const face = [SHOW.d.clone().addScaledVector(SHOW.r, 0.5).normalize(), SHOW.d.clone().addScaledVector(SHOW.r, -0.5).normalize()];
  for (let slot = 0; slot < 2; slot++) {
    const P = preview[slot];
    const base = slotBase(slot, new THREE.Vector3());
    const yaw0 = Math.atan2(face[slot].x, face[slot].z);
    const place = (e, off, sc, spin) => {
      e.w.root.visible = vis && sc > 0.02;
      e.w.root.position.copy(base).addScaledVector(SHOW.r, off);
      e.w.root.scale.setScalar(Math.max(0.001, sc));
      e.w.root.rotation.y = yaw0 + spin;
      if (e.anim.castT > 0) e.anim.castT = Math.max(0, e.anim.castT - rdt);
      if (e.w.root.visible) animateRig(e.w, e.anim, rdt, S.time);
    };
    if (P.cur) {
      P.cur.t += rdt;
      const q = ease(Math.min(1, P.cur.t / 0.42));
      place(P.cur, (1 - q) * P.cur.dir * 1.2, 0.75 + 0.25 * q, (1 - q) * P.cur.dir * 1.6);
    }
    for (let i = P.out.length - 1; i >= 0; i--) {
      const e = P.out[i]; e.t += rdt;
      const q = Math.min(1, e.t / 0.26);
      place(e, -q * e.dir * 1.2, 1 - q, -q * e.dir * 1.2);
      if (q >= 1) { e.w.root.visible = false; P.out.splice(i, 1); }
    }
  }
}

// ---- prompts ----
const KEYGLYPH = { a: 'Enter', b: 'Esc', lr: '◀ ▶', ud: '▲ ▼', sh: 'Q / E', x: 'H' };
function pr(btn, label) {
  if (M.hasPad) {
    const g = { a: '<b class="pb a">A</b>', b: '<b class="pb b">B</b>', x: '<b class="pb x">X</b>', y: '<b class="pb y">Y</b>', lr: '<b class="pb sh">◀ ▶</b>', ud: '<b class="pb sh">▲ ▼</b>', sh: '<b class="pb sh">L1</b><b class="pb sh">R1</b>', start: '<b class="pb sh">Start</b>' }[btn];
    return `<span>${g}${esc(label)}</span>`;
  }
  return `<span><b class="pb k">${esc(KEYGLYPH[btn] || btn)}</b>${esc(label)}</span>`;
}
function renderPrompts() {
  const list = [];
  if (M.modal === 'help') { $('helpPrompts').innerHTML = [pr('sh', 'Page'), pr('ud', 'Scroll'), pr('b', 'Close')].join(''); }
  if (M.modal === 'settings') { $('setPrompts').innerHTML = [pr('ud', 'Move'), pr('lr', 'Change'), pr('b', 'Close')].join(''); }
  if (M.modal === 'maps') { $('mapPrompts').innerHTML = [pr('ud', 'Move'), pr('a', M.mapF >= mapList(CFG).length ? 'Begin' : 'Select'), pr('b', 'Back')].join(''); }
  if (M.scr === 'mode') list.push(pr('a', 'Select'), pr('lr', 'Move'), pr('x', 'Spellbook'));
  else if (M.step < 2) list.push(pr('lr', 'Change wizard'), pr('a', 'Confirm'), pr('b', 'Back'));
  if (M.scr === 'pick' && S.mode === 'ai') list.push(pr('sh', 'Difficulty'));
  $('prompts').innerHTML = list.join('');
  $('overPrompts').innerHTML = [pr('lr', 'Move'), pr('a', 'Select'), pr('b', 'Main menu')].join('');
  $('pausePrompts').innerHTML = [pr('lr', 'Move'), pr('a', 'Select'), pr('b', 'Resume')].join('');
}

// ---- building the panels ----
function sideHTML(slot) {
  const w = WIZ(S.pick[slot]);
  const who = S.mode === 'pvp' ? `Player ${slot + 1}` : slot ? 'The AI' : 'You';
  const pips = CFG.wizards.map(x => `<i class="${x.id === w.id ? 'on' : ''}"></i>`).join('');
  const chips = (w.spells || []).filter(id => CFG.spells[id]).map(id => { const sp = CFG.spells[id]; return `<span class="chip" style="--sc:${esc(sp.color)}">${spellIcon(id, sp)}${esc(sp.name)}</span>`; }).join('');
  const diff = slot === 1 && S.mode === 'ai'
    ? `<div class="switch mini" id="diffSw"><button class="ar" data-bump="-1" aria-label="Easier">◀</button><span class="v" id="diffV">${esc(AI().name)}</span><button class="ar" data-bump="1" aria-label="Harder">▶</button></div><span class="shk">${M.hasPad ? '<b class="pb sh">L1</b><b class="pb sh">R1</b>' : '<b class="pb k">Q / E</b>'}</span>` : '';
  return `<div class="who"><span>${esc(who)}</span><span class="state"></span>${diff}</div>
    <div class="sw"><button class="arw" data-cyc="${slot}" data-dir="-1" aria-label="Previous wizard">◀</button>
      <div class="np" data-side="${slot}"><span class="wn">${esc(w.name)}</span><span class="pips">${pips}</span></div>
      <button class="arw" data-cyc="${slot}" data-dir="1" aria-label="Next wizard">▶</button></div>
    <div class="chips">${chips}</div>`;
}
function renderSides() {
  for (let s = 0; s < 2; s++) { const el = $('side' + s); el.innerHTML = sideHTML(s); el.style.setProperty('--c', WIZ(S.pick[s]).color); }
}
function renderHelp() {
  $('helpTabs').innerHTML = HELP_TABS.map((t, i) => `<button class="tab ${i === M.helpTab ? 'on' : ''}" data-tab="${i}">${t}</button>`).join('')
    + `<span style="flex:1"></span>${M.hasPad ? '<b class="pb sh">L1</b><b class="pb sh">R1</b>' : '<b class="pb k">Q / E</b>'}`;
  const K = CFG.controls.keyboard, G = CFG.controls.gamepad;
  const padB = i => `<b class="pb ${['a', 'b', 'x', 'y'][i] || 'sh'}">${esc(PAD_LABEL[i] ? PAD_LABEL[i].replace(/[ⒶⒷⓍⓎ]/, c => ({ 'Ⓐ': 'A', 'Ⓑ': 'B', 'Ⓧ': 'X', 'Ⓨ': 'Y' })[c]) : 'B' + i)}</b>`;
  const kb = list => list.map(k => `<kbd>${esc(keyLabel(k))}</kbd>`).join(' ');
  let html = '';
  if (M.helpTab === 0) {
    const ids = [...new Set(CFG.wizards.flatMap(w => w.spells || []))].filter(id => CFG.spells[id]).sort((a, b) => (CFG.spells[a].kind === 'shield') - (CFG.spells[b].kind === 'shield'));
    html = `<div class="book">${ids.map(id => {
      const sp = CFG.spells[id];
      const users = CFG.wizards.filter(w => (w.spells || []).includes(id)).map(w => w.name.split(' ')[0]).join(' · ');
      return `<div class="sp" style="--sc:${esc(sp.color)}"><span class="ic">${spellIcon(id, sp)}</span><b>${esc(sp.name)}</b><span>${esc(sp.description || '')}</span><span class="who2">${esc(users)}</span></div>`;
    }).join('')}<div class="sp" style="--sc:#e8dcc4"><span class="ic">${spellIcon('roll')}</span><b>Dodge roll</b><span>Dive out of the way; you can't be hit mid-roll. Press again during a roll to chain another.</span><span class="who2">Everyone</span></div></div>`;
  } else if (M.helpTab === 1) {
    const g = CFG.game, st = CFG.struggle, sh = SHIELD();
    const dmg = [...new Set(Object.values(CFG.spells).filter(s => s && s.kind === 'bolt' && s.damage > 0).map(s => s.damage))];
    const fin = Object.values(CFG.spells).find(s => s && s.kill);
    html = `<ul class="rules">
      <li>Each wizard starts with <strong>${g.maxHp} HP</strong>. The first to fall loses the duel.</li>
      <li>Every spell that hits costs <strong>${dmg.join(' or ')} HP</strong>. Hold <strong>R2</strong> and press a face button to cast; each wizard carries four spells.</li>
      <li><strong>${esc(sh.name || 'Protecto')}</strong> stays up while you hold it, for up to <strong>${sh.maxHold ?? 3} seconds</strong>. It destroys every spell except ${esc(fin ? fin.name : 'Finis Anima')}, but each spell it stops still costs <strong>${sh.chipDamage ?? 1} HP</strong>.</li>
      ${fin ? `<li><strong>${esc(fin.name)}</strong> defeats the opponent on a single hit. No spell can stop it; only trees and walls can.</li>` : ''}
      <li><strong>Old trees</strong> are cover: while a trunk stands between you and your rival, their spells can't reach you.</li>
      <li><strong>Dodge roll</strong> with B / Circle (without R2). You can't be hit mid-roll, and you can chain rolls.</li>
      <li><strong>Priorem Incantato</strong>: when two spells meet mid-air the beams lock. Press the button of the spell you cast as fast as you can, without R2. The loser is struck by the winner's spell and loses at least <strong>${st.winDamage} HP</strong>.</li>
    </ul>`;
  } else {
    const slotRow = s => `<tr><td>Spell ${s + 1}</td><td><b class="pb sh">R2</b> + ${padB(G.slots[s])}</td><td>${kb([K.p1.slots[s][0]])}</td><td>${kb(K.p2.slots[s])}</td></tr>`;
    html = `<table class="ctab"><thead><tr><th>Action</th><th>Gamepad</th><th>Keyboard · Player 1</th><th>Keyboard · Player 2</th></tr></thead><tbody>
      <tr><td>Move</td><td>Left stick or D-pad</td><td>${kb([K.p1.up[0], K.p1.left[0], K.p1.down[0], K.p1.right[0]])}</td><td>${kb([K.p2.up[0], K.p2.left[0], K.p2.down[0], K.p2.right[0]])}</td></tr>
      ${[0, 1, 2, 3].map(slotRow).join('')}
      <tr><td>Hold Protecto</td><td>Keep R2 + its button held</td><td>Keep its key held</td><td>Keep its key held</td></tr>
      <tr><td>Dodge roll</td><td>${padB(G.dodge)} (without R2)</td><td>${kb(K.p1.dodge)}</td><td>${kb(K.p2.dodge)}</td></tr>
      <tr><td>Beam struggle</td><td>Your spell's button, fast, no R2</td><td>Your spell's key, fast</td><td>Your spell's key, fast</td></tr>
      <tr><td>Pause</td><td><b class="pb sh">Start</b></td><td><kbd>Esc</kbd> <kbd>P</kbd></td><td><kbd>Esc</kbd> <kbd>P</kbd></td></tr>
    </tbody></table>`;
  }
  $('helpBody').innerHTML = html;
  $('helpBody').scrollTop = 0;
  renderPrompts();
}
function renderSettings() {
  $('setQ').querySelector('.v').textContent = S.quality === 'high' ? 'Cinematic' : 'Fast';
  $('setPad').querySelector('.v').textContent = S.padSwap ? 'Pad 1 → Player 2' : 'Pad 1 → Player 1';
  ['setQ', 'setPad', 'setDone'].forEach((id, i) => $(id).classList.toggle('focus', M.setF === i));
  renderPrompts();
}

// ---- state -> DOM ----
function syncMenu() {
  const menu = $('menu');
  menu.classList.toggle('picking', M.scr === 'pick');
  $('scrMode').classList.toggle('on', M.scr === 'mode');
  $('scrPick').classList.toggle('on', M.scr === 'pick');
  $('help').classList.toggle('on', M.modal === 'help');
  $('settings').classList.toggle('on', M.modal === 'settings');
  $('maps').classList.toggle('on', M.modal === 'maps');
  if (M.modal === 'maps') syncMaps();
  // mode screen focus
  $('modePvp').classList.toggle('focus', M.scr === 'mode' && M.row === 0 && M.modeF === 0);
  $('modeAi').classList.toggle('focus', M.scr === 'mode' && M.row === 0 && M.modeF === 1);
  $('gearBtn').classList.toggle('focus', M.scr === 'mode' && M.row === 1 && M.cornerF === 0);
  $('helpBtn').classList.toggle('focus', M.scr === 'mode' && M.row === 1 && M.cornerF === 1);
  // pick screen
  if (M.scr === 'pick') {
    const ai = S.mode === 'ai';
    $('pickTitle').textContent = M.step === 0 ? (ai ? 'Choose your wizard' : 'Player 1 · choose your wizard')
      : M.step === 1 ? (ai ? 'Choose the AI’s wizard' : 'Player 2 · choose your wizard') : 'Ready to duel';
    for (let s = 0; s < 2; s++) {
      const el = $('side' + s);
      el.classList.toggle('active', M.step === s);
      el.classList.toggle('locked', M.step > s);
      el.classList.toggle('waiting', M.step < s);
      const st = el.querySelector('.state');
      if (st) st.textContent = M.step > s ? '✔ Ready' : M.step === s ? 'Choosing…' : '';
    }
    if ($('diffV')) $('diffV').textContent = AI().name;
  }
  // over / pause
  $('rematchBtn').classList.toggle('focus', M.overF === 0); $('menuBtn').classList.toggle('focus', M.overF === 1);
  $('resumeBtn').classList.toggle('focus', M.pauseF === 0); $('quitBtn').classList.toggle('focus', M.pauseF === 1);
  if (M.modal === 'settings') renderSettings();
  renderPrompts();
  saveSettings();
}
function saveSettings() {
  try { localStorage.setItem('duelcraft-settings', JSON.stringify({ diff: S.diff, padSwap: S.padSwap, quality: S.quality, map: S.map })); } catch (e) {}
}
function placeSideLabels() {
  // keep each name plate under its wizard (project the showcase spots to the screen)
  if (M.scr !== 'pick') return;
  const W = innerWidth;
  for (let s = 0; s < 2; s++) {
    const v = slotBase(s, new THREE.Vector3()); v.y = 0;
    // project with the final showcase camera, not the moving one, so plates don't drift during the glide
    const cam = showcaseCam();
    v.project(cam);
    const x = Math.max(0.2, Math.min(0.8, (v.x + 1) / 2));
    $('menu').style.setProperty('--x' + s, (x * 100).toFixed(1) + '%');
  }
}
const _showCam = new THREE.PerspectiveCamera(38, 1, 0.1, 600);
function showcaseCam() {
  const aspect = innerWidth / Math.max(1, innerHeight), tv = Math.tan(THREE.MathUtils.degToRad(19));
  const spread = aspect < 1.25 ? 0.95 : 1.35;
  const dist = Math.max(4.35, (spread + 0.95) / (tv * aspect));
  _showCam.aspect = aspect; _showCam.updateProjectionMatrix();
  _showCam.position.copy(SHOW.c).addScaledVector(SHOW.d, dist); _showCam.position.y = 1.2;
  _showCam.lookAt(SHOW.c.x, 0.55, SHOW.c.z); _showCam.updateMatrixWorld();
  return _showCam;
}

// ---- maps ----
function setArena(a) {
  arena = a;
  ringA.group.visible = a === ringA;
  for (const m of builtMaps.values()) m.group.visible = m === a;
  if (a === ringA) { scene.fog = ringA.fog; scene.environment = ringEnv; scene.environmentIntensity = 0.22; }
  else { a.built.apply(scene); a.built.setQuality(S.quality === 'high'); }
  renderer.toneMappingExposure = a.exposure ?? 1.05;
}
// Builds a map the first time it is chosen (behind a loading screen), keeps it for rematches,
// and frees the previously built map so only the Ring + one other map are ever in memory.
async function ensureMap(id) {
  if (id === 'ring') return ringA;
  if (builtMaps.has(id)) return builtMaps.get(id);
  const entry = mapList(CFG).find(m => m.id === id);
  for (const [k, m] of builtMaps) { scene.remove(m.group); m.dispose(); builtMaps.delete(k); }
  const built = await loadBuiltMap(entry, renderer, S.quality === 'high' ? 'high' : 'fast');
  const a = builtArena(built); a.exposure = 1.05;
  a.group.visible = false; scene.add(a.group);
  equalizeLights([ringA.group, a.group]);   // same light counts everywhere: no shader rebuild when switching
  builtMaps.set(id, a);
  return a;
}
function pickedMapId() {
  const list = mapList(CFG).filter(m => !m.random);
  if (S.map !== 'random') return list.some(m => m.id === S.map) ? S.map : 'ring';
  return list[Math.floor(Math.random() * list.length)].id;
}
let mapLoading = false;
async function beginOnMap() {
  if (mapLoading) return;
  const id = pickedMapId();
  closeModal();
  if (id !== arena.id && !builtMaps.has(id) && id !== 'ring') {
    mapLoading = true;
    const entry = mapList(CFG).find(m => m.id === id);
    $('maploadName').textContent = entry.name; $('mapload').classList.add('on');
    await new Promise(r => setTimeout(r, 60));   // let the loading card paint before the heavy build
    try { await ensureMap(id); }
    catch (e) { console.warn('[Duelcraft] map "' + id + '" failed to load; playing in the Ring.', e); mapLoading = false; $('mapload').classList.remove('on'); setArena(ringA); beginDuel(); return; }
    mapLoading = false;
  }
  const a = await ensureMap(id);
  setArena(a);
  if ($('mapload').classList.contains('on')) {
    // compile every shader for this map while the card is still up, so the countdown never stutters
    renderer.compile(scene, players[0].cam);
    $('mapload').classList.remove('on');
  }
  beginDuel();
}

// ---- actions ----
function menuClick() { sfx.init(); sfx.ui && sfx.ui(); }
function goMode() { M.scr = 'mode'; M.row = 0; syncMenu(); }
function goPick(mode) {
  S.mode = mode; M.modeF = MODE_F.indexOf(mode);
  M.scr = 'pick'; M.step = 0; M.endF = 1;
  renderSides();
  // previews appear without a burst (the camera is still gliding in)
  setPreview(0, S.pick[0], 1, false); setPreview(1, S.pick[1], 1, false);
  placeSideLabels();
  syncMenu();
}
function cycleWizard(slot, dir) {
  const ids = CFG.wizards.map(w => w.id);
  const i = (ids.indexOf(S.pick[slot]) + dir + ids.length) % ids.length;
  S.pick[slot] = ids[i];
  renderSides();
  setPreview(slot, S.pick[slot], dir);
  const arrow = $('side' + slot).querySelectorAll('.arw')[dir < 0 ? 0 : 1];
  if (arrow) { arrow.classList.add('kick'); setTimeout(() => arrow.classList.remove('kick'), 120); }
  syncMenu();
}
function bumpDiff(d) {
  if (S.mode !== 'ai') return;
  S.diff = Math.max(0, Math.min(CFG.ai.length - 1, S.diff + d));
  if ($('diffV')) { $('diffV').textContent = AI().name; const sw = $('diffSw'); sw.classList.remove('kick'); void sw.offsetWidth; sw.classList.add('kick'); }
  syncMenu();
}
function lockStep() {
  if (M.step < 2) { lockFlourish(M.step); M.step++; M.endF = 1; if (M.step === 2) openMaps(); else syncMenu(); }
}
// ---- map popup: opens when the second wizard is locked in ----
function mapRows() { return mapList(CFG); }
function openMaps() {
  M.modal = 'maps';
  const rows = mapRows();
  M.mapF = Math.max(0, rows.findIndex(m => m.id === S.map));
  renderMaps();
  for (const m of rows) prefetchMap(m);   // downloads only; building happens when the duel begins
  syncMenu();
}
function renderMaps() {
  $('mapList').innerHTML = mapRows().map((m, i) => {
    const pic = m.random ? '<span class="mpic rnd" aria-hidden="true">?</span>' : `<img class="mpic" src="${esc(m.picture || '')}" alt="" loading="lazy" onerror="this.style.visibility='hidden'">`;
    return `<button class="mrow" data-map="${i}">${pic}<span class="mn">${esc(m.name)}</span><span class="mchk" aria-hidden="true">✔</span></button>`;
  }).join('');
}
function syncMaps() {
  const rows = mapRows(), onBegin = M.mapF >= rows.length;
  $('mapList').querySelectorAll('.mrow').forEach((el, i) => {
    el.classList.toggle('focus', i === M.mapF);
    el.classList.toggle('sel', rows[i].id === S.map);
  });
  $('mapBegin').classList.toggle('focus', onBegin);
  if (!onBegin) { const f = $('mapList').querySelectorAll('.mrow')[M.mapF]; if (f) f.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }
}
function chooseMap(i) { S.map = mapRows()[i].id; M.mapF = mapRows().length; syncMenu(); }
function closeMapsBack() { M.modal = null; M.step = 1; syncMenu(); }
function openModal(m) { M.modal = m; M.setF = 0; if (m === 'help') renderHelp(); syncMenu(); }
function closeModal() { M.modal = null; syncMenu(); }
function changeSetting(i, d) {
  if (i === 0) { S.quality = S.quality === 'high' ? 'low' : 'high'; setupViews(); }
  else if (i === 1) S.padSwap = !S.padSwap;
  syncMenu();
}
function beginDuel() { M.step = 2; M.modal = null; syncMenu(); startMatch(); }

// one entry point for gamepad + keyboard: ev = 'left'|'right'|'up'|'down'|'a'|'b'|'x'|'l1'|'r1'|'start'
function menuEvent(ev) {
  if (S.phase === 'menu') {
    if (M.modal === 'help') {
      if (ev === 'b' || ev === 'a' || ev === 'x') closeModal();
      else if (ev === 'l1' || ev === 'left') { M.helpTab = (M.helpTab + HELP_TABS.length - 1) % HELP_TABS.length; renderHelp(); }
      else if (ev === 'r1' || ev === 'right') { M.helpTab = (M.helpTab + 1) % HELP_TABS.length; renderHelp(); }
      else if (ev === 'up' || ev === 'down') $('helpBody').scrollBy({ top: ev === 'up' ? -90 : 90, behavior: 'smooth' });
      return;
    }
    if (M.modal === 'maps') {
      const n = mapRows().length;
      if (mapLoading) return;
      if (ev === 'up') { M.mapF = Math.max(0, M.mapF - 1); syncMenu(); }
      else if (ev === 'down') { M.mapF = Math.min(n, M.mapF + 1); syncMenu(); }
      else if (ev === 'a') { if (M.mapF >= n) beginOnMap(); else chooseMap(M.mapF); }
      else if (ev === 'start') beginOnMap();
      else if (ev === 'b') closeMapsBack();
      else if (ev === 'l1' || ev === 'r1') bumpDiff(ev === 'l1' ? -1 : 1);
      return;
    }
    if (M.modal === 'settings') {
      if (ev === 'b') closeModal();
      else if (ev === 'up') { M.setF = Math.max(0, M.setF - 1); syncMenu(); }
      else if (ev === 'down') { M.setF = Math.min(2, M.setF + 1); syncMenu(); }
      else if ((ev === 'left' || ev === 'right') && M.setF < 2) changeSetting(M.setF, ev === 'left' ? -1 : 1);
      else if (ev === 'a') { if (M.setF === 2) closeModal(); else changeSetting(M.setF, 1); }
      return;
    }
    if (M.scr === 'mode') {
      if (ev === 'x') { openModal('help'); return; }
      if (M.row === 0) {
        if (ev === 'left' || ev === 'right') { M.modeF = ev === 'left' ? 0 : 1; syncMenu(); }
        else if (ev === 'up') { M.row = 1; syncMenu(); }
        else if (ev === 'a' || ev === 'start') goPick(MODE_F[M.modeF]);
      } else {
        if (ev === 'left' || ev === 'right') { M.cornerF = ev === 'left' ? 0 : 1; syncMenu(); }
        else if (ev === 'down' || ev === 'b') { M.row = 0; syncMenu(); }
        else if (ev === 'a') openModal(M.cornerF === 0 ? 'settings' : 'help');
      }
      return;
    }
    // pick screen
    if (ev === 'l1' || ev === 'r1') { bumpDiff(ev === 'l1' ? -1 : 1); return; }
    if (M.step < 2) {
      if (ev === 'left' || ev === 'right') cycleWizard(M.step, ev === 'left' ? -1 : 1);
      else if (ev === 'a') lockStep();
      else if (ev === 'start') { if (M.step === 0) lockFlourish(0); lockFlourish(1); M.step = 2; openMaps(); }
      else if (ev === 'b') { if (M.step === 0) goMode(); else { M.step--; syncMenu(); } }
      else if (ev === 'x') openModal('help');
    } else {
      openMaps();   // both wizards locked: the map popup is where the duel starts
    }
    return;
  }
  if (S.phase === 'over' && $('over').classList.contains('on') && S.phaseT > 1.5) {
    if (ev === 'left' || ev === 'right') { M.overF = ev === 'left' ? 0 : 1; syncMenu(); }
    else if (ev === 'a' || ev === 'start') { if (M.overF === 0) startMatch(); else toMenu(); }
    else if (ev === 'b') toMenu();
    return;
  }
  if (S.paused) {
    if (ev === 'left' || ev === 'right') { M.pauseF = ev === 'left' ? 0 : 1; syncMenu(); }
    else if (ev === 'a') { if (M.pauseF === 0) togglePause(); else toMenu(); }
    else if (ev === 'b') togglePause();
  }
}
const KEY_EVENTS = {
  ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down',
  Enter: 'a', NumpadEnter: 'a', Space: 'a', Escape: 'b', Backspace: 'b', KeyQ: 'l1', PageUp: 'l1', KeyE: 'r1', PageDown: 'r1', KeyH: 'x',
};

function wireMenu() {
  const hover = (el, fn) => el.addEventListener('pointerenter', () => { fn(); syncMenu(); });
  $('modePvp').addEventListener('click', () => goPick('pvp'));
  $('modeAi').addEventListener('click', () => goPick('ai'));
  hover($('modePvp'), () => { M.row = 0; M.modeF = 0; });
  hover($('modeAi'), () => { M.row = 0; M.modeF = 1; });
  $('gearBtn').addEventListener('click', () => openModal('settings'));
  $('helpBtn').addEventListener('click', () => openModal('help'));
  hover($('gearBtn'), () => { M.row = 1; M.cornerF = 0; });
  hover($('helpBtn'), () => { M.row = 1; M.cornerF = 1; });
  $('scrPick').addEventListener('click', e => {
    const c = e.target.closest('[data-cyc]');
    if (c) { const s = +c.dataset.cyc; if (M.step !== s) { M.step = s; } cycleWizard(s, +c.dataset.dir); return; }
    const sd = e.target.closest('[data-side]');
    if (sd) { M.step = +sd.dataset.side; syncMenu(); return; }
    const bump = e.target.closest('[data-bump]');
    if (bump) { bumpDiff(+bump.dataset.bump); return; }
  });
  $('mapList').addEventListener('click', e => { const r = e.target.closest('[data-map]'); if (r && !mapLoading) { menuClick(); chooseMap(+r.dataset.map); } });
  let hoverRow = -1;   // only a move onto a different row takes the focus (not wiggling inside the row just clicked)
  $('mapList').addEventListener('pointerover', e => { const r = e.target.closest('[data-map]'); if (r && +r.dataset.map !== hoverRow) { hoverRow = +r.dataset.map; M.mapF = hoverRow; syncMenu(); } });
  $('mapList').addEventListener('pointerleave', () => { hoverRow = -1; });
  $('mapBegin').addEventListener('click', () => { if (!mapLoading) beginOnMap(); });
  hover($('mapBegin'), () => { M.mapF = mapRows().length; });
  $('maps').addEventListener('click', e => { if (e.target === $('maps') && !mapLoading) closeMapsBack(); });
  $('helpTabs').addEventListener('click', e => { const t = e.target.closest('[data-tab]'); if (t) { M.helpTab = +t.dataset.tab; renderHelp(); } });
  $('help').addEventListener('click', e => { if (e.target === $('help')) closeModal(); });
  $('settings').addEventListener('click', e => {
    if (e.target === $('settings')) { closeModal(); return; }
    const row = e.target.closest('[data-set]'); if (!row) return;
    M.setF = +row.dataset.set;
    if (M.setF === 2) { closeModal(); return; }
    const ar = e.target.closest('[data-dir]');
    if (ar) changeSetting(M.setF, +ar.dataset.dir); else syncMenu();
  });
  $('rematchBtn').addEventListener('click', startMatch);
  $('menuBtn').addEventListener('click', toMenu);
  $('resumeBtn').addEventListener('click', togglePause);
  $('quitBtn').addEventListener('click', toMenu);
  hover($('rematchBtn'), () => M.overF = 0); hover($('menuBtn'), () => M.overF = 1);
  hover($('resumeBtn'), () => M.pauseF = 0); hover($('quitBtn'), () => M.pauseF = 1);
  addEventListener('gamepadconnected', () => { updatePadStatus(navigator.getGamepads().filter(Boolean).length); });
  addEventListener('resize', placeSideLabels);
}

// ================= boot =================
async function loadConfig() {
  try {
    const r = await fetch('config.json', { cache: 'no-cache' });
    if (!r.ok) throw new Error(r.status);
    return await r.json();
  } catch (e) {
    console.warn('[Duelcraft] config.json could not be fetched; using the copy built into the page.', e);
    return BUILTIN_CONFIG;
  }
}
async function loadModels() {
  const status = $('loadmsg');
  let done = 0;
  await Promise.all(CFG.wizards.map(async w => {
    try {
      const g = await loadModel(w.model);
      MODEL_SRC[w.id] = { scene: g.scene, animations: g.animations };
    } catch (e) {
      console.warn(`[Duelcraft] model "${w.model}" for ${w.name} failed to load; using the built-in stand-in.`, e);
      const look = { snowflake: 'halvard', monocle: 'umbra', witchhat: 'sylva', crystal: 'pale', pendant: 'noir', quill: 'mira', scarf: 'rowan', helm: 'iron' }[w.emblem] || 'ember';
      MODEL_SRC[w.id] = { scene: buildWizard3(look, { weapon: w.weapon || 'staff' }).root, animations: [] };
      MODEL_SRC[w.id].fallback = true;
    }
    done++;
  }));
}
async function boot() {
  CFG = await loadConfig();
  { const ringGroup = new THREE.Group(); ringGroup.name = 'map:ring'; scene.add(ringGroup);
    world = buildWorld(ringGroup);
    ringA = ringArena(world, ringGroup, ringGroup.fog); }
  { const pm = new THREE.PMREMGenerator(renderer); ringEnv = pm.fromScene(new RoomEnvironment(), 0.04).texture; pm.dispose(); }
  setArena(ringA);
  particles = new Particles(scene, 7000);
  smokeParticles = new Particles(scene, 2500, true);
  areaFx = new AreaFX(scene, particles, smokeParticles);
  areaFx.onShake = (pos, k) => players.forEach(p => { const d = Math.hypot(p.pos.x - pos.x, p.pos.z - pos.z); p.shake = Math.max(p.shake, k * Math.max(0.25, 1 - d / 20)); });
  // impact-zone sounds come from each spell's 'impact' sound event (see spellImpact)
  for (let i = 0; i < 70; i++) motes.push({ p: new THREE.Vector3((Math.random() - 0.5) * 34, 0.5 + Math.random() * 5, (Math.random() - 0.5) * 34), ph: Math.random() * 10 });
  for (let i = 0; i < 4; i++) { const L = new THREE.PointLight(0xffffff, 0, 9, 1.8); scene.add(L); projLights.push(L); }
  beams.forEach(b => scene.add(b));
  clashOrb = glowSprite(0xffffff, 3); clashOrb.visible = false; scene.add(clashOrb);
  clashLight = new THREE.PointLight(0xffffff, 0, 14, 1.5); scene.add(clashLight);
  bank.configure(CFG.sounds); music.configure(CFG.sounds);
  await Promise.all([loadModels(), bank.load()]);

  try {
    const saved = JSON.parse(localStorage.getItem('duelcraft-settings') || 'null');
    if (saved) Object.assign(S, { diff: Math.min(saved.diff ?? 1, CFG.ai.length - 1), padSwap: !!saved.padSwap, quality: saved.quality === 'low' ? 'low' : 'high', map: mapList(CFG).some(m => m.id === saved.map) ? saved.map : 'ring' });
  } catch (e) {}
  if (/[?&]test/.test(location.search) && !/hq/.test(location.search)) S.quality = 'low';
  // defaults: Ignatius for you, Corvin for the opponent
  const has = id => CFG.wizards.some(w => w.id === id);
  S.pick = [has('ignatius') ? 'ignatius' : CFG.wizards[0].id, has('corvin') ? 'corvin' : CFG.wizards[1 % CFG.wizards.length].id];

  menuCam = new THREE.PerspectiveCamera(50, innerWidth / innerHeight, 0.1, 600);
  // showcase lights: always in the scene (intensity 0 outside the pick screen) so shaders never recompile
  showSpot = new THREE.SpotLight(0xffe2b8, 0, 16, 0.55, 0.6, 1.4);
  showSpot.position.copy(SHOW.c).addScaledVector(SHOW.d, 4).addScaledVector(SHOW.r, -1.5); showSpot.position.y = 5;
  showSpot.target.position.set(SHOW.c.x, 1.0, SHOW.c.z);
  scene.add(showSpot, showSpot.target);
  showRim = new THREE.PointLight(0x9fb8ff, 0, 9, 1.6);
  showRim.position.copy(SHOW.c).addScaledVector(SHOW.d, -2.2); showRim.position.y = 2.8;
  scene.add(showRim);
  wireMenu();
  setupPlayers();
  players.forEach(p => p.human = false);
  // build every preview once (hidden) so switching wizards never stalls
  for (let sl = 0; sl < 2; sl++) for (const w of CFG.wizards) { const e = previewRig(sl, w.id); e.w.root.visible = true; e.w.root.position.set(0, -120, 0); }
  setPhase('menu');
  setupViews();
  renderer.compile(scene, menuCam);
  // warm-up behind the loading screen: really draw every preview once under the showcase lights,
  // so shaders, cloth/hair textures and buffers are on the GPU before the first click
  {
    const cam = showcaseCam(), keys = Object.keys(previewCache);
    keys.forEach((k, i) => {
      const e = previewCache[k];
      e.w.root.visible = true; e.w.root.scale.setScalar(1);
      e.w.root.position.copy(SHOW.c).addScaledVector(SHOW.r, (i - (keys.length - 1) / 2) * 0.8);
      animateRig(e.w, e.anim, 0.016, 0);
    });
    showSpot.intensity = 34; showRim.intensity = 12;
    menuCam.position.copy(cam.position); menuCam.quaternion.copy(cam.quaternion);
    menuCam.fov = cam.fov; menuCam.aspect = cam.aspect; menuCam.updateProjectionMatrix();
    renderer.compile(scene, menuCam);
    renderAll();
    showSpot.intensity = 0; showRim.intensity = 0;
  }
  for (const k in previewCache) previewCache[k].w.root.visible = false;
  syncMenu();
  $('loading').classList.add('done');
  $('menu').classList.add('on');
  frame();
  window.__cow = {
    S, players, projectiles, startMatch, toMenu, castSlot, startRoll, startDuel, virtualPads, keyEdges, keys, get CFG() { return CFG; }, MODEL_SRC, preview, M, menuEvent, bank, sfx,
    sim(n, dt = 1 / 60, inp) { for (let i = 0; i < n; i++) update(dt, inp ? inp(i) : [{ x: 0, y: 0, cast: -1, dodge: false, mash: new Set() }, { x: 0, y: 0, cast: -1, dodge: false, mash: new Set() }]); },
    views, renderAll, update, gather: gatherInput, music, get arena() { return arena; }, async useMap(id) { const a = await ensureMap(id); setArena(a); return a.id; }, clearProj() { for (let i = projectiles.length - 1; i >= 0; i--) removeProjectile(i); },
  };
}
boot();
