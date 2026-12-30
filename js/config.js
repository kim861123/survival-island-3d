// ─────────────────────────────────────────────────────────────
//  무인도에서 살아남기 · 공용 설정 / 지형 수학 / 아이템 / 건물 / 목표
// ─────────────────────────────────────────────────────────────

export const VERSION = '0.7.1';
export const SAVE_KEY = 'survival_island_3d_save_v2';
export const SCHEMA_VERSION = 3;   // V0.6: schemaVersion 도입 (1=구세이브, 2=식수 분리, 3=난이도·품질·수면/배탈) — V0.7도 3 유지(새 필드는 기본값으로 채움)
export const DAY_SECONDS = 420; // 하루(24시간) = 실제 7분 (1게임시간 = 17.5초)

// ─────────────────────────────────────────────────────────────
//  V0.6 난이도 — 중앙 설정 (새 게임·설정에서 선택, 기본 보통)
//  decay: 포만감·수분·체온 등 생존 소모 배율 · contam: 연못/오염된 물 배탈 확률
//  raid: 밤 멧돼지 습격 확률 가감 · heal: 수면·휴식 회복 배율
// ─────────────────────────────────────────────────────────────
export const DIFFICULTIES = {
  easy:   { key: 'easy',   name: '쉬움',   desc: '생존 소모 -25% · 배탈 위험 10% · 멧돼지 습격 -15% · 회복 +15%', decay: 0.75, contam: 0.10, raid: -0.15, heal: 1.15 },
  normal: { key: 'normal', name: '보통',   desc: '기본 생존 소모 · 배탈 위험 30% · 기본 멧돼지 습격 확률',           decay: 1.00, contam: 0.30, raid:  0.00, heal: 1.00 },
  hard:   { key: 'hard',   name: '어려움', desc: '생존 소모 +30% · 배탈 위험 45% · 멧돼지 습격 +15% · 회복 -15%', decay: 1.30, contam: 0.45, raid:  0.15, heal: 0.85 },
};
export const DIFFICULTY_ORDER = ['easy', 'normal', 'hard'];

// ─────────────────────────────────────────────────────────────
//  V0.6 배탈(오염된 물) · 수면 규칙 · 자원 재생 · 그래픽 품질
// ─────────────────────────────────────────────────────────────
export const ILLNESS = { diarrheaHours: 10, thirstMult: 1.8, hungerMult: 1.4, healthDrain: 0.05, staminaRegenMult: 0.5 };
export const SLEEP = { fromHour: 19, toHour: 5, cooldownHours: 8, fatigueStamina: 15 };
export const RESPAWN = { logDays: 2, rockDays: 2 };
export const QUALITY = {
  low:    { key: 'low',    name: '저', desc: '그림자 끄기 · 해상도 0.75 · 풀숲 40%', pixelRatio: 0.75, shadows: false, shadowSize: 512,  grassPct: 0.40, particlePct: 0.6 },
  medium: { key: 'medium', name: '중', desc: '그림자 간소화(1024) · 해상도 1.5 · 기본 식생', pixelRatio: 1.5, shadows: true, shadowSize: 1024, grassPct: 0.75, particlePct: 0.85 },
  high:   { key: 'high',   name: '고', desc: '그림자 정밀(2048) · 해상도 2.0 · 풍부한 식생', pixelRatio: 2.0, shadows: true, shadowSize: 2048, grassPct: 1.00, particlePct: 1.0 },
};
export const QUALITY_ORDER = ['low', 'medium', 'high'];

// 절대 게임 시간(일*24+시) — 배탈·수면 쿨다운 계산용
export function absHour(s) { return ((s.day || 1) - 1) * 24 + ((s.hour || 0) % 24); }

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
  // V0.4 밸런스: 음식·물로도 스태미나를 조금씩 보충할 수 있다 (휴식·숙면과 함께 회복 수단)
  berry:      { name: '열매',   icon: 'berry',  food: { hunger: 12, thirst: 4,  sanity: 2, stamina: 3 } },
  coconut:    { name: '야자',   icon: 'coconut', food: { hunger: 18, thirst: 10, sanity: 2, stamina: 6 } },
  fish:       { name: '생선',   icon: 'fish',   food: { hunger: 16, thirst: 0,  sanity: 2, stamina: 6 } },
  cookedFish: { name: '구운 생선', icon: 'cookedFish', food: { hunger: 38, thirst: 0, sanity: 8, health: 10, stamina: 14 } },
  canned:     { name: '통조림', icon: 'canned', food: { hunger: 30, thirst: 4,  sanity: 5, stamina: 12 } },
  // V0.6 식수 분리 — 물(연못 등 오염 가능성 있는 물) / 정수된 물(끓임·빗물 수집기·표류물)
  water:          { name: '물',     icon: 'water',  food: { thirst: 34, stamina: 4 }, raw: true, contamRisk: true, desc: '연못 물 — 그냥 마시면 배탈 위험이 있어요. 모닥불에서 끓이면 정수된 물이 돼요' },
  purifiedWater:  { name: '정수된 물', icon: 'purifiedWater', food: { thirst: 38, stamina: 5, health: 2 }, desc: '끓이거나 빗물 수집기에서 받은 깨끗한 물 — 배탈 위험 없음' },
  bamboo:     { name: '대나무', icon: 'bamboo' },
  meat:       { name: '멧돼지 고기', icon: 'meat' }, // 날고기 — 모닥불에 구워야 해요
  cookedMeat: { name: '구운 고기',  icon: 'cookedMeat', food: { hunger: 52, health: 16, sanity: 8, stamina: 20 } },
  // V0.7 탐험 희귀 재료 — 동굴(광석) · 난파선(지도 단서)
  ore:        { name: '광석',     icon: 'gem', desc: '동굴 암벽에서 캐낸 반짝이는 광석 — 깊이 들어갈수록 많이 나와요' },
  clue:       { name: '지도 단서', icon: 'map', desc: '난파선에서 찾은 낡은 지도 조각 — 3개를 모으면 숨겨진 보물이 열려요' },
};

