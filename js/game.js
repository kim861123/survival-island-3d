// ═══════════════════════════════════════════════════════════════
//  무인도에서 살아남기 · SURVIVAL ISLAND : THE LAST CASTAWAY
//  Three.js 3D 쿼터뷰 생존·건설 웹게임 (V0.2)
// ═══════════════════════════════════════════════════════════════
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import * as CFG from './config.js';
import { createWorld } from './world.js';
import { createHero } from './hero.js';
import { makePalm, makeLog, makeRock, makeBush, makeDrift, makeBuilding, ParticlePool } from './props.js';
import { SoundEngine } from './audio.js';

const $ = id => document.getElementById(id);
const icon = (name, cls = 'ic') => `<svg class="${cls}"><use href="#i-${name}"></use></svg>`;
const clamp = CFG.clamp;
const fmtTime = h => {
  const hh = Math.floor(h) % 24, mm = Math.floor((h - Math.floor(h)) * 60);
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
};
const dist2 = (ax, az, bx, bz) => Math.hypot(ax - bx, az - bz);
const angDist = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
function mulberry32(a) {
  return function () {
    a |= 0; a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

// ─────────────────────────────────────────────────────────────
//  렌더러 · 씬 · 카메라
// ─────────────────────────────────────────────────────────────
const canvas = $('scene');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.06;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(46, 1, 0.1, 600);

const world = createWorld(renderer, scene);
const hero = createHero();
scene.add(hero.root);
const particles = new ParticlePool(scene, 100);
const audio = new SoundEngine();

const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;
controls.dampingFactor = 0.09;
controls.enablePan = false;
controls.rotateSpeed = 0.7;
controls.zoomSpeed = 0.9;
controls.minDistance = 9;
controls.maxDistance = 42;
controls.minPolarAngle = 0.30;
controls.maxPolarAngle = 1.36;

// ─────────────────────────────────────────────────────────────
//  게임 상태
// ─────────────────────────────────────────────────────────────
let state;
let isNewGame = false;
try {
  const raw = localStorage.getItem(CFG.SAVE_KEY);
  state = raw ? CFG.sanitizeState(JSON.parse(raw)) : null;
} catch (e) { state = null; }
if (!state) { state = CFG.newState(); isNewGame = true; }

let heroX = state.hero.x, heroZ = state.hero.z;
let heroY = CFG.terrainHeight(heroX, heroZ);
let facing = state.hero.rot || Math.PI;
let timeSec = 0;
let busyUntil = 0;
let sleeping = false;
let ready = false;
let simTime = 0;
let lastWarnAt = -99;
let target = null;

const pendings = [];
const schedule = (at, fn) => pendings.push({ at, fn });

// ─────────────────────────────────────────────────────────────
//  자원 노드 배치 (결정적 시드)
// ─────────────────────────────────────────────────────────────
const nodes = [];
const nodeRoot = new THREE.Group();
scene.add(nodeRoot);
const buildings = [];
let drift = null;

function addNode(type, x, z, seed) {
  const baseY = CFG.terrainHeight(x, z);
  const n = { id: nodes.length, type, x, z, baseY, seed, active: true, hits: 1, maxHits: 1, charges: 1, maxCharges: 1, respawnDay: 0, crownKick: 0 };
  let mesh;
  if (type === 'palm') {
    mesh = makePalm(seed);
    n.maxCharges = 3; n.charges = 3;
    n.radius = 2.6; n.name = '야자나무'; n.icon = 'coconut';
    n.anchorY = baseY + mesh.userData.height + 0.25;
  } else if (type === 'log') {
    mesh = makeLog(seed);
    n.maxHits = 3; n.hits = 3;
    n.radius = 2.5; n.name = '통나무'; n.icon = 'log';
    n.anchorY = baseY + 1.45;
    mesh.position.y = baseY;
  } else if (type === 'rock') {
    mesh = makeRock(seed);
    n.maxHits = 3; n.hits = 3;
    n.radius = 2.4; n.name = '바위 광맥'; n.icon = 'stone';
    n.anchorY = baseY + 1.55;
    mesh.position.y = baseY;
  } else if (type === 'bush') {
    mesh = makeBush(seed);
    n.maxCharges = 2; n.charges = 2;
    n.radius = 2.3; n.name = '열매 덤불'; n.icon = 'berry';
    n.anchorY = baseY + 1.4;
    mesh.position.y = baseY;
  }
  mesh.position.x = x; mesh.position.z = z;
  if (type === 'palm') mesh.position.y = baseY;
  nodeRoot.add(mesh);
  n.mesh = mesh;

  const tagEl = document.createElement('div');
  tagEl.className = 'tag';
  tagEl.innerHTML = `${icon(n.icon)}<span>${n.name}</span><span class="t-sub"></span>`;
  tagEl.style.display = 'none';
  $('labels').appendChild(tagEl);
  n.tagEl = tagEl;
  n.subEl = tagEl.querySelector('.t-sub');
  nodes.push(n);
  applyNodeVisual(n);
  return n;
}

function applyNodeVisual(n) {
  if (n.type === 'bush') {
    const bs = n.mesh.userData.berries || [];
    const showN = n.charges >= 2 ? bs.length : n.charges === 1 ? Math.ceil(bs.length * 0.5) : 0;
    bs.forEach((b, i) => { b.visible = i < showN; });
  }
  if (n.type === 'log') n.mesh.visible = n.active;
  if (n.type === 'rock') n.mesh.visible = n.active;
}

function validNodeSpot(x, z, type, minDist) {
  const r = Math.hypot(x, z), th = Math.atan2(z, x);
  if (r / CFG.islandRadius(th) > 0.93) return false;
  if (CFG.inPond(x, z, 1.2)) return false;
  const dl = CFG.dockLocal(x, z);
  if (dl.t > -3.5 && dl.t < 12 && Math.abs(dl.s) < 3.8) return false;
  if (dist2(x, z, CFG.START.x, CFG.START.z) < 3.2) return false;
  // 시작 지점 남쪽(기본 카메라 시야)은 넓게 비워 두기
  if (z > CFG.START.z - 1.5 && Math.abs(x - CFG.START.x) < 6.8) return false;
  const campD = dist2(x, z, 1.5, 4.5);
  if (type === 'palm' ? campD < 3.6 : campD < 5.2) return false;
  if (CFG.terrainSlope(x, z) > 0.6) return false;
  for (const n of nodes) if (dist2(n.x, n.z, x, z) < minDist) return false;
  return true;
}

function buildNodes() {
  const rnd = mulberry32(20261230);
  const startTh = Math.atan2(CFG.START.z, CFG.START.x);
  const near = (dth, d) => {
    const th = startTh + dth;
    const rr = CFG.islandRadius(th) * d;
    return [Math.cos(th) * rr, Math.sin(th) * rr];
  };
  // 시작 지점 근처 보장 자원
  let p;
  p = near(0.30, 0.85); addNode('log', p[0], p[1], 1);
  p = near(-0.34, 0.87); addNode('rock', p[0], p[1], 2);
  p = near(-0.54, 0.70); addNode('bush', p[0], p[1], 3);
  p = near(0.58, 0.86); addNode('palm', p[0], p[1], 4);

  let seed = 20;
  const scatter = (type, count, d0, d1, minDist, tryN = 60) => {
    let placed = 0, guard = 0;
    while (placed < count && guard++ < count * tryN) {
      const th = rnd() * Math.PI * 2;
      if (angDist(th, CFG.DOCK_ANGLE) < 0.42) continue;
      const d = d0 + rnd() * (d1 - d0);
      const rr = CFG.islandRadius(th) * d;
      const x = Math.cos(th) * rr, z = Math.sin(th) * rr;
      if (!validNodeSpot(x, z, type, minDist)) continue;
      addNode(type, x, z, seed++);
      placed++;
    }
  };
  scatter('palm', 14, 0.76, 0.90, 3.3);
  scatter('palm', 5, 0.34, 0.62, 3.6);
  scatter('log', 8, 0.68, 0.89, 2.8);
  scatter('rock', 8, 0.64, 0.88, 2.7);
  scatter('bush', 9, 0.52, 0.76, 2.6);
}

buildNodes();
// 저장된 노드 상태 복원
if (Array.isArray(state.nodes)) {
  state.nodes.forEach((s, i) => {
    const n = nodes[i];
    if (!n || !s) return;
    if (n.type === 'palm' || n.type === 'bush') { n.charges = clamp(s.c ?? n.charges, 0, n.maxCharges); }
    else { n.hits = clamp(s.h ?? n.hits, 1, n.maxHits); n.active = !!s.a; n.respawnDay = s.r || 0; }
    applyNodeVisual(n);
  });
}

// ─────────────────────────────────────────────────────────────
//  월드 리포트 (건물 · 표류물)
// ─────────────────────────────────────────────────────────────
function makeTag(name, ic) {
  const el = document.createElement('div');
  el.className = 'tag';
  el.innerHTML = `${icon(ic)}<span>${name}</span><span class="t-sub"></span>`;
  el.style.display = 'none';
  $('labels').appendChild(el);
  return el;
}

const pondTag = makeTag('연못 · 물 마시기', 'water');
pondTag.querySelector('.t-sub').textContent = '';

function addBuildingRuntime(entry, animate = true) {
  const type = entry.type;
  const def = CFG.BUILDINGS[type];
  const group = makeBuilding(type);
  const gy = type === 'raft' ? 0.0 : CFG.terrainHeight(entry.x, entry.z);
  group.position.set(entry.x, gy, entry.z);
  group.rotation.y = entry.rot || 0;
  scene.add(group);
  const b = {
    entry, type, x: entry.x, z: entry.z, rot: entry.rot || 0,
    group, def, update: group.userData.update || null, animT: animate ? 0 : 9, tagEl: null, baseY: gy,
  };
  if (type === 'raft') {
    entry.stage = entry.stage || 1;
    group.userData.setStage(entry.stage);
  }
  if (type === 'collector') {
    entry.charge = entry.charge ?? 1;
    group.userData.setWater(entry.charge);
  }
  b.tagEl = makeTag(def.name, def.icon);
  buildings.push(b);
  return b;
}

function syncCollector(b) { b.group.userData.setWater(b.entry.charge || 0); }

for (const entry of state.buildings) addBuildingRuntime(entry, false);

// ─────────────────────────────────────────────────────────────
//  표류물
// ─────────────────────────────────────────────────────────────
function spawnDrift(saved = null) {
  if (drift) {
    scene.remove(drift.group);
    if (drift.tagEl) drift.tagEl.remove();
    drift = null;
  }
  const variants = ['chest', 'suitcase', 'crate'];
  let th, variant, x, z;
  if (saved && saved.x !== undefined) {
    x = saved.x; z = saved.z; variant = saved.variant || 'chest';
  } else {
    for (let k = 0; k < 30; k++) {
      th = Math.random() * Math.PI * 2;
      if (angDist(th, CFG.DOCK_ANGLE) > 0.6) break;
    }
    variant = variants[Math.floor(Math.random() * variants.length)];
    const R = CFG.islandRadius(th) + 1.15;
    x = Math.cos(th) * R; z = Math.sin(th) * R;
  }
  const group = makeDrift(variant, Math.floor(Math.random() * 999));
  group.position.set(x, 0.16, z);
  scene.add(group);
  const nm = variant === 'chest' ? '표류물 보물상자' : variant === 'suitcase' ? '표류물 여행가방' : '표류물 통조림 상자';
  const tagEl = makeTag(nm, 'map');
  drift = { group, tagEl, x, z, variant, active: true, sink: 0, name: nm, bobPhase: Math.random() * 6 };
  state.drift = { day: state.day, variant, x: +x.toFixed(2), z: +z.toFixed(2), active: 1 };
}

if (state.drift && state.drift.active) spawnDrift(state.drift);
else spawnDrift();

// ─────────────────────────────────────────────────────────────
//  입력
// ─────────────────────────────────────────────────────────────
const keys = new Set();
let joyX = 0, joyY = 0, joyId = null;

function ensureAudio() {
  if (!audio.ctx) {
    audio.init();
    audio.setMuted(state.muted);
    if (state.weather === 'rain') audio.setRain(1);
  }
  audio.resume();
}

const joyBase = $('joy-base'), joyKnob = $('joy-knob');
function joyUpdate(e) {
  const r = joyBase.getBoundingClientRect();
  const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
  let dx = e.clientX - cx, dy = e.clientY - cy;
  const max = r.width * 0.3;
  const len = Math.hypot(dx, dy);
  if (len > max) { dx = dx / len * max; dy = dy / len * max; }
  joyX = dx / max; joyY = -dy / max;
  joyKnob.style.transform = `translate(${dx}px, ${dy}px)`;
}
joyBase.addEventListener('pointerdown', e => {
  e.preventDefault(); e.stopPropagation();
  ensureAudio();
  try { joyBase.setPointerCapture(e.pointerId); } catch (err) { /* noop */ }
  joyId = e.pointerId;
  joyUpdate(e);
});
joyBase.addEventListener('pointermove', e => { if (e.pointerId === joyId) { e.preventDefault(); joyUpdate(e); } });
const joyEnd = e => { if (e.pointerId === joyId) { joyId = null; joyX = 0; joyY = 0; joyKnob.style.transform = 'translate(0px,0px)'; } };
joyBase.addEventListener('pointerup', joyEnd);
joyBase.addEventListener('pointercancel', joyEnd);
joyBase.addEventListener('lostpointercapture', joyEnd);

window.addEventListener('keydown', e => {
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
  if (e.repeat) return;
  ensureAudio();
  keys.add(e.code);
  if (e.code === 'Space' || e.code === 'KeyE') { performAction(); }
  else if (e.code === 'Escape') { if (modalOpen) closeModal(); else if (placing) cancelPlacing(); }
  else if (/^Digit[1-8]$/.test(e.code)) useHotbar(Number(e.code.slice(5)) - 1);
});
window.addEventListener('keyup', e => keys.delete(e.code));
window.addEventListener('blur', () => keys.clear());

// ─────────────────────────────────────────────────────────────
//  HUD 캐시 & 기본 함수들
// ─────────────────────────────────────────────────────────────
const hudCache = {};
function setText(el, key, text) { if (hudCache[key] !== text) { hudCache[key] = text; el.textContent = text; } }
function setHtml(el, key, html) { if (hudCache[key] !== html) { hudCache[key] = html; el.innerHTML = html; } }

function toast(msg, cls = '') {
  const wrap = $('toasts');
  const d = document.createElement('div');
  d.className = 'toast ' + cls;
  d.innerHTML = msg;
  wrap.appendChild(d);
  while (wrap.children.length > 4) wrap.removeChild(wrap.firstChild);
  setTimeout(() => d.remove(), 2950);
}
function chip(ic, text, minus = false) {
  const wrap = $('gains');
  const d = document.createElement('div');
  d.className = 'gain' + (minus ? ' minus' : '');
  d.innerHTML = `${icon(ic)}<span>${text}</span>`;
  wrap.appendChild(d);
  while (wrap.children.length > 5) wrap.removeChild(wrap.firstChild);
  setTimeout(() => d.remove(), 1750);
}

function applyStats(delta) {
  for (const k of Object.keys(delta)) state.stats[k] = clamp(state.stats[k] + delta[k], 0, 100);
}
function gain(itemId, n, silent = false) {
  if (!n) return;
  state.inv[itemId] = Math.max(0, (state.inv[itemId] || 0) + n);
  if (!silent) chip(CFG.ITEM_META[itemId].icon, `${n > 0 ? '+' : ''}${n} ${CFG.ITEM_META[itemId].name}`, n < 0);
  onInvChange();
}
function canAfford(cost) { return Object.entries(cost).every(([k, v]) => (state.inv[k] || 0) >= v); }
function payCost(cost) {
  for (const [k, v] of Object.entries(cost)) {
    state.inv[k] = (state.inv[k] || 0) - v;
    chip(CFG.ITEM_META[k].icon, `-${v} ${CFG.ITEM_META[k].name}`, true);
  }
  onInvChange();
}
function onInvChange() {
  renderHotbar();
  updateGoalCard();
  save();
}

// ─────────────────────────────────────────────────────────────
//  핫바
// ─────────────────────────────────────────────────────────────
const hotbarEl = $('hotbar');
CFG.HOTBAR.forEach((h, i) => {
  const b = document.createElement('button');
  b.className = 'slot';
  b.dataset.id = h.id;
  b.innerHTML = `<span class="key">${i + 1}</span>${icon(h.id)}<span class="cnt"></span>`;
  b.addEventListener('click', () => { ensureAudio(); useHotbar(i); });
  hotbarEl.appendChild(b);
});
const slotEls = [...hotbarEl.children];

function renderHotbar() {
  CFG.HOTBAR.forEach((h, i) => {
    const el = slotEls[i];
    const cnt = el.querySelector('.cnt');
    let owned = true, num = '';
    if (h.kind === 'tool') {
      owned = !!state.tools[h.id];
      num = owned ? '' : '';
    } else {
      num = String(state.inv[h.item] || 0);
      owned = (state.inv[h.item] || 0) > 0;
    }
    cnt.textContent = num;
    el.classList.toggle('off', !owned);
    el.classList.toggle('on', state.equipped === h.id);
  });
}

function useHotbar(i) {
  const h = CFG.HOTBAR[i];
  if (!h) return;
  if (h.kind === 'tool') {
    if (!state.tools[h.id]) { toast('아직 없는 도구예요. 작업대에서 제작하세요!', 'warn'); audio.play('error'); return; }
    state.equipped = state.equipped === h.id ? null : h.id;
    hero.setTool(state.equipped);
    audio.play('click');
    renderHotbar();
    save();
  } else if (h.kind === 'food') {
    eatItem(h.item);
  } else {
    openModal('bag');
  }
}

function eatItem(itemId) {
  const meta = CFG.ITEM_META[itemId];
  if (!meta || !meta.food) return;
  if ((state.inv[itemId] || 0) <= 0) { toast(`${meta.name}이(가) 없어요`, 'warn'); audio.play('error'); return; }
  state.inv[itemId]--;
  applyStats(meta.food);
  audio.play(itemId === 'water' ? 'drink' : 'eat');
  const parts = [];
  if (meta.food.hunger) parts.push(`포만감 +${meta.food.hunger}`);
  if (meta.food.thirst) parts.push(`수분 +${meta.food.thirst}`);
  if (meta.food.sanity) parts.push(`정신력 +${meta.food.sanity}`);
  if (meta.food.health) parts.push(`체력 +${meta.food.health}`);
  toast(`${meta.name} 냠냠 — ${parts.join(', ')}`, 'good');
  particles.spawn(new THREE.Vector3(heroX, heroY + 1.6, heroZ), 0xffd98a, 5, 1.8, { upV: 2 });
  onInvChange();
  if (modalOpen === 'bag') renderModal();
}

// ─────────────────────────────────────────────────────────────
//  이동 · 타깃 판정
// ─────────────────────────────────────────────────────────────
function groundY(x, z) {
  if (CFG.onDock(x, z)) return 0.72;
  return CFG.terrainHeight(x, z);
}
function isWalkable(x, z) {
  if (CFG.onDock(x, z)) {
    for (const b of buildings) if (b.type === 'raft' && dist2(x, z, b.x, b.z) < 2.3) return false;
    return true;
  }
  const r = Math.hypot(x, z), th = Math.atan2(z, x);
  if (r / CFG.islandRadius(th) > 0.972) return false;
  if (dist2(x, z, CFG.POND.x, CFG.POND.z) < CFG.POND.r - 0.5) return false;
  for (const b of buildings) {
    if (dist2(x, z, b.x, b.z) < b.def.radius * 0.68) return false;
  }
  return true;
}
function moveHero(dx, dz) {
  if (dx === 0 && dz === 0) return false;
  if (isWalkable(heroX + dx, heroZ + dz)) { heroX += dx; heroZ += dz; return true; }
  let moved = false;
  if (isWalkable(heroX + dx, heroZ)) { heroX += dx; moved = true; }
  if (isWalkable(heroX, heroZ + dz)) { heroZ += dz; moved = true; }
  return moved;
}

function buildingNear(type, r) {
  for (const b of buildings) if (b.type === type && dist2(heroX, heroZ, b.x, b.z) < r) return b;
  return null;
}

function computeTarget() {
  let best = null, bs = 1e9;
  for (const n of nodes) {
    if (!n.active) continue;
    const d = dist2(heroX, heroZ, n.x, n.z);
    if (d > n.radius) continue;
    const s = d / n.radius;
    if (s < bs) { bs = s; best = { kind: 'node', node: n, x: n.x, z: n.z, y: n.baseY }; }
  }
  if (drift && drift.active) {
    const d = dist2(heroX, heroZ, drift.x, drift.z);
    if (d < 3.6 && d / 3.6 < bs) { bs = d / 3.6; best = { kind: 'drift', x: drift.x, z: drift.z, y: 0.1 }; }
  }
  for (const b of buildings) {
    const d = dist2(heroX, heroZ, b.x, b.z);
    const rr = b.def.radius + 1.3;
    if (d < rr && d / rr < bs) { bs = d / rr; best = { kind: 'building', b, x: b.x, z: b.z, y: b.baseY }; }
  }
  const pd = dist2(heroX, heroZ, CFG.POND.x, CFG.POND.z);
  if (pd < CFG.POND.r + 1.6) {
    const s = 0.85 + Math.max(0, pd - CFG.POND.r) * 0.15;
    if (s < bs) {
      // 연못 가장자리 방향
      const dx = heroX - CFG.POND.x, dz = heroZ - CFG.POND.z;
      const len = Math.hypot(dx, dz) || 1;
      const ex = CFG.POND.x + dx / len * (CFG.POND.r - 0.2);
      const ez = CFG.POND.z + dz / len * (CFG.POND.r - 0.2);
      bs = s; best = { kind: 'pond', x: ex, z: ez, y: CFG.POND.waterY };
    }
  }
  return best;
}

function describeTarget(t) {
  if (!t) return null;
  if (t.kind === 'pond') {
    return state.equipped === 'rod'
      ? { icon: 'rod', verb: '낚시하기', label: '연못 · 낚시' }
      : { icon: 'water', verb: '물 마시기', label: '연못 · 물' };
  }
  if (t.kind === 'drift') return { icon: 'map', verb: '표류물 열기', label: drift.name };
  if (t.kind === 'node') {
    const n = t.node;
    if (n.type === 'palm') {
      if (n.charges <= 0) return { icon: 'coconut', verb: '오늘은 다 땄어요 (내일 다시)', label: n.name };
      return { icon: 'coconut', verb: '야자 열매 · 잎 따기', label: n.name };
    }
    if (n.type === 'bush') {
      if (n.charges <= 0) return { icon: 'berry', verb: '오늘은 다 땄어요 (내일 다시)', label: n.name };
      return { icon: 'berry', verb: '열매 따기', label: n.name };
    }
    if (n.type === 'log') return { icon: 'log', verb: state.equipped === 'axe' ? '도끼로 통나무 베기' : '통나무 캐기 (맨손)', label: n.name };
    if (n.type === 'rock') return { icon: 'stone', verb: state.equipped === 'spear' ? '창으로 바위 캐기' : '바위 캐기 (맨손)', label: n.name };
  }
  if (t.kind === 'building') {
    const b = t.b;
    if (b.type === 'campfire') return { icon: 'fire', verb: state.inv.fish > 0 ? '생선 굽기' : '불멍 · 체온 회복', label: '모닥불' };
    if (b.type === 'shelter') return { icon: 'shelter', verb: '쉬기 / 잠들기', label: '야자수 쉘터' };
    if (b.type === 'workbench') return { icon: 'hammer', verb: '제작하기', label: '작업대' };
    if (b.type === 'collector') return { icon: 'collector', verb: `물 받기 (모인 물 ${b.entry.charge || 0}/3)`, label: '빗물 수집기' };
    if (b.type === 'raft') {
      return b.entry.stage >= 3
        ? { icon: 'raft', verb: '뗏목 타고 탈출하기!', label: '탈출 뗏목' }
        : { icon: 'raft', verb: `뗏목 건조 (${b.entry.stage}/3단계)`, label: '탈출 뗏목' };
    }
  }
  return null;
}

// ─────────────────────────────────────────────────────────────
//  건설 배치 (고스트)
// ─────────────────────────────────────────────────────────────
let placing = null;

function validatePlacement(type, x, z) {
  const def = CFG.BUILDINGS[type];
  if (CFG.inPond(x, z, 0.9)) return false;
  const h = CFG.terrainHeight(x, z);
  if (h < 0.42) return false;
  if (CFG.terrainSlope(x, z) > 0.6) return false;
  const r = Math.hypot(x, z), th = Math.atan2(z, x);
  if (r / CFG.islandRadius(th) > 0.92) return false;
  if (dist2(x, z, CFG.START.x, CFG.START.z) < 2.0) return false;
  if (dist2(x, z, CFG.DOCK.shore.x, CFG.DOCK.shore.z) < 4.2) return false;
  if (dist2(x, z, CFG.POND.x, CFG.POND.z) < CFG.POND.r + def.radius * 0.6 + 0.8) return false;
  for (const b of buildings) if (dist2(x, z, b.x, b.z) < def.radius * 0.8 + b.def.radius * 0.8 + 0.1) return false;
  for (const n of nodes) {
    if ((n.type === 'log' || n.type === 'rock') && !n.active) continue;
    if (dist2(x, z, n.x, n.z) < def.radius * 0.7 + (n.type === 'palm' ? 0.9 : 1.0)) return false;
  }
  return true;
}

// 캐릭터 앞쪽에서 가장 가까운 유효한 배치 위치를 찾는다 (앞 → 좌우 → 뒤 순서)
function findGhostSpot(type) {
  const dists = [3.4, 2.8, 4.2, 5.0, 3.4];
  const angles = [0, 0.5, -0.5, 1.0, -1.0, 1.6, -1.6, 2.3, -2.3, Math.PI];
  for (let di = 0; di < dists.length; di++) {
    const d = dists[di];
    const nAng = di === 4 ? [0, 0.5, -0.5, 1.0, -1.0, 1.6, -1.6, 2.3, -2.3, Math.PI] : angles.slice(0, di === 0 ? 3 : angles.length);
    for (const a of nAng) {
      const ca = Math.cos(a), sa = Math.sin(a);
      const dx = camDir.x * ca + camDir.z * sa;
      const dz = -camDir.x * sa + camDir.z * ca;
      const gx = heroX + dx * d, gz = heroZ + dz * d;
      if (validatePlacement(type, gx, gz)) return { x: gx, z: gz, valid: true };
    }
  }
  return { x: heroX + camDir.x * 3.4, z: heroZ + camDir.z * 3.4, valid: false };
}

function startPlacing(type) {
  closeModal();
  const def = CFG.BUILDINGS[type];
  const ghost = makeBuilding(type);
  ghost.traverse(o => {
    if (o.isMesh) {
      o.castShadow = false; o.receiveShadow = false;
      o.material = o.material.clone();
      o.material.transparent = true; o.material.opacity = 0.6; o.material.depthWrite = false;
    }
  });
  scene.add(ghost);
  const rg = new THREE.RingGeometry(def.radius * 0.62, def.radius * 0.72, 40);
  rg.rotateX(-Math.PI / 2);
  const ring = new THREE.Mesh(rg, new THREE.MeshBasicMaterial({ color: 0x7dff7d, transparent: true, opacity: 0.9, depthWrite: false }));
  scene.add(ring);
  placing = { type, def, ghost, ring, valid: false, x: 0, z: 0, rot: 0 };
  $('place-bar').classList.remove('hidden');
  $('place-label').textContent = `${def.name} 배치 — 이동해서 위치를 정하세요`;
  audio.play('click');
}

function updatePlacing(dt) {
  if (!placing) return;
  const spot = findGhostSpot(placing.type);
  const gx = spot.x, gz = spot.z;
  const gy = CFG.terrainHeight(gx, gz);
  const valid = spot.valid;
  placing.x = gx; placing.z = gz; placing.rot = camAzimuth; placing.valid = valid;
  placing.ghost.position.set(gx, gy, gz);
  placing.ghost.rotation.y = camAzimuth;
  placing.ring.position.set(gx, gy + 0.12, gz);
  placing.ring.material.color.setHex(valid ? 0x7dff7d : 0xff5a4a);
  placing.ring.scale.setScalar(1 + Math.sin(timeSec * 5) * 0.03);
  // 고스트 살짝 위아래
  placing.ghost.position.y = gy + Math.sin(timeSec * 3) * 0.04 + 0.04;
}

function cancelPlacing() {
  if (!placing) return;
  scene.remove(placing.ghost);
  scene.remove(placing.ring);
  placing.ghost.traverse(o => { if (o.isMesh) { o.material.dispose?.(); } });
  placing = null;
  $('place-bar').classList.add('hidden');
}

function tryPlaceConfirm() {
  if (!placing) return;
  if (!placing.valid) { toast('여기에는 지을 수 없어요. 평평한 모래·풀밭으로 이동해 보세요', 'warn'); audio.play('error'); return; }
  const def = placing.def;
  if (!canAfford(def.cost)) { toast('재료가 부족해요', 'warn'); audio.play('error'); return; }
  const { type, x, z, rot } = placing;
  payCost(def.cost);
  cancelPlacing();
  const entry = { type, x: +x.toFixed(2), z: +z.toFixed(2), rot: +rot.toFixed(3), stage: 1 };
  if (type === 'collector') entry.charge = 1;
  state.buildings.push(entry);
  addBuildingRuntime(entry, true);
  // 건설 먼지 + 효과
  particles.spawn(new THREE.Vector3(x, CFG.terrainHeight(x, z), z), 0xe8d9b0, 14, 4.5, { upV: 2.5, life: 0.8 });
  audio.play('build');
  state.statsLife.built++;
  toast(`${def.name} 완성! 🔨`, 'good');
  updateGoalCard();
  checkGoals();
  save();
}

// ─────────────────────────────────────────────────────────────
//  행동 (채집 · 건설 · 상호작용)
// ─────────────────────────────────────────────────────────────
function swing(dur, cb) {
  hero.startAction(dur);
  busyUntil = timeSec + dur * 0.92;
  if (cb) schedule(timeSec + dur * 0.58, cb);
}

function performAction() {
  if (modalOpen || sleeping || state.over || !ready) return;
  if (placing) { tryPlaceConfirm(); return; }
  if (timeSec < busyUntil) return;
  const t = computeTarget();
  if (!t) { hero.startAction(0.42); busyUntil = timeSec + 0.4; return; }
  facing = Math.atan2(t.x - heroX, t.z - heroZ);

  if (t.kind === 'pond') {
    if (state.equipped === 'rod') {
      hero.setFishing(true);
      busyUntil = timeSec + 1.7;
      schedule(timeSec + 1.55, () => {
        hero.setFishing(false);
        if (Math.random() < 0.82) {
          gain('fish', 1);
          toast('물고기를 낚았어요! 🐟', 'good');
          audio.play('pickup');
        } else {
          toast('아쉽게 놓쳤어요… 다시 도전!');
        }
        audio.play('splash');
        particles.spawn(new THREE.Vector3(t.x, CFG.POND.waterY + 0.2, t.z), 0x8fe6ff, 8, 3, { upV: 3 });
      });
    } else {
      swing(0.45, () => {
        applyStats({ thirst: 26 });
        audio.play('drink');
        chip('water', '수분 +26');
        particles.spawn(new THREE.Vector3(t.x, CFG.POND.waterY + 0.2, t.z), 0x8fe6ff, 7, 2.5, { upV: 3 });
        hero.setFishing(false);
      });
    }
    return;
  }

  if (t.kind === 'drift') {
    swing(0.55, () => openDrift());
    return;
  }

  if (t.kind === 'node') {
    const n = t.node;
    if (n.type === 'palm') {
      if (n.charges <= 0) { toast('이 야자나무는 오늘 다 땄어요. 내일 다시 열려요', 'warn'); audio.play('error'); return; }
      swing(0.5, () => {
        n.charges--; n.crownKick = 1;
        gain('coconut', 1); gain('leaf', 1);
        if (Math.random() < 0.4) gain('fiber', 1);
        audio.play('gather');
        particles.spawn(new THREE.Vector3(n.x, n.baseY + 3.5, n.z), 0x6fbf4a, 7, 3.2);
        if (n.charges === 0) toast('야자나무 열매를 다 땄어요 (내일 다시 열려요)');
      });
      return;
    }
    if (n.type === 'bush') {
      if (n.charges <= 0) { toast('이 덤불은 오늘 다 땄어요. 내일 다시 열려요', 'warn'); audio.play('error'); return; }
      swing(0.48, () => {
        n.charges--;
        gain('berry', 2); gain('fiber', 1);
        applyNodeVisual(n);
        audio.play('gather');
        particles.spawn(new THREE.Vector3(n.x, n.baseY + 0.7, n.z), 0xe8404f, 6, 2.6);
        if (n.charges === 0) toast('열매를 다 땄어요 (내일 다시 열려요)');
      });
      return;
    }
    if (n.type === 'log') {
      const axe = state.equipped === 'axe';
      swing(axe ? 0.46 : 0.56, () => {
        n.hits--;
        gain('wood', axe ? 2 : 1);
        if (Math.random() < 0.35) gain('fiber', 1);
        audio.play(axe ? 'chop2' : 'chop');
        particles.spawn(new THREE.Vector3(n.x, n.baseY + 0.7, n.z), 0xc98a4a, 7, 3.4);
        state.statsLife.chopped++;
        if (n.hits <= 0) {
          n.active = false; n.respawnDay = state.day + 2;
          applyNodeVisual(n);
          particles.spawn(new THREE.Vector3(n.x, n.baseY + 0.5, n.z), 0xa9763e, 12, 4.5);
          toast('통나무를 다 캤어요! (이틀 뒤 다시 자라요)');
        }
      });
      return;
    }
    if (n.type === 'rock') {
      const spear = state.equipped === 'spear';
      swing(0.5, () => {
        n.hits--;
        gain('stone', spear ? 2 : 1);
        audio.play('mine');
        particles.spawn(new THREE.Vector3(n.x, n.baseY + 0.8, n.z), 0xa3acb4, 7, 3.6);
        state.statsLife.mined++;
        if (n.hits <= 0) {
          n.active = false; n.respawnDay = state.day + 2;
          applyNodeVisual(n);
          particles.spawn(new THREE.Vector3(n.x, n.baseY + 0.5, n.z), 0x8e959c, 12, 4.5);
          toast('바위를 다 캤어요! (이틀 뒤 다시 자라요)');
        }
      });
      return;
    }
  }

  if (t.kind === 'building') {
    const b = t.b;
    if (b.type === 'workbench') { openModal('craft'); return; }
    if (b.type === 'shelter') { openModal('rest', { shelter: true }); return; }
    if (b.type === 'campfire') {
      if (state.inv.fish > 0) {
        swing(0.55, () => {
          state.inv.fish--; gain('cookedFish', 1, true);
          chip('cookedFish', '+1 구운 생선');
          applyStats({ warmth: 8, sanity: 4 });
          audio.play('crackle'); audio.play('pickup');
          toast('생선을 노릇하게 구웠어요! 🐟🔥', 'good');
          onInvChange();
        });
      } else {
        swing(0.5, () => {
          applyStats({ warmth: 14, sanity: 5 });
          audio.play('crackle');
          toast('모닥불 옆에서 몸을 녹였어요 🔥 (체온 +14)');
          particles.spawn(new THREE.Vector3(b.x, b.baseY + 0.8, b.z), 0xffa030, 6, 1.5, { upV: 3, grav: 1 });
        });
      }
      return;
    }
    if (b.type === 'collector') {
      if ((b.entry.charge || 0) <= 0) { toast('빗물이 아직 모이지 않았어요. 내일 아침에 다시 오세요', 'warn'); audio.play('error'); return; }
      swing(0.45, () => {
        b.entry.charge = Math.max(0, (b.entry.charge || 0) - 1);
        syncCollector(b);
        gain('water', 2);
        audio.play('drink');
        particles.spawn(new THREE.Vector3(b.x, b.baseY + 1.1, b.z), 0x5fd4ff, 6, 2);
        updateGoalCard();
      });
      return;
    }
    if (b.type === 'raft') {
      if (b.entry.stage >= 3) { triggerEscape(); return; }
      const next = CFG.BUILDINGS.raft.stages[b.entry.stage];
      if (!canAfford(next.cost)) {
        toast('뗏목 재료가 부족해요: ' + missingText(next.cost), 'warn');
        audio.play('error');
        return;
      }
      swing(0.7, () => {
        payCost(next.cost);
        b.entry.stage++;
        b.group.userData.setStage(b.entry.stage);
        b.animT = 0;
        particles.spawn(new THREE.Vector3(b.x, 0.6, b.z), 0xe8d9b0, 14, 4.5, { upV: 3 });
        audio.play('build');
        const nm = CFG.BUILDINGS.raft.stages[b.entry.stage - 1].name;
        toast(b.entry.stage >= 3 ? '🎉 탈출 뗏목 완성!! 뗏목 앞에서 행동 버튼을 눌러 탈출하세요!' : `${nm} 완성! (${b.entry.stage}/3)`, 'good');
        updateGoalCard();
        checkGoals();
        save();
      });
      return;
    }
  }
}

function missingText(cost) {
  const miss = [];
  for (const [k, v] of Object.entries(cost)) {
    const have = state.inv[k] || 0;
    if (have < v) miss.push(`${CFG.ITEM_META[k].name} ${v - have}개`);
  }
  return miss.join(', ');
}

function openDrift() {
  if (!drift || !drift.active) return;
  const v = drift.variant;
  const loot = v === 'chest' ? { canned: 2, cloth: 2, rope: 1 }
    : v === 'suitcase' ? { cloth: 2, fiber: 2, water: 1 }
    : { canned: 2, water: 2, cloth: 1 };
  for (const [k, n] of Object.entries(loot)) gain(k, n);
  audio.play('pickup');
  audio.play('build');
  particles.spawn(new THREE.Vector3(drift.x, 0.9, drift.z), 0xffe14a, 14, 4.5, { upV: 4 });
  drift.active = false;
  state.driftOpened++;
  toast(`표류물을 열었어요! ${Object.entries(loot).map(([k, n]) => `${CFG.ITEM_META[k].name} +${n}`).join(', ')}`, 'good');
  checkGoals();
  save();
}

function triggerEscape() {
  state.escaped = 1;
  audio.play('goal');
  checkGoals(true);
  openModal('ending');
  save();
}

// ─────────────────────────────────────────────────────────────
//  제작 · 목표
// ─────────────────────────────────────────────────────────────
function craft(recipeId) {
  const r = CFG.RECIPES.find(x => x.id === recipeId);
  if (!r) return;
  if (r.out.tool && state.tools[r.out.tool]) { toast('이미 가진 도구예요', 'warn'); return; }
  if (r.needsBench && !buildingNear('workbench', 4.0)) { toast('작업대 가까이에서 만들 수 있어요', 'warn'); audio.play('error'); return; }
  if (!canAfford(r.cost)) { toast('재료가 부족해요: ' + missingText(r.cost), 'warn'); audio.play('error'); return; }
  payCost(r.cost);
  if (r.out.tool) {
    state.tools[r.out.tool] = true;
    state.equipped = r.out.tool;
    hero.setTool(r.out.tool);
    toast(`${r.name}을(를) 만들었어요! 자동 장착 🔧`, 'good');
  } else {
    gain(r.out.item, 1, true);
    chip(CFG.ITEM_META[r.out.item].icon, `+1 ${r.name}`);
  }
  audio.play('build');
  particles.spawn(new THREE.Vector3(heroX, heroY + 1.3, heroZ), 0xffe14a, 8, 2.4, { upV: 2.5 });
  onInvChange();
  checkGoals();
  renderModal();
  save();
}

function goalDone(g) {
  if (g.kind === 'flag') return (state[g.key] || 0) >= g.n;
  if (g.kind === 'building') {
    const b = state.buildings.find(x => x.type === g.building);
    if (!b) return false;
    return g.stage ? (b.stage || 1) >= g.stage : true;
  }
  if (g.kind === 'tools') return g.tools.every(t => state.tools[t]);
  return false;
}

function checkGoals(silent = false) {
  let changed = false;
  while (state.goalIndex < CFG.GOALS.length && goalDone(CFG.GOALS[state.goalIndex])) {
    const g = CFG.GOALS[state.goalIndex];
    state.goalIndex++;
    changed = true;
    if (!silent) { audio.play('goal'); toast(`🎉 목표 달성! ${g.text}`, 'good'); }
  }
  updateGoalCard();
  if (changed) save();
}

function updateGoalCard() {
  const g = CFG.GOALS[state.goalIndex];
  const textEl = $('goal-text'), chipsEl = $('goal-chips');
  if (!g) {
    setText(textEl, 'goalText', '모든 목표 달성! 섬을 자유롭게 개척하세요');
    setHtml(chipsEl, 'goalChips', `<span class="gchip hint">🏝️ 자유 플레이</span>`);
    return;
  }
  setText(textEl, 'goalText', g.text);
  let html = '';
  if (g.kind === 'building') {
    const def = CFG.BUILDINGS[g.building];
    let cost = null;
    if (g.building === 'raft') {
      const rb = state.buildings.find(b => b.type === 'raft');
      const st = rb ? rb.stage : 0;
      if (st < 3) cost = def.stages[st].cost;
    } else cost = def.cost;
    if (cost) {
      for (const [k, v] of Object.entries(cost)) {
        const have = state.inv[k] || 0;
        html += `<span class="gchip ${have >= v ? 'done' : ''}">${icon(CFG.ITEM_META[k].icon)}${Math.min(have, 99)}/${v}</span>`;
      }
    }
  } else if (g.kind === 'tools') {
    for (const t of g.tools) {
      const r = CFG.RECIPES.find(x => x.out.tool === t);
      html += `<span class="gchip ${state.tools[t] ? 'done' : ''}">${icon(r.icon)}${r.name}${state.tools[t] ? ' ✓' : ''}</span>`;
    }
    if (!state.tools.axe || !state.tools.spear) html += `<span class="gchip hint">작업대에서 제작</span>`;
  } else if (g.kind === 'flag') {
    const hint = g.id === 'drift' ? '해변에 떠밀려 온 표류물을 찾아 열어 보세요' : g.id === 'escape' ? '뗏목 앞에서 행동 버튼!' : '';
    if (hint) html += `<span class="gchip hint">${hint}</span>`;
  }
  setHtml(chipsEl, 'goalChips', html);
}

// ─────────────────────────────────────────────────────────────
//  모달
// ─────────────────────────────────────────────────────────────
let modalOpen = null;
let modalOpts = {};
let confirmNewGame = false;

function openModal(kind, opts = {}) {
  modalOpen = kind; modalOpts = opts; confirmNewGame = false;
  $('modal-backdrop').classList.remove('hidden');
  $('modal-body').scrollTop = 0;
  renderModal();
  audio.play('click');
}
function closeModal() {
  if (!modalOpen) return;
  modalOpen = null;
  $('modal-backdrop').classList.add('hidden');
}
function costChipsHtml(cost) {
  let h = '';
  for (const [k, v] of Object.entries(cost)) {
    const have = state.inv[k] || 0;
    h += `<span class="cost ${have >= v ? 'ok' : 'no'}">${icon(CFG.ITEM_META[k].icon)}${CFG.ITEM_META[k].name} ${have}/${v}</span>`;
  }
  return h;
}

function renderModal() {
  const title = $('modal-title'), body = $('modal-body');
  if (!modalOpen) return;
  const nearBench = !!buildingNear('workbench', 4.0);

  if (modalOpen === 'bag') {
    title.textContent = '가방';
    let h = '<div class="bag-grid">';
    const order = ['wood', 'stone', 'leaf', 'fiber', 'rope', 'cloth', 'berry', 'coconut', 'fish', 'cookedFish', 'canned', 'water'];
    for (const id of order) {
      const n = state.inv[id] || 0;
      const meta = CFG.ITEM_META[id];
      h += `<div class="bag-item">${icon(meta.icon)}<span class="bn">${meta.name}</span><span class="bc">${n}</span>${meta.food ? `<button class="btn sm" data-act="eat:${id}" ${n <= 0 ? 'disabled' : ''}>먹기</button>` : ''}</div>`;
    }
    h += '</div>';
    h += '<div class="sec-title">도구</div>';
    const toolInfo = [['axe', '돌도끼', '벌목 시 목재 2배'], ['spear', '창', '채석 시 돌 2배'], ['rod', '낚싯대', '연못에서 낚시'], ['torch', '횃불', '밤길·동굴을 밝힘']];
    for (const [id, nm, desc] of toolInfo) {
      const owned = !!state.tools[id];
      const on = state.equipped === id;
      h += `<div class="card"><svg class="big-ic"><use href="#i-${id}"></use></svg><div class="info"><div class="name">${nm}</div><div class="desc">${desc}</div></div><div class="side">${owned ? `<button class="btn sm ${on ? 'ghost' : ''}" data-act="equip:${id}">${on ? '장착 해제' : '장착'}</button>` : `<span class="tags-line warn">미보유</span>`}</div></div>`;
    }
    h += `<div class="muted-note" style="margin-top:6px">음식과 물은 핫바(4·5·6번)에서도 바로 먹을 수 있어요. 횃불·도끼 등은 핫바 1·2·3·8번으로 장착합니다.</div>`;
    body.innerHTML = h;
    return;
  }

  if (modalOpen === 'craft') {
    title.textContent = '제작';
    let h = '';
    for (const r of CFG.RECIPES) {
      const ownedTool = r.out.tool && state.tools[r.out.tool];
      const affordable = canAfford(r.cost);
      const benchOk = !r.needsBench || nearBench;
      const can = affordable && benchOk && !ownedTool;
      h += `<div class="card"><svg class="big-ic"><use href="#i-${r.icon}"></use></svg><div class="info"><div class="name">${r.name}</div><div class="desc">${r.desc}</div><div class="costs">${costChipsHtml(r.cost)}</div>${r.needsBench && !nearBench ? `<div class="tags-line warn">작업대 가까이에서 제작할 수 있어요</div>` : ''}</div><div class="side">${ownedTool ? `<span class="tags-line">보유 중 ✓</span>` : `<button class="btn sm" data-act="craft:${r.id}" ${can ? '' : 'disabled'}>제작</button>`}</div></div>`;
    }
    h += `<div class="muted-note">섬유는 열매 덤불·야자나무·통나무에서 얻고, 천·밧줄은 표류물에서도 나와요.</div>`;
    body.innerHTML = h;
    return;
  }

  if (modalOpen === 'build') {
    title.textContent = '건설';
    let h = '';
    for (const type of CFG.BUILD_ORDER) {
      const def = CFG.BUILDINGS[type];
      let built = false, cost = def.cost, note = '', btnLabel = '짓기', complete = false, canBuild = true;
      if (type === 'raft') {
        const rb = state.buildings.find(b => b.type === 'raft');
        const st = rb ? rb.stage : 0;
        if (st >= 3) { complete = true; }
        else { cost = def.stages[st].cost; btnLabel = st === 0 ? '1단계 짓기' : `${st + 1}단계 짓기`; note = `진행 ${st}/3단계 · 부두 끝(남서쪽 해안)에서 건조`; }
      } else {
        built = state.buildings.some(b => b.type === type);
        if (built) complete = true;
      }
      const affordable = canAfford(cost);
      canBuild = !complete && affordable;
      h += `<div class="card"><svg class="big-ic"><use href="#i-${def.icon}"></use></svg><div class="info"><div class="name">${def.name}</div><div class="desc">${def.desc}${note ? ' · ' + note : ''}</div><div class="costs">${complete ? '' : costChipsHtml(cost)}</div></div><div class="side">${complete ? `<span class="tags-line">${type === 'raft' ? '완성 ✓ 탈출 가능!' : '건설 완료 ✓'}</span>` : `<button class="btn sm" data-act="build:${type}" ${canBuild ? '' : 'disabled'}>${btnLabel}</button>`}</div></div>`;
    }
    h += `<div class="muted-note">건물은 캐릭터 앞쪽에 미리 보기로 나타나요. 이동해서 자리를 잡고 <b>설치</b>를 누르세요.</div>`;
    body.innerHTML = h;
    return;
  }

  if (modalOpen === 'rest') {
    title.textContent = '휴식';
    const hasShelter = modalOpts.shelter || !!buildingNear('shelter', 3.6);
    const s = state.stats;
    let h = `<div class="kv"><span>스태미나</span><b>${Math.round(s.stamina)} / 100</b></div><div class="kv"><span>체력</span><b>${Math.round(s.health)} / 100</b></div><div class="kv"><span>정신력</span><b>${Math.round(s.sanity)} / 100</b></div><div style="height:8px"></div>`;
    if (hasShelter) {
      h += `<button class="opt-btn" data-act="sleep">${icon('rest')}<div><div>잠들기 — 다음 날 아침까지</div><div class="od">스태미나·체력 회복, 정신력 안정. 밤새 포만감·수분이 조금 줄어요</div></div></button>`;
    }
    h += `<button class="opt-btn" data-act="rest">${icon('shelter')}<div><div>잠깐 쉬기 — 스태미나 +28</div><div class="od">약 40분이 지나요. 정신력 +6, 체력 +4</div></div></button>`;
    if (!hasShelter) h += `<div class="muted-note">야자수 쉘터를 지으면 밤새 푹 잘 수 있어요.</div>`;
    body.innerHTML = h;
    return;
  }

  if (modalOpen === 'menu') {
    title.textContent = '설정';
    let h = '';
    h += `<div class="kv"><span>생존 일수</span><b>DAY ${state.day}</b></div>`;
    h += `<div class="kv"><span>지은 건물</span><b>${state.buildings.length}개</b></div>`;
    h += `<div class="kv"><span>벌목 / 채석</span><b>${state.statsLife.chopped} / ${state.statsLife.mined}회</b></div>`;
    h += `<div style="height:8px"></div>`;
    h += `<button class="opt-btn" data-act="toggle-sound">${icon(state.muted ? 'mute' : 'sound')}<div><div>${state.muted ? '소리 켜기' : '소리 끄기'}</div><div class="od">파도·벌목·모닥불 등 모든 효과음</div></div></button>`;
    h += `<button class="opt-btn" data-act="save">${icon('check')}<div><div>지금 저장하기</div><div class="od">자동 저장도 5초마다 된답니다</div></div></button>`;
    h += `<button class="opt-btn" data-act="newgame">${icon('house')}<div><div>${confirmNewGame ? '정말 처음부터? 한 번 더 누르세요!' : '무인도에 다시 불시착 (처음부터)'}</div><div class="od">모든 진행을 지우고 DAY 1로 돌아가요</div></div></button>`;
    h += `<div class="sec-title">조작 방법</div>`;
    h += `<div class="muted-note">· PC: <b>WASD / 방향키</b> 이동 · <b>스페이스·E</b> 행동 · <b>1~8</b> 핫바 · <b>드래그</b> 카메라 회전 · <b>휠</b> 확대/축소<br>· 모바일: 왼쪽 <b>조이스틱</b> 이동 · 오른쪽 <b>행동</b> 버튼 · 한 손가락 드래그 회전 · 두 손가락 핀치 확대</div>`;
    h += `<div class="sec-title">게임 정보</div><div class="muted-note">무인도에서 살아남기 (SURVIVAL ISLAND : THE LAST CASTAWAY) · V0.2 · Three.js 3D 쿼터뷰 생존·건설 웹게임</div>`;
    body.innerHTML = h;
    if (confirmNewGame) body.querySelector('[data-act="newgame"]').classList.add('danger');
    return;
  }

  if (modalOpen === 'gameover') {
    title.textContent = '조난';
    body.innerHTML = `<div class="big-result"><div class="br-ic">💀</div><h3>무인도에서 쓰러졌어요…</h3><p>${state.day}일 동안 버텼어요. 다음에는 모닥불과 쉘터를 더 일찍 지어 보세요!</p></div><button class="btn" data-act="newgame-now" style="width:100%;padding:10px">🏝️ 다시 도전하기</button>`;
    return;
  }

  if (modalOpen === 'ending') {
    title.textContent = '탈출 성공!';
    body.innerHTML = `<div class="big-result"><div class="br-ic">⛵</div><h3>뗏목을 타고 섬을 떠났어요!</h3><p>DAY ${state.day} — 지은 건물 ${state.buildings.length}개, 표류물 ${state.driftOpened}개를 열고 무사히 탈출했어요.<br>섬에서의 모험은 계속 이어갈 수 있어요.</p></div><button class="btn" data-act="continue" style="width:100%;padding:10px">🏝️ 계속 탐험하기</button>`;
    return;
  }
}

$('modal-body').addEventListener('click', e => {
  const btn = e.target.closest('[data-act]');
  if (!btn || btn.disabled) return;
  ensureAudio();
  const [act, arg] = btn.dataset.act.split(':');
  if (act === 'eat') { eatItem(arg); }
  else if (act === 'equip') {
    state.equipped = state.equipped === arg ? null : arg;
    hero.setTool(state.equipped);
    renderHotbar(); renderModal(); save(); audio.play('click');
  } else if (act === 'craft') { craft(arg); }
  else if (act === 'build') {
    const type = arg;
    if (type === 'raft') { buildRaftFromMenu(); return; }
    if (!canAfford(CFG.BUILDINGS[type].cost)) { toast('재료가 부족해요', 'warn'); return; }
    startPlacing(type);
  }
  else if (act === 'sleep') { sleepThroughNight(); }
  else if (act === 'rest') { doRest(); }
  else if (act === 'toggle-sound') {
    state.muted = !state.muted; audio.setMuted(state.muted);
    $('btn-mute').innerHTML = icon(state.muted ? 'mute' : 'sound');
    renderModal(); save();
  }
  else if (act === 'save') { save(); toast('저장했어요 💾', 'good'); }
  else if (act === 'newgame') {
    if (!confirmNewGame) { confirmNewGame = true; renderModal(); }
    else newGame();
  }
  else if (act === 'newgame-now') { newGame(); }
  else if (act === 'continue') { closeModal(); toast('섬 생활을 이어갑니다 🏝️', 'good'); }
});

function buildRaftFromMenu() {
  if (dist2(heroX, heroZ, CFG.DOCK.raft.x, CFG.DOCK.raft.z) > 8.5) {
    toast('뗏목은 남서쪽 부두 끝에서 건조해야 해요. 미니맵의 부두로 이동하세요!', 'warn');
    audio.play('error');
    return;
  }
  const st0 = CFG.BUILDINGS.raft.stages[0];
  if (!canAfford(st0.cost)) { toast('재료가 부족해요: ' + missingText(st0.cost), 'warn'); audio.play('error'); return; }
  payCost(st0.cost);
  closeModal();
  const rot = Math.atan2(CFG.DOCK.dir.x, CFG.DOCK.dir.z);
  const entry = { type: 'raft', x: +CFG.DOCK.raft.x.toFixed(2), z: +CFG.DOCK.raft.z.toFixed(2), rot: +rot.toFixed(3), stage: 1 };
  state.buildings.push(entry);
  addBuildingRuntime(entry, true);
  state.statsLife.built++;
  audio.play('build');
  particles.spawn(new THREE.Vector3(entry.x, 0.6, entry.z), 0xe8d9b0, 16, 4.5, { upV: 3 });
  toast('뗏목 뼈대 완성! (1/3) — 뗏목 앞에서 행동 버튼으로 다음 단계를 지으세요', 'good');
  updateGoalCard(); checkGoals(); save();
}

function doRest() {
  if (timeSec < busyUntil) return;
  applyStats({ stamina: 28, sanity: 6, health: 4, hunger: -1.5, thirst: -2 });
  state.hour += 0.65;
  if (state.hour >= 24) { state.hour -= 24; advanceDay(); }
  closeModal();
  audio.play('sleep');
  toast('잠깐 쉬었어요 — 스태미나 +28 💤', 'good');
  forceAtmoSoon();
  save();
}

function sleepThroughNight() {
  if (sleeping) return;
  sleeping = true;
  closeModal();
  $('fader').classList.add('on');
  audio.play('sleep');
  setTimeout(() => {
    applyStats({ hunger: -20, thirst: -24, stamina: 100, health: 30, sanity: 22, warmth: 35 });
    state.stats.hunger = Math.max(8, state.stats.hunger);
    state.stats.thirst = Math.max(8, state.stats.thirst);
    state.stats.stamina = 100;
    state.hour = 6.4;
    advanceDay();
    save();
    toast(`☀️ DAY ${state.day} 아침 — 오늘 날씨는 '${CFG.WEATHER[state.weather].name}'. 해변에 새 표류물이 떠밀려 왔어요!`, 'good');
    audio.play('day');
    $('fader').classList.remove('on');
    setTimeout(() => { sleeping = false; }, 520);
  }, 620);
}

// ─────────────────────────────────────────────────────────────
//  날짜 진행 · 날씨
// ─────────────────────────────────────────────────────────────
function advanceDay() {
  state.day++;
  state.statsLife.days = state.day;
  const r = Math.random();
  state.weather = r < 0.56 ? 'sunny' : r < 0.78 ? 'cloudy' : 'rain';
  for (const n of nodes) {
    if (n.type === 'bush' || n.type === 'palm') n.charges = n.maxCharges;
    if ((n.type === 'log' || n.type === 'rock') && !n.active && n.respawnDay && n.respawnDay <= state.day) {
      n.active = true; n.hits = n.maxHits; n.respawnDay = 0;
    }
    applyNodeVisual(n);
  }
  for (const b of buildings) {
    if (b.type === 'collector') {
      b.entry.charge = Math.min(3, (b.entry.charge || 0) + (state.weather === 'rain' ? 2 : 1));
      syncCollector(b);
    }
  }
  spawnDrift();
  forceAtmo();
  updateGoalCard();
}

// ─────────────────────────────────────────────────────────────
//  저장 / 불러오기 / 새 게임
// ─────────────────────────────────────────────────────────────
let saveTimer = 0;
function save() {
  try {
    state.nodes = nodes.map(n => n.type === 'palm' || n.type === 'bush'
      ? { a: 1, h: 1, c: n.charges, r: 0 }
      : { a: n.active ? 1 : 0, h: n.hits, c: 0, r: n.respawnDay || 0 });
    state.hero = { x: +heroX.toFixed(2), z: +heroZ.toFixed(2), rot: +facing.toFixed(2) };
    state.savedAt = Date.now();
    localStorage.setItem(CFG.SAVE_KEY, JSON.stringify(state));
  } catch (e) { /* 저장 공간 부족 등은 무시 */ }
}

function newGame() {
  try { localStorage.removeItem(CFG.SAVE_KEY); } catch (e) { /* noop */ }
  for (const b of buildings) { scene.remove(b.group); b.tagEl?.remove(); }
  buildings.length = 0;
  cancelPlacing();
  state = CFG.newState();
  state.weather = 'sunny';
  // 노드 초기화
  for (const n of nodes) {
    n.active = true;
    if (n.type === 'palm' || n.type === 'bush') n.charges = n.maxCharges;
    else { n.hits = n.maxHits; n.respawnDay = 0; }
    applyNodeVisual(n);
  }
  heroX = CFG.START.x; heroZ = CFG.START.z; heroY = CFG.terrainHeight(heroX, heroZ); facing = Math.PI;
  hero.setTool(null); hero.setFishing(false);
  state.equipped = null;
  spawnDrift();
  forceAtmo();
  renderHotbar(); updateGoalCard();
  closeModal();
  busyUntil = 0;
  toast('새로운 무인도 생활을 시작합니다! 🏝️', 'good');
  audio.play('day');
  save();
}

function triggerGameOver() {
  if (state.over || modalOpen === 'gameover') return;
  audio.play('error');
  try { localStorage.removeItem(CFG.SAVE_KEY); } catch (e) { /* noop */ }
  openModal('gameover');
}

// ─────────────────────────────────────────────────────────────
//  하늘/날씨 갱신
// ─────────────────────────────────────────────────────────────
let atmoHour = -99, atmoWeather = '';
function forceAtmo() {
  world.updateAtmosphere(state.hour % 24, state.weather, timeSec);
  atmoHour = state.hour; atmoWeather = state.weather;
  audio.setRain(state.weather === 'rain' ? 1 : 0);
}
const forceAtmoSoon = () => { atmoHour = -99; };

// ─────────────────────────────────────────────────────────────
//  미니맵
// ─────────────────────────────────────────────────────────────
const mmCanvas = $('minimap');
const mmCtx = mmCanvas.getContext('2d');
let mmSize = 0;
function sizeMinimap() {
  const r = $('minimap-wrap').getBoundingClientRect();
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  mmSize = Math.max(96, Math.round(r.width * dpr));
  mmCanvas.width = mmSize; mmCanvas.height = mmSize;
}
function drawMinimap() {
  if (!mmSize) return;
  const c = mmCtx, S = mmSize, cx = S / 2, cy = S / 2;
  const scale = (S * 0.47) / 34;
  const px = x => cx + x * scale, pz = z => cy + z * scale;
  c.clearRect(0, 0, S, S);
  const g = c.createRadialGradient(cx, cy, S * 0.08, cx, cy, S * 0.56);
  g.addColorStop(0, '#33a8ba'); g.addColorStop(0.62, '#177a92'); g.addColorStop(1, '#0a4359');
  c.fillStyle = g; c.fillRect(0, 0, S, S);
  const poly = (mul, fill) => {
    c.beginPath();
    for (let i = 0; i <= 72; i++) {
      const th = i / 72 * Math.PI * 2;
      const R = CFG.islandRadius(th) * mul;
      const X = px(Math.cos(th) * R), Z = pz(Math.sin(th) * R);
      if (i === 0) c.moveTo(X, Z); else c.lineTo(X, Z);
    }
    c.closePath(); c.fillStyle = fill; c.fill();
  };
  poly(0.98, '#a8e0d2');
  poly(0.95, '#f3d794');
  poly(0.69, '#7cc35a');
  // 북쪽 절벽 언덕
  c.fillStyle = '#8f887b';
  c.beginPath(); c.ellipse(px(1.5), pz(-14.5), 8.2 * scale, 4.6 * scale, 0, 0, Math.PI * 2); c.fill();
  c.fillStyle = '#948d80';
  c.beginPath(); c.ellipse(px(-9), pz(-9), 4.5 * scale, 3.8 * scale, 0, 0, Math.PI * 2); c.fill();
  c.beginPath(); c.ellipse(px(10), pz(-10), 4.2 * scale, 3.6 * scale, 0, 0, Math.PI * 2); c.fill();
  // 연못
  c.fillStyle = '#3cc9dc';
  c.beginPath(); c.arc(px(CFG.POND.x), pz(CFG.POND.z), CFG.POND.r * scale, 0, Math.PI * 2); c.fill();
  c.strokeStyle = 'rgba(255,255,255,.65)'; c.lineWidth = S * 0.008; c.stroke();
  // 부두
  c.strokeStyle = '#c9964e'; c.lineWidth = S * 0.024; c.lineCap = 'round';
  c.beginPath(); c.moveTo(px(CFG.DOCK.shore.x), pz(CFG.DOCK.shore.z)); c.lineTo(px(CFG.DOCK.end.x), pz(CFG.DOCK.end.z)); c.stroke();
  // 야자나무
  c.fillStyle = '#2c7631';
  for (const n of nodes) if (n.type === 'palm') { c.beginPath(); c.arc(px(n.x), pz(n.z), S * 0.016, 0, 6.3); c.fill(); }
  // 표류물
  if (drift && drift.active) {
    c.fillStyle = '#ffe14a'; c.strokeStyle = '#5a3a00'; c.lineWidth = S * 0.01;
    c.beginPath(); c.arc(px(drift.x), pz(drift.z), S * 0.03, 0, 6.3); c.fill(); c.stroke();
  }
  // 건물
  const bcol = { campfire: '#ff8a2a', shelter: '#b8763a', workbench: '#ffd34a', collector: '#4fc8ff', raft: '#ffffff' };
  for (const b of buildings) {
    c.fillStyle = bcol[b.type] || '#fff'; c.strokeStyle = '#2a1608'; c.lineWidth = S * 0.012;
    c.beginPath(); c.arc(px(b.x), pz(b.z), S * 0.032, 0, 6.3); c.fill(); c.stroke();
  }
  // 카메라 시야 부채꼴
  const hx = px(heroX), hz = pz(heroZ);
  const ca = Math.atan2(camDir.x, camDir.z);
  c.save();
  c.translate(hx, hz);
  c.rotate(-ca);
  const cg = c.createLinearGradient(0, 0, 0, -S * 0.3);
  cg.addColorStop(0, 'rgba(255,255,255,.38)'); cg.addColorStop(1, 'rgba(255,255,255,0)');
  c.fillStyle = cg;
  c.beginPath(); c.moveTo(0, 0); c.arc(0, 0, S * 0.3, -Math.PI / 2 - 0.52, -Math.PI / 2 + 0.52); c.closePath(); c.fill();
  c.restore();
  // 플레이어 화살표
  const fx = Math.sin(hero.state.yaw), fz = Math.cos(hero.state.yaw);
  const rx = -fz, rz = fx, s = S * 0.05;
  c.beginPath();
  c.moveTo(hx + fx * s * 1.35, hz + fz * s * 1.35);
  c.lineTo(hx - fx * s * 0.7 + rx * s * 0.85, hz - fz * s * 0.7 + rz * s * 0.85);
  c.lineTo(hx - fx * s * 0.3, hz - fz * s * 0.3);
  c.lineTo(hx - fx * s * 0.7 - rx * s * 0.85, hz - fz * s * 0.7 - rz * s * 0.85);
  c.closePath();
  c.fillStyle = '#ffe14a'; c.strokeStyle = '#3a2208'; c.lineWidth = S * 0.016; c.fill(); c.stroke();
}

// ─────────────────────────────────────────────────────────────
//  월드 태그 (3D → 화면 투영)
// ─────────────────────────────────────────────────────────────
const projV = new THREE.Vector3();
function projectTo(x, y, z) {
  projV.set(x, y, z).project(camera);
  if (projV.z > 1 || projV.z < -1) return null;
  const w = window.innerWidth, h = window.innerHeight;
  const sx = (projV.x * 0.5 + 0.5) * w, sy = (-projV.y * 0.5 + 0.5) * h;
  if (sx < -60 || sx > w + 60 || sy < -40 || sy > h + 40) return null;
  return { x: sx, y: sy };
}
function setTag(el, x, y, z, hot, visible = true) {
  if (!el) return;
  if (!visible) { if (el.style.display !== 'none') el.style.display = 'none'; return; }
  const p = projectTo(x, y, z);
  if (!p) { el.style.display = 'none'; return; }
  if (el.style.display !== 'flex') el.style.display = 'flex';
  el.style.transform = `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px) translate(-50%, -100%)`;
  if (hot !== el.classList.contains('hot')) el.classList.toggle('hot', !!hot);
}
function updateLabels() {
  for (const n of nodes) {
    const near = n.active && dist2(heroX, heroZ, n.x, n.z) < 22;
    const hot = !!(target && target.kind === 'node' && target.node === n);
    if (n.type === 'palm' || n.type === 'bush') {
      if (n.subEl) {
        const sub = n.charges > 0 ? `×${n.charges}` : '오늘 완료';
        if (n.subEl.textContent !== sub) n.subEl.textContent = sub;
      }
    }
    setTag(n.tagEl, n.x, n.anchorY, n.z, hot, near);
  }
  if (drift) {
    const near = drift.active && dist2(heroX, heroZ, drift.x, drift.z) < 24;
    setTag(drift.tagEl, drift.x, 1.35, drift.z, !!(target && target.kind === 'drift'), near);
  }
  for (const b of buildings) {
    const near = dist2(heroX, heroZ, b.x, b.z) < 22;
    const th = { campfire: 2.4, shelter: 4.6, workbench: 3.0, collector: 2.9, raft: 4.2 }[b.type] || 2.6;
    setTag(b.tagEl, b.x, b.baseY + th, b.z, !!(target && target.kind === 'building' && target.b === b), near);
  }
  const pd = dist2(heroX, heroZ, CFG.POND.x, CFG.POND.z);
  setTag(pondTag, CFG.POND.x, CFG.POND.waterY + 1.0, CFG.POND.z + CFG.POND.r - 0.4, !!(target && target.kind === 'pond'), pd < 24);
}

// ─────────────────────────────────────────────────────────────
//  타깃 링
// ─────────────────────────────────────────────────────────────
const ringGeo = new THREE.TorusGeometry(1, 0.055, 8, 40);
ringGeo.rotateX(Math.PI / 2);
const targetRing = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: 0xffe27a, transparent: true, opacity: 0.9, depthWrite: false }));
targetRing.visible = false;
scene.add(targetRing);

