// ─────────────────────────────────────────────────────────────
//  무인도에서 살아남기 · 공용 설정 / 지형 수학 / 아이템 / 건물 / 목표
// ─────────────────────────────────────────────────────────────

export const SAVE_KEY = 'survival_island_3d_save_v2';
export const DAY_SECONDS = 420; // 하루(24시간) = 실제 7분 (1게임시간 = 17.5초)

export const POND = { x: 1.5, z: -7.2, r: 4.4, waterY: 1.5, bedY: 0.85 };
export const START = { x: 2.0, z: 12.2 };
export const DOCK_ANGLE = 2.62;
export const RAFT_ALONG = 8.4;

export function clamp(v, a, b) { return Math.min(b, Math.max(a, v)); }
export function lerp(a, b, t) { return a + (b - a) * t; }
export function smoothstep(a, b, x) {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}

// 섬의 해안선 반지름 (θ마다 다름) — GLSL 셰이더와 동일한 식
export function islandRadius(theta) {
  return 19 + 2.6 * Math.sin(3 * theta + 0.6) + 1.6 * Math.sin(5 * theta + 2.1) + 1.0 * Math.sin(7 * theta + 0.3);
}

function hill(x, z, cx, cz, sigma, amp) {
  const dx = x - cx, dz = z - cz;
  const q = (dx * dx + dz * dz) / (2 * sigma * sigma);
  return amp * Math.exp(-q);
}

export function terrainHeight(x, z) {
  const r = Math.hypot(x, z);
  const th = Math.atan2(z, x);
  const R = islandRadius(th);
  const d = r / R;

  // 바다(-2.8) → 모래사장(0.5) → 내륙 고원(+1.15)
  const shore = 1 - smoothstep(0.94, 1.10, d);
  let h = -2.8 + shore * 3.3;
  const inland = 1 - smoothstep(0.42, 0.68, d);
  h += inland * 1.15;

  // 언덕들 (열대 밀림 / 폭포 절벽)
  h += hill(x, z, -9, -9, 5.5, 4.5);
  h += hill(x, z, 10, -10, 5.0, 4.0);
  h += hill(x, z, 13, 2, 4.5, 2.2);
  h += hill(x, z, -12, 1, 4.0, 2.0);
  h += hill(x, z, 1.5, -15.5, 6.2, 7.2);

  // 캠프 자리 평탄화 (남쪽 중앙)
  const campF = 1 - smoothstep(4.5, 8.0, Math.hypot(x - 1.5, z - 4.5));
  h = lerp(h, 1.42, campF * 0.85);

  // 폭포 연못 분지
  const pd = Math.hypot(x - POND.x, z - POND.z);
  const pm = 1 - smoothstep(POND.r - 1.0, POND.r + 0.9, pd);
  h = lerp(h, POND.bedY, pm);

  return h;
}

export function terrainSlope(x, z) {
  const e = 0.6;
  const dx = terrainHeight(x + e, z) - terrainHeight(x - e, z);
  const dz = terrainHeight(x, z + e) - terrainHeight(x, z - e);
  return Math.hypot(dx, dz) / (2 * e);
}

export function inPond(x, z, margin = 0) {
  return Math.hypot(x - POND.x, z - POND.z) < POND.r + margin;
}

// 부두(뗏목 거치대) 좌표 — 해안선에서 바다 쪽으로 뻗음
export const DOCK = (() => {
  const th = DOCK_ANGLE;
  const R = islandRadius(th);
  const dir = { x: Math.cos(th), z: Math.sin(th) };
  const shore = { x: dir.x * (R - 0.9), z: dir.z * (R - 0.9) };
  const end = { x: shore.x + dir.x * 9.2, z: shore.z + dir.z * 9.2 };
  const raft = { x: shore.x + dir.x * RAFT_ALONG, z: shore.z + dir.z * RAFT_ALONG };
  return { th, dir, shore, end, raft, length: 9.2 };
})();

// 부두 위 좌표인지 (로컬 t: 해안에서 바다쪽, s: 좌우)
export function dockLocal(x, z) {
  const dx = x - DOCK.shore.x, dz = z - DOCK.shore.z;
  const t = dx * DOCK.dir.x + dz * DOCK.dir.z;
  const s = -dx * DOCK.dir.z + dz * DOCK.dir.x;
  return { t, s };
}
export function onDock(x, z) {
  const { t, s } = dockLocal(x, z);
  return t > -1.2 && t < DOCK.length + 0.6 && Math.abs(s) < 1.35;
}

