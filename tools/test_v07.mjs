// V0.7 검증 — 건물 90° 회전(R·모바일 버튼) · Lv.2 업그레이드(화덕·견고한 오두막·대형 정수 수집기·풍요로운 텃밭) · 철거 50% 회수
//              · 동굴·난파선 탐험(광석·지도 단서·보물·횃불 보너스·하루 1회)
//              · PC 조작(좌클릭 이동/자동 채집, 우클릭 드래그 회전, Q/E 회전, 호버 커서, 조이스틱 숨김)
//              · schemaVersion 3 호환 (구 V0.6 세이브 로드)
// 실행: tools/run.sh tools/test_v07.mjs [--base URL] [--out DIR] [--only all|compat|build|explore|pc|mobile]
import { chromium } from 'playwright';
import { mkdir } from 'node:fs/promises';

const argv = process.argv.slice(2);
const arg = (name, def) => { const i = argv.indexOf(name); return i >= 0 ? argv[i + 1] : def; };
const BASE = arg('--base', process.env.BASE || 'http://127.0.0.1:8770/index.html');
const OUT = arg('--out', process.env.OUT || '/workspace/work/survival_island_3d/shots');
const ONLY = arg('--only', 'all');
await mkdir(OUT, { recursive: true });

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const errors = [];
const fails = [];
const R = { version: {}, compat: {}, rotate: {}, upgrade: {}, demolish: {}, cave: {}, wreck: {}, pc: {}, mobile: {} };
const ok = (name, cond, detail) => { if (!cond) fails.push(`${name}${detail !== undefined ? ' :: ' + JSON.stringify(detail).slice(0, 420) : ''}`); };
const eq = (a, b, tol = 0.02) => Math.abs(a - b) <= tol;
const ev = (page, fn, a) => page.evaluate(fn, a);
const shoot = async (page, name) => {
  for (let i = 0; i < 3; i++) { try { await page.screenshot({ path: `${OUT}/${name}`, timeout: 30000 }); return `${OUT}/${name}`; } catch (e) { await page.waitForTimeout(800); } }
  errors.push(`[shot] ${name} failed`);
  return `${OUT}/${name}`;
};
function watch(page, tag) {
  page.on('console', m => { if (m.type() === 'error') errors.push(`[${tag} console] ${m.text()}`); });
  page.on('pageerror', e => errors.push(`[${tag} pageerror] ${e.message} | ${(e.stack || '').split('\n').slice(1, 3).join(' | ')}`));
}
async function open(ctx, tag) {
  const page = await ctx.newPage();
  watch(page, tag);
  await page.goto(BASE, { waitUntil: 'load', timeout: 90000 });
  await page.waitForFunction(() => window.__island && window.__island.ready, null, { timeout: 90000 });
  await page.waitForTimeout(900);
  return page;
}
async function reloadReady(page) {
  await page.reload({ waitUntil: 'load', timeout: 90000 });
  await page.waitForFunction(() => window.__island && window.__island.ready, null, { timeout: 90000 });
  await page.waitForTimeout(700);
}
const waitFor = (page, fn, t = 15000, a) => page.waitForFunction(fn, a, { timeout: t, polling: 80 });
const waitUntil = async (page, fn, a, t = 15000) => { try { await page.waitForFunction(fn, a, { timeout: t, polling: 80 }); return true; } catch (e) { return false; } };
const frames = async (page, n = 3) => {
  const f0 = await ev(page, () => __island.frameNo);
  await waitUntil(page, a => __island.frameNo >= a[0] + a[1], [f0, n], 15000);
};
const waitModal = (page, t = 10000) => page.waitForFunction(() => !document.getElementById('modal-backdrop').classList.contains('hidden'), null, { timeout: t, polling: 100 });
const waitModalHidden = (page, t = 10000) => page.waitForFunction(() => document.getElementById('modal-backdrop').classList.contains('hidden'), null, { timeout: t, polling: 100 });
const modalText = page => ev(page, () => ({ title: document.getElementById('modal-title').textContent, body: document.getElementById('modal-body').innerText }));
const pinRandom = (page, v) => ev(page, (val) => { if (!window.__origRandom) window.__origRandom = Math.random; Math.random = () => val; }, v);
const unpinRandom = (page) => ev(page, () => { if (window.__origRandom) { Math.random = window.__origRandom; window.__origRandom = null; } });

async function standAt(page, x, z, test) {
  for (const [ox, oz] of [[0, 0], [-1.3, 0], [0, 1.3], [1.3, 0], [0, -1.3], [0.95, 0.95], [-0.95, 0.95], [-0.95, -0.95], [0.95, -0.95], [0, -2.2], [0, 2.2], [-2.2, 0], [2.2, 0]]) {
    await ev(page, ([px, pz]) => __island.teleport(px, pz), [x + ox, z + oz]);
    await frames(page, 3);
    const t = await ev(page, () => __island.target);
    if (t && test(t)) return { t, x: x + ox, z: z + oz };
  }
  return null;
}
async function screenPick(page, x, y, z, kind) {
  for (const dy of [0.8, 1.2, 0.5, 1.6, 2.0, 0.3, 2.4]) {
    const s = await ev(page, ([wx, wy, wz]) => __island.worldToScreen(wx, wy, wz), [x, y + dy, z]);
    if (s.x < 30 || s.x > 1250 || s.y < 90 || s.y > 810) continue;
    for (const [dx2, dy2] of [[0, 0], [0, 14], [12, 0], [-12, 0], [0, -14], [20, 10], [-20, 10]]) {
      const pk = await ev(page, ([cx, cy]) => __island.pickScreen(cx, cy), [s.x + dx2, s.y + dy2]);
      if (pk && pk.kind === kind) return { x: s.x + dx2, y: s.y + dy2, pk };
    }
  }
  return null;
}
async function settleAz(page) {
  let prev = await ev(page, () => __island.camAzimuth);
  for (let i = 0; i < 16; i++) {
    await frames(page, 4);
    const cur = await ev(page, () => __island.camAzimuth);
    if (Math.abs(cur - prev) < 0.0015) return cur;
    prev = cur;
  }
  return prev;
}
const snapInv = page => ev(page, () => { const i = __island.state.inv; return { wood: i.wood, stone: i.stone, leaf: i.leaf, fiber: i.fiber, rope: i.rope, cloth: i.cloth, berry: i.berry, coconut: i.coconut, fish: i.fish, cookedFish: i.cookedFish, canned: i.canned, ore: i.ore, clue: i.clue, purifiedWater: i.purifiedWater }; });
const diffInv = (a, b) => { const d = {}; for (const k of Object.keys(a)) { const v = (b[k] || 0) - (a[k] || 0); if (v !== 0) d[k] = v; } return d; };