function updateTargetRing(dt) {
  if (!target || placing) { targetRing.visible = false; return; }
  let x = target.x, z = target.z, y = target.y, r = 1.2;
  if (target.kind === 'node') {
    const n = target.node;
    y = n.baseY; r = n.type === 'palm' ? 0.85 : n.type === 'log' ? 1.55 : n.type === 'rock' ? 1.25 : 1.05;
  } else if (target.kind === 'building') {
    y = target.b.baseY; r = target.b.def.radius * 0.72;
  } else if (target.kind === 'drift') { y = 0.05; r = 1.15; }
  else if (target.kind === 'pond') { y = CFG.POND.waterY + 0.05; r = 1.05; }
  targetRing.visible = true;
  targetRing.position.set(x, y + 0.1, z);
  const s = r * (1 + Math.sin(timeSec * 4.5) * 0.045);
  targetRing.scale.set(s, s, 1);
  targetRing.rotation.y += dt * 1.2;
  targetRing.material.opacity = 0.72 + Math.sin(timeSec * 5) * 0.2;
}

// ─────────────────────────────────────────────────────────────
//  하단 UI 갱신 (HUD)
// ─────────────────────────────────────────────────────────────
const statEls = {};
document.querySelectorAll('.stat').forEach(el => {
  statEls[el.dataset.k] = { el, fill: el.querySelector('.fill'), val: el.querySelector('.s-val'), last: -1 };
});
const weatherUse = $('weather-ic').querySelector('use');
const dayLabel = $('day-label'), timeLabel = $('time-label'), weatherLabel = $('weather-label');
const hintEl = $('action-hint'), hintTxt = $('action-hint-txt'), hintUse = hintEl.querySelector('use');
const actionBtn = $('btn-action');