// ─────────────────────────────────────────────────────────────
//  아이템 · 레시피 · 건물 · 목표
// ─────────────────────────────────────────────────────────────

export const ITEM_META = {
  wood:       { name: '목재',   icon: 'log' },
  stone:      { name: '돌',     icon: 'stone' },
  leaf:       { name: '야자잎', icon: 'leaf' },
  fiber:      { name: '섬유',   icon: 'fiber' },
  rope:       { name: '밧줄',   icon: 'rope' },
  cloth:      { name: '천',     icon: 'cloth' },
  berry:      { name: '열매',   icon: 'berry',  food: { hunger: 12, thirst: 4,  sanity: 2 } },
  coconut:    { name: '야자',   icon: 'coconut', food: { hunger: 18, thirst: 10, sanity: 2 } },
  fish:       { name: '생선',   icon: 'fish',   food: { hunger: 16, thirst: 0,  sanity: 2 } },
  cookedFish: { name: '구운 생선', icon: 'cookedFish', food: { hunger: 38, thirst: 0, sanity: 8, health: 10 } },
  canned:     { name: '통조림', icon: 'canned', food: { hunger: 30, thirst: 4,  sanity: 5 } },
  water:      { name: '물',     icon: 'water',  food: { thirst: 34 } },
  bamboo:     { name: '대나무', icon: 'bamboo' },
};

export const BUILDINGS = {
  campfire: {
    name: '모닥불', icon: 'fire', radius: 1.5,
    desc: '불을 밝혀 체온을 지키고 생선을 구울 수 있어요',
    cost: { wood: 5, stone: 4 },
    action: '불 피우기 / 요리',
  },
  shelter: {
    name: '야자수 쉘터', icon: 'shelter', radius: 2.4,
    desc: '밤에 푹 자고 체력을 회복할 수 있는 잠자리',
    cost: { wood: 12, leaf: 8, rope: 3 },
    action: '쉬기 / 잠들기',
  },
  workbench: {
    name: '작업대', icon: 'workbench', radius: 1.8,
    desc: '도구와 재료를 제작할 수 있는 작업 공간',
    cost: { wood: 8, stone: 2 },
    action: '제작하기',
  },
  collector: {
    name: '빗물 수집기', icon: 'collector', radius: 1.5,
    desc: '매일 아침 물을 모아 두는 수집기',
    cost: { wood: 6, leaf: 4, cloth: 1 },
    action: '물 받기',
  },
  raft: {
    name: '탈출 뗏목', icon: 'raft', radius: 2.7,
    desc: '부두 끝에서 3단계로 건조하는 탈출용 뗏목',
    cost: { wood: 20, rope: 8, cloth: 4 },
    special: 'dock',
    stages: [
      { name: '뗏목 뼈대', cost: { wood: 8, rope: 2 } },
      { name: '뗏목 마스트', cost: { wood: 6, rope: 3, cloth: 2 } },
      { name: '뗏목 완성', cost: { wood: 6, rope: 3, cloth: 2 } },
    ],
    action: '뗏목 건조',
  },
};

export const BUILD_ORDER = ['campfire', 'shelter', 'workbench', 'collector', 'raft'];

// 제작 레시피
export const RECIPES = [
  { id: 'rope',     name: '밧줄',    icon: 'rope',   out: { item: 'rope' },   cost: { fiber: 3 }, needsBench: false, desc: '섬유를 꼬아 만든 튼튼한 밧줄' },
  { id: 'cloth',    name: '천',      icon: 'cloth',  out: { item: 'cloth' },  cost: { fiber: 4 }, needsBench: false, desc: '야자 섬유를 엮어 만든 천' },
  { id: 'torch',    name: '횃불',    icon: 'torch',  out: { tool: 'torch' },  cost: { wood: 1, fiber: 2 }, needsBench: false, desc: '밤길을 밝혀 주는 횃불' },
  { id: 'axe',      name: '돌도끼',  icon: 'axe',    out: { tool: 'axe' },    cost: { wood: 2, stone: 2, fiber: 1 }, needsBench: true, desc: '벌목·채석 속도가 2배로 빨라져요' },
  { id: 'spear',    name: '창',      icon: 'spear',  out: { tool: 'spear' },  cost: { wood: 2, stone: 1, rope: 1 }, needsBench: true, desc: '돌을 캘 때 한 번에 더 많이 캐요' },
  { id: 'rod',      name: '낚싯대',  icon: 'rod',    out: { tool: 'rod' },    cost: { wood: 2, rope: 2 }, needsBench: true, desc: '연못에서 물고기를 낚을 수 있어요' },
];