// ═══════════════════════════════════════════════════════════════
//  1) COMPAT — V0.6(schemaVersion 3) 구세이브 호환 · 버전/설정
// ═══════════════════════════════════════════════════════════════
async function runCompat(ctx) {
  const page = await open(ctx, 'compat');
  const log = (...a) => console.log('[C]', ...a);
  const oldSave = {
    ver: 2, schemaVersion: 3, day: 5, hour: 9, weather: 'sunny', difficulty: 'normal',
    stats: { health: 80, hunger: 70, thirst: 60, stamina: 90, warmth: 80, sanity: 75 },
    inv: { wood: 10, stone: 5, leaf: 3, fiber: 2, rope: 1, cloth: 1, berry: 2, coconut: 1, fish: 0, cookedFish: 0, canned: 1, water: 0, purifiedWater: 1, bamboo: 0, meat: 0, cookedMeat: 0 },
    tools: { axe: true, spear: true, rod: false, torch: false }, equipped: null,
    buildings: [{ type: 'campfire', x: 4.6, z: 6.2, rot: 0.3, stage: 1 }, { type: 'collector', x: 4.4, z: 2.6, rot: 0, stage: 1, charge: 2 }],
    nodes: null, drift: { day: 5, variant: 'chest', x: 13.5, z: -10.4, active: 1 },
    hero: { x: 2, z: 12.2, rot: 3.14 }, stage: 2, endings: { escape: 0, rescue: 0, paradise: 0 }, mastery: { chop: 5, mine: 2, fish: 0 },
    dailyEvent: null, eventMods: {}, eventMiss: 0, lastEventId: '', settings: { quality: 'medium', hudCollapsed: false },
    sleep: { lastAt: 0, lastNightKey: 0 }, illness: { diarrheaUntil: 0 }, difficultyLog: [], statsLife: { chopped: 3, mined: 1, built: 2, days: 5, cooked: 1, harvests: 0, boars: 0, raids: 0, events: 0 },
  };
  await ev(page, (s) => localStorage.setItem('survival_island_3d_save_v2', JSON.stringify(s)), oldSave);
  await reloadReady(page);
  const st = await ev(page, () => ({
    version: __island.version, schema: __island.schemaVersion, day: __island.state.day,
    savedSchema: JSON.parse(localStorage.getItem('survival_island_3d_save_v2')).schemaVersion,
    buildings: __island.buildingsFull, explore: __island.exploreState, inv: { ore: __island.state.inv.ore, clue: __island.state.inv.clue, wood: __island.state.inv.wood },
    landmarks: Object.keys(__island.landmarks), joystick: __island.joystickVisible, touch: __island.touchUi, mouse: __island.mouseButtons,
  }));
  R.compat = st;
  log('compat load', JSON.stringify(st));
  ok('version is 0.7.0', st.version === '0.7.0', st.version);
  ok('schemaVersion stays 3 (compatible)', st.schema === 3 && st.savedSchema === 3, [st.schema, st.savedSchema]);
  ok('V0.6 save (schemaVersion 3, no level/explore/ore/clue) loads on DAY 5', st.day === 5, st.day);
  ok('old buildings get level 1 & default names (모닥불/빗물 수집기)', st.buildings.length === 2 && st.buildings.every(b => b.level === 1) && st.buildings[0].name === '모닥불' && st.buildings[1].name === '빗물 수집기', st.buildings);
  ok('explore state defaults to empty for old save', st.explore.cave.visits === 0 && st.explore.wreck.visits === 0 && st.explore.treasureFound === 0, st.explore);
  ok('new items (광석·지도 단서) default to 0 without wiping old inventory', st.inv.ore === 0 && st.inv.clue === 0 && st.inv.wood === 10, st.inv);
  ok('landmarks exist (cave, wreck)', st.landmarks.includes('cave') && st.landmarks.includes('wreck'), st.landmarks);
  ok('desktop hides virtual joystick before touch input', st.joystick === false && st.touch.active === false, st.touch);
  ok('mouse buttons split: LEFT disabled(null), RIGHT/MIDDLE rotate, 2 touch configs kept', st.mouse.left === null && st.mouse.right === 0 && st.mouse.middle === 0 && st.mouse.touches === 2, st.mouse);

  // 구세이브의 건물 업그레이드 → 저장 → 재로드에도 level 2 유지
  await ev(page, () => { __island.give('wood', 30); __island.give('stone', 30); });
  const up = await ev(page, () => __island.upgradeAt('campfire'));
  await ev(page, () => __island.save());
  await reloadReady(page);
  const after = await ev(page, () => __island.buildingsFull.find(b => b.type === 'campfire'));
  R.compat.afterUpgradeReload = { up, after };
  ok('upgraded building level 2 persists through save/reload (화덕)', up.ok === true && after && after.level === 2 && after.name === '화덕', { up, after });

  // 설정 메뉴: V0.7 · 조작 안내 · 업그레이드/철거/탐험 항목
  await page.click('#btn-menu'); await waitModal(page); await page.waitForTimeout(300);
  const menu = await modalText(page);
  R.compat.menu = menu.body.slice(-900);
  await shoot(page, 'v07_desktop_menu_controls.png');
  ok('settings menu shows V0.7 + schemaVersion 3 + 새로 열리는 것 wording', /V0\.7/.test(menu.body) && menu.body.includes('schemaVersion 3') && menu.body.includes('새로 열리는 것'), menu.body.slice(-260));
  ok('controls guide covers WASD/좌클릭/우클릭(Q/E)/휠/Space/R', ['WASD', '좌클릭', '우클릭 드래그(Q/E)', '휠', 'Space', 'R'].every(w => menu.body.includes(w)), menu.body.slice(menu.body.indexOf('조작 방법'), menu.body.indexOf('조작 방법') + 220));
  ok('menu lists exploration & building upgrade/demolish stats', menu.body.includes('동굴 · 난파선 탐색') && menu.body.includes('건물 업그레이드 · 철거'), menu.body.slice(0, 600));
  await page.click('#modal-close'); await waitModalHidden(page);
}