function updateHud() {
  for (const k of Object.keys(statEls)) {
    const v = Math.round(state.stats[k]);
    const s = statEls[k];
    if (s.last !== v) {
      s.last = v;
      s.fill.style.width = clamp(v, 0, 100) + '%';
      s.val.textContent = String(v);
    }
    const low = v < 25;
    if (s.el.classList.contains('low') !== low) s.el.classList.toggle('low', low);
  }
  setText(dayLabel, 'day', `DAY ${state.day}`);
  const ts = fmtTime(state.hour % 24);
  setText(timeLabel, 'time', ts);
  const wm = CFG.WEATHER[state.weather];
  setText(weatherLabel, 'weather', wm.name);
  const wHref = `#i-${wm.icon}`;
  if (hudCache.wHref !== wHref) { hudCache.wHref = wHref; weatherUse.setAttribute('href', wHref); }

  // 행동 힌트
  let hint = null;
  if (placing) hint = { icon: 'hammer', verb: placing.valid ? '여기를 눌러 설치!' : '평평한 곳으로 이동' };
  else if (state.over) hint = null;
  else hint = describeTarget(target);
  actionBtn.classList.toggle('ready', !!hint);
  hintEl.classList.toggle('off', !hint);
  if (hint) {
    setText(hintTxt, 'hintTxt', hint.verb);
    const hh = `#i-${hint.icon}`;
    if (hudCache.hintIcon !== hh) { hudCache.hintIcon = hh; hintUse.setAttribute('href', hh); }
  } else {
    setText(hintTxt, 'hintTxt', '둘러보기');
    if (hudCache.hintIcon !== '#i-pin') { hudCache.hintIcon = '#i-pin'; hintUse.setAttribute('href', '#i-pin'); }
  }
}