export const BUILDINGS = {
  campfire: {
    name: '모닥불', icon: 'fire', radius: 1.5,
    desc: '불을 밝혀 체온을 지키고 생선을 구울 수 있어요',
    cost: { wood: 5, stone: 4 },
    action: '불 피우기 / 요리',
    // V0.7 Lv.2 업그레이드 — 외형(돌 화덕 + 가마솥)과 효율이 달라진다
    upgrade: {
      name: '화덕', icon: 'fire', cost: { wood: 4, stone: 6 },
      desc: '요리 1개가 2개로! 불빛 범위와 체온·정신력 회복이 커져요',
      effect: '요리 +1(재료 1 → 완성 2) · 불 주변 체온·정신력 회복 ↑ · 불빛 범위 ↑',
    },
  },
  shelter: {
    name: '야자수 쉘터', icon: 'shelter', radius: 2.4,
    desc: '밤에 푹 자고 체력을 회복할 수 있는 잠자리',
    cost: { wood: 12, leaf: 8, rope: 3 },
    action: '쉬기 / 잠들기',
    upgrade: {
      name: '견고한 오두막', icon: 'house', cost: { wood: 14, rope: 4, cloth: 3 },
      desc: '통나무 벽과 판자 지붕을 올린 오두막 — 잠과 휴식 회복이 커져요',
      effect: '휴식 스태미나 +28 → +38 · 잠 회복 체력 +40% · 정신력 회복 ↑',
    },
  },
  workbench: {
    name: '작업대', icon: 'workbench', radius: 1.8,
    desc: '도구와 재료를 제작할 수 있는 작업 공간',
    cost: { wood: 8, stone: 2 },
    action: '제작하기',
  },
  collector: {
    name: '빗물 수집기', icon: 'collector', radius: 1.5,
    desc: '매일 아침 깨끗한 빗물(정수된 물)을 모아 두는 수집기',
    cost: { wood: 6, leaf: 4, cloth: 1 },
    action: '물 받기',
    upgrade: {
      name: '대형 정수 수집기', icon: 'collector', cost: { wood: 8, stone: 3, cloth: 2 },
      desc: '모래·숯 여과탑을 세운 대형 수집기 — 저장량 5, 아침마다 2통(비 오면 3통)',
      effect: '저장 용량 3 → 5 · 매일 아침 +1 → +2 (스콜 +3)',
    },
  },
  farm: {
    name: '텃밭', icon: 'farm', radius: 1.9,
    desc: '매일 아침 열매를 수확하는 자급자족 텃밭',
    cost: { wood: 4, leaf: 4, fiber: 4 },
    action: '수확 (매일 아침)',
    unlockStage: 1,
    upgrade: {
      name: '풍요로운 텃밭', icon: 'farm', cost: { wood: 6, fiber: 6, rope: 2 },
      desc: '두둑과 울타리를 넓힌 텃밭 — 아침마다 열매가 두 배로 열려요',
      effect: '매일 아침 수확 열매 +2 → +4',
    },
  },
  beacon: {
    name: '봉화대', icon: 'beacon', radius: 2.0,
    desc: '밤에 불을 피워 먼 바다의 구조선에 신호를 보내는 봉화대',
    cost: { wood: 12, stone: 6, cloth: 3, rope: 3 },
    action: '봉화 피우기 (밤)',
    unlockStage: 2,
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

export const BUILD_ORDER = ['campfire', 'shelter', 'workbench', 'collector', 'farm', 'beacon', 'raft'];

// ─────────────────────────────────────────────────────────────
//  V0.7 건물 레벨 · 철거 환급 (50%) · 탐험 랜드마크 (동굴 · 난파선)
// ─────────────────────────────────────────────────────────────
export function buildingLevel(entry) {
  return entry && BUILDINGS[entry.type] && BUILDINGS[entry.type].upgrade && Number(entry.level) >= 2 ? 2 : 1;
}
export function buildingName(entry) {
  const def = BUILDINGS[entry.type];
  if (!def) return '';
  return buildingLevel(entry) >= 2 && def.upgrade ? def.upgrade.name : def.name;
}
// 지금까지 들인 재료(1단계 + 업그레이드)의 50%를 내림해서 돌려준다
export function buildingRefund(entry) {
  const def = BUILDINGS[entry.type];
  if (!def || !def.cost) return {};
  const total = {};
  const add = c => { for (const [k, v] of Object.entries(c || {})) total[k] = (total[k] || 0) + v; };
  add(def.cost);
  if (buildingLevel(entry) >= 2 && def.upgrade) add(def.upgrade.cost);
  const out = {};
  for (const [k, v] of Object.entries(total)) {
    const r = Math.floor(v * 0.5);
    if (r > 0) out[k] = r;
  }
  return out;
}

// 섬 탐험 랜드마크 — 동굴(북쪽 폭포 절벽 아래) · 난파선(남동쪽 해변 끝)
export const LANDMARKS = {
  cave:  { id: 'cave',  kind: 'cave',  name: '동굴',   icon: 'cave',  x: -5.7,  z: -10.2, r: 4.0, radius: 3.2, anchorY: 5.0, explore: { stamina: 14, torchStamina: 8 } },
  wreck: { id: 'wreck', kind: 'wreck', name: '난파선', icon: 'wreck', x: 12.62, z: 12.62, r: 4.4, radius: 4.2, anchorY: 6.2, explore: { stamina: 12, torchStamina: 7 } },
};
export const LANDMARK_ORDER = ['cave', 'wreck'];

// 제작 레시피
export const RECIPES = [
  { id: 'rope',     name: '밧줄',    icon: 'rope',   out: { item: 'rope' },   cost: { fiber: 3 }, needsBench: false, desc: '섬유를 꼬아 만든 튼튼한 밧줄' },
  { id: 'cloth',    name: '천',      icon: 'cloth',  out: { item: 'cloth' },  cost: { fiber: 4 }, needsBench: false, desc: '야자 섬유를 엮어 만든 천' },
  { id: 'torch',    name: '횃불',    icon: 'torch',  out: { tool: 'torch' },  cost: { wood: 1, fiber: 2 }, needsBench: false, desc: '밤길을 밝히고 멧돼지를 쫓아요 — 횃불을 흔들면 겁을 먹고 달아나요' },
  { id: 'axe',      name: '돌도끼',  icon: 'axe',    out: { tool: 'axe' },    cost: { wood: 2, stone: 2, fiber: 1 }, needsBench: true, desc: '벌목 최속 — 통나무를 두 번에 베고(맨손 3번) 목재 2배 · 채석도 1.5타 · 바위·야자도 빨라져요' },
  { id: 'spear',    name: '창',      icon: 'spear',  out: { tool: 'spear' },  cost: { wood: 2, stone: 1, rope: 1 }, needsBench: true, desc: '바위를 한 번에 돌 2개로 캐요 · 멧돼지 격퇴와 사냥에 강해요' },
  { id: 'rod',      name: '낚싯대',  icon: 'rod',    out: { tool: 'rod' },    cost: { wood: 2, rope: 2 }, needsBench: true, desc: '연못·바닷가에서 낚시해요 — 찌가 흔들릴 때 한 번 더 누르면 보너스!' },
];

// ─────────────────────────────────────────────────────────────
//  V0.5 도구별 채집 속도·타격력 (장착한 도구에 따라 행동 시간·1타 진행량·획득량이 달라진다)
//  dur: 스윙 1회에 걸리는 시간(초, 숙련도 Lv.마다 -7%) · power: 1타당 노드 진행량 · yield: 1타 획득량
//  style: hero.js 모션 종류 (chop=도끼질, thrust=창 찌르기, reach=손 뻗어 따기, sway=흔들기, grab=잡아당기기)
// ─────────────────────────────────────────────────────────────
export const TOOL_WORK = {
  log: {
    bare:  { dur: 0.56, power: 1,   yield: 1, stamina: 4, label: '맨손',   style: 'grab' },
    axe:   { dur: 0.34, power: 1.5, yield: 2, stamina: 3, label: '돌도끼', style: 'chop' },
    spear: { dur: 0.50, power: 1,   yield: 1, stamina: 4, label: '창',     style: 'thrust' },
    torch: { dur: 0.56, power: 1,   yield: 1, stamina: 4, label: '횃불',   style: 'sway' },
    rod:   { dur: 0.56, power: 1,   yield: 1, stamina: 4, label: '낚싯대', style: 'grab' },
  },
  rock: {
    bare:  { dur: 0.50, power: 1,   yield: 1, stamina: 4, label: '맨손',   style: 'grab' },
    axe:   { dur: 0.40, power: 1.5, yield: 1, stamina: 4, label: '돌도끼', style: 'chop' },
    spear: { dur: 0.38, power: 1,   yield: 2, stamina: 4, label: '창',     style: 'thrust' },
    torch: { dur: 0.50, power: 1,   yield: 1, stamina: 4, label: '횃불',   style: 'sway' },
    rod:   { dur: 0.50, power: 1,   yield: 1, stamina: 4, label: '낚싯대', style: 'grab' },
  },
  palm: {
    bare:  { dur: 0.50, power: 1, leaf: 1, fiber: 0.30, stamina: 3, label: '맨손',   style: 'reach' },
    axe:   { dur: 0.32, power: 1, leaf: 2, fiber: 0.50, stamina: 3, label: '돌도끼', style: 'chop' },
    spear: { dur: 0.46, power: 1, leaf: 1, fiber: 0.30, stamina: 3, label: '창',     style: 'thrust' },
    torch: { dur: 0.50, power: 1, leaf: 1, fiber: 0.30, stamina: 3, label: '횃불',   style: 'sway' },
    rod:   { dur: 0.50, power: 1, leaf: 1, fiber: 0.30, stamina: 3, label: '낚싯대', style: 'reach' },
  },
  bush: {
    bare:  { dur: 0.48, power: 1, stamina: 2, label: '맨손',   style: 'grab' },
    axe:   { dur: 0.34, power: 1, stamina: 2, label: '돌도끼', style: 'chop' },
    spear: { dur: 0.44, power: 1, stamina: 2, label: '창',     style: 'thrust' },
    torch: { dur: 0.48, power: 1, stamina: 2, label: '횃불',   style: 'sway' },
    rod:   { dur: 0.48, power: 1, stamina: 2, label: '낚싯대', style: 'grab' },
  },
};
export function toolWork(kind, tool) {
  const t = TOOL_WORK[kind] || TOOL_WORK.log;
  return t[tool] || t.bare;
}

// 목표 체인 — 앞의 6개는 초반 안내용. 이후는 엔딩 패널(탈출·구조·낙원)로 바뀐다.
export const GOALS = [
  { id: 'drift',   text: '해변에 떠밀려 온 표류물 열기', kind: 'flag', key: 'driftOpened', n: 1 },
  { id: 'fire',    text: '모닥불 짓기',                 kind: 'building', building: 'campfire' },
  { id: 'shelter', text: '야자수 쉘터 짓기',            kind: 'building', building: 'shelter' },
  { id: 'bench',   text: '작업대 짓기',                 kind: 'building', building: 'workbench' },
  { id: 'tools',   text: '돌도끼와 창 제작하기',        kind: 'tools', tools: ['axe', 'spear'] },
  { id: 'collect', text: '빗물 수집기 짓기',            kind: 'building', building: 'collector' },
];

// ─────────────────────────────────────────────────────────────
//  V0.3 성장 단계 (오직 행동·성취로만 오른다 — 일수/시간 경과로는 절대 오르지 않음)
// ─────────────────────────────────────────────────────────────
export const STAGES = [
  {
    id: 'castaway', name: '표류자', icon: 'pin',
    desc: '아무것도 없는 해변에서 시작한다. 불도, 물도, 잠자리도 없다.',
    needs: [],
  },
  {
    id: 'survivor', name: '생존자', icon: 'fire', unlock: ['farm'],
    desc: '표류물과 모닥불로 첫날 밤을 버텨 냈다.',
    needs: [
      { text: '표류물 1개 열기', test: s => (s.driftOpened || 0) >= 1 },
      { text: '모닥불 짓기',     test: s => s.buildings.some(b => b.type === 'campfire') },
    ],
  },
  {
    id: 'explorer', name: '탐험가', icon: 'axe', unlock: ['beacon'],
    desc: '도구를 만들고 섬에 자리를 잡았다. 이제 먼 바다에 신호를 보낼 수 있다.',
    needs: [
      { text: '야자수 쉘터 짓기', test: s => s.buildings.some(b => b.type === 'shelter') },
      { text: '작업대 짓기',     test: s => s.buildings.some(b => b.type === 'workbench') },
      { text: '돌도끼·창 제작',  test: s => s.tools.axe && s.tools.spear },
      { text: '빗물 수집기 짓기', test: s => s.buildings.some(b => b.type === 'collector') },
    ],
  },
  {
    id: 'pioneer', name: '개척자', icon: 'farm', unlock: ['paradise'],
    desc: '농사와 사냥으로 자급자족을 시작했다. 이 섬에 남을 자격을 얻었다.',
    needs: [
      { text: '텃밭 짓기',       test: s => s.buildings.some(b => b.type === 'farm') },
      { text: '낚싯대 제작',     test: s => !!s.tools.rod },
      { text: '요리 1회',        test: s => (s.statsLife.cooked || 0) >= 1 },
      { text: '멧돼지 격퇴 1회', test: s => (s.statsLife.boars || 0) >= 1 },
    ],
  },
  {
    id: 'settler', name: '정착민', icon: 'shelter',
    desc: '수확과 요리가 생활이 되었다. 섬의 리듬에 몸이 익었다.',
    needs: [
      { text: '텃밭 수확 3회',   test: s => (s.statsLife.harvests || 0) >= 3 },
      { text: '요리 5회',        test: s => (s.statsLife.cooked || 0) >= 5 },
      { text: '표류물 3개 열기', test: s => (s.driftOpened || 0) >= 3 },
    ],
  },
  {
    id: 'master', name: '섬의 주인', icon: 'crown',
    desc: '이 섬의 모든 것을 손에 넣었다. 이제 무엇을 할지는 오직 당신의 선택이다.',
    needs: [
      { text: '건물 5종 짓기',    test: s => new Set(s.buildings.filter(b => b.type !== 'raft').map(b => b.type)).size >= 5 },
      { text: '숙련도 Lv.3 달성', test: s => ['chop', 'mine', 'fish'].some(k => masteryLevel(k, s.mastery[k] || 0) >= 3) },
      { text: '엔딩 1개 달성',    test: s => Object.values(s.endings || {}).some(Boolean) },
    ],
  },
];

// ─────────────────────────────────────────────────────────────
//  V0.3 다중 엔딩 — 모두 행동과 선택으로 도달한다 (시간 경과 트리거 없음)
// ─────────────────────────────────────────────────────────────
export const ENDINGS = {
  escape: {
    name: '탈출 엔딩', icon: 'raft', emoji: '⛵',
    title: '뗏목을 타고 섬을 떠났어요!',
    desc: '직접 만든 뗏목을 타고 넓은 바다로 나아갔어요. 섬에서의 모험은 계속 이어갈 수 있어요.',
  },
  rescue: {
    name: '구조 엔딩', icon: 'ship', emoji: '🚢',
    title: '봉화를 보고 구조선이 달려왔어요!',
    desc: '밤하늘을 밝힌 봉화를 본 구조선이 섬에 닿았어요. 타고 떠날지, 남을지 선택했고 당신은 구조선에 올랐어요.',
  },
  paradise: {
    name: '낙원 엔딩', icon: 'house', emoji: '🏝️',
    title: '이제 이 섬이 당신의 집이에요',
    desc: '불·물·잠자리·텃밭·작업대를 갖춘 자급자족의 섬. 남기로 한 선택이 이곳을 낙원으로 만들었어요.',
  },
};

// ─────────────────────────────────────────────────────────────
//  V0.3 숙련도 (행동만큼 오른다. 레벨업 thresholds[i] = 다음 레벨까지 필요한 누적 횟수)
// ─────────────────────────────────────────────────────────────
export const MASTERY = {
  chop: { name: '벌목', icon: 'axe', thresholds: [5, 14, 28, 48], bonus: '목재 추가 획득 +16% / 타격 속도 +7%' },
  mine: { name: '채석', icon: 'stone', thresholds: [5, 14, 28, 48], bonus: '돌 추가 획득 +16% / 타격 속도 +7%' },
  fish: { name: '낚시', icon: 'fish', thresholds: [2, 5, 10, 18], bonus: '낚시 성공 +4% / 한 번에 2마리 +12%' },
};
export function masteryLevel(kind, xp) {
  const th = MASTERY[kind].thresholds;
  let lv = 1;
  for (const t of th) if (xp >= t) lv++;
  return lv;
}
export function masteryProgress(kind, xp) {
  const th = MASTERY[kind].thresholds;
  const lv = masteryLevel(kind, xp);
  const prev = lv <= 1 ? 0 : th[lv - 2];
  const next = lv - 1 < th.length ? th[lv - 1] : null;
  const cur = xp - prev;
  const span = next == null ? 1 : next - prev;
  return { lv, cur, span, next, pct: next == null ? 100 : Math.min(100, Math.round(cur / span * 100)) };
}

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

// ─────────────────────────────────────────────────────────────
//  V0.4 랜덤 일일 이벤트 — 하루에 한 번, 확률로 찾아오는 사건과 선택지
//  모든 결과는 플레이어의 선택에서 나온다 (시간 경과로 엔딩이 나는 트리거는 없다)
// ─────────────────────────────────────────────────────────────
export const EVENT_TONES = {
  resource: { name: '자원' },
  threat:   { name: '위협' },
  chance:   { name: '기회' },
  mood:     { name: '분위기' },
};

export const DAILY_EVENTS = [
  {
    id: 'drought', tone: 'resource', icon: 'sun', title: '가뭄',
    desc: '며칠째 뙤약볕이 내리쬐요. 연못 수위도 내려갔고, 내일 아침 빗물 수집기에는 물이 평소보다 덜 고일 것 같아요.',
    choices: [
      { label: '연못까지 가서 물을 길어 둔다', hint: '스태미나 -16 · 물 +2',
        eff: { stats: { stamina: -16 }, items: { water: 2 } },
        result: '연못가까지 다녀와 물을 두 통 채웠어요. 숨은 차지만 목은 든든합니다.' },
      { label: '물을 아껴 쓰기로 하고 참는다', hint: '정신력 +4 · 내일 아침 수집기 -1',
        eff: { stats: { sanity: 4 }, collector: -1 },
        result: '물을 아껴 쓰기로 했어요. 스스로를 다스린 만큼 마음이 단단해집니다.' },
    ],
    ignore: { text: '가뭄을 그냥 지나갔어요. 내일 아침 빗물 수집기에는 물이 덜 고입니다.', eff: { collector: -1 } },
  },
  {
    id: 'fish_school', tone: 'chance', icon: 'fish', title: '물고기 떼',
    desc: '연못 물이 부글부글! 물고기 떼가 몰려들었어요. 오늘은 낚싯대를 넣으면 잘 잡힐 것 같아요.',
    choices: [
      { label: '지금 바로 낚시한다', hint: '오늘 낚시 성공 +12% · 두 마리 +25% · 스태미나 -10',
        eff: { stats: { stamina: -10 }, fishLuck: { succ: 0.12, dbl: 0.25 } },
        result: '낚시 채비를 마쳤어요! 오늘 하루 낚시 성공률이 크게 오릅니다.' },
      { label: '물가에 손을 담가 한 마리만 잡는다', hint: '생선 +1 · 정신력 +3',
        eff: { items: { fish: 1 }, stats: { sanity: 3 } },
        result: '물속을 손으로 휘저어 생선 한 마리를 건졌어요!' },
    ],
    ignore: { text: '물고기 떼는 금세 다른 곳으로 헤엄쳐 갔어요.' },
  },
  {
    id: 'plane', tone: 'mood', icon: 'plane', title: '지나가는 비행기',
    desc: '하늘 저 멀리 낮은 엔진 소리가 들려요! 비행기 한 대가 이 섬 위를 스쳐 지나갑니다. 구조대는 아닌 것 같아요.',
    choices: [
      { label: '해변으로 달려 나가 양팔을 흔든다', hint: '스태미나 -12 · 정신력 +10',
        eff: { stats: { stamina: -12, sanity: 10 } },
        result: '비행기가 살짝 날개를 흔들고 지나갔어요… 구조는 아니었지만, 누군가 내 신호를 봤길 바라요.' },
      { label: '자리에 앉아 비행기를 바라본다', hint: '정신력 +5',
        eff: { stats: { sanity: 5 } },
        result: '잠시 하늘을 올려다보며 숨을 골랐어요. 마음이 한결 가볍습니다.' },
    ],
    ignore: { text: '엔진 소리는 금세 멀어졌어요.' },
  },
  {
    id: 'mystery_box', tone: 'chance', icon: 'box', title: '정체불명의 상자',
    desc: '해변에 물에 젖지 않은 낯선 상자가 떠밀려 왔어요. 자물쇠는 없지만 안에서 묵직한 소리가 나요.',
    choices: [
      { label: '열어 본다', hint: '행운이면 보급품 · 불운이면 부상 (결과는 열어 봐야 알아요)',
        outcomes: [
          { id: 'good', p: 0.62, eff: { items: { canned: 1, cloth: 1 } },
            result: '뚜껑을 열자 통조림과 깨끗한 천이 나왔어요! 꽤 쓸 만한 보급품입니다.' },
          { id: 'bad', p: 0.38, eff: { stats: { health: -8, sanity: -6 } },
            result: '상자에서 뾰족한 쇳조각이 튀어나와 손을 베였어요… 안에 있던 건 녹슨 고철뿐이었습니다.' },
        ] },
      { label: '그대로 두고 지켜본다', hint: '정신력 +3',
        eff: { stats: { sanity: 3 } },
        result: '수상한 물건은 건드리지 않는 편이 낫죠. 상자는 밀물에 다시 떠내려갔어요.' },
      { label: '밟아서 부순다', hint: '목재 +2 · 정신력 -2',
        eff: { items: { wood: 2 }, stats: { sanity: -2 } },
        result: '상자를 밟아 부수니 쓸 만한 나무판이 나왔어요. …뭔가 아까운 기분도 드네요.' },
    ],
    ignore: { text: '알 수 없는 상자는 모래 위에 그대로 남아 있었어요…' },
  },
  {
    id: 'survivor_trace', tone: 'mood', icon: 'map', title: '생존자 흔적',
    desc: '모래 위에 낯선 발자국과 찢어진 천 조각이 이어져 있어요. 이 섬에 나 말고 다른 사람이 다녀간 흔적 같아요.',
    choices: [
      { label: '발자국을 따라 숲 가장자리까지 가 본다', hint: '스태미나 -14 · 천 +1 · 정신력 +5',
        eff: { stats: { stamina: -14, sanity: 5 }, items: { cloth: 1 } },
        result: '발자국은 바닷가에서 끊겼어요. 돌아오는 길에 찢어진 천을 주웠어요. 누군가는 이 섬에서 살아남았습니다.' },
      { label: '조심스레 주변만 살핀다', hint: '섬유 +1 · 정신력 -4',
        eff: { stats: { sanity: -4 }, items: { fiber: 1 } },
        result: '주변을 살피다 낡은 밧줄 조각을 찾았어요. 등 뒤가 자꾸 신경 쓰입니다.' },
    ],
    ignore: { text: '흔적은 파도에 쓸려 사라졌어요.' },
  },
  {
    id: 'storm_sign', tone: 'threat', icon: 'rain', title: '폭풍 징후',
    desc: '서쪽 하늘에 짙은 먹구름이 몰려와요. 멀리서 낮은 천둥소리가 들립니다. 오늘 밤 폭풍이 몰아칠지도 몰라요.',
    choices: [
      { label: '장작을 모아 모닥불을 든든히 한다', hint: '목재 +2 · 스태미나 -10 · 오늘 밤 멧돼지 확률 -15%',
        eff: { stats: { stamina: -10 }, items: { wood: 2 }, raid: -0.15 },
        result: '장작을 둔덕에 쌓아 두었어요. 밝은 불빛에 멧돼지가 꺼릴 거예요.' },
      { label: '쉼터에 몸을 피해 일찍 잠자리에 든다', hint: '체온 +12 · 내일 아침 스태미나 +8',
        eff: { stats: { warmth: 12 }, nextStats: { stamina: 8 } },
        result: '바람이 불기 전에 몸을 따뜻하게 데웠어요. 푹 잔 덕에 내일 아침이 가뿐할 거예요.' },
    ],
    ignore: { text: '폭풍이 밤새 몰아쳤어요. 다음 날 아침 몸이 얼어붙어 있습니다.', eff: { nextStats: { warmth: -10 } } },
  },
  {
    id: 'night_tracks', tone: 'threat', icon: 'boar', title: '야행성 동물 흔적',
    desc: '숲 가장자리에 날카로운 발톱 자국이 남아 있어요. 짐승의 낮은 숨소리가 들리는 듯도 해요. 오늘 밤 멧돼지가 올지도 몰라요.',
    choices: [
      { label: '창을 챙겨 흔적을 따라가 쫓아낸다', hint: '스태미나 -20 · 정신력 -4 · 오늘 밤 멧돼지 확률 -25%',
        eff: { stats: { stamina: -20, sanity: -4 }, raid: -0.25 },
        result: '숲 가장자리에서 고함을 쳤어요. 짐승들이 발자국만 남기고 물러났습니다.' },
      { label: '모닥불을 크게 피워 경계한다', hint: '목재 -2 · 체온 +8 · 오늘 밤 멧돼지 확률 -10%',
        eff: { stats: { warmth: 8 }, items: { wood: -2 }, raid: -0.10 },
        result: '장작을 더 넣어 불을 키웠어요. 불빛이 밤을 오래 지켜 줄 거예요.' },
    ],
    ignore: { text: '발자국을 그냥 지나쳤어요. 오늘 밤 멧돼지가 더 가까이 올지도 몰라요.', eff: { raid: 0.15 } },
  },
  {
    id: 'treasure_shard', tone: 'chance', icon: 'gem', title: '보물 조각',
    desc: '바위틈에서 반짝이는 금속 조각을 발견했어요. 오래된 지도 조각처럼 보이는데…',
    choices: [
      { label: '조심히 꺼내 살펴본다', hint: '천 +1 · 돌 +1 · 정신력 +5',
        eff: { items: { cloth: 1, stone: 1 }, stats: { sanity: 5 } },
        result: '지도 조각을 닦아 보니 낯선 섬 모양이 그려져 있어요. 이 섬 어딘가에 뭔가 더 묻혀 있을지도 몰라요!' },
      { label: '표시만 해 두고 나중에 온다', hint: '정신력 +2 · 스태미나 +4',
        eff: { stats: { sanity: 2, stamina: 4 } },
        result: '바위에 표시를 남겨 두고 발길을 돌렸어요. 오늘은 체력 안배가 우선이죠.' },
    ],
    ignore: { text: '반짝임은 그냥 바위에 비친 햇빛이었을까요…' },
  },
  {
    id: 'berry_bloom', tone: 'resource', icon: 'berry', title: '열매 풍년',
    desc: '덤불마다 빨간 열매가 유난히 주렁주렁 달렸어요. 오늘 열매를 따면 평소보다 많이 나올 것 같아요.',
    choices: [
      { label: '덤불을 샅샅이 뒤져 많이 딴다', hint: '열매 +4 · 스태미나 -12',
        eff: { items: { berry: 4 }, stats: { stamina: -12 } },
        result: '가방이 묵직해질 만큼 열매를 땄어요!' },
      { label: '내일을 위해 반만 딴다', hint: '열매 +2 · 정신력 +4',
        eff: { items: { berry: 2 }, stats: { sanity: 4 } },
        result: '반만 따고 나머지는 덤불에 남겨 두었어요. 마음이 편안합니다.' },
    ],
    ignore: { text: '열매들은 새들이 다 먹어 버렸어요.' },
  },
  {
    id: 'chill_morning', tone: 'threat', icon: 'thermo', title: '서늘한 아침',
    desc: '아침 공기가 유난히 차갑고, 입김이 하얗게 보여요. 가만히 있으면 몸이 금세 굳는 게 느껴집니다.',
    choices: [
      { label: '모닥불 곁에서 몸을 녹인다', hint: '체온 +14 · 정신력 +3',
        eff: { stats: { warmth: 14, sanity: 3 } },
        result: '불 곁에 앉아 손발이 풀릴 때까지 몸을 녹였어요.' },
      { label: '팔을 휘저으며 몸을 데운다', hint: '스태미나 -8 · 체온 +8 · 체력 +3',
        eff: { stats: { stamina: -8, warmth: 8, health: 3 } },
        result: '체조를 하며 몸을 데웠어요. 금방 후끈해집니다.' },
    ],
    ignore: { text: '그냥 버텨 보기로 했지만, 몸이 점점 차갑게 굳어요.', eff: { stats: { warmth: -8 } } },
  },
  {
    id: 'dolphins', tone: 'mood', icon: 'water', title: '돌고래 무리',
    desc: '먼 바다에 돌고래 무리가 뛰어놀고 있어요! 반짝이는 등이 파도 사이로 오르내립니다.',
    choices: [
      { label: '바닷가로 달려가 구경한다', hint: '스태미나 -8 · 정신력 +12',
        eff: { stats: { stamina: -8, sanity: 12 } },
        result: '돌고래들이 물보라를 일으키며 인사하듯 뛰었어요. 이런 순간이 이 섬에 남을 이유가 됩니다.' },
      { label: '언덕에서 바라본다', hint: '정신력 +6',
        eff: { stats: { sanity: 6 } },
        result: '멀리서 지켜본 것만으로도 마음이 잔잔해졌어요.' },
    ],
    ignore: { text: '돌고래 무리는 먼 바다로 사라졌어요.' },
  },
  {
    id: 'drift_wood', tone: 'resource', icon: 'log', title: '밀물이 준 통나무',
    desc: '밤새 밀물이 해변에 통나무 몇 개를 올려놓고 갔어요. 아직 물기가 축축합니다.',
    choices: [
      { label: '통나무를 캠프로 옮긴다', hint: '목재 +3 · 섬유 +1 · 스태미나 -10 · 벌목 숙련 +1',
        eff: { items: { wood: 3, fiber: 1 }, stats: { stamina: -10 }, mastery: { chop: 1 } },
        result: '통나무 세 개를 나르고 나니 허리가 뻐근해요. 그래도 든든합니다.' },
      { label: '가장 좋은 것만 하나 고른다', hint: '목재 +1 · 스태미나 -3',
        eff: { items: { wood: 1 }, stats: { stamina: -3 } },
        result: '가장 굵은 통나무 하나만 챙겨 왔어요.' },
    ],
    ignore: { text: '통나무들은 다음 파도에 바다로 돌아갔어요.' },
  },
];

export function eventById(id) {
  return DAILY_EVENTS.find(e => e.id === id) || null;
}

export function newState() {
  return {
    ver: 2,
    day: 1,
    hour: 7.2,
    weather: 'sunny',
    stats: { health: 100, hunger: 82, thirst: 74, stamina: 100, warmth: 78, sanity: 86 },
    // V0.4 밸런스: 시작 자원을 줄였다 (열매 1 · 야자 1 · 물 0) — 생존 압박을 위해
    inv: { wood: 0, stone: 0, leaf: 0, fiber: 0, rope: 0, cloth: 0, berry: 1, coconut: 1, fish: 0, cookedFish: 0, canned: 0, water: 0, purifiedWater: 0, bamboo: 0, meat: 0, cookedMeat: 0, ore: 0, clue: 0 },
    // V0.7 탐험 기록 — 랜드마크 하루 1회 탐색 · 지도 단서 보물
    explore: { cave: { lastDay: 0, visits: 0 }, wreck: { lastDay: 0, visits: 0 }, treasureFound: 0 },
    schemaVersion: SCHEMA_VERSION,
    // ── V0.6 (기존 V0.5 세이브에는 없음 → 기본값으로 채워진다) ──
    difficulty: 'normal',
    difficultyLog: [],
    illness: { diarrheaUntil: 0 },   // 이 절대 게임시간(일*24+시)까지 배탈
    sleep: { lastAt: -999, lastNightKey: 0 },
    settings: { quality: 'medium', hudCollapsed: false },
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
    statsLife: { chopped: 0, mined: 0, built: 0, days: 1, cooked: 0, harvests: 0, boars: 0, raids: 0, events: 0 },
    // ── V0.3 (기존 V0.2 세이브에는 없음 → 기본값으로 채워진다) ──
    stage: 0,
    endings: { escape: 0, rescue: 0, paradise: 0 },
    mastery: { chop: 0, mine: 0, fish: 0 },
    rescueShip: 0,
    lastRaidNight: 0,
    raidMiss: 0,
    // ── V0.4 랜덤 일일 이벤트 (기존 V0.3 세이브에는 없음 → 기본값으로 채워진다) ──
    dailyEvent: null,     // { day, id, status: 'pending'|'done'|'ignored', choiceId, result, outcome }
    eventMods: { raidProb: 0, raidNight: 0, collector: 0, nextStats: {}, nextItems: {}, fishDay: 0, fishSucc: 0, fishDouble: 0 },
    eventMiss: 0,
    lastEventId: '',
    savedAt: 0,
  };
}

// ─────────────────────────────────────────────────────────────
//  V0.6 schemaVersion 마이그레이션
//   v1(구세이브: schemaVersion 없음) → v2: 기존 '물'은 빗물 수집기·표류물에서 온 안전한 물이었으므로 '정수된 물'로 이관
//   v2 → v3: 난이도·품질·배탈·수면 기본값 추가 (sanitizeState에서 채움)
// ─────────────────────────────────────────────────────────────
export function migrateState(raw) {
  if (!raw || typeof raw !== 'object' || raw.ver !== 2) return null;
  const s = { ...raw };
  const from = Math.max(1, Math.min(SCHEMA_VERSION, Math.floor(Number(raw.schemaVersion) || 1)));
  if (from < 2) {
    const inv0 = (raw.inv && typeof raw.inv === 'object') ? raw.inv : {};
    const safe = Math.max(0, Math.floor(Number(inv0.water) || 0));
    s.inv = { ...inv0, purifiedWater: (Math.floor(Number(inv0.purifiedWater) || 0)) + safe, water: 0 };
  }
  s.schemaVersion = SCHEMA_VERSION;
  return s;
}

// 세이브가 유효한 모양인지 가볍게 검사
export function sanitizeState(s) {
  if (!s || typeof s !== 'object' || s.ver !== 2) return null;
  s = migrateState(s);
  if (!s) return null;
  const base = newState();
  try {
    const out = { ...base, ...s };
    out.stats = { ...base.stats, ...(s.stats || {}) };
    out.inv = { ...base.inv, ...(s.inv || {}) };
    out.tools = { ...base.tools, ...(s.tools || {}) };
    out.hero = { ...base.hero, ...(s.hero || {}) };
    out.statsLife = { ...base.statsLife, ...(s.statsLife || {}) };
    out.endings = { ...base.endings, ...(s.endings || {}) };
    out.mastery = { ...base.mastery, ...(s.mastery || {}) };
    // ── V0.4 일일 이벤트 상태를 조용히 정상화 (V0.3 구세이브는 기본값) ──
    const em = (s.eventMods && typeof s.eventMods === 'object') ? s.eventMods : {};
    out.eventMods = {
      raidProb: clamp(Number(em.raidProb) || 0, -0.6, 0.6),
      raidNight: Math.max(0, Math.floor(Number(em.raidNight) || 0)),
      collector: clamp(Math.floor(Number(em.collector) || 0), -3, 3),
      nextStats: {}, nextItems: {},
      fishDay: Math.max(0, Math.floor(Number(em.fishDay) || 0)),
      fishSucc: clamp(Number(em.fishSucc) || 0, 0, 0.5),
      fishDouble: clamp(Number(em.fishDouble) || 0, 0, 0.8),
    };
    for (const k of Object.keys(base.stats)) {
      const v = Number(em.nextStats && em.nextStats[k]);
      if (v) out.eventMods.nextStats[k] = clamp(v, -60, 60);
    }
    for (const k of Object.keys(base.inv)) {
      const v = Number(em.nextItems && em.nextItems[k]);
      if (v) out.eventMods.nextItems[k] = clamp(Math.floor(v), -30, 30);
    }
    out.eventMiss = Math.max(0, Math.floor(Number(out.eventMiss) || 0));
    out.lastEventId = typeof out.lastEventId === 'string' && DAILY_EVENTS.some(e => e.id === out.lastEventId) ? out.lastEventId : '';
    const de = s.dailyEvent;
    const normDay = Math.max(1, Math.floor(Number(out.day) || 1));
    if (de && typeof de === 'object' && DAILY_EVENTS.some(e => e.id === de.id) && Number(de.day) >= 1) {
      out.dailyEvent = {
        day: Math.floor(Number(de.day)),
        id: de.id,
        status: ['pending', 'done', 'ignored'].includes(de.status) ? de.status : 'done',
        choiceId: (de.choiceId === null || de.choiceId === undefined) ? null : Math.max(0, Math.floor(Number(de.choiceId) || 0)),
        result: typeof de.result === 'string' ? de.result.slice(0, 400) : '',
        outcome: typeof de.outcome === 'string' ? de.outcome.slice(0, 40) : '',
      };
    } else out.dailyEvent = null;
    // 오늘(DAY)의 이벤트만 유효 — 다른 날의 기록은 정리한다
    if (out.dailyEvent && out.dailyEvent.day !== normDay) out.dailyEvent = null;
    if (!Array.isArray(out.buildings)) out.buildings = [];
    out.buildings = out.buildings.filter(b => b && BUILDINGS[b.type]).map(b => {
      const e = { ...b };
      e.x = Number.isFinite(Number(e.x)) ? Number(e.x) : 0;
      e.z = Number.isFinite(Number(e.z)) ? Number(e.z) : 0;
      e.rot = Number.isFinite(Number(e.rot)) ? Number(e.rot) : 0;
      const def = BUILDINGS[e.type];
      e.level = (def.upgrade && String(e.level) === '2') ? 2 : 1;   // V0.7: 업그레이드 레벨 (구세이브는 1)
      return e;
    });
    // V0.7: 탐험 상태 정상화 (구세이브는 기본값)
    const ex = (s.explore && typeof s.explore === 'object') ? s.explore : {};
    const exPart = k => {
      const p = (ex[k] && typeof ex[k] === 'object') ? ex[k] : {};
      return { lastDay: Math.max(0, Math.floor(Number(p.lastDay) || 0)), visits: Math.max(0, Math.floor(Number(p.visits) || 0)) };
    };
    out.explore = { cave: exPart('cave'), wreck: exPart('wreck'), treasureFound: Math.max(0, Math.floor(Number(ex.treasureFound) || 0)) };
    out.day = Math.max(1, Math.floor(out.day || 1));
    out.hour = clamp(Number(out.hour) || 7, 0, 24);
    out.stage = clamp(Math.floor(Number(out.stage) || 0), 0, STAGES.length - 1);
    out.goalIndex = clamp(Math.floor(Number(out.goalIndex) || 0), 0, GOALS.length);
    out.rescueShip = out.rescueShip ? 1 : 0;
    out.lastRaidNight = Math.floor(Number(out.lastRaidNight) || 0);
    out.raidMiss = Math.max(0, Math.floor(Number(out.raidMiss) || 0));
    for (const k of Object.keys(out.endings)) out.endings[k] = out.endings[k] ? 1 : 0;
    for (const k of Object.keys(out.mastery)) out.mastery[k] = Math.max(0, Math.floor(Number(out.mastery[k]) || 0));
    for (const k of Object.keys(out.statsLife)) out.statsLife[k] = Math.max(0, Math.floor(Number(out.statsLife[k]) || 0));
    for (const k of Object.keys(out.stats)) out.stats[k] = clamp(Number(out.stats[k]) || 0, 0, 100);
    for (const k of Object.keys(out.inv)) out.inv[k] = Math.max(0, Math.floor(Number(out.inv[k]) || 0));
    // ── V0.6: 난이도 · 배탈 · 수면 · 그래픽 품질 정상화 ──
    out.difficulty = DIFFICULTIES[s.difficulty] ? s.difficulty : 'normal';
    out.difficultyLog = Array.isArray(s.difficultyLog) ? s.difficultyLog.slice(-50)
      .filter(x => x && DIFFICULTIES[x.from] && DIFFICULTIES[x.to])
      .map(x => ({ day: Math.max(1, Math.floor(Number(x.day) || 1)), from: x.from, to: x.to })) : [];
    const ill = (s.illness && typeof s.illness === 'object') ? s.illness : {};
    out.illness = { diarrheaUntil: Math.max(0, Number(ill.diarrheaUntil) || 0) };
    const slp = (s.sleep && typeof s.sleep === 'object') ? s.sleep : {};
    out.sleep = {
      lastAt: Number.isFinite(Number(slp.lastAt)) ? Number(slp.lastAt) : -999,
      lastNightKey: Math.max(0, Math.floor(Number(slp.lastNightKey) || 0)),
    };
    const stg = (s.settings && typeof s.settings === 'object') ? s.settings : {};
    out.settings = {
      quality: QUALITY[stg.quality] ? stg.quality : 'medium',
      hudCollapsed: !!stg.hudCollapsed,
    };
    out.schemaVersion = SCHEMA_VERSION;
    return out;
  } catch (e) {
    return null;
  }
}

// V0.6: JSON 내보내기용 — 저장과 같은 모양의 문자열
export function exportStateText(state) {
  return JSON.stringify({ ...state, schemaVersion: SCHEMA_VERSION, exportedAt: Date.now() }, null, 1);
}

// V0.6: JSON 가져오기 검증 — 형식·버전·값 범위를 검사하고, 잘못된 파일은 덮어쓰지 않는다
// 반환: { ok: true, state } 또는 { ok: false, reason }
export function validateImport(text) {
  const bad = reason => ({ ok: false, reason });
  if (typeof text !== 'string' || !text.trim()) return bad('파일이 비어 있어요');
  if (text.length > 2_000_000) return bad('파일이 너무 커요');
  let raw;
  try { raw = JSON.parse(text); } catch (e) { return bad('JSON 형식이 올바르지 않아요'); }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return bad('저장 파일 형식이 아니에요');
  if (raw.ver !== 2) return bad('지원하지 않는 저장 파일(ver)이에요');
  if (raw.schemaVersion !== undefined) {
    const sv = Number(raw.schemaVersion);
    if (!Number.isInteger(sv) || sv < 1 || sv > SCHEMA_VERSION) return bad(`지원하지 않는 저장 버전(schemaVersion ${raw.schemaVersion})이에요`);
  }
  if (typeof raw.day !== 'number' || !Number.isFinite(raw.day) || raw.day < 1 || raw.day > 99999) return bad('날짜(day) 값이 올바르지 않아요');
  if (typeof raw.hour !== 'number' || !Number.isFinite(raw.hour) || raw.hour < 0 || raw.hour > 24) return bad('시간(hour) 값이 올바르지 않아요');
  if (!raw.stats || typeof raw.stats !== 'object' || Array.isArray(raw.stats)) return bad('생존 수치(stats)가 없어요');
  for (const k of ['health', 'hunger', 'thirst', 'stamina', 'warmth', 'sanity']) {
    const v = raw.stats[k];
    if (v !== undefined && (typeof v !== 'number' || !Number.isFinite(v) || v < 0 || v > 100)) return bad(`생존 수치(${k})가 0~100 범위를 벗어났어요`);
  }
  if (!raw.inv || typeof raw.inv !== 'object' || Array.isArray(raw.inv)) return bad('가방 데이터(inv)가 없어요');
  for (const [k, v] of Object.entries(raw.inv)) {
    if (!ITEM_META[k]) continue;
    if (typeof v !== 'number' || !Number.isFinite(v) || v < 0 || v > 99999) return bad(`가방 수량(${k})이 올바르지 않아요`);
  }
  if (!raw.hero || typeof raw.hero !== 'object' || !Number.isFinite(raw.hero.x) || !Number.isFinite(raw.hero.z)) return bad('캐릭터 위치(hero)가 올바르지 않아요');
  if (Math.abs(raw.hero.x) > 60 || Math.abs(raw.hero.z) > 60) return bad('캐릭터 위치가 섬 밖이에요');
  if (raw.buildings !== undefined) {
    if (!Array.isArray(raw.buildings)) return bad('건물 목록(buildings) 형식이 올바르지 않아요');
    for (const b of raw.buildings) {
      if (!b || typeof b !== 'object' || !BUILDINGS[b.type]) return bad('알 수 없는 건물이 들어 있어요');
      if (!Number.isFinite(Number(b.x)) || !Number.isFinite(Number(b.z))) return bad('건물 위치가 올바르지 않아요');
      if (b.level !== undefined && ![1, 2].includes(Number(b.level))) return bad('건물 레벨(level)이 올바르지 않아요');
    }
  }
  const st = sanitizeState(raw);
  if (!st) return bad('저장 데이터를 해석할 수 없어요');
  return { ok: true, state: st };
}