// ═══════════════════════════════════════════════════════════════
//  2) BUILD — 회전 · Lv.2 업그레이드 4종 · 효과 · 철거 50%
// ═══════════════════════════════════════════════════════════════
async function runBuild(ctx) {
  const page = await open(ctx, 'build');
  const log = (...a) => console.log('[B]', ...a);
  await ev(page, () => localStorage.clear());
  await reloadReady(page);

  await ev(page, () => {
    __island.give('wood', 160); __island.give('stone', 120); __island.give('leaf', 80); __island.give('fiber', 80);
    __island.give('rope', 60); __island.give('cloth', 60); __island.give('berry', 5); __island.give('coconut', 5);
    __island.state.stage = 3; __island.state.stats.stamina = 100; __island.state.hour = 15;
    __island.teleport(1.4, 9.6);
  });
  await frames(page, 4);

  // ── 건설 모달 → 배치 → R 회전 ──
  await page.click('.mbtn[data-modal="build"]'); await waitModal(page); await page.waitForTimeout(250);
  const buildTxt = (await modalText(page)).body;
  ok('build modal opened with campfire build button', buildTxt.includes('모닥불') && buildTxt.includes('짓기'), buildTxt.slice(0, 120));
  await page.click('[data-act="build:campfire"]');
  await waitUntil(page, () => !!__island.placing, null, 8000);
  await frames(page, 3);
  if (!(await ev(page, () => __island.placing && __island.placing.valid))) {
    await page.click('#btn-place-follow');
    await waitUntil(page, () => __island.placing && __island.placing.valid === true, null, 12000);
  }
  const p0 = await ev(page, () => ({ p: __island.placing, az: __island.camAzimuth, rotBtn: __island.rotateBtnVisible, barTxt: document.getElementById('place-bar').innerText }));
  log('placing start', JSON.stringify(p0));
  ok('placing ghost appears valid; rotate button visible & place-bar mentions 회전', p0.p && p0.p.valid === true && p0.rotBtn === true && p0.barTxt.includes('회전'), p0);
  ok('initial rotation offset is 0 and ghost faces camera azimuth', p0.p.rotSteps === 0 && p0.p.rotOffset === 0 && eq(p0.p.rot, p0.az, 0.05) && eq(p0.p.ghostRotY, p0.p.rot, 0.05), p0);

  await page.keyboard.press('KeyR');
  await waitUntil(page, () => __island.placing && __island.placing.rotSteps === 1, null, 6000);
  await frames(page, 2);
  const p1 = await ev(page, () => ({ p: __island.placing, az: __island.camAzimuth, audio: __island.audio }));
  log('after R', JSON.stringify({ rot: p1.p.rot, steps: p1.p.rotSteps, off: p1.p.rotOffset, ghost: p1.p.ghostRotY }));
  ok('R rotates preview by 90° (rotSteps 1, offset π/2, rot & ghost +90°)', p1.p.rotSteps === 1 && eq(p1.p.rotOffset, Math.PI / 2, 0.01) && eq(p1.p.rot, p1.az + Math.PI / 2, 0.05) && eq(p1.p.ghostRotY, p1.p.rot, 0.05), { p: p1.p, az: p1.az });
  ok('rotate sound played (audio.playLog.rotate ≥ 1)', p1.audio && p1.audio.playLog.rotate >= 1, p1.audio && p1.audio.playLog);

  // R 3번 더 → 4번째에 0으로 순환
  for (const want of [2, 3, 0]) {
    await page.keyboard.press('KeyR');
    await waitUntil(page, (w) => __island.placing && __island.placing.rotSteps === w, want, 6000);
  }
  const pWrap = await ev(page, () => __island.placing);
  ok('R four times wraps back to 0 (mod 4)', pWrap.rotSteps === 0 && eq(pWrap.rotOffset, 0, 0.01), pWrap);
  // 모바일용 회전 버튼 (데스크톱에서도 동작)
  await page.click('#btn-place-rotate');
  await waitUntil(page, () => __island.placing && __island.placing.rotSteps === 1, null, 6000);
  await frames(page, 2);
  const pBtn = await ev(page, () => ({ p: __island.placing, az: __island.camAzimuth, rotN: __island.fxStats.counters.rotate }));
  ok('rotate button also turns ghost 90° and counts rotate fx', pBtn.p.rotSteps === 1 && eq(pBtn.p.rot, pBtn.az + Math.PI / 2, 0.05) && pBtn.rotN >= 2, pBtn);
  await frames(page, 2);
  await shoot(page, 'v07_desktop_place_rotate.png');

  // 설치 → entry.rot 저장 확인
  await page.click('#btn-place-ok');
  await waitUntil(page, () => __island.buildingTypes.includes('campfire'), null, 12000);
  await frames(page, 3);
  const built = await ev(page, () => ({ info: __island.buildingsInfo[0], entry: __island.state.buildings[0], az: __island.camAzimuth }));
  R.rotate = { p0: p0.p, p1: p1.p, pWrap, pBtn: pBtn.p, built };
  log('built', JSON.stringify({ rot: built.info.rot, entryRot: built.entry.rot, az: built.az, children: built.info.children }));
  ok('placed building keeps the rotated rotation (rot ≈ camAz + π/2, entry saved)', built.info.type === 'campfire' && eq(built.info.rot, built.az + Math.PI / 2, 0.06) && eq(built.entry.rot, built.info.rot, 0.01) && built.entry.level === 1, built.info);
  const c1 = built.info.children;

  // ── 건물 관리 모달 → Lv.2 화덕 업그레이드 ──
  const camp = built.info;
  const nearC = await standAt(page, camp.x, camp.z, t => t.kind === 'building' && t.label === '모닥불');
  ok('near installed campfire: target is 모닥불 & manage button shows', !!nearC && (await ev(page, () => __island.manageBtnVisible)) === true, nearC);
  await page.click('#btn-manage'); await waitModal(page); await page.waitForTimeout(250);
  const mm = await modalText(page);
  log('manage modal', mm.title, '|', mm.body.replace(/\n/g, ' / ').slice(0, 260));
  ok('building manage modal: title 모닥불 관리 · Lv.1 · 화덕 preview · cost · demolish 50% note',
    mm.title === '모닥불 관리' && mm.body.includes('Lv.1') && mm.body.includes('화덕') && mm.body.includes('요리 1개가 2개로') && mm.body.includes('철거') && mm.body.includes('50%') && mm.body.includes('목재'), mm);
  await shoot(page, 'v07_desktop_manage_modal.png');

  const invA = await snapInv(page);
  const stA = await ev(page, () => ({ stamina: __island.state.stats.stamina, upN: __island.fxStats.counters.upgrade, upSfx: (__island.audio && __island.audio.playLog && __island.audio.playLog.upgrade) || 0 }));
  await page.click('[data-act="bld-upgrade"]');
  const upOk = await waitUntil(page, () => __island.buildingsFull[0] && __island.buildingsFull[0].level === 2, null, 10000);
  await frames(page, 3);
  const invB = await snapInv(page);
  const afterUp = await ev(page, () => ({
    full: __island.buildingsFull[0], info: __island.buildingsInfo[0], entry: __island.state.buildings[0],
    stamina: __island.state.stats.stamina, upN: __island.fxStats.counters.upgrade, upSfx: (__island.audio && __island.audio.playLog && __island.audio.playLog.upgrade) || 0,
    modal: { title: __island.modalTitle, body: document.getElementById('modal-body').innerText },
    toasts: [...document.querySelectorAll('.toast')].map(t => t.textContent),
  }));
  const upDelta = diffInv(invA, invB);
  R.upgrade.campfire = { upOk, afterUp, upDelta, staminaDelta: +(afterUp.stamina - stA.stamina).toFixed(2) };
  log('campfire upgrade', JSON.stringify({ level: afterUp.full.level, name: afterUp.full.name, children: afterUp.info.children, delta: upDelta, stDelta: R.upgrade.campfire.staminaDelta, sfx: afterUp.upSfx }));
  ok('campfire upgraded to Lv.2 화덕', upOk && afterUp.full.type === 'campfire' && afterUp.full.level === 2 && afterUp.full.name === '화덕', afterUp.full);
  ok('upgrade consumes exact cost (목재 -4, 돌 -6) and stamina -4', upDelta.wood === -4 && upDelta.stone === -6 && Object.keys(upDelta).length === 2 && R.upgrade.campfire.staminaDelta <= -3.5 && R.upgrade.campfire.staminaDelta >= -4.6, { upDelta, st: R.upgrade.campfire.staminaDelta });
  ok('Lv.2 model differs in 3D (mesh count grows)', afterUp.info.children > c1 + 5, { lvl1: c1, lvl2: afterUp.info.children });
  ok('upgrade sound & fx counter recorded', afterUp.upSfx >= 1 && afterUp.upN >= 1, { sfx: afterUp.upSfx, fx: afterUp.upN });
  ok('upgrade toast + re-rendered modal shows 최고 단계', afterUp.toasts.some(t => t.includes('Lv.2') && t.includes('화덕')) && afterUp.modal.title === '화덕 관리' && afterUp.modal.body.includes('최고 단계'), { toasts: afterUp.toasts, modal: afterUp.modal.title });
  await page.click('#modal-close'); await waitModalHidden(page);

  // 화덕 효과: 생선 1마리 → 구운 생선 2마리
  await ev(page, () => { const s = __island.state; s.inv.fish = 1; s.inv.meat = 0; s.inv.water = 0; s.inv.cookedFish = 0; s.stats.stamina = 100; s.hour = 15; });
  const nearH = await standAt(page, camp.x, camp.z, t => t.kind === 'building' && t.label === '화덕');
  ok('upgraded building label changes to 화덕', !!nearH, nearH && nearH.t);
  await page.keyboard.press('Space');
  const cooked = await waitUntil(page, () => __island.state.inv.cookedFish >= 2 && __island.state.inv.fish === 0, null, 15000);
  await frames(page, 2);
  const cookState = await ev(page, () => ({ inv: __island.state.inv, toasts: [...document.querySelectorAll('.toast')].map(t => t.textContent) }));
  R.upgrade.cook = { cooked, fish: cookState.inv.fish, cookedFish: cookState.inv.cookedFish, toasts: cookState.toasts };
  log('hearth cook', JSON.stringify(R.upgrade.cook));
  ok('화덕 cooking bonus: 1 fish → 2 cookedFish', cooked && cookState.inv.fish === 0 && cookState.inv.cookedFish === 2 && cookState.toasts.some(t => t.includes('화덕')), R.upgrade.cook);
  await ev(page, () => __island.setHour(11));
  await ev(page, () => __island.setCameraAzimuth(0.35, 0.84, 20));
  await ev(page, ([cx, cz]) => __island.teleport(cx - 1.5, cz + 3.4), [camp.x, camp.z]);
  await frames(page, 5);
  await shoot(page, 'v07_desktop_upgraded_hearth.png');

  // ── 나머지 3종 + 작업대 Lv.1 입력 → 재로드 후 업그레이드/효과/철거 검증 ──
  await ev(page, (campEntry) => {
    const s = __island.state;
    s.buildings = [
      campEntry,
      { type: 'shelter', x: -1.6, z: 5.2, rot: 0.2, stage: 1, level: 1 },
      { type: 'collector', x: 4.4, z: 2.6, rot: 0, stage: 1, level: 1, charge: 0 },
      { type: 'farm', x: -2.2, z: 9.2, rot: 0, stage: 1, level: 1 },
      { type: 'workbench', x: 0.5, z: 2.2, rot: 0.4, stage: 1, level: 1 },
    ];
    s.stage = 3; s.hour = 15; s.stats.stamina = 100;
    __island.save();
  }, afterUp.entry);
  await reloadReady(page);
  const init = await ev(page, () => __island.buildingsInfo.map(b => ({ type: b.type, level: b.level, name: b.name, children: b.children })));
  const lvl1c = Object.fromEntries(init.map(b => [b.type, b.children]));
  R.upgrade.initialChildren = lvl1c;
  log('injected', JSON.stringify(init));
  ok('reloaded: campfire stays Lv.2 화덕, others Lv.1', init.find(b => b.type === 'campfire').level === 2 && init.filter(b => b.type !== 'campfire').every(b => b.level === 1), init);

  // 빗물/텃밭/오두막 Lv.1 효과 기준값
  await ev(page, () => { __island.state.stats.stamina = 10; });
  await page.click('#btn-rest'); await waitModal(page); await page.waitForTimeout(200);
  await page.click('[data-act="rest"]'); await waitModalHidden(page);
  await frames(page, 2);
  const rest1 = await ev(page, () => __island.state.stats.stamina);
  R.upgrade.restLv1 = +rest1.toFixed(1);
  ok('Lv.1 쉘터 rest: stamina +28 (≈38 from 10)', rest1 >= 34 && rest1 <= 42, rest1);

  // ── 견고한 오두막 업그레이드 ──
  const nearS = await standAt(page, -1.6, 5.2, t => t.kind === 'building' && t.label === '야자수 쉘터');
  ok('near shelter: target 야자수 쉘터', !!nearS, nearS && nearS.t);
  await page.click('#btn-manage'); await waitModal(page); await page.waitForTimeout(250);
  const sm = await modalText(page);
  ok('shelter manage modal previews 견고한 오두막 + effect text', sm.body.includes('견고한 오두막') && sm.body.includes('휴식 스태미나 +28 → +38') && sm.body.includes('Lv.2'), sm.body.slice(0, 300));
  let inv0 = await snapInv(page);
  await page.click('[data-act="bld-upgrade"]');
  const sUp = await waitUntil(page, () => { const b = __island.buildingsFull.find(x => x.type === 'shelter'); return b && b.level === 2; }, null, 10000);
  await frames(page, 3);
  let inv1 = await snapInv(page);
  const sDelta = diffInv(inv0, inv1);
  const sInfo = await ev(page, () => __island.buildingsInfo.find(b => b.type === 'shelter'));
  R.upgrade.shelter = { sUp, name: sInfo.name, children: sInfo.children, delta: sDelta };
  log('shelter upgrade', JSON.stringify(R.upgrade.shelter));
  ok('shelter → 견고한 오두막 Lv.2 (cost 목재-14·밧줄-4·천-3 exact, 3D model differs)',
    sUp && sInfo.level === 2 && sInfo.name === '견고한 오두막' && sTensorOk(sDelta) && sInfo.children > lvl1c.shelter + 8, { sInfo, sDelta });
  await page.click('#modal-close'); await waitModalHidden(page);
  // 오두막 Lv.2 rest: +38
  await ev(page, () => { __island.state.stats.stamina = 10; });
  await page.click('#btn-rest'); await waitModal(page); await page.waitForTimeout(200);
  await page.click('[data-act="rest"]'); await waitModalHidden(page);
  await frames(page, 2);
  const rest2 = await ev(page, () => __island.state.stats.stamina);
  R.upgrade.restLv2 = +rest2.toFixed(1);
  log('rest lv1', rest1.toFixed(1), 'lv2', rest2.toFixed(1));
  ok('견고한 오두막 rest: stamina +38 (≈48 from 10, +10 over Lv.1)', rest2 >= 44 && rest2 <= 52 && rest2 - rest1 >= 8, [rest1, rest2]);

  // ── 대형 정수 수집기 업그레이드 + 효과 ──
  const nearCol = await standAt(page, 4.4, 2.6, t => t.kind === 'building' && t.label === '빗물 수집기');
  ok('near collector: target 빗물 수집기 (charge 0/3)', !!nearCol && nearCol.t.verb.includes('/3'), nearCol && nearCol.t);
  await page.click('#btn-manage'); await waitModal(page); await page.waitForTimeout(250);
  const cm = await modalText(page);
  ok('collector manage modal previews 대형 정수 수집기 (저장 용량 3 → 5)', cm.body.includes('대형 정수 수집기') && cm.body.includes('저장 용량 3 → 5'), cm.body.slice(0, 300));
  inv0 = await snapInv(page);
  await page.click('[data-act="bld-upgrade"]');
  const cUp = await waitUntil(page, () => { const b = __island.buildingsFull.find(x => x.type === 'collector'); return b && b.level === 2; }, null, 10000);
  await frames(page, 3);
  inv1 = await snapInv(page);
  const cDelta = diffInv(inv0, inv1);
  const cInfo = await ev(page, () => __island.buildingsInfo.find(b => b.type === 'collector'));
  R.upgrade.collector = { cUp, name: cInfo.name, children: cInfo.children, delta: cDelta };
  log('collector upgrade', JSON.stringify(R.upgrade.collector));
  ok('collector → 대형 정수 수집기 Lv.2 (cost 목재-8·돌-3·천-2 exact, 3D model differs)',
    cUp && cInfo.level === 2 && cInfo.name === '대형 정수 수집기' && cDelta.wood === -8 && cDelta.stone === -3 && cDelta.cloth === -2 && Object.keys(cDelta).length === 3 && cInfo.children > lvl1c.collector + 5, { cInfo, cDelta });
  await page.click('#modal-close'); await waitModalHidden(page);
  await frames(page, 3);
  const colTarget = await ev(page, () => __island.target);
  ok('upgraded collector target shows capacity /5', colTarget && colTarget.kind === 'building' && colTarget.label === '대형 정수 수집기' && colTarget.verb.includes('/5'), colTarget);
  // 용량 5 확인: charge 4 → 다음 날 5에서 캡
  await ev(page, () => { const s = __island.state; const c = s.buildings.find(b => b.type === 'collector'); c.charge = 4; s.hour = 15; s.eventMods.collector = 0; s.eventMods.nextItems = {}; s.eventMods.nextStats = {}; });
  await ev(page, () => __island.nextDay());
  await frames(page, 3);
  const capState = await ev(page, () => ({ b: __island.buildingsFull.find(x => x.type === 'collector'), weather: __island.state.weather }));
  // charge 0부터 하루: +2 (스콜 +3)
  await ev(page, () => { const s = __island.state; const c = s.buildings.find(b => b.type === 'collector'); c.charge = 0; s.hour = 15; s.eventMods.collector = 0; s.eventMods.nextItems = {}; s.eventMods.nextStats = {}; });
  await ev(page, () => __island.nextDay());
  await frames(page, 3);
  const fillState = await ev(page, () => ({ b: __island.buildingsFull.find(x => x.type === 'collector'), weather: __island.state.weather }));
  R.upgrade.collectorFill = { capState, fillState };
  log('collector fill', JSON.stringify(R.upgrade.collectorFill));
  ok('collector Lv.2 capacity 5 (charge 4 → next morning 5, not capped at 3)', capState.b.charge === 5, capState);
  ok('collector Lv.2 daily fill is +2 (storm +3)', fillState.b.charge === (fillState.weather === 'rain' ? 3 : 2), fillState);

  // ── 풍요로운 텃밭 업그레이드 + 효과 ──
  await ev(page, () => { __island.state.stats.stamina = 100; });
  const nearFarm = await standAt(page, -2.2, 9.2, t => t.kind === 'building' && t.label === '텃밭');
  ok('near farm: target 텃밭', !!nearFarm, nearFarm && nearFarm.t);
  await page.click('#btn-manage'); await waitModal(page); await page.waitForTimeout(250);
  const fm = await modalText(page);
  ok('farm manage modal previews 풍요로운 텃밭 (열매 +2 → +4)', fm.body.includes('풍요로운 텃밭') && fm.body.includes('열매 +2 → +4'), fm.body.slice(0, 300));
  inv0 = await snapInv(page);
  await page.click('[data-act="bld-upgrade"]');
  const fUp = await waitUntil(page, () => { const b = __island.buildingsFull.find(x => x.type === 'farm'); return b && b.level === 2; }, null, 10000);
  await frames(page, 3);
  inv1 = await snapInv(page);
  const fDelta = diffInv(inv0, inv1);
  const fInfo = await ev(page, () => __island.buildingsInfo.find(b => b.type === 'farm'));
  R.upgrade.farm = { fUp, name: fInfo.name, children: fInfo.children, delta: fDelta };
  log('farm upgrade', JSON.stringify(R.upgrade.farm));
  ok('farm → 풍요로운 텃밭 Lv.2 (cost 목재-6·섬유-6·밧줄-2 exact, 3D model differs)',
    fUp && fInfo.level === 2 && fInfo.name === '풍요로운 텃밭' && fDelta.wood === -6 && fDelta.fiber === -6 && fDelta.rope === -2 && Object.keys(fDelta).length === 3 && fInfo.children > lvl1c.farm + 10, { fInfo, fDelta });
  await page.click('#modal-close'); await waitModalHidden(page);
  // 아침 수확 +4
  await ev(page, () => { const s = __island.state; s.inv.berry = 0; s.hour = 15; s.eventMods.nextItems = {}; s.eventMods.nextStats = {}; s.eventMods.collector = 0; });
  await ev(page, () => __island.nextDay());
  await frames(page, 3);
  const berryAfter = await ev(page, () => __island.state.inv.berry);
  R.upgrade.farmHarvest = berryAfter;
  log('farm harvest berry', berryAfter);
  ok('풍요로운 텃밭 morning harvest gives +4 berries', berryAfter === 4, berryAfter);

  await ev(page, () => { __island.teleport(1.4, 7.4); __island.setCameraAzimuth(0.3, 0.82, 22); __island.setHour(13.5); });
  await frames(page, 5);
  await shoot(page, 'v07_desktop_upgraded_camp.png');
  // 하루가 바뀌며 일일 사건 모달이 떴다면 닫고 계속 (hour 13.5로 자동 표시 범위 밖이지만 안전장치)
  if (await ev(page, () => __island.modalKind)) { await page.click('#modal-close'); await waitModalHidden(page); }
  await frames(page, 2);

  // ── 철거: Lv.2 오두막(50% 내림 환급) · Lv.1 작업대(소수점 버림) ──
  await ev(page, () => { __island.state.stats.stamina = 100; });
  const nearS2 = await standAt(page, -1.6, 5.2, t => t.kind === 'building' && t.label === '견고한 오두막');
  ok('near upgraded shelter: target 견고한 오두막', !!nearS2, nearS2 && nearS2.t);
  await page.click('#btn-manage'); await waitModal(page); await page.waitForTimeout(250);
  inv0 = await snapInv(page);
  const demSfx0 = await ev(page, () => (__island.audio && __island.audio.playLog && __island.audio.playLog.demolish) || 0);
  await page.click('[data-act="bld-demolish"]'); await page.waitForTimeout(250); await frames(page, 2);
  const d1 = await ev(page, () => ({ cnt: __island.buildingCount, modal: document.getElementById('modal-body').innerText.slice(-90), inv: __island.state.inv.wood }));
  inv1 = await snapInv(page);
  ok('first demolish press asks for confirmation (building kept, no refund yet)', d1.cnt === 5 && d1.modal.includes('한 번 더') && diffInv(inv0, inv1) && Object.keys(diffInv(inv0, inv1)).length === 0, d1);
  await page.click('[data-act="bld-demolish"]');
  await page.waitForTimeout(150);
  const toastsNow = await ev(page, () => [...document.querySelectorAll('.toast')].map(t => t.textContent));
  await waitUntil(page, () => __island.buildingCount === 4, null, 10000);
  await frames(page, 2);
  inv1 = await snapInv(page);
  const dDelta = diffInv(inv0, inv1);
  const dState = await ev(page, () => ({ types: __island.buildingTypes, modalKind: __island.modalKind, demolishN: __island.fxStats.counters.demolish, demSfx: (__island.audio && __island.audio.playLog && __island.audio.playLog.demolish) || 0, lastFx: __island.fxStats.last }));
  dState.toasts = toastsNow;
  R.demolish.shelter = { dDelta, dState };
  log('demolish shelter', JSON.stringify(R.demolish.shelter));
  ok('Lv.2 shelter demolish refunds exact 50% floored (목재+13·야자잎+4·밧줄+3·천+1)', dDelta.wood === 13 && dDelta.leaf === 4 && dDelta.rope === 3 && dDelta.cloth === 1 && Object.keys(dDelta).length === 4, dDelta);
  ok('demolished building removed from world (types), sound played, toast mentions 50%', !dState.types.includes('shelter') && dState.modalKind === null && dState.demolishN >= 1 && dState.demSfx > demSfx0 && dState.toasts.some(t => t.includes('50%')), dState);

  // Lv.1 작업대 철거: floor(8*0.5)=4, floor(2*0.5)=1
  const nearW = await standAt(page, 0.5, 2.2, t => t.kind === 'building' && t.label === '작업대');
  if (!nearW) {
    await ev(page, () => { const b = __island.buildingsInfo.find(x => x.type === 'workbench'); if (b) __island.teleport(b.x, b.z + 2.0); });
    await frames(page, 4);
  }
  await ev(page, () => __island.openBuildingManage('workbench'));
  await waitModal(page); await page.waitForTimeout(250);
  const wm = await modalText(page);
  inv0 = await snapInv(page);
  await page.click('[data-act="bld-demolish"]'); await page.waitForTimeout(200);
  await page.click('[data-act="bld-demolish"]');
  await waitUntil(page, () => !__island.buildingTypes.includes('workbench'), null, 10000);
  await frames(page, 2);
  inv1 = await snapInv(page);
  const wDelta = diffInv(inv0, inv1);
  R.demolish.workbench = { wDelta, modalBody: wm.body.slice(-140) };
  log('demolish workbench', JSON.stringify(R.demolish.workbench));
  ok('Lv.1 workbench modal shows refund 목재+4·돌+1 and delivers exactly that', wm.body.includes('목재 +4') && wm.body.includes('돌 +1') && wDelta.wood === 4 && wDelta.stone === 1 && Object.keys(wDelta).length === 2, { wDelta, body: wm.body.slice(-120) });
}
function sTensorOk(d) { return d.wood === -14 && d.rope === -4 && d.cloth === -3 && Object.keys(d).length === 3; }