// ─────────────────────────────────────────────────────────────
//  버튼 바인딩
// ─────────────────────────────────────────────────────────────
actionBtn.addEventListener('click', () => { ensureAudio(); performAction(); });
actionBtn.addEventListener('pointerdown', () => actionBtn.classList.add('pressed'));
['pointerup', 'pointercancel', 'pointerleave'].forEach(ev => actionBtn.addEventListener(ev, () => actionBtn.classList.remove('pressed')));

document.querySelectorAll('.mbtn[data-modal]').forEach(b => {
  b.addEventListener('click', () => { ensureAudio(); openModal(b.dataset.modal); });
});
$('btn-rest').addEventListener('click', () => { ensureAudio(); openModal('rest', { shelter: !!buildingNear('shelter', 3.6) }); });
$('btn-menu').addEventListener('click', () => { ensureAudio(); openModal('menu'); });
$('btn-mute').addEventListener('click', () => {
  ensureAudio();
  state.muted = !state.muted;
  audio.setMuted(state.muted);
  $('btn-mute').innerHTML = icon(state.muted ? 'mute' : 'sound');
  save();
});
$('modal-close').addEventListener('click', closeModal);
$('modal-backdrop').addEventListener('click', e => { if (e.target === $('modal-backdrop') && modalOpen !== 'gameover') closeModal(); });
$('btn-place-ok').addEventListener('click', () => { ensureAudio(); tryPlaceConfirm(); });
$('btn-place-cancel').addEventListener('click', cancelPlacing);