// 목표 체인
export const GOALS = [
  { id: 'drift',   text: '해변에 떠밀려 온 표류물 열기', kind: 'flag', key: 'driftOpened', n: 1 },
  { id: 'fire',    text: '모닥불 짓기',                 kind: 'building', building: 'campfire' },
  { id: 'shelter', text: '야자수 쉘터 짓기',            kind: 'building', building: 'shelter' },
  { id: 'bench',   text: '작업대 짓기',                 kind: 'building', building: 'workbench' },
  { id: 'tools',   text: '돌도끼와 창 제작하기',        kind: 'tools', tools: ['axe', 'spear'] },
  { id: 'collect', text: '빗물 수집기 짓기',            kind: 'building', building: 'collector' },
  { id: 'raft',    text: '부두에서 탈출 뗏목 완성하기', kind: 'building', building: 'raft', stage: 3 },
  { id: 'escape',  text: '뗏목을 타고 섬을 탈출하기',   kind: 'flag', key: 'escaped', n: 1 },
];

export const WEATHER = {
  sunny:  { name: '맑음',  icon: 'sun' },
  cloudy: { name: '흐림',  icon: 'cloud' },
  rain:   { name: '스콜',  icon: 'rain' },
};

export const HOTBAR = [
  { id: 'axe',     kind: 'tool', name: '돌도끼' },
  { id: 'spear',   kind: 'tool', name: '창' },
  { id: 'rod',     kind: 'tool', name: '낚싯대' },
  { id: 'coconut', kind: 'food', name: '야자',   item: 'coconut' },
  { id: 'berry',   kind: 'food', name: '열매',   item: 'berry' },
  { id: 'water',   kind: 'food', name: '물',     item: 'water' },
  { id: 'rope',    kind: 'mat',  name: '밧줄',   item: 'rope' },
  { id: 'torch',   kind: 'tool', name: '횃불' },
];

export function newState() {
  return {
    ver: 2,
    day: 1,
    hour: 7.2,
    weather: 'sunny',
    stats: { health: 100, hunger: 82, thirst: 74, stamina: 100, warmth: 78, sanity: 86 },
    inv: { wood: 0, stone: 0, leaf: 0, fiber: 0, rope: 0, cloth: 0, berry: 2, coconut: 1, fish: 0, cookedFish: 0, canned: 0, water: 1, bamboo: 0 },
    tools: { axe: false, spear: false, rod: false, torch: false },
    equipped: null,
    equippedAt: 0,
    buildings: [],        // {type, x, z, rot, stage}
    nodes: null,          // null이면 초기 상태
    drift: null,
    collector: {},        // index -> charge
    hero: { x: START.x, z: START.z, rot: Math.PI },
    goalIndex: 0,
    driftOpened: 0,
    escaped: 0,
    muted: false,
    chosenGoal: null,
    statsLife: { chopped: 0, mined: 0, built: 0, days: 1 },
    savedAt: 0,
  };
}

// 세이브가 유효한 모양인지 가볍게 검사
export function sanitizeState(s) {
  if (!s || typeof s !== 'object' || s.ver !== 2) return null;
  const base = newState();
  try {
    const out = { ...base, ...s };
    out.stats = { ...base.stats, ...(s.stats || {}) };
    out.inv = { ...base.inv, ...(s.inv || {}) };
    out.tools = { ...base.tools, ...(s.tools || {}) };
    out.hero = { ...base.hero, ...(s.hero || {}) };
    out.statsLife = { ...base.statsLife, ...(s.statsLife || {}) };
    if (!Array.isArray(out.buildings)) out.buildings = [];
    out.buildings = out.buildings.filter(b => b && BUILDINGS[b.type]);
    out.day = Math.max(1, Math.floor(out.day || 1));
    out.hour = clamp(Number(out.hour) || 7, 0, 24);
    for (const k of Object.keys(out.stats)) out.stats[k] = clamp(Number(out.stats[k]) || 0, 0, 100);
    for (const k of Object.keys(out.inv)) out.inv[k] = Math.max(0, Math.floor(Number(out.inv[k]) || 0));
    return out;
  } catch (e) {
    return null;
  }
}