// ═══════════════════════════════════════════════════════════════
//  3) EXPLORE — 동굴 · 난파선 · 횃불 보너스 · 하루 1회 · 지도 단서 보물
// ═══════════════════════════════════════════════════════════════
async function runExplore(ctx) {
  const page = await open(ctx, 'explore');
  const log = (...a) => console.log('[E]', ...a);
  await ev(page, () => localStorage.clear());
  await reloadReady(page);
  const lm = await ev(page, () => __island.landmarks);
  log('landmarks', JSON.stringify(lm));
  ok('cave & wreck landmarks built as 3D objects with tags', lm.cave.meshes >= 15 && lm.wreck.meshes >= 15 && lm.cave.tagText.includes('동굴') && lm.wreck.tagText.includes('난파선'), lm);
  ok('cave stands on the cliff side (height>5) and wreck at the beach edge', lm.cave.y > 5 && lm.wreck.y < 1.2 && lm.wreck.z > 8, lm);

  // ── 동굴: 비오염 지점, 횃불 없이 (랜덤 0.99 → 박쥐 없음) ──
  await ev(page, () => { const s = __island.state; s.stats.stamina = 100; s.stats.health = 100; s.stats.sanity = 90; s.hour = 15; __island.teleport(-5.7, -7.6); });
  await frames(page, 4);
  let t = await ev(page, () => __island.target);
  if (!t || t.kind !== 'cave') { await standAt(page, lm.cave.x, lm.cave.z, x => x.kind === 'cave'); t = await ev(page, () => __island.target); }
  const tagVis = await ev(page, () => __island.landmarks.cave.tagVisible);
  ok('cave target: 동굴 탐색 · 스태미나 14 (no torch) & tag visible near', t && t.kind === 'cave' && t.verb.includes('동굴 탐색') && t.verb.includes('스태미나 14') && tagVis === true, { t, tagVis });
  await shoot(page, 'v07_desktop_cave.png');
  await pinRandom(page, 0.99);
  const inv0 = await snapInv(page);
  const st0 = await ev(page, () => ({ ...__island.state.stats })); const sfx0 = await ev(page, () => (__island.audio && __island.audio.playLog) || {});
  await page.keyboard.press('Space');
  const c1 = await waitUntil(page, () => __island.exploreState.cave.visits === 1, null, 15000);
  await frames(page, 4);
  const inv1 = await snapInv(page); const st1 = await ev(page, () => ({ ...__island.state.stats }));
  const cState1 = await ev(page, () => ({ explore: __island.exploreState, sfx: (__island.audio && __island.audio.playLog) || {}, counters: __island.fxStats.counters, toasts: [...document.querySelectorAll('.toast')].map(t => t.textContent), tag: __island.landmarks.cave }));
  const cDelta = diffInv(inv0, inv1);
  R.cave.first = { c1, cDelta, staminaDelta: +(st1.stamina - st0.stamina).toFixed(1), healthDelta: +(st1.health - st0.health).toFixed(1), cState1 };
  log('cave run1', JSON.stringify({ cDelta, st: R.cave.first.staminaDelta, hp: R.cave.first.healthDelta, sfx: cState1.sfx, toast: cState1.toasts }));
  ok('cave explore succeeds (visits 1) with loot stone+2 / ore+1 (deterministic 0.99)', c1 && cDelta.stone === 2 && cDelta.ore === 1 && Object.keys(cDelta).length === 2, cDelta);
  ok('cave costs 14 stamina; cave sound & fx counter & toast recorded', R.cave.first.staminaDelta <= -12.2 && R.cave.first.staminaDelta >= -15.2 && (cState1.sfx.cave || 0) >= 1 && cState1.counters.caveExplore >= 1 && cState1.toasts.some(x => x.includes('동굴') && x.includes('광석')), { st: R.cave.first.staminaDelta, sfx: cState1.sfx, toasts: cState1.toasts });
  ok('cave tag switches to 오늘 탐색 완료 after exploring', cState1.tag.exploredToday === true && cState1.tag.tagText.includes('탐색 완료'), cState1.tag);
  await shoot(page, 'v07_desktop_cave_explore.png');
  await unpinRandom(page);

  // 같은 날 재탐색 차단
  const invSame = await snapInv(page);
  await page.keyboard.press('Space');
  await frames(page, 6);
  const same = await ev(page, () => ({ explore: __island.exploreState.cave, toasts: [...document.querySelectorAll('.toast')].map(t => t.textContent), target: __island.target }));
  ok('second cave explore on same day blocked (visits stays 1, no loot, hint toast)', same.explore.visits === 1 && JSON.stringify(diffInv(invSame, await snapInv(page))) === '{}' && same.toasts.some(x => x.includes('오늘 이미 탐색')), same.toasts);

  // ── 다음 날: 횃불 들고 동굴 (랜덤 0.99 → 깨끗한 횃불 보너스: 돌+3, 광석+2, 스태미나 8) ──
  await ev(page, () => { const s = __island.state; s.tools.torch = true; s.hour = 15; s.stats.stamina = 100; s.stats.health = 100; s.stats.sanity = 90; __island.nextDay(); s.hour = 15; });
  await frames(page, 3);
  await page.click('#hotbar .slot:nth-child(8)'); await page.waitForTimeout(250); await frames(page, 2);
  const torchEq = await ev(page, () => __island.state.equipped);
  await ev(page, () => __island.teleport(-5.7, -7.6));
  await frames(page, 4);
  t = await ev(page, () => __island.target);
  if (!t || t.kind !== 'cave') { await standAt(page, lm.cave.x, lm.cave.z, x => x.kind === 'cave'); t = await ev(page, () => __island.target); }
  ok('torch equipped: cave verb shows torch bonus & stamina 8', torchEq === 'torch' && t && t.kind === 'cave' && t.verb.includes('스태미나 8') && t.verb.includes('횃불 보너스'), { torchEq, t });
  await pinRandom(page, 0.99);
  const invT0 = await snapInv(page); const stT0 = await ev(page, () => ({ ...__island.state.stats }));
  await page.keyboard.press('Space');
  const c2 = await waitUntil(page, () => __island.exploreState.cave.visits === 2, null, 15000);
  await frames(page, 4);
  const invT1 = await snapInv(page); const stT1 = await ev(page, () => ({ ...__island.state.stats }));
  const cState2 = await ev(page, () => ({ toasts: [...document.querySelectorAll('.toast')].map(t => t.textContent), explore: __island.exploreState }));
  const cDelta2 = diffInv(invT0, invT1);
  R.cave.torch = { c2, cDelta: cDelta2, staminaDelta: +(stT1.stamina - stT0.stamina).toFixed(1), healthDelta: +(stT1.health - stT0.health).toFixed(1), toasts: cState2.toasts };
  log('cave torch', JSON.stringify(R.cave.torch));
  ok('torch cave run: costs 8 stamina (less than 14) & yields stone+3 / ore+2', c2 && (R.cave.torch.staminaDelta - R.cave.first.staminaDelta) >= 4 && R.cave.torch.staminaDelta <= -6.2 && R.cave.torch.staminaDelta >= -9.2 && cDelta2.stone === 3 && cDelta2.ore === 2 && Object.keys(cDelta2).length === 2, R.cave.torch);
  ok('torch cave toast mentions 횃불 깊숙이 & no bat penalty', cState2.toasts.some(x => x.includes('횃불') && x.includes('동굴')) && R.cave.torch.healthDelta > -1, R.cave.torch);
  await shoot(page, 'v07_desktop_torch_cave.png');

  // ── 맨손 + 랜덤 0.01 → 박쥐 피해 (체력 -5 · 정신력 -6) ──
  await page.click('#hotbar .slot:nth-child(8)'); await page.waitForTimeout(200);   // 횃불 해제
  await ev(page, () => { const s = __island.state; s.hour = 15; s.stats.stamina = 100; s.stats.health = 100; s.stats.sanity = 90; __island.nextDay(); s.hour = 15; s.stats.stamina = 100; s.stats.health = 100; s.stats.sanity = 90; });
  await frames(page, 3);
  await ev(page, () => __island.teleport(-5.7, -7.6));
  await frames(page, 4);
  t = await ev(page, () => __island.target);
  if (!t || t.kind !== 'cave') { await standAt(page, lm.cave.x, lm.cave.z, x => x.kind === 'cave'); t = await ev(page, () => __island.target); }
  await pinRandom(page, 0.01);
  const invB0 = await snapInv(page); const stB0 = await ev(page, () => ({ ...__island.state.stats }));
  await page.keyboard.press('Space');
  const c3 = await waitUntil(page, () => __island.exploreState.cave.visits === 3, null, 15000);
  await frames(page, 4);
  const invB1 = await snapInv(page); const stB1 = await ev(page, () => ({ ...__island.state.stats }));
  const cState3 = await ev(page, () => ({ toasts: [...document.querySelectorAll('.toast')].map(t => t.textContent), sfx: (__island.audio && __island.audio.playLog) || {} }));
  const cDelta3 = diffInv(invB0, invB1);
  R.cave.bat = { c3, cDelta: cDelta3, healthDelta: +(stB1.health - stB0.health).toFixed(1), sanityDelta: +(stB1.sanity - stB0.sanity).toFixed(1), toasts: cState3.toasts, sfx: cState3.sfx };
  log('cave bat', JSON.stringify(R.cave.bat));
  ok('unlit cave with unlucky roll: bat swarm penalty (health -5, sanity -6) + bat sound', c3 && R.cave.bat.healthDelta <= -4 && R.cave.bat.sanityDelta <= -5 && (cState3.sfx.bat || 0) >= 1 && cState3.toasts.some(x => x.includes('박쥐')), R.cave.bat);
  ok('lucky roll adds bonus loot (canned+1, cloth+1, stone+2, ore+1)', cDelta3.canned === 1 && cDelta3.cloth === 1 && cDelta3.stone === 2 && cDelta3.ore === 1, cDelta3);
  await unpinRandom(page);

  // ── 난파선: 1일차(맨손, 랜덤 0.99 → 부상 없음) ──
  await ev(page, () => { const s = __island.state; s.hour = 15; __island.nextDay(); s.hour = 15; s.stats.stamina = 100; s.stats.health = 100; s.stats.sanity = 90; s.inv.clue = 0; __island.teleport(9.8, 9.6); });
  await frames(page, 4);
  t = await ev(page, () => __island.target);
  if (!t || t.kind !== 'wreck') { await standAt(page, lm.wreck.x, lm.wreck.z, x => x.kind === 'wreck'); t = await ev(page, () => __island.target); }
  ok('wreck target: 난파선 탐색 · 스태미나 12 (no torch)', t && t.kind === 'wreck' && t.verb.includes('난파선 탐색') && t.verb.includes('스태미나 12'), t);
  await shoot(page, 'v07_desktop_wreck.png');
  await pinRandom(page, 0.99);
  const wInv0 = await snapInv(page); const wSt0 = await ev(page, () => ({ ...__island.state.stats }));
  await page.keyboard.press('Space');
  const w1 = await waitUntil(page, () => __island.exploreState.wreck.visits === 1, null, 15000);
  await frames(page, 4);
  const wInv1 = await snapInv(page); const wSt1 = await ev(page, () => ({ ...__island.state.stats }));
  const wState1 = await ev(page, () => ({ toasts: [...document.querySelectorAll('.toast')].map(t => t.textContent), sfx: (__island.audio && __island.audio.playLog) || {}, explore: __island.exploreState }));
  const wDelta = diffInv(wInv0, wInv1);
  R.wreck.first = { w1, wDelta, staminaDelta: +(wSt1.stamina - wSt0.stamina).toFixed(1), toasts: wState1.toasts, sfx: wState1.sfx };
  log('wreck run1', JSON.stringify(R.wreck.first));
  ok('wreck explore: cloth+1·rope+1·canned+1·clue+1, stamina -12', w1 && wDelta.cloth === 1 && wDelta.rope === 1 && wDelta.canned === 1 && wDelta.clue === 1 && Object.keys(wDelta).length === 4 && R.wreck.first.staminaDelta <= -10.2 && R.wreck.first.staminaDelta >= -13.2, R.wreck.first);
  ok('wreck sound & toast recorded', (wState1.sfx.wreck || 0) >= 1 && wState1.toasts.some(x => x.includes('난파선') && x.includes('지도 단서')), wState1);
  await unpinRandom(page);
  await shoot(page, 'v07_desktop_wreck_explore.png');
  // 같은 날 차단
  const wSame0 = await snapInv(page);
  await page.keyboard.press('Space'); await frames(page, 6);
  const wSame = await ev(page, () => ({ visits: __island.exploreState.wreck.visits, toasts: [...document.querySelectorAll('.toast')].map(t => t.textContent) }));
  ok('second wreck explore same day blocked', wSame.visits === 1 && JSON.stringify(diffInv(wSame0, await snapInv(page))) === '{}' && wSame.toasts.some(x => x.includes('오늘 이미 탐색')), wSame);

  // ── 다음 날: 횃불로 난파선 → 보너스 + 지도 단서 3개 → 보물상자 ──
  await ev(page, () => { const s = __island.state; s.inv.clue = 2; s.hour = 15; s.stats.stamina = 100; s.stats.health = 100; s.stats.sanity = 90; __island.nextDay(); s.hour = 15; s.stats.stamina = 100; s.stats.health = 100; s.stats.sanity = 90; });
  await frames(page, 3);
  await ev(page, () => { __island.teleport(9.8, 9.6); });
  await frames(page, 4);
  await page.click('#hotbar .slot:nth-child(8)'); await page.waitForTimeout(250); await frames(page, 2);
  t = await ev(page, () => __island.target);
  if (!t || t.kind !== 'wreck') { await standAt(page, lm.wreck.x, lm.wreck.z, x => x.kind === 'wreck'); t = await ev(page, () => __island.target); }
  ok('torch equipped: wreck verb shows 횃불 보너스 & stamina 7', t && t.kind === 'wreck' && t.verb.includes('스태미나 7') && t.verb.includes('횃불 보너스'), t);
  await pinRandom(page, 0.99);
  const tInv0 = await snapInv(page); const tSt0 = await ev(page, () => ({ ...__island.state.stats }));
  await page.keyboard.press('Space');
  const w2 = await waitUntil(page, () => __island.exploreState.wreck.visits === 2, null, 15000);
  await frames(page, 5);
  const tInv1 = await snapInv(page); const tSt1 = await ev(page, () => ({ ...__island.state.stats }));
  const wState2 = await ev(page, () => ({ toasts: [...document.querySelectorAll('.toast')].map(t => t.textContent), sfx: (__island.audio && __island.audio.playLog) || {}, explore: __island.exploreState, counters: __island.fxStats.counters }));
  const tDelta = diffInv(tInv0, tInv1);
  R.wreck.torch = { w2, delta: tDelta, staminaDelta: +(tSt1.stamina - tSt0.stamina).toFixed(1), state: wState2 };
  log('wreck torch+treasure', JSON.stringify({ delta: tDelta, st: R.wreck.torch.staminaDelta, explore: wState2.explore, sfx: Object.keys(wState2.sfx), toasts: wState2.toasts }));
  // base torch: cloth2 rope2 canned3 clue1 → clue 2+1=3 → treasure consumes 3 → +canned2 cloth2 ore2
  ok('torch wreck run: stamina -7 and bonus canned total +5 (3+2 treasure), cloth +4, rope +2, ore +2', w2 && (R.wreck.torch.staminaDelta - R.wreck.first.staminaDelta) >= 3 && R.wreck.torch.staminaDelta <= -5.2 && R.wreck.torch.staminaDelta >= -8.2 && tDelta.canned === 5 && tDelta.cloth === 4 && tDelta.rope === 2 && tDelta.ore === 2 && tDelta.clue === -2, R.wreck.torch);
  ok('3 map clues unlock hidden treasure (treasureFound 1, clue reset to 0, treasure sound)', wState2.explore.treasureFound === 1 && wState2.explore.wreck.visits === 2 && (wState2.sfx.treasure || 0) >= 1 && wState2.counters.treasure >= 1 && wState2.toasts.some(x => x.includes('보물상자')), { explore: wState2.explore, toasts: wState2.toasts });
  await unpinRandom(page);

  // 저장 → 재로드 유지
  await ev(page, () => __island.save());
  await reloadReady(page);
  const persist = await ev(page, () => ({ explore: __island.exploreState, inv: { ore: __island.state.inv.ore, clue: __island.state.inv.clue }, lm: __island.landmarks }));
  R.wreck.persist = persist;
  ok('explore visits & treasure persist through save/reload; exploredToday resets on new day', persist.explore.cave.visits === 3 && persist.explore.wreck.visits === 2 && persist.explore.treasureFound === 1 && persist.inv.ore >= 6, persist.explore);
}