// ─────────────────────────────────────────────────────────────
//  카메라 · 리사이즈
// ─────────────────────────────────────────────────────────────
const camDir = new THREE.Vector3(0, 0, -1);
const camRight = new THREE.Vector3(1, 0, 0);
let camAzimuth = 0.28;

function setupCamera() {
  const w = window.innerWidth, h = window.innerHeight;
  const aspect = w / h;
  const portrait = aspect < 0.8;
  camera.fov = portrait ? 56 : 46;
  camera.aspect = aspect;
  camera.updateProjectionMatrix();
  const dist = portrait ? 28 : 24;
  const polar = portrait ? 0.82 : 0.86;
  const az = 0.30;
  const ty = heroY + 1.3;
  controls.target.set(heroX, ty, heroZ);
  camera.position.set(
    heroX + dist * Math.sin(polar) * Math.sin(az),
    ty + dist * Math.cos(polar),
    heroZ + dist * Math.sin(polar) * Math.cos(az)
  );
  camera.lookAt(controls.target);
  controls.update();
}
let resizeRaf = 0;
function onResize() {
  cancelAnimationFrame(resizeRaf);
  resizeRaf = requestAnimationFrame(() => {
    const w = window.innerWidth, h = window.innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.fov = camera.aspect < 0.8 ? 56 : 46;
    camera.updateProjectionMatrix();
    sizeMinimap();
  });
}
window.addEventListener('resize', onResize);