// ═══════════════════════════════════════════════════════════════
//  4) PC — 좌클릭 이동/자동 채집 · 우클릭 회전 · 좌드래그 무회전 · Q/E · 호버 · 조이스틱 숨김
// ═══════════════════════════════════════════════════════════════
async function runPc(ctx) {
  const page = await open(ctx, 'pc');
  const log = (...a) => console.log('[P]', ...a);
  await ev(page, () => localStorage.clear());
  await reloadReady(page);
  await ev(page, () => { const s = __island.state; s.stats.stamina = 100; s.stats.hunger = 85; s.stats.thirst = 85; s.stats.health = 100; s.hour = 14; s.stage = 3; });
  // 쉼터 Lv.2 하나 추가(건물 클릭 자동 상호작용 검증용)
  await ev(page, () => { const s = __island.state; s.buildings = [{ type: 'shelter', x: -1.6, z: 5.2, rot: 0.2, stage: 1, level: 2 }]; __island.save(); });
  await reloadReady(page);
  await ev(page, () => { const s = __island.state; s.stats.stamina = 100; s.stats.hunger = 85; s.stats.thirst = 85; s.stats.health = 100; s.hour = 14; __island.teleport(2, 12.2); __island.setCameraAzimuth(0.3, 0.86, 24); });
  await frames(page, 5);

  ok('desktop: virtual joystick hidden, touch-ui inactive', (await ev(page, () => __island.joystickVisible)) === false && (await ev(page, () => __island.touchUi.active)) === false, await ev(page, () => __island.touchUi));

  // ── 좌클릭 바닥 이동 + 마커 ──
  const hs = await ev(page, () => __island.hero);
  const sc = await ev(page, () => __island.worldToScreen(5.4, 0.8, 8.4));
  const pkG = await ev(page, ([x, y]) => __island.pickScreen(x, y), [sc.x, sc.y]);
  await page.mouse.move(sc.x, sc.y); await frames(page, 2);
  const hovG = await ev(page, () => __island.hover);
  ok('hover over ground: not pointer cursor', pkG.kind === 'ground' && hovG.cursorPointer === false && hovG.cssCursor !== 'pointer', { pkG, hovG });
  await page.mouse.click(sc.x, sc.y);
  await frames(page, 1);
  const ord1 = await ev(page, () => __island.moveOrder);
  await shoot(page, 'v07_desktop_pc_click_move.png');
  const moved = await waitUntil(page, () => { const o = __island.moveOrder; return o.target === null && o.auto === null && o.markerVisible === false; }, null, 40000);
  await frames(page, 2);
  const hs1 = await ev(page, () => __island.hero);
  R.pc.move = { hs, hs1, ord1, moved };
  log('click move', JSON.stringify(R.pc.move));
  ok('left click on ground sets move order + marker', ord1.target && ord1.markerVisible === true && Math.abs(ord1.target.x - pkG.gx) < 0.3, ord1);
  ok('hero walks to clicked destination and order/marker clear on arrival', moved && Math.hypot(hs1.x - pkG.gx, hs1.z - pkG.gz) < 1.2 && Math.hypot(hs1.x - hs.x, hs1.z - hs.z) > 1.5, { hs, hs1, pkG });

  // ── WASD 입력 → 클릭 이동 즉시 취소 ──
  await ev(page, () => __island.teleport(2, 12.2)); await frames(page, 3);
  const scFar = await ev(page, () => __island.worldToScreen(-2.5, 0.8, 9.5));
  await page.mouse.click(scFar.x, scFar.y); await frames(page, 1);
  const ord2a = await ev(page, () => __island.moveOrder);
  await page.keyboard.down('KeyD'); await frames(page, 3); await page.keyboard.up('KeyD');
  await frames(page, 1);
  const ord2b = await ev(page, () => __island.moveOrder);
  R.pc.wasdCancel = { before: ord2a, after: ord2b };
  log('wasd cancel', JSON.stringify(R.pc.wasdCancel));
  ok('WASD cancels click-move immediately (order & marker cleared)', ord2a.target !== null && ord2a.markerVisible === true && ord2b.target === null && ord2b.auto === null && ord2b.markerVisible === false, R.pc.wasdCancel);

  // ── 호버: 나무 위에서 pointer 커서 ──
  await ev(page, () => __island.teleport(2, 12.2)); await frames(page, 4);
  const nearLog = await ev(page, () => __island.nodesNear.find(n => n.type === 'log'));
  const ns = await screenPick(page, nearLog.x, 0.7, nearLog.z, 'node');
  R.pc.nodePick = { nearLog, ns };
  ok('screen pick hits the log node', !!ns, { nearLog, ns });
  await page.mouse.move(ns.x, ns.y); await frames(page, 3);
  const hovN = await ev(page, () => __island.hover);
  R.pc.hover = hovN;
  log('hover node', JSON.stringify(hovN));
  ok('hover over interactable node: cursor pointer (class + computed style)', hovN.kind === 'node' && hovN.cursorPointer === true && hovN.cssCursor === 'pointer', hovN);
  await shoot(page, 'v07_desktop_pc_hover.png');

  // ── 좌클릭 노드 → 걸어가서 자동 채집 (고갈까지) ──
  const inv0 = await snapInv(page);
  const logsBefore = await ev(page, () => __island.nodesAll.filter(n => n.type === 'log' && n.active).length);
  await page.mouse.click(ns.x, ns.y); await frames(page, 1);
  const ord3 = await ev(page, () => __island.moveOrder);
  const autoDone = await waitUntil(page, () => { const o = __island.moveOrder; return o.auto === null && o.markerVisible === false; }, null, 60000);
  await frames(page, 3);
  const inv1 = await snapInv(page);
  const harvestDelta = diffInv(inv0, inv1);
  const logsAfter = await ev(page, () => __island.nodesAll.filter(n => n.type === 'log' && n.active).length);
  const nodeState = await ev(page, () => __island.nodesAll.filter(n => n.type === 'log').map(n => ({ id: n.id, h: n.h, active: n.active })));
  R.pc.autoHarvest = { ord3, autoDone, harvestDelta, logsBefore, logsAfter, nodeState };
  log('auto harvest', JSON.stringify({ ord3, harvestDelta, logsBefore, logsAfter }));
  ok('left click on node creates auto order (auto.kind node)', ord3.auto && ord3.auto.kind === 'node' && ord3.markerVisible === true, ord3);
  ok('hero auto-harvests the clicked log until depleted and order clears (wood gained ≥3, log node depleted)', autoDone && harvestDelta.wood >= 3 && logsAfter === logsBefore - 1, R.pc.autoHarvest);

  // ── 좌클릭 건물 → 걸어가서 자동 상호작용 (쉼터 → 휴식 모달) ──
  await ev(page, () => { __island.teleport(1.4, 9.6); }); await frames(page, 4);
  const shs = await screenPick(page, -1.6, 1.2, 5.2, 'building');
  R.pc.buildingPick = shs;
  ok('screen pick hits shelter building', !!shs, shs);
  if (shs) {
    await page.mouse.click(shs.x, shs.y); await frames(page, 1);
    const ord4 = await ev(page, () => __island.moveOrder);
    const opened = await waitUntil(page, () => __island.modalKind === 'rest', null, 40000);
    await frames(page, 2);
    const restInfo = await ev(page, () => { const sh = __island.buildingsFull.find(b => b.type === 'shelter'); const h = __island.hero; return { modal: __island.modalKind, title: __island.modalTitle, dist: +Math.hypot(h.x - sh.x, h.z - sh.z).toFixed(2), order: __island.moveOrder }; });
    R.pc.autoBuilding = { ord4, opened, restInfo };
    log('auto building', JSON.stringify(R.pc.autoBuilding));
    ok('left click building walks hero adjacent and opens its modal (rest)', ord4.auto && ord4.auto.kind === 'building' && opened && restInfo.modal === 'rest' && restInfo.dist < 5.2, R.pc.autoBuilding);
    await page.click('#modal-close'); await waitModalHidden(page);
  }

  // ── 카메라: 우클릭 드래그 회전 · 좌클릭 드래그 무회전 · Q/E ──
  await ev(page, () => __island.setCameraAzimuth(0.3, 0.86, 24));
  const azA = await settleAz(page);
  await page.mouse.move(640, 420);
  await page.mouse.down({ button: 'right' }); await page.mouse.move(840, 420, { steps: 12 }); await page.mouse.up({ button: 'right' });
  const azB = await settleAz(page);
  await page.mouse.move(640, 420);
  await page.mouse.down(); await page.mouse.move(840, 420, { steps: 12 }); await page.mouse.up();
  const azC = await settleAz(page);
  await page.keyboard.down('KeyQ'); await frames(page, 10); await page.keyboard.up('KeyQ');
  const azQ = await settleAz(page);
  await page.keyboard.down('KeyE'); await frames(page, 10); await page.keyboard.up('KeyE');
  const azE = await settleAz(page);
  R.pc.camera = { azA: +azA.toFixed(3), azB: +azB.toFixed(3), azC: +azC.toFixed(3), azQ: +azQ.toFixed(3), azE: +azE.toFixed(3) };
  log('camera', JSON.stringify(R.pc.camera));
  ok('right-button drag rotates the camera (>0.05 rad)', Math.abs(azB - azA) > 0.05, [azA, azB]);
  ok('left-button drag does NOT rotate the camera', Math.abs(azC - azB) < 0.02, [azB, azC]);
  ok('Q rotates camera left (+), E rotates right (-)', azQ - azC > 0.05 && azE - azQ < -0.05, R.pc.camera);
}