// ─────────────────────────────────────────────────────────────
//  메인 스텝
// ─────────────────────────────────────────────────────────────
const followVec = new THREE.Vector3();
const tmpVec = new THREE.Vector3();
let mmTimer = 0;
let movingNow = false;

function updateMovement(dt) {
  let ix = 0, iy = 0;
  if (keys.has('KeyW') || keys.has('ArrowUp')) iy += 1;
  if (keys.has('KeyS') || keys.has('ArrowDown')) iy -= 1;
  if (keys.has('KeyD') || keys.has('ArrowRight')) ix += 1;
  if (keys.has('KeyA') || keys.has('ArrowLeft')) ix -= 1;
  ix += joyX; iy += joyY;
  const len = Math.hypot(ix, iy);
  movingNow = false;
  if (len > 0.08) {
    if (len > 1) { ix /= len; iy /= len; }
    // 카메라 기준 이동 방향
    let dx = camDir.x * iy + camRight.x * ix;
    let dz = camDir.z * iy + camRight.z * ix;
    const dl = Math.hypot(dx, dz) || 1;
    const spd = (state.stats.stamina < 4 ? 3.2 : 5.4) * Math.min(1, len);
    const step = spd * dt;
    const moved = moveHero(dx / dl * step, dz / dl * step);
    if (moved) {
      movingNow = true;
      facing = Math.atan2(dx, dz);
    }
  }
  // 지면 높이 보간
  const gy = groundY(heroX, heroZ);
  heroY += (gy - heroY) * Math.min(1, dt * 12);
  hero.root.position.set(heroX, heroY, heroZ);
  hero.setYaw(facing, dt);
  hero.update(dt, timeSec, { moving: movingNow, speed: 5.4, night: world.sky.night });
}

function updateSim(dt) {
  // 시간
  state.hour += dt / CFG.DAY_SECONDS * 24;
  if (state.hour >= 24) {
    state.hour -= 24;
    advanceDay();
    toast(`🌅 DAY ${state.day} — 오늘 날씨는 '${CFG.WEATHER[state.weather].name}'`, 'good');
    audio.play('day');
  }
  // 생존 수치
  const st = state.stats;
  const night = world.sky.night;
  const nearFire = !!buildingNear('campfire', 4.8);
  const inShelter = !!buildingNear('shelter', 3.8);
  st.stamina += (movingNow ? -1.7 : 8.0) * dt;
  st.hunger -= (0.075 + (movingNow ? 0.02 : 0)) * dt * (state.weather === 'rain' ? 0.95 : 1);
  st.thirst -= (0.10 + (movingNow ? 0.02 : 0)) * dt * (state.weather === 'rain' ? 0.85 : 1);
  let wTarget = night > 0.5 ? (nearFire ? 98 : inShelter ? 84 : 40) : 74;
  if (state.weather === 'rain') wTarget -= inShelter ? 4 : 16;
  if (nearFire) wTarget = Math.max(wTarget, 96);
  const wStep = (wTarget > st.warmth ? 1.0 : 0.3) * dt;
  st.warmth += clamp(wTarget - st.warmth, -wStep, wStep);
  let sDelta = night > 0.5 ? -0.05 : -0.01;
  if (nearFire) sDelta += 0.22;
  if (inShelter) sDelta += 0.12;
  if (st.hunger < 20) sDelta -= 0.05;
  if (st.thirst < 20) sDelta -= 0.06;
  if (state.weather === 'rain' && !inShelter) sDelta -= 0.03;
  st.sanity += sDelta * dt;
  let hDelta = 0;
  if (st.hunger <= 0) hDelta -= 1.2;
  if (st.thirst <= 0) hDelta -= 1.5;
  if (st.warmth <= 5) hDelta -= 0.9;
  if (st.sanity <= 0) hDelta -= 0.4;
  if (hDelta === 0 && st.hunger > 45 && st.thirst > 45 && st.warmth > 35) hDelta += 0.1;
  st.health += hDelta * dt;
  for (const k of Object.keys(st)) st[k] = clamp(st[k], 0, 100);

  if (st.health <= 0) { triggerGameOver(); return; }

  // 위험 경고
  if (simTime - lastWarnAt > 22) {
    if (st.thirst < 18) { toast('💧 목이 타요! 연못에서 물을 마시거나 물을 드세요', 'warn'); lastWarnAt = simTime; }
    else if (st.hunger < 18) { toast('🍖 배가 고파요! 열매·야자를 먹으세요', 'warn'); lastWarnAt = simTime; }
    else if (st.warmth < 22) { toast('🥶 몸이 얼어요! 모닥불이나 쉘터로 가세요', 'warn'); lastWarnAt = simTime; }
    else if (st.sanity < 20) { toast('🧠 정신력이 바닥이에요. 모닥불 옆에서 쉬어 주세요', 'warn'); lastWarnAt = simTime; }
  }
}