// ═══════════════════════════════════════════════════════════════
//  5) MOBILE — 조이스틱 표시 · 회전 버튼
// ═══════════════════════════════════════════════════════════════
async function runMobile(ctx) {
  const page = await open(ctx, 'mobile');
  const log = (...a) => console.log('[M]', ...a);
  const M = R.mobile;
  M.joystickVisible = await ev(page, () => __island.joystickVisible);
  M.touchUi = await ev(page, () => __island.touchUi);
  ok('mobile: touch detected → virtual joystick visible', M.joystickVisible === true && M.touchUi.active === true, M.touchUi);
  const jbox = await ev(page, () => { const r = document.getElementById('joystick').getBoundingClientRect(); return { x: +r.x.toFixed(1), y: +r.y.toFixed(1), w: +r.width.toFixed(1), h: +r.height.toFixed(1), vw: window.innerWidth, vh: window.innerHeight, sw: document.documentElement.scrollWidth, sh: document.documentElement.scrollHeight }; });
  M.jbox = jbox;
  ok('mobile: joystick inside viewport, no page overflow', jbox.x >= 0 && jbox.y >= 0 && jbox.x + jbox.w <= jbox.vw + 1 && jbox.y + jbox.h <= jbox.vh + 1 && jbox.sw <= jbox.vw && jbox.sh <= jbox.vh, jbox);

  await ev(page, () => { __island.give('wood', 40); __island.give('stone', 40); __island.state.stage = 3; __island.state.stats.stamina = 100; __island.teleport(1.4, 9.6); });
  await frames(page, 3);
  await page.tap('.mbtn[data-modal="build"]'); await waitModal(page); await page.waitForTimeout(300);
  await page.tap('[data-act="build:campfire"]');
  await waitUntil(page, () => !!__island.placing, null, 8000);
  await frames(page, 3);
  if (!(await ev(page, () => __island.placing && __island.placing.valid))) {
    await page.tap('#btn-place-follow');
    await waitUntil(page, () => __island.placing && __island.placing.valid === true, null, 12000);
  }
  const btnBox = await ev(page, () => { const b = document.getElementById('btn-place-rotate'); const r = b.getBoundingClientRect(); return { visible: __island.rotateBtnVisible, x: +r.x.toFixed(1), y: +r.y.toFixed(1), w: +r.width.toFixed(1), h: +r.height.toFixed(1), vw: window.innerWidth, vh: window.innerHeight, bar: document.getElementById('place-bar').innerText }; });
  M.rotateBtn = btnBox;
  log('mobile rotate btn', JSON.stringify(btnBox));
  ok('mobile: rotate button visible inside viewport within place-bar', btnBox.visible === true && btnBox.w >= 36 && btnBox.h >= 26 && btnBox.x >= 0 && btnBox.x + btnBox.w <= btnBox.vw + 1 && btnBox.y + btnBox.h <= btnBox.vh + 1 && btnBox.bar.includes('회전'), btnBox);
  const before = await ev(page, () => ({ p: __island.placing, sfx: __island.audio ? (__island.audio.playLog.rotate || 0) : 0 }));
  await page.tap('#btn-place-rotate');
  await waitUntil(page, () => __island.placing && __island.placing.rotSteps === 1, null, 6000);
  await frames(page, 2);
  const after = await ev(page, () => ({ p: __island.placing, sfx: __island.audio ? (__island.audio.playLog.rotate || 0) : 0 }));
  M.rotate = { before: before.p, after: after.p, sfx: after.sfx };
  log('mobile rotate', JSON.stringify({ steps: after.p.rotSteps, rotOffset: after.p.rotOffset, rot: after.p.rot }));
  ok('mobile tap rotate button turns preview 90° and plays rotate sound', after.p.rotSteps === 1 && eq(after.p.rotOffset, Math.PI / 2, 0.01) && after.sfx >= 1, M.rotate);
  await shoot(page, 'v07_mobile_place_rotate.png');
  await page.tap('#btn-place-cancel');
  await waitUntil(page, () => __island.placing === null, null, 6000);
}

const DESKTOP = { viewport: { width: 1280, height: 900 }, deviceScaleFactor: 1, locale: 'ko-KR', timezoneId: 'Asia/Seoul' };
const MOBILE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: 'ko-KR', timezoneId: 'Asia/Seoul' };
for (const [name, fn, opts] of [
  ['compat', runCompat, DESKTOP],
  ['build', runBuild, DESKTOP],
  ['explore', runExplore, DESKTOP],
  ['pc', runPc, DESKTOP],
  ['mobile', runMobile, MOBILE],
]) {
  if (ONLY !== 'all' && ONLY !== name) continue;
  let ctx = null;
  try {
    ctx = await browser.newContext(opts);
    await fn(ctx);
  } catch (e) {
    errors.push(`[${name}-run] ` + e.message + '\n' + (e.stack || '').split('\n').slice(0, 5).join('\n'));
  } finally {
    if (ctx) await ctx.close().catch(() => {});
  }
}

console.log('\n===== V0.7 REPORT =====');
console.log(JSON.stringify(R, null, 1));
console.log('\nFAILS (' + fails.length + '):', fails.length ? '\n - ' + fails.join('\n - ') : 'none');
console.log('\nERRORS (' + errors.length + '):', errors.length ? '\n' + errors.join('\n') : 'none');
console.log('\nRESULT:', fails.length === 0 && errors.length === 0 ? 'PASS' : 'FAIL');
await browser.close();
process.exit(fails.length === 0 && errors.length === 0 ? 0 : 1);