function step(dt) {
  timeSec += dt;
  // 예약된 타격 처리
  for (let i = pendings.length - 1; i >= 0; i--) {
    if (timeSec >= pendings[i].at) {
      const p = pendings.splice(i, 1)[0];
      try { p.fn(); } catch (err) { console.warn(err); }
    }
  }
  const paused = !!modalOpen || sleeping || !ready;
  const dtSim = paused ? 0 : dt;
  simTime += dtSim;

  // 카메라 방향 (수평)
  camera.getWorldDirection(camDir);
  camDir.y = 0;
  if (camDir.lengthSq() < 1e-6) camDir.set(0, 0, -1);
  camDir.normalize();
  camRight.crossVectors(camDir, THREE.Object3D.DEFAULT_UP).normalize();
  camAzimuth = Math.atan2(camera.position.x - controls.target.x, camera.position.z - controls.target.z);

  if (!paused) {
    updateMovement(dt);
    updateSim(dtSim);
  } else {
    hero.update(dt, timeSec, { moving: false, speed: 0, night: world.sky.night });
  }

  // 타깃 갱신 & 링
  target = (paused || placing) ? null : computeTarget();
  updateTargetRing(dt);
  updatePlacing(dt);

  // 카메라 팔로우 (히어로 추적)
  followVec.set(heroX, heroY + 1.3, heroZ);
  tmpVec.copy(followVec).sub(controls.target);
  controls.target.add(tmpVec);
  camera.position.add(tmpVec);
  controls.update();

  // 대기(대기 시간) 갱신
  if (Math.abs(((state.hour - atmoHour + 48) % 24)) > 0.04 || atmoWeather !== state.weather) forceAtmo();

  // 월드 애니메이션
  world.update(dt, timeSec, tmpVec.set(heroX, heroY, heroZ), state.hour);

  // 노드 애니메이션 (야자 흔들림)
  for (const n of nodes) {
    if (n.type !== 'palm') continue;
    const crown = n.mesh.userData.crown;
    if (!crown) continue;
    if (n.crownKick > 0) n.crownKick = Math.max(0, n.crownKick - dt * 2.4);
    const k = n.crownKick;
    const ph = n.mesh.userData.phase;
    crown.rotation.x = Math.sin(timeSec * 1.05 + ph) * 0.045 + Math.sin(timeSec * 2.3 + ph) * 0.02 + k * 0.22 * Math.sin(timeSec * 22);
    crown.rotation.z = Math.sin(timeSec * 0.85 + ph * 1.7) * 0.05 + k * 0.12 * Math.sin(timeSec * 26 + 1);
  }

  // 표류물 둥둥
  if (drift) {
    if (drift.active) {
      drift.group.position.y = 0.14 + Math.sin(timeSec * 1.6 + drift.bobPhase) * 0.07;
      drift.group.rotation.z = Math.sin(timeSec * 1.1 + drift.bobPhase) * 0.06;
      drift.group.rotation.x = Math.sin(timeSec * 1.4 + drift.bobPhase * 2) * 0.04;
    } else if (drift.group.visible) {
      drift.sink += dt * 0.9;
      drift.group.position.y = 0.14 - drift.sink * 1.2;
      drift.group.rotation.z += dt * 0.8;
      if (drift.sink > 1.3) drift.group.visible = false;
    }
  }

  // 건물들
  const night = world.sky.night;
  for (const b of buildings) {
    if (b.animT < 1) {
      b.animT += dt * 2.2;
      const t = clamp(b.animT, 0, 1);
      const c1 = 1.70158, c3 = c1 + 1;
      const back = 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
      const s = 0.05 + 0.95 * back;
      b.group.scale.setScalar(s);
      if (b.animT >= 1) b.group.scale.setScalar(1);
    }
    if (b.update) b.update(dt, timeSec, night, state);
  }

  particles.update(dt);

  // 오디오: 모닥불 소리
  if (audio.ctx && Math.abs(simTime - (step._lastFireCheck || 0)) > 0.5) {
    step._lastFireCheck = simTime;
    let lvl = 0;
    for (const b of buildings) if (b.type === 'campfire') lvl = Math.max(lvl, clamp(1 - dist2(heroX, heroZ, b.x, b.z) / 12, 0.12, 1));
    audio.setFire(lvl * (night > 0.4 ? 1 : 0.5));
  }

  // HUD
  updateHud();
  updateLabels();
  mmTimer += dt;
  if (mmTimer > 0.12) { mmTimer = 0; drawMinimap(); }
  // 자동 저장
  if (dtSim > 0) {
    saveTimer += dtSim;
    if (saveTimer > 5) { saveTimer = 0; save(); }
  }
}

// ─────────────────────────────────────────────────────────────
//  부팅 & 메인 루프
// ─────────────────────────────────────────────────────────────
const clock = new THREE.Clock();
function frame() {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, clock.getDelta());
  try {
    step(dt);
  } catch (err) {
    console.error(err);
  }
  renderer.render(scene, camera);
  if (!ready) {
    ready = true;
    setTimeout(() => {
      $('loading').classList.add('out');
      setTimeout(() => { const l = $('loading'); if (l) l.remove(); }, 650);
      if (isNewGame) toast('🏝️ 표류한 지 DAY 1 — 해변의 표류물을 열고, 모닥불을 지어 보세요!', 'good');
      else toast(`저장된 섬을 불러왔어요 (DAY ${state.day})`, 'good');
    }, 350);
  }
}

function boot() {
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  heroY = groundY(heroX, heroZ);
  if (state.equipped && state.tools[state.equipped]) hero.setTool(state.equipped);
  hero.root.position.set(heroX, heroY, heroZ);
  hero.setYaw(facing, 0, true);
  setupCamera();
  sizeMinimap();
  forceAtmo();
  renderHotbar();
  updateGoalCard();
  $('btn-mute').innerHTML = icon(state.muted ? 'mute' : 'sound');
  audio.setMuted(state.muted);
  // 디버그/테스트 훅
  window.__island = {
    get ready() { return ready; },
    get state() { return state; },
    get hero() { return { x: +heroX.toFixed(3), z: +heroZ.toFixed(3), y: +heroY.toFixed(3), rot: +hero.state.yaw.toFixed(3) }; },
    get camera() { return camera.position.toArray().map(v => +v.toFixed(3)); },
    get camAzimuth() { return controls.getAzimuthalAngle(); },
    get camPolar() { return controls.getPolarAngle(); },
    get camDist() { return camera.position.distanceTo(controls.target); },
    get target() { const d = describeTarget(target); return d ? { kind: target.kind, verb: d.verb, label: d.label } : null; },
    get buildingTypes() { return buildings.map(b => `${b.type}${b.type === 'raft' ? ':' + b.entry.stage : ''}`); },
    get buildingCount() { return buildings.length; },
    get buildingsInfo() { return buildings.map(b => ({ type: b.type, x: +b.x.toFixed(2), z: +b.z.toFixed(2), stage: b.entry.stage || 1 })); },
    get nodeCount() { return nodes.length; },
    get activeNodes() { return nodes.filter(n => n.active).length; },
    get drift() { return drift ? { x: +drift.x.toFixed(2), z: +drift.z.toFixed(2), active: drift.active, variant: drift.variant, name: drift.name } : null; },
    get sky() { return { night: +world.sky.night.toFixed(3), sunI: +world.sky.sunI.toFixed(2), hour: +state.hour.toFixed(2), weather: state.weather, sunY: +world.sky.sunDir.y.toFixed(3) }; },
    get sceneStats() { return { sceneChildren: scene.children.length, meshes: renderer.info.render.triangles, calls: renderer.info.render.calls }; },
    setHour(h) { state.hour = h; forceAtmo(); },
    setWeather(w) { state.weather = w; forceAtmo(); },
    give(item, n = 1) { state.inv[item] = (state.inv[item] || 0) + n; onInvChange(); },
    teleport(x, z) {
      heroX = x; heroZ = z; heroY = groundY(x, z);
      hero.root.position.set(x, heroY, z);
      const d = heroY + 1.3 - controls.target.y;
      controls.target.y += d; camera.position.y += d;
      save();
    },
    get nodesNear() { return nodes.filter(n => n.active && dist2(heroX, heroZ, n.x, n.z) < 8).map(n => ({ type: n.type, x: +n.x.toFixed(1), z: +n.z.toFixed(1), d: +dist2(heroX, heroZ, n.x, n.z).toFixed(2), h: n.hits, c: n.charges })); },
    get pond() { return CFG.POND; },
    get placing() { return placing ? { type: placing.type, valid: placing.valid, x: +placing.x.toFixed(2), z: +placing.z.toFixed(2) } : null; },
    get dock() { return { shore: CFG.DOCK.shore, end: CFG.DOCK.end, raft: CFG.DOCK.raft }; },
    save, newGame, forceAtmo,
  };
  window.addEventListener('pointerdown', ensureAudio, { once: false });
  clock.start();
  frame();
}

boot();
