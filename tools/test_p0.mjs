// V0.6 P0 생존·안정화 검증 — 식수 오염/정수 · 자원 재생 · 수면 악용 차단 · 난이도 · 바닷가 낚시/입질
//                         · Lv.1~2 표류자 복장 · 밤 시야/가림 해결 · 모바일 모달/HUD/가로모드
//                         · schemaVersion·JSON 내보내기/가져오기 · 그래픽 품질
// 실행: tools/run.sh tools/test_p0.mjs [--base URL] [--out DIR] [--only desktop|mobile|fresh]
import { chromium } from 'playwright';
import { mkdir, writeFile } from 'node:fs/promises';
import { readFileSync as readSync } from 'node:fs';
import { PNG } from 'pngjs';

const argv = process.argv.slice(2);
const arg = (name, def) => { const i = argv.indexOf(name); return i >= 0 ? argv[i + 1] : def; };
const BASE = arg('--base', process.env.BASE || 'http://127.0.0.1:8770/index.html');
const OUT = arg('--out', process.env.OUT || '/workspace/work/survival_island_3d/shots');
const ONLY = arg('--only', 'all');
await mkdir(OUT, { recursive: true });

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const errors = [];
const fails = [];
const R = { version: {}, water: {}, respawn: {}, sleep: {}, difficulty: {}, sea: {}, outfit: {}, view: {}, mobile: {}, save: {}, fresh: {} };
const ok = (name, cond, detail) => { if (!cond) fails.push(`${name}${detail !== undefined ? ' :: ' + JSON.stringify(detail).slice(0, 420) : ''}`); };
const ev = (page, fn, a) => page.evaluate(fn, a);
const shoot = async (page, name) => {
  for (let i = 0; i < 3; i++) { try { await page.screenshot({ path: `${OUT}/${name}`, timeout: 25000 }); return `${OUT}/${name}`; } catch (e) { await page.waitForTimeout(700); } }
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
const waitModal = (page, t = 10000) => page.waitForFunction(() => !document.getElementById('modal-backdrop').classList.contains('hidden'), null, { timeout: t, polling: 100 });
const waitModalHidden = (page, t = 8000) => page.waitForFunction(() => document.getElementById('modal-backdrop').classList.contains('hidden'), null, { timeout: t, polling: 100 });
const modalText = page => ev(page, () => ({ title: document.getElementById('modal-title').textContent, body: document.getElementById('modal-body').innerText }));
const waitFor = (page, fn, t = 10000, a) => page.waitForFunction(fn, a, { timeout: t, polling: 50 });
const toasts = page => ev(page, () => [...document.querySelectorAll('.toast')].map(t => t.textContent));
const frames = async (page, n = 3) => { const f0 = await ev(page, () => __island.frameNo); await waitFor(page, (a) => __island.frameNo >= a[0] + a[1], 9000, [f0, n]).catch(() => {}); };
const pinRandom = async (page, v) => ev(page, (val) => { if (!window.__origRandom) window.__origRandom = Math.random; Math.random = () => val; }, v);
const unpinRandom = async (page) => ev(page, () => { if (window.__origRandom) { Math.random = window.__origRandom; window.__origRandom = null; } });

async function pressSpaceWait(page) {
  await waitFor(page, () => !__island.busy, 9000).catch(() => {});
  await page.keyboard.press('Space');
  await page.waitForTimeout(80);
  await waitFor(page, () => !__island.busy, 9000).catch(() => {});
}
async function standAt(page, x, z, test) {
  for (const [ox, oz] of [[0, 0], [-1.3, 0], [0, 1.3], [1.3, 0], [0, -1.3], [0.95, 0.95], [-0.95, 0.95], [-0.95, -0.95], [0.95, -0.95]]) {
    await ev(page, ([px, pz]) => __island.teleport(px, pz), [x + ox, z + oz]);
    await frames(page, 3);
    const t = await ev(page, () => __island.target);
    if (test(t)) return { t, x: x + ox, z: z + oz };
  }
  return null;
}
function regionLum(file, cx, cy, w, h) {
  const png = PNG.sync.read(readSync(file));
  const x0 = Math.max(0, Math.round(cx - w / 2)), x1 = Math.min(png.width, Math.round(cx + w / 2));
  const y0 = Math.max(0, Math.round(cy - h / 2)), y1 = Math.min(png.height, Math.round(cy + h / 2));
  let sum = 0, n = 0, dark = 0; const vals = [];
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
    const i = (y * png.width + x) * 4;
    const l = 0.2126 * png.data[i] + 0.7152 * png.data[i + 1] + 0.0722 * png.data[i + 2];
    sum += l; n++; if (l < 14) dark++; vals.push(l);
  }
  const mean = sum / n; let v = 0; for (const q of vals) v += (q - mean) * (q - mean);
  return { mean: +mean.toFixed(1), std: +Math.sqrt(v / n).toFixed(1), darkFrac: +(dark / n).toFixed(2), w: x1 - x0, h: y1 - y0 };
}
// 화면 캡처가 빈 캔버스(단색 배경)로 찍히는 일시적 글리치면 프레임을 기다렸다 다시 찍는다
async function shootScene(page, name, cx, cy, w, h) {
  let last = null;
  for (let i = 0; i < 4; i++) {
    const file = await shoot(page, name);
    await frames(page, 2);
    last = regionLum(file, cx, cy, w, h);
    if (last.std >= 5) return { file, lum: last };
    await page.waitForTimeout(700);
  }
  return { file: `${OUT}/${name}`, lum: last };
}

// ═══════════════════════════════════════════════════════════════
//  1) DESKTOP 1280×900 — P0 전 항목
// ═══════════════════════════════════════════════════════════════
async function runDesktop() {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 1, locale: 'ko-KR', timezoneId: 'Asia/Seoul', acceptDownloads: true });
  const page = await open(ctx, 'desktop');
  const log = (...a) => console.log('[D]', ...a);

  // ── 0) 버전 · schemaVersion ──
  R.version.app = await ev(page, () => __island.version);
  R.version.schema = await ev(page, () => __island.schemaVersion);
  ok('version is 0.6.0 or later (V0.7 builds on V0.6)', ['0.6.0', '0.7.0', '0.7.1'].includes(R.version.app), R.version.app);
  ok('schemaVersion is 3', R.version.schema === 3, R.version.schema);
  await ev(page, () => __island.save());
  R.version.savedSchema = await ev(page, () => JSON.parse(localStorage.getItem('survival_island_3d_save_v2')).schemaVersion);
  ok('saved payload carries schemaVersion 3', R.version.savedSchema === 3, R.version.savedSchema);
  R.version.defaultDifficulty = await ev(page, () => __island.difficulty.key);
  ok('default difficulty is 보통(normal)', R.version.defaultDifficulty === 'normal', R.version.defaultDifficulty);

  // ── 1-A) 연못 물 마시기: 갈증 회복 + 오염(배탈) 위험 + 경고 ──
  const pond = await ev(page, () => __island.pond);
  await ev(page, ([x, z]) => {
    const s = __island.state;
    s.illness.diarrheaUntil = 0; s.difficulty = 'normal';
    s.stats.thirst = 20; s.stats.stamina = 80; s.stats.health = 100;
    __island.teleport(x, z);
  }, [pond.x, pond.z + pond.r + 0.65]);
  await frames(page, 3);
  let pt = await ev(page, () => __island.target);
  ok('pond rim still offers 물 마시기 (no rod)', pt && pt.kind === 'pond' && pt.verb === '물 마시기', pt);
  await pinRandom(page, 0.01);
  const before1 = await ev(page, () => ({ thirst: __island.state.stats.thirst, abs: __island.state.day * 24 + __island.state.hour }));
  await page.keyboard.press('Space');
  await waitFor(page, () => __island.state.stats.thirst >= 44, 8000).catch(() => {});
  await page.waitForTimeout(250);
  const after1 = await ev(page, () => ({ thirst: __island.state.stats.thirst, ill: __island.illness, chip: document.getElementById('debuff-chip').textContent, chipVisible: __island.illness.chipVisible, toastText: [...document.querySelectorAll('.toast')].map(t => t.textContent).join(' | ') }));
  R.water.pondContam = { before1, after1 };
  log('pond contam', JSON.stringify(R.water.pondContam));
  ok('pond drink restores thirst (+26)', after1.thirst - before1.thirst >= 25, [before1.thirst, after1.thirst]);
  ok('pond drink at normal (30%) with random 0.01 → 배탈 debuff for 10 game hours', after1.ill.sick === true && Math.abs(after1.ill.remain - 10) < 0.6, after1.ill);
  ok('debuff chip visible (배탈 + remaining hours)', after1.chipVisible === true && after1.chip.includes('배탈'), after1.chip);
  ok('warning/hint toast shown', after1.toastText.includes('배탈') && after1.toastText.includes('끓이면'), after1.toastText);
  await unpinRandom(page);
  await shoot(page, 'p0_desktop_pond_dirty_warning.png');

  // 배탈 중 수분 소모가 빨라진다 (실측 — 게임 시간(state.hour) 변화량으로 정규화, 프레임 속도 무관)
  await ev(page, () => { const s = __island.state; s.hour = 7.4; s.stats.thirst = 80; window.__m = { th: s.stats.thirst, h: s.hour }; });
  await page.waitForFunction(() => __island.state.hour - window.__m.h >= 0.012, null, { timeout: 40000, polling: 50 });
  const ms = await ev(page, () => ({ th: __island.state.stats.thirst, h: __island.state.hour, th0: window.__m.th, h0: window.__m.h, sick: __island.illness.sick }));
  await ev(page, () => { const s = __island.state; s.illness.diarrheaUntil = 0; s.hour = 7.4; s.stats.thirst = 80; window.__m = { th: s.stats.thirst, h: s.hour }; });
  await page.waitForFunction(() => __island.state.hour - window.__m.h >= 0.012, null, { timeout: 40000, polling: 50 });
  const mw = await ev(page, () => ({ th: __island.state.stats.thirst, h: __island.state.hour, th0: window.__m.th, h0: window.__m.h, sick: __island.illness.sick }));
  const rateSick = (ms.th0 - ms.th) / Math.max(1e-4, ms.h - ms.h0);
  const rateWell = (mw.th0 - mw.th) / Math.max(1e-4, mw.h - mw.h0);
  R.water.dropRates = { rateSick: +rateSick.toFixed(2), rateWell: +rateWell.toFixed(2), ms, mw };
  log('water drop rates', JSON.stringify(R.water.dropRates));
  ok('diarrhea accelerates thirst drain (sick rate > well rate × 1.35)', ms.sick === true && mw.sick === false && rateSick > rateWell * 1.35, R.water.dropRates);

  // 안전 판정(랜덤 0.99): 배탈 안 남
  await ev(page, () => { const s = __island.state; s.stats.thirst = 20; __island.teleport(...[0,0]); });
  await ev(page, ([x, z]) => __island.teleport(x, z), [pond.x, pond.z + pond.r + 0.65]);
  await frames(page, 3);
  await pinRandom(page, 0.99);
  await page.keyboard.press('Space');
  await waitFor(page, () => __island.state.stats.thirst >= 40, 8000).catch(() => {});
  await page.waitForTimeout(200);
  await unpinRandom(page);
  const safeRoll = await ev(page, () => ({ thirst: __island.state.stats.thirst, sick: __island.illness.sick }));
  ok('pond drink with random 0.99 → thirst up, no 배탈', safeRoll.thirst >= 44 && safeRoll.sick === false, safeRoll);

  // ── 1-B) 연못 '물 뜨기' 보조 버튼 → 물(오염 가능) 아이템 ──
  await waitFor(page, () => !__island.busy, 9000).catch(() => {});
  const scoopBtnVis = await ev(page, () => !document.getElementById('btn-scoop').classList.contains('hidden'));
  ok('scoop (물 뜨기) button appears at pond without rod', scoopBtnVis === true, scoopBtnVis);
  const w0 = await ev(page, () => __island.state.inv.water || 0);
  await page.click('#btn-scoop');
  await waitFor(page, (w) => (__island.state.inv.water || 0) > w, 6000, w0).catch(() => {});
  await page.waitForTimeout(200);
  const w1 = await ev(page, () => ({ water: __island.state.inv.water || 0, toast: [...document.querySelectorAll('.toast')].map(t => t.textContent).join(' | ') }));
  R.water.scoop = { w0, w1 };
  ok('scoop fills 1 오염 가능 물(water) and explains boiling', w1.water === w0 + 1 && w1.toast.includes('끓이면'), w1);
  await waitFor(page, () => !__island.busy, 6000).catch(() => {});
  await page.click('#btn-scoop'); await waitFor(page, (w) => (__island.state.inv.water || 0) > w, 6000, w1.water).catch(() => {}); await page.waitForTimeout(150);

  // ── 1-C) 모닥불에서 물 끓이기: 물 1 → 정수된 물 1 ──
  await ev(page, () => { const s = __island.state; __island.give('wood', 30); __island.give('stone', 14); __island.give('leaf', 10); __island.give('rope', 4); __island.give('cloth', 3); s.inv.fish = 0; s.inv.meat = 0; s.stats.stamina = 90; __island.teleport(1.5, 8.0); });
  await page.waitForTimeout(700);
  await page.click('.mbtn[data-modal="build"]'); await waitModal(page); await page.waitForTimeout(300);
  await page.click('[data-act="build:campfire"]'); await page.waitForTimeout(400);
  await waitFor(page, () => __island.placing && __island.placing.valid === true, 9000);
  await page.click('#btn-place-ok');
  await waitFor(page, () => __island.buildingTypes.includes('campfire'), 9000);
  await page.waitForTimeout(600);
  const camp = (await ev(page, () => __island.buildingsInfo)).find(b => b.type === 'campfire');
  let campStand = null;
  for (const [ox, oz] of [[0, 1.9], [1.9, 0], [-1.9, 0], [0, -1.9], [1.4, 1.4]]) {
    await ev(page, ([x, z]) => __island.teleport(x, z), [camp.x + ox, camp.z + oz]); await frames(page, 3);
    const t = await ev(page, () => __island.target);
    if (t && t.kind === 'building' && t.label === '모닥불') { campStand = t; break; }
  }
  ok('campfire target offers 물 끓이기 when no meat/fish but water in bag', campStand && campStand.verb.includes('물 끓이기'), campStand);
  await ev(page, () => { __island.state.stats.stamina = 90; });
  const b0 = await ev(page, () => ({ w: __island.state.inv.water, p: __island.state.inv.purifiedWater }));
  await pressSpaceWait(page);
  await page.waitForTimeout(250);
  const b1 = await ev(page, () => ({ w: __island.state.inv.water, p: __island.state.inv.purifiedWater, dbg: __island.dbg, toast: [...document.querySelectorAll('.toast')].map(t => t.textContent).join(' | ') }));
  R.water.boil = { b0, b1 };
  log('boil', JSON.stringify(R.water.boil));
  ok('boil at campfire: 물 1 → 정수된 물 1', b1.w === b0.w - 1 && b1.p === b0.p + 1 && b1.dbg.lastBoil >= 1 && b1.toast.includes('끓여'), [b0, b1]);

  // ── 1-D) 가방에서도 끓이기 버튼 + 정수된 물/물 설명 ──
  await ev(page, () => __island.give('water', 1));
  await page.click('.mbtn[data-modal="bag"]'); await waitModal(page); await page.waitForTimeout(250);
  const bagTxt = await modalText(page);
  ok('bag lists 정수된 물 and explains boiling (끓이기)', bagTxt.body.includes('정수된 물') && bagTxt.body.includes('끓이기') && bagTxt.body.includes('배탈'), bagTxt.body.slice(0, 260));
  const boilBtns = await ev(page, () => ({ btn: !!document.querySelector('[data-act="boil"]'), disabled: document.querySelector('[data-act="boil"]') ? document.querySelector('[data-act="boil"]').disabled : null }));
  ok('bag boil button enabled near campfire with water in bag', boilBtns.btn === true && boilBtns.disabled === false, boilBtns);
  const bPre = await ev(page, () => ({ w: __island.state.inv.water, p: __island.state.inv.purifiedWater }));
  await page.click('[data-act="boil"]'); await page.waitForTimeout(250);
  const b2 = await ev(page, () => ({ w: __island.state.inv.water, p: __island.state.inv.purifiedWater }));
  ok('bag boil also converts 물 → 정수된 물', bPre.w >= 1 && b2.w === bPre.w - 1 && b2.p === bPre.p + 1, [bPre, b2]);

  // 가방에서 물(오염) 먹기 → 배탈 (random 0.01)
  await ev(page, () => { __island.state.illness.diarrheaUntil = 0; }); await pinRandom(page, 0.01);
  if ((await ev(page, () => __island.state.inv.water)) <= 0) await ev(page, () => __island.give('water', 1));
  await page.waitForTimeout(150);
  await page.click('[data-act="eat:water"]');
  await page.waitForTimeout(300);
  const rawSick = await ev(page, () => ({ sick: __island.illness.sick, remain: __island.illness.remain }));
  ok('drinking 오염 가능 물 from bag can cause 배탈 (random 0.01)', rawSick.sick === true, rawSick);
  await ev(page, () => { __island.state.illness.diarrheaUntil = 0; });
  // 정수된 물은 안전 + 핫바 물 슬롯은 정수된 물을 먼저 마신다
  await ev(page, () => { const s = __island.state; s.illness.diarrheaUntil = 0; __island.give('water', 2); __island.give('purifiedWater', 1); }); await pinRandom(page, 0.001);
  await page.waitForTimeout(150);
  const hbPur0 = await ev(page, () => ({ p: __island.state.inv.purifiedWater, w: __island.state.inv.water }));
  await page.click('[data-act="eat:purifiedWater"]'); await page.waitForTimeout(200);
  await unpinRandom(page);
  const pur = await ev(page, () => ({ p: __island.state.inv.purifiedWater, w: __island.state.inv.water, sick: __island.illness.sick }));
  ok('purified water is safe (random 0.001, no 배탈)', pur.p === hbPur0.p - 1 && pur.w === hbPur0.w && pur.sick === false, [hbPur0, pur]);
  await page.click('#modal-close'); await waitModalHidden(page);
  await ev(page, () => { __island.state.illness.diarrheaUntil = 0; __island.give('water', 2); __island.give('purifiedWater', 1); }); await pinRandom(page, 0.001);
  const hb0 = await ev(page, () => ({ w: __island.state.inv.water, p: __island.state.inv.purifiedWater }));
  await page.click('#hotbar .slot:nth-child(6)'); await page.waitForTimeout(250);
  await unpinRandom(page);
  const hb = await ev(page, () => ({ p: __island.state.inv.purifiedWater, w: __island.state.inv.water, sick: __island.illness.sick }));
  ok('hotbar water slot drinks 정수된 물 first when available (safe)', hb0.p >= 1 && hb.p === hb0.p - 1 && hb.w === hb0.w && hb.sick === false, [hb0, hb]);

  // ── 1-E) 빗물 수집기 물은 정수된 물(안전) ──
  await page.waitForTimeout(900);
  await page.click('.mbtn[data-modal="build"]'); await waitModal(page); await page.waitForTimeout(300);
  await page.click('[data-act="build:collector"]'); await page.waitForTimeout(400);
  await waitFor(page, () => __island.placing && __island.placing.valid === true, 9000);
  await page.click('#btn-place-ok');
  await waitFor(page, () => __island.buildingTypes.includes('collector'), 9000);
  await page.waitForTimeout(500);
  const col = (await ev(page, () => __island.buildingsInfo)).find(b => b.type === 'collector');
  let colStand = null;
  for (const [ox, oz] of [[0, 1.9], [1.9, 0], [-1.9, 0], [0, -1.9], [1.4, 1.4], [-1.4, 1.4]]) {
    await ev(page, ([x, z]) => __island.teleport(x, z), [col.x + ox, col.z + oz]); await frames(page, 3);
    const t = await ev(page, () => __island.target);
    if (t && t.kind === 'building' && t.label === '빗물 수집기') { colStand = t; break; }
  }
  ok('collector target reachable', !!colStand, colStand);
  const c0 = await ev(page, () => ({ p: __island.state.inv.purifiedWater, w: __island.state.inv.water, sick: __island.illness.sick }));
  await pinRandom(page, 0.0001);
  await pressSpaceWait(page); await page.waitForTimeout(250);
  await unpinRandom(page);
  const c1 = await ev(page, () => ({ p: __island.state.inv.purifiedWater, w: __island.state.inv.water, sick: __island.illness.sick }));
  R.water.collector = { c0, c1 };
  ok('collector gives safe 정수된 물 (no 배탈 even with random 0.0001)', c1.p === c0.p + 1 && c1.w === c0.w && c1.sick === false, [c0, c1]);
  await ev(page, () => { __island.state.illness.diarrheaUntil = 0; });

  // ── 2) 자원 재생: 고갈 → 재생 중(작아진 메시) → 2일 뒤 같은 자리 복원, 덤불/야자는 매일 회복 ──
  const res0 = await ev(page, () => __island.resourceStats);
  ok('initial resource density stays 23 nodes', res0.total === 23 && res0.active === 23, { total: res0.total, active: res0.active });
  const allNodes = await ev(page, () => __island.nodesAll);
  const logNode = allNodes.find(n => n.type === 'log' && n.active);
  await ev(page, () => { __island.state.tools.axe = true; __island.state.equipped = 'axe'; });
  await frames(page, 2);
  const atLog = await standAt(page, logNode.x, logNode.z, t => t && t.kind === 'node' && t.label === '통나무');
  ok('standing at a log node targets 통나무', !!atLog, atLog && atLog.t);
  await ev(page, () => { __island.state.stats.stamina = 100; });
  await pressSpaceWait(page); await page.waitForTimeout(150);
  await ev(page, () => { __island.state.stats.stamina = 100; });
  await pressSpaceWait(page); await page.waitForTimeout(250);
  const resDep = await ev(page, () => __island.resourceStats);
  const depNode = resDep.depleted.find(d => d.type === 'log');
  R.respawn.depleted = { active: resDep.active, depNode, subs: resDep.subTexts.slice(0, 4) };
  log('depleted', JSON.stringify(R.respawn.depleted));
  ok('log node depletes but spot stays: 22 active, regrow scaled 0.32 + "재생 중" tag', resDep.active === 22 && !!depNode && depNode.daysLeft === 2 && Math.abs(depNode.scale - 0.32) < 0.01 && resDep.subTexts.some(s => s.sub.includes('재생 중')), R.respawn.depleted);
  await shoot(page, 'p0_desktop_node_respawn_state.png');
  // 1일 뒤: 아직 재생 중 (D-1)
  await ev(page, () => { const o = Math.random; Math.random = () => 0.99; __island.nextDay(); __island.nextDay(); Math.random = o; }); // 이벤트 없이 2일 경과
  await page.waitForTimeout(300);
  const resBack = await ev(page, () => __island.resourceStats);
  ok('after 2 days the log regrows in the same spot (23 active, full scale)', resBack.active === 23 && resBack.total === 23 && !resBack.depleted.some(d => d.type === 'log') && resBack.depleted.length === 0, { active: resBack.active, depleted: resBack.depleted });
  // 덤불: 매일 회복
  const bushNode = allNodes.find(n => n.type === 'bush' && n.active);
  await ev(page, () => { __island.state.equipped = null; });
  const atBush = await standAt(page, bushNode.x, bushNode.z, t => t && t.kind === 'node' && t.label === '열매 덤불');
  ok('standing at a bush targets 열매 덤불', !!atBush, atBush && atBush.t);
  await ev(page, () => { __island.state.stats.stamina = 100; });
  await pressSpaceWait(page); await ev(page, () => { __island.state.stats.stamina = 100; });
  await pressSpaceWait(page); await page.waitForTimeout(250);
  const bushDep = await ev(page, () => __island.nodesAll);
  const bd = bushDep.find(n => n.type === 'bush' && n.c === 0);
  await ev(page, () => { const o = Math.random; Math.random = () => 0.99; __island.nextDay(); Math.random = o; });
  await page.waitForTimeout(300);
  const bushBack = await ev(page, () => ({ active: __island.resourceStats.active, nodes: __island.nodesAll.filter(n => n.type === 'bush').map(n => n.c) }));
  R.respawn.bush = { bd, bushBack };
  ok('bush depleted (charges 0) then refills next morning (charges back to max)', !!bd && bushBack.nodes.every(c => c === 2), R.respawn.bush);

  // ── 3) 수면 악용 차단 ──
  await ev(page, () => { const s = __island.state; s.hour = 10; s.stats.stamina = 100; s.stats.hunger = 80; s.stats.thirst = 80; });
  const ssDay = await ev(page, () => __island.sleepState);
  const dayNow0 = await ev(page, () => __island.state.day);
  const rDay = await ev(page, () => __island.trySleep());
  await page.waitForTimeout(200);
  R.sleep.day = { ssDay, rDay, dayAfter: await ev(page, () => __island.state.day) };
  ok('daytime sleep blocked when stamina is full (reason mentions 밤)', ssDay.ok === false && ssDay.reason.includes('밤') && rDay === false && R.sleep.day.dayAfter === dayNow0, R.sleep.day);
  // 밤: 허용 → 다음 날 아침
  await ev(page, () => { const s = __island.state; s.hour = 21.2; s.stats.stamina = 40; s.stats.hunger = 80; s.stats.thirst = 80; s.stats.health = 70; });
  await pinRandom(page, 0.99); await ev(page, () => { __island.trySleep(); });
  await page.waitForTimeout(1300); await unpinRandom(page);
  const nightRes = await ev(page, () => ({ day: __island.state.day, hour: +__island.state.hour.toFixed(2), sleep: __island.sleepState, stamina: __island.state.stats.stamina, health: __island.state.stats.health }));
  R.sleep.night = nightRes;
  log('night sleep', JSON.stringify(nightRes));
  ok('night sleep once → next morning (day+1, hour≈6.4, stamina 100, lastNightKey set)', nightRes.day === dayNow0 + 1 && Math.abs(nightRes.hour - 6.4) < 0.2 && nightRes.stamina >= 99 && nightRes.sleep.lastNightKey === dayNow0, nightRes);
  await waitFor(page, () => __island.sleepState.sleeping === false, 6000).catch(() => {});
  // 같은 밤 두 번째 잠: 새벽 2시로 돌려도 같은 nightKey → 차단
  await ev(page, () => { __island.state.hour = 2.0; __island.state.stats.stamina = 100; });
  const ss2 = await ev(page, () => __island.sleepState);
  await ev(page, () => { __island.state.hour = 2.0; });
  const r2 = await ev(page, () => __island.trySleep());
  await page.waitForTimeout(150);
  R.sleep.sameNight = { ss2, r2 };
  ok('second sleep in the same night is blocked (no day skipping)', ss2.ok === false && r2 === false && (await ev(page, () => __island.state.day)) === nightRes.day, R.sleep.sameNight);
  // 낮잠은 스태미나 바닥일 때만
  await ev(page, () => { __island.state.hour = 12; __island.state.stats.stamina = 100; });
  const rNapNo = await ev(page, () => __island.sleepState);
  await ev(page, () => { __island.state.stats.stamina = 10; });
  await page.waitForTimeout(100);
  const rNapOk = await ev(page, () => __island.trySleep());
  await page.waitForTimeout(1200);
  await waitFor(page, () => __island.sleepState.sleeping === false, 6000).catch(() => {});
  const napAfter = await ev(page, () => ({ day: __island.state.day, hour: +__island.state.hour.toFixed(2), stamina: __island.state.stats.stamina }));
  R.sleep.nap = { rNapNo, rNapOk, napAfter };
  ok('daytime nap allowed only when stamina ≤ 15 and only advances 2h (same day)', rNapNo.ok === false && rNapOk === true && napAfter.day === nightRes.day && napAfter.hour >= 13.5 && napAfter.hour <= 14.5 && napAfter.stamina > 30, R.sleep.nap);
  // 굶주림·탈수 상태로 잠들기 → 체력이 줄고 수분·포만감이 8로 되살아나지 않는다
  await ev(page, () => { const s = __island.state; s.hour = 21.5; s.stats.hunger = 2; s.stats.thirst = 2; s.stats.health = 70; });
  await pinRandom(page, 0.99); await ev(page, () => { __island.trySleep(); });
  await page.waitForTimeout(1300); await unpinRandom(page);
  await waitFor(page, () => __island.sleepState.sleeping === false, 6000).catch(() => {});
  const starve = await ev(page, () => ({ health: __island.state.stats.health, hunger: __island.state.stats.hunger, thirst: __island.state.stats.thirst, toasts: [...document.querySelectorAll('.toast')].map(t => t.textContent) }));
  R.sleep.starve = starve;
  log('starve sleep', JSON.stringify(starve));
  ok('sleeping while starving/dehydrated does not heal — health drops and hunger/thirst stay near 0 (no free revive to 8)',
    starve.health < 70 && starve.hunger < 6 && starve.thirst < 6 && starve.toasts.some(t => t.includes('탈수')) && starve.toasts.some(t => t.includes('굶주린')), starve);

  // ── 4) 난이도 선택 · 설정 모달 ──
  await ev(page, () => { const s = __island.state; s.hour = 10; s.stats.health = 90; s.stats.hunger = 70; s.stats.thirst = 70; s.stats.stamina = 80; s.stats.warmth = 70; s.stats.sanity = 80; });
  await page.click('#btn-menu'); await waitModal(page); await page.waitForTimeout(300);
  const menu0 = await modalText(page);
  const segs = await ev(page, () => ({
    diff: [...document.querySelectorAll('[data-act^="difficulty:"]')].map(b => b.dataset.act + (b.classList.contains('on') ? ':ON' : '')),
    quality: [...document.querySelectorAll('[data-act^="quality:"]')].map(b => b.dataset.act + (b.classList.contains('on') ? ':ON' : '')),
    saveBtns: !!document.querySelector('[data-act="export-save"]') && !!document.querySelector('[data-act="import-save"]'),
  }));
  R.difficulty.menu = { segs };
  log('settings segs', JSON.stringify(segs));
  ok('settings modal has 3 difficulty options with 보통 selected by default', segs.diff.length === 3 && segs.diff.includes('difficulty:normal:ON') && segs.diff.includes('difficulty:easy') && segs.diff.includes('difficulty:hard'), segs.diff);
  ok('settings modal has 3 quality options (저/중/고) and JSON export/import buttons', segs.quality.length === 3 && segs.quality.includes('quality:medium:ON') && segs.saveBtns === true, segs);
  ok('settings modal shows V0.6+ and schemaVersion 3', /V0\.(6|7)/.test(menu0.body) && menu0.body.includes('schemaVersion 3'), menu0.body.slice(-220));
  await shoot(page, 'p0_desktop_settings_menu.png');
  await page.click('[data-act="difficulty:hard"]'); await page.waitForTimeout(300);
  const diffHard = await ev(page, () => ({ d: __island.difficulty, txt: document.getElementById('modal-body').innerText }));
  ok('changing difficulty to 어려움 applies & logs change (from normal → hard)', diffHard.d.key === 'hard' && diffHard.d.log.length >= 1 && diffHard.d.log[diffHard.d.log.length - 1].from === 'normal' && diffHard.d.log[diffHard.d.log.length - 1].to === 'hard' && diffHard.txt.includes('어려움'), diffHard.d);
  // 품질 설정: 저/중/고 실동작
  await page.click('[data-act="quality:low"]'); await page.waitForTimeout(300);
  const qLow = await ev(page, () => __island.quality);
  await page.click('[data-act="quality:high"]'); await page.waitForTimeout(300);
  const qHigh = await ev(page, () => __island.quality);
  await page.click('[data-act="quality:medium"]'); await page.waitForTimeout(300);
  const qMed = await ev(page, () => __island.quality);
  R.save.quality = { qLow, qHigh, qMed };
  log('quality', JSON.stringify(R.save.quality));
  ok('quality 저: shadows off, shadowSize 512, grass 40%, pixelRatio 0.75 (dpr1)', qLow.key === 'low' && qLow.shadows === false && qLow.sunCastShadow === false && qLow.shadowSize === 512 && qLow.grass === Math.round(qLow.grassFull * 0.4) && qLow.pixelRatio === 0.75, qLow);
  ok('quality 고: shadows on, shadowSize 2048, grass 100%', qHigh.key === 'high' && qHigh.shadows === true && qHigh.sunCastShadow === true && qHigh.shadowSize === 2048 && qHigh.grass === qHigh.grassFull, qHigh);
  ok('quality 중: shadows on 1024, grass 75%', qMed.key === 'medium' && qMed.shadows === true && qMed.shadowSize === 1024 && qMed.grass === Math.round(qMed.grassFull * 0.75), qMed);
  await page.click('#modal-close'); await waitModalHidden(page);

  // 난이도 효과 실측: 수분 소모(easy < hard), 배탈 확률(easy 10% vs normal 30%)
  // 게임 시간(state.hour) 변화량으로 정규화해 프레임 속도와 무관하게 소모율 비교
  await ev(page, () => { __island.setDifficulty('easy'); const s = __island.state; s.illness.diarrheaUntil = 0; s.hour = 10; s.stats.thirst = 70; window.__m = { th: s.stats.thirst, h: s.hour }; });
  await page.waitForFunction(() => __island.state.hour - window.__m.h >= 0.012, null, { timeout: 40000, polling: 50 });
  const e1 = await ev(page, () => ({ th: __island.state.stats.thirst, h: __island.state.hour, th0: window.__m.th, h0: window.__m.h }));
  await ev(page, () => { __island.setDifficulty('hard'); const s = __island.state; s.hour = 10; s.stats.thirst = 70; window.__m = { th: s.stats.thirst, h: s.hour }; });
  await page.waitForFunction(() => __island.state.hour - window.__m.h >= 0.012, null, { timeout: 40000, polling: 50 });
  const h1 = await ev(page, () => ({ th: __island.state.stats.thirst, h: __island.state.hour, th0: window.__m.th, h0: window.__m.h }));
  const rateEasy = (e1.th0 - e1.th) / Math.max(1e-4, e1.h - e1.h0);
  const rateHard = (h1.th0 - h1.th) / Math.max(1e-4, h1.h - h1.h0);
  R.difficulty.decay = { rateEasy: +rateEasy.toFixed(2), rateHard: +rateHard.toFixed(2), dHourEasy: +(e1.h - e1.h0).toFixed(3), dHourHard: +(h1.h - h1.h0).toFixed(3), table: await ev(page, () => __island.difficulty.table) };
  log('difficulty decay', JSON.stringify(R.difficulty.decay));
  ok('difficulty alters survival decay (hard drains thirst per game-hour > easy × 1.4)', rateEasy > 0.3 && rateHard > rateEasy * 1.4, R.difficulty.decay);
  ok('difficulty table defines contamination 10/30/45% and raid -15/0/+15%', R.difficulty.decay.table.easy.contam === 0.10 && R.difficulty.decay.table.normal.contam === 0.30 && R.difficulty.decay.table.hard.contam === 0.45 && R.difficulty.decay.table.easy.raid === -0.15 && R.difficulty.decay.table.hard.raid === 0.15, R.difficulty.decay.table);
  // 배탈 확률 차이: random 0.2 → easy 는 안 걸리고 normal 은 걸린다
  await ev(page, ([x, z]) => { __island.teleport(x, z); }, [pond.x, pond.z + pond.r + 0.65]);
  await frames(page, 3);
  await ev(page, () => { __island.setDifficulty('easy'); __island.state.illness.diarrheaUntil = 0; __island.state.stats.thirst = 20; }); await pinRandom(page, 0.2);
  await page.keyboard.press('Space');
  await waitFor(page, () => __island.state.stats.thirst >= 40, 8000).catch(() => {});
  await page.waitForTimeout(200);
  await unpinRandom(page);
  const easyRoll = await ev(page, () => __island.illness.sick);
  await page.waitForTimeout(800);
  await ev(page, () => { __island.setDifficulty('normal'); __island.state.illness.diarrheaUntil = 0; __island.state.stats.thirst = 20; }); await pinRandom(page, 0.2);
  await page.keyboard.press('Space');
  await waitFor(page, () => __island.state.stats.thirst >= 40, 8000).catch(() => {});
  await page.waitForTimeout(200);
  await unpinRandom(page);
  const normRoll = await ev(page, () => __island.illness.sick);
  R.difficulty.contamRoll = { easyRoll, normRoll };
  ok('contamination roll at random 0.2: easy (10%) safe, normal (30%) sick', easyRoll === false && normRoll === true, R.difficulty.contamRoll);
  await ev(page, () => { __island.state.illness.diarrheaUntil = 0; __island.setDifficulty('normal'); });

  // ── 5) 바닷가 낚시 + 물가 밖 안내 + 입질 액션 ──
  const spots = await ev(page, () => __island.shoreSpots);
  R.sea.shoreSpots = spots.slice(0, 3);
  ok('shore spots available (beach waterline band)', spots.length >= 8, spots.length);
  const spot = spots[Math.floor(spots.length / 2)];
  await ev(page, ([x, z]) => __island.teleport(x, z), [spot.x, spot.z]);
  await ev(page, () => { __island.state.tools.rod = true; });
  await page.click('#hotbar .slot:nth-child(3)'); await page.waitForTimeout(300);
  await frames(page, 3);
  const seaT = await ev(page, () => __island.target);
  R.sea.target = seaT;
  ok('rod equipped at beach → target is sea 낚시하기 (바닷가)', seaT && seaT.kind === 'sea' && seaT.verb.includes('낚시하기') && seaT.verb.includes('바닷가'), seaT);
  // 캐스팅 → 입질 → 한 번 더 누르면 보너스
  await ev(page, () => { __island.state.stats.stamina = 100; __island.state.inv.fish = 0; });
  const f0 = await ev(page, () => ({ fish: __island.state.inv.fish }));
  await page.keyboard.press('Space');
  await waitFor(page, () => __island.fishing && __island.fishing.kind === 'sea', 6000);
  const castState = await ev(page, () => ({ fishing: __island.fishing, motion: __island.heroMotion.fishing, toast: [...document.querySelectorAll('.toast')].map(t => t.textContent).join(' | ') }));
  await waitFor(page, () => __island.fishing && __island.fishing.biteOpen === true, 6000);
  const biteState = await ev(page, () => ({ fishing: __island.fishing, motion: { bite: __island.heroMotion.bite, bob: __island.heroMotion.bobber }, hint: document.getElementById('action-hint-txt').textContent }));
  await shoot(page, 'p0_desktop_sea_fishing.png');
  await pinRandom(page, 0.01);
  await page.keyboard.press('Space');   // 입질 순간 한 번 더!
  await waitFor(page, () => __island.fishing === null, 6000);
  await page.waitForTimeout(200);
  await unpinRandom(page);
  const bonus = await ev(page, () => ({ fish: __island.state.inv.fish, fx: __island.fxStats.last, toast: [...document.querySelectorAll('.toast')].map(t => t.textContent).join(' | ') }));
  R.sea.cast = { castState, biteState, bonus };
  log('sea cast', JSON.stringify(R.sea.cast));
  ok('sea cast starts (fishing kind sea, hero fishing animation)', castState.fishing && castState.fishing.kind === 'sea' && castState.motion === true, castState);
  ok('bite window opens: bobber shakes + hint "입질! 지금 한 번 더 누르기!"', biteState.fishing.biteOpen === true && biteState.motion.bite === true && biteState.hint.includes('입질'), biteState);
  ok('pressing during bite → bonus catch (fish +3 with random 0.01: 1 + double + bonus)', bonus.fish >= f0.fish + 2 && bonus.fx && bonus.fx.kind === 'fishBonus' && bonus.toast.includes('입질 타이밍 성공'), bonus);
  // 자동 완료 경로(누르지 않음)
  await ev(page, () => { __island.state.stats.stamina = 100; __island.state.inv.fish = 0; }); await pinRandom(page, 0.01);
  await waitFor(page, () => !__island.busy, 8000).catch(() => {});
  await page.keyboard.press('Space');
  await waitFor(page, () => __island.fishing && __island.fishing.kind === 'sea', 6000);
  await waitFor(page, () => __island.fishing === null, 8000);
  await page.waitForTimeout(200);
  await unpinRandom(page);
  const auto = await ev(page, () => ({ fish: __island.state.inv.fish, fx: __island.fxStats.last, motion: __island.heroMotion.fishing }));
  R.sea.auto = auto;
  ok('no press → auto-complete still catches without bonus (fish 1~2, fx fishCatch)', auto.fish >= 1 && auto.fish <= 2 && auto.fx && auto.fx.kind === 'fishCatch' && auto.motion === false, auto);
  // 물가가 아닌 곳에서 낚싯대 + 행동 → 안내 토스트
  let openSpot = null;
  for (const [x, z] of [[1.5, 10.6], [0.2, 9.2], [-1.5, 11.5], [3.5, 9.8], [-2.2, 8.2], [4.2, 11.2], [-3.5, 10.5], [0.0, 6.8]]) {
    await ev(page, ([px, pz]) => __island.teleport(px, pz), [x, z]); await frames(page, 3);
    const t = await ev(page, () => __island.target);
    const inPond = await ev(page, ([px, pz]) => Math.hypot(px - __island.pond.x, pz - __island.pond.z) < __island.pond.r + 1.5, [x, z]);
    if (!t && !inPond && !(await ev(page, () => __island.seaSpot))) { openSpot = { x, z }; break; }
  }
  ok('found open inland spot (no target) for rod hint test', !!openSpot, openSpot);
  if (openSpot) {
    await page.waitForTimeout(3200);   // 이전 토스트 사라질 때까지
    await page.keyboard.press('Space');
    await page.waitForTimeout(250);
    const hintToasts = await toasts(page);
    R.sea.offWater = hintToasts;
    ok('rod on dry land → toast "연못이나 바닷가 가까이에서 낚시할 수 있어요"', hintToasts.some(t => t.includes('연못이나 바닷가 가까이에서 낚시할 수 있어요')), hintToasts);
  }
  await page.click('#hotbar .slot:nth-child(3)');   // rod 해제
  await page.waitForTimeout(200);

  // ── 6) Lv.1~2 표류자 복장 유지 ──
  await ev(page, () => { const s = __island.state; s.stage = 0; s.driftOpened = 1; s.buildings = s.buildings.filter(b => b.type !== 'shelter' && b.type !== 'workbench'); s.tools.spear = false; s.checkStage ? null : null; });
  await ev(page, () => __island.checkStage());
  await page.waitForTimeout(500);
  const lv2 = await ev(page, () => ({ stage: __island.stage, look: __island.heroLook }));
  R.outfit.lv2 = lv2;
  ok('Lv.2 생존자 keeps castaway outfit (no pack/headband/shoes, barefoot)', lv2.stage.index === 1 && lv2.look.stage === 1 && lv2.look.outfit === 'castaway' && lv2.look.pack === false && lv2.look.headband === false && lv2.look.shoes === false && lv2.look.barefoot === true, lv2);
  await ev(page, () => {
    const s = __island.state;
    s.stage = 2; s.tools.axe = true; s.tools.spear = true; s.tools.rod = true;
    if (!s.buildings.some(b => b.type === 'shelter')) s.buildings.push({ type: 'shelter', x: 4.2, z: 7.2, rot: 0, stage: 1 });
    if (!s.buildings.some(b => b.type === 'workbench')) s.buildings.push({ type: 'workbench', x: 6.5, z: 5.5, rot: 0, stage: 1 });
    if (!s.buildings.some(b => b.type === 'farm')) s.buildings.push({ type: 'farm', x: 4.5, z: 5.5, rot: 0, stage: 1 });
    s.statsLife.cooked = Math.max(1, s.statsLife.cooked || 0); s.statsLife.boars = Math.max(1, s.statsLife.boars || 0);
    __island.checkStage();
  });
  await page.waitForTimeout(500);
  const lv4 = await ev(page, () => ({ stage: __island.stage, look: __island.heroLook }));
  R.outfit.lv4 = lv4;
  ok('Lv.3+ explorer switches to explorer outfit (pack/headband/shoes, shirt #ece4cf)', lv4.stage.index >= 3 && lv4.look.outfit === 'explorer' && lv4.look.pack === true && lv4.look.headband === true && lv4.look.shoes === true && lv4.look.barefoot === false && lv4.look.shirt === '#ece4cf', lv4);

  // ── 7) 낮·밤 암전 해결 + 카메라 가림(반투명/자동 줌인) ──
  await ev(page, () => { __island.setWeather('sunny'); __island.setHour(22.4); __island.teleport(1.5, 10.5); });
  await page.waitForTimeout(1000);
  const skyNight = await ev(page, () => __island.sky);
  R.view.nightSky = skyNight;
  ok('night lighting floored: hemiI ≥ 0.95, fillI ≥ 0.5, moon sunI ≥ 0.9', skyNight.night > 0.8 && skyNight.hemiI >= 0.95 && skyNight.fillI >= 0.5 && skyNight.sunI >= 0.9, skyNight);
  const heroScreen = await ev(page, () => { const h = __island.hero; return __island.worldToScreen(h.x, h.y + 1.0, h.z); });
  const nightShot = await shootScene(page, 'p0_desktop_night_visibility.png', heroScreen.x, heroScreen.y, 150, 190);
  const nightLum = nightShot.lum;
  R.view.nightLum = nightLum;
  log('night luminance around hero', JSON.stringify(nightLum));
  ok('night hero silhouette is not pitch black (scene rendered, mean luminance > 32, std > 5, dark pixel ratio < 0.3)', nightLum.mean > 32 && nightLum.std > 5 && nightLum.darkFrac < 0.3, nightLum);
  // 낮 그늘도 충분히 밝다
  await ev(page, () => { __island.setHour(11.5); });
  await page.waitForTimeout(800);
  const daySky = await ev(page, () => __island.sky);
  ok('daytime hemisphere light healthy (hemiI ≥ 1.0, fill 0.18)', daySky.hemiI >= 1.0 && daySky.fillI > 0.15, daySky);

  // 큰 바위(절벽 바위)가 카메라와 캐릭터 사이 → 반투명 (사용자 제보 IMG_8034: 암벽 뒤 완전 암전)
  const pick = await ev(page, () => {
    const cliffs = __island.cliffSpots;
    const sorted = cliffs.slice().sort((a, b) => Math.max(b.sx, b.sy, b.sz) - Math.max(a.sx, a.sy, a.sz));
    for (const c of sorted) {
      for (const ang of [0.3, -0.4, 0.9, -1.0, 1.6, -1.6, 2.4, -2.4, 3.14]) {
        const dx = Math.sin(ang), dz = Math.cos(ang);
        const hx = c.x - dx * 4.2, hz = c.z - dz * 4.2;
        const R = __island.islandR(Math.atan2(hz, hx));
        if (Math.hypot(hx, hz) / R > 0.86) continue;
        if (__island.terrainH(hx, hz) < 0.6) continue;
        if (Math.hypot(hx - __island.pond.x, hz - __island.pond.z) < __island.pond.r) continue;
        return { c, ang, hx: +hx.toFixed(2), hz: +hz.toFixed(2) };
      }
    }
    return null;
  });
  R.view.occlusionPick = pick;
  ok('found a cliff rock that can sit between camera and hero', !!pick, pick);
  if (pick) {
    await ev(page, ([x, z]) => __island.teleport(x, z), [pick.hx, pick.hz]);
    await ev(page, ([a]) => __island.setCameraAzimuth(a, 0.86, 24), [pick.ang]);
    await page.waitForTimeout(1000);
    const occRock = await ev(page, () => ({ occ: __island.occlusion, target: __island.target, hero: __island.hero }));
    R.view.occlusionCliff = occRock;
    log('cliff occlusion', JSON.stringify(occRock));
    ok('cliff rock between camera and hero → faded (transparent) via occlusion system', occRock.occ.faded.includes('cliff'), occRock.occ);
    const heroScr2 = await ev(page, () => { const h = __island.hero; return __island.worldToScreen(h.x, h.y + 1.0, h.z); });
    const rockShot = await shootScene(page, 'p0_desktop_occlusion_cliff.png', heroScr2.x, heroScr2.y, 120, 150);
    const rockLum = rockShot.lum;
    R.view.cliffLum = rockLum;
    log('cliff occlusion hero region luminance', JSON.stringify(rockLum));
    ok('hero behind faded cliff stays visible (scene rendered, mean > 30, std > 5)', rockLum.mean > 30 && rockLum.std > 5, rockLum);
    // 밤에도 같은 장소 — 암전 없이 캐릭터가 보인다
    await ev(page, () => __island.setHour(22.4));
    await page.waitForTimeout(900);
    const heroScr3 = await ev(page, () => { const h = __island.hero; return __island.worldToScreen(h.x, h.y + 1.0, h.z); });
    const cliffNight = await shootScene(page, 'p0_desktop_occlusion_cliff_night.png', heroScr3.x, heroScr3.y, 120, 150);
    R.view.cliffNightLum = cliffNight.lum;
    log('cliff occlusion night luminance', JSON.stringify(cliffNight.lum));
    ok('night behind faded cliff: hero region still lit (mean > 28, dark ratio < 0.3)', cliffNight.lum.mean > 28 && cliffNight.lum.darkFrac < 0.3, cliffNight.lum);
    await ev(page, () => { __island.setHour(11.0); __island.setCameraAzimuth(0.30, 0.86, 24); });
    await page.waitForTimeout(500);
    await ev(page, () => __island.teleport(1.5, 10.5));
    await page.waitForTimeout(700);
  }

  // 언덕(지형) 가림 → 자동 줌인: 페이지 안에서 가림 후보 지점을 탐색
  const terrainSpot = await ev(page, () => {
    const h = __island.hero, c = __island.camera;
    const ox = c[0] - h.x, oy = c[1] - (h.y + 1.15), oz = c[2] - h.z;
    const len = Math.hypot(ox, oy, oz) || 1;
    const dx = ox / len, dy = oy / len, dz = oz / len;
    for (let x = -18; x <= 18; x += 1.5) for (let z = -20; z <= 16; z += 1.5) {
      const R = __island.islandR(Math.atan2(z, x));
      if (Math.hypot(x, z) / R > 0.9) continue;
      const th = __island.terrainH(x, z);
      if (th < 0.5) continue;
      const fx = x, fy = th + 1.15, fz = z;
      for (let i = 2; i <= 26; i++) {
        const t = (i / 26) * 0.96;
        const px = fx + dx * len * t, py = fy + dy * len * t, pz = fz + dz * len * t;
        if (__island.terrainH(px, pz) + 0.55 > py) return { x: +x.toFixed(2), z: +z.toFixed(2), y: +th.toFixed(2) };
      }
    }
    return null;
  });
  R.view.terrainSpot = terrainSpot;
  ok('found a hillside spot where terrain blocks the camera line', !!terrainSpot, terrainSpot);
  if (terrainSpot) {
    await ev(page, ([x, z]) => __island.teleport(x, z), [terrainSpot.x, terrainSpot.z]);
    await page.waitForTimeout(900);
    const occT = await ev(page, () => __island.occlusion);
    R.view.occlusionTerrain = occT;
    log('terrain occlusion', JSON.stringify(occT));
    ok('terrain block → camera auto zoom-in (terrainZoom true, camDist < desiredDist)', occT.terrainZoom === true && occT.camDist < occT.desiredDist - 0.5, occT);
    const ts = await ev(page, () => { const h = __island.hero; return __island.worldToScreen(h.x, h.y + 1.0, h.z); });
    await shoot(page, 'p0_desktop_occlusion_terrain.png');
    // 가림이 사라지면 카메라가 원래 거리로 복귀
    await ev(page, () => __island.teleport(1.5, 10.5));
    await waitFor(page, () => { const o = __island.occlusion; return o.terrainZoom === false && o.camDist > o.desiredDist - 1.0; }, 9000).catch(() => {});
    const occBack = await ev(page, () => __island.occlusion);
    R.view.occlusionRestore = occBack;
    ok('camera returns toward desired distance after the hill clears', occBack.terrainZoom === false && occBack.camDist > occBack.desiredDist - 1.0, occBack);
  }

  await ctx.close();
}

// ═══════════════════════════════════════════════════════════════
//  2) FRESH DESKTOP — 새 게임 난이도 선택 · Lv.2 표류자 복장 캡처 · 이동
// ═══════════════════════════════════════════════════════════════
async function runFresh() {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 1, locale: 'ko-KR', timezoneId: 'Asia/Seoul' });
  const page = await open(ctx, 'fresh');
  const log = (...a) => console.log('[F]', ...a);
  const F = R.fresh;

  // ── 새 게임 난이도 모달 ──
  await page.click('#btn-menu'); await waitModal(page); await page.waitForTimeout(250);
  await page.click('[data-act="newgame"]'); await page.waitForTimeout(250);   // 1차: 확인
  await page.click('[data-act="newgame"]'); await waitModal(page); await page.waitForTimeout(300);   // 2차: 난이도 선택 모달
  const ng = await modalText(page);
  F.newgameModal = { title: ng.title, hasEasy: ng.body.includes('쉬움'), hasNormal: ng.body.includes('보통'), hasHard: ng.body.includes('어려움') };
  ok('new game opens difficulty choice modal (쉬움/보통/어려움, 기본 보통)', ng.title.includes('난이도') && F.newgameModal.hasEasy && F.newgameModal.hasNormal && F.newgameModal.hasHard, F.newgameModal);
  await shoot(page, 'p0_desktop_newgame_difficulty.png');
  await page.click('[data-act="newgame-start:easy"]');
  await waitModalHidden(page);
  await page.waitForTimeout(500);
  const afterNew = await ev(page, () => ({ day: __island.state.day, difficulty: __island.difficulty.key, buildings: __island.buildingCount, stage: __island.stage.index, look: __island.heroLook, toast: [...document.querySelectorAll('.toast')].map(t => t.textContent).join(' | '), settings: __island.state.settings, schema: __island.state.schemaVersion }));
  F.afterNew = afterNew;
  ok('starting new game as 쉬움 resets to DAY 1 with selected difficulty (castaway, schema 3)', afterNew.day === 1 && afterNew.difficulty === 'easy' && afterNew.buildings === 0 && afterNew.stage === 0 && afterNew.look.outfit === 'castaway' && afterNew.schema === 3 && afterNew.toast.includes('쉬움'), afterNew);

  // ── Lv.2 표류자 복장 실캡처: DAY 1 생존자 승급 시나리오 ──
  await page.mouse.move(640, 430); await page.mouse.wheel(0, -2600); await page.waitForTimeout(900);
  await ev(page, () => {
    const s = __island.state;
    s.driftOpened = 1; s.buildings.push({ type: 'campfire', x: 4.4, z: 7.6, rot: 0, stage: 1 });
    s.stage = 0;
  });
  await page.waitForTimeout(1500);
  const lv2 = await ev(page, () => ({ stage: __island.stage, look: __island.heroLook }));
  F.lv2 = lv2;
  ok('fresh game reaching Lv.2 생존자 keeps castaway outfit', lv2.stage.index === 1 && lv2.look.outfit === 'castaway' && lv2.look.pack === false && lv2.look.shoes === false && lv2.look.barefoot === true, lv2);
  await shoot(page, 'p0_desktop_lv2_castaway.png');

  // ── 저장 스키마 마이그레이션: schemaVersion 없는 V0.5 세이브 → v3 (물 → 정수된 물) ──
  await ev(page, () => {
    const old = {
      ver: 2, day: 4, hour: 9.5, weather: 'sunny',
      stats: { health: 88, hunger: 60, thirst: 55, stamina: 90, warmth: 70, sanity: 75 },
      inv: { wood: 14, stone: 6, leaf: 5, fiber: 3, rope: 2, cloth: 1, berry: 4, coconut: 2, fish: 1, cookedFish: 0, canned: 1, water: 3, bamboo: 0, meat: 0, cookedMeat: 0 },
      tools: { axe: true, spear: true, rod: false, torch: false }, equipped: null, equippedAt: 0,
      buildings: [{ type: 'campfire', x: 1.5, z: 5.5, rot: 0.2, stage: 1 }],
      nodes: null, drift: null, collector: {}, hero: { x: 2, z: 10.6, rot: 3.14 },
      goalIndex: 2, driftOpened: 1, escaped: 0, muted: false, chosenGoal: null,
      statsLife: { chopped: 4, mined: 1, built: 1, days: 4, cooked: 0, harvests: 0, boars: 0, raids: 0, events: 0 },
      stage: 1, endings: { escape: 0, rescue: 0, paradise: 0 }, mastery: { chop: 6, mine: 1, fish: 0 }, rescueShip: 0, lastRaidNight: 3, raidMiss: 1,
      savedAt: 1700000000000,
    };
    localStorage.setItem('survival_island_3d_save_v2', JSON.stringify(old));
  });
  await page.reload({ waitUntil: 'load' });
  await page.waitForFunction(() => window.__island && window.__island.ready, null, { timeout: 90000 });
  await page.waitForTimeout(900);
  const mig = await ev(page, () => ({ day: __island.state.day, schema: __island.state.schemaVersion, inv: { water: __island.state.inv.water, purified: __island.state.inv.purifiedWater }, difficulty: __island.state.difficulty, settings: __island.state.settings, log: __island.state.difficultyLog, sleep: __island.state.sleep, illness: __island.state.illness, stage: __island.stage.index }));
  F.migration = mig;
  log('migration', JSON.stringify(mig));
  ok('V0.5 save (no schemaVersion) migrates to schema 3: old 물(3) → 정수된 물(3), defaults filled',
    mig.day === 4 && mig.schema === 3 && mig.inv.water === 0 && mig.inv.purified === 3 && mig.difficulty === 'normal' && mig.settings.quality === 'medium' && mig.settings.hudCollapsed === false && Array.isArray(mig.log) && mig.illness.diarrheaUntil === 0 && mig.stage === 1, mig);
  await ev(page, () => __island.save());
  const migSaved = await ev(page, () => { const s = JSON.parse(localStorage.getItem('survival_island_3d_save_v2')); return { schema: s.schemaVersion, purified: s.inv.purifiedWater }; });
  ok('migrated save is written back with schemaVersion 3', migSaved.schema === 3 && migSaved.purified === 3, migSaved);

  // ── JSON 내보내기 · 가져오기 ──
  const dlPromise = page.waitForEvent('download', { timeout: 8000 }).catch(() => null);
  await page.click('#btn-menu'); await waitModal(page); await page.waitForTimeout(250);
  await page.click('[data-act="export-save"]');
  const dl = await dlPromise;
  F.download = dl ? dl.suggestedFilename() : null;
  ok('export button downloads JSON named survival-island-day4-schema3.json', !!dl && /survival-island-day4-schema3\.json/.test(dl.suggestedFilename()), F.download);
  const exported = await ev(page, () => __island.exportSave());
  let expObj = null; try { expObj = JSON.parse(exported); } catch (e) {}
  F.exported = { ok: !!expObj, schema: expObj && expObj.schemaVersion, day: expObj && expObj.day };
  ok('exportSave returns valid JSON with schemaVersion 3 and current state', !!expObj && expObj.schemaVersion === 3 && expObj.day === 4 && expObj.inv && expObj.inv.purifiedWater === 3 && expObj.ver === 2, F.exported);
  // 잘못된 파일들 → 거절 + 기존 저장 불변
  const badCases = [
    ['not-json', '{broken json'],
    ['empty', '   '],
    ['wrong-shape', JSON.stringify({ hello: 1 })],
    ['wrong-ver', JSON.stringify({ ...expObj, ver: 99 })],
    ['wrong-schema', JSON.stringify({ ...expObj, schemaVersion: 99 })],
    ['bad-day', JSON.stringify({ ...expObj, day: -3 })],
    ['bad-hour', JSON.stringify({ ...expObj, hour: 40 })],
    ['bad-stats', JSON.stringify({ ...expObj, stats: { ...expObj.stats, health: 999 } })],
    ['bad-hero', JSON.stringify({ ...expObj, hero: { x: 'north', z: 1 } })],
    ['far-hero', JSON.stringify({ ...expObj, hero: { x: 999, z: 1 } })],
    ['bad-building', JSON.stringify({ ...expObj, buildings: [{ type: 'spaceship', x: 1, z: 1 }] })],
    ['bad-inv', JSON.stringify({ ...expObj, inv: { ...expObj.inv, wood: -5 } })],
  ];
  const badRes = [];
  for (const [name, text] of badCases) {
    const before = await ev(page, () => localStorage.getItem('survival_island_3d_save_v2'));
    const res = await ev(page, (tx) => __island.importSave(tx), text);
    await page.waitForTimeout(60);
    const after = await ev(page, () => localStorage.getItem('survival_island_3d_save_v2'));
    badRes.push({ name, ok: res.ok, reason: res.reason, unchanged: before === after });
  }
  F.badImports = badRes;
  log('bad imports', JSON.stringify(badRes));
  ok('all invalid imports rejected with a reason and never overwrite the existing save', badRes.every(b => b.ok === false && typeof b.reason === 'string' && b.reason.length > 0 && b.unchanged === true), badRes.filter(b => b.ok !== false || !b.unchanged));
  ok('import rejection keeps current day intact (no reload)', (await ev(page, () => __island.state.day)) === 4);
  await shoot(page, 'p0_desktop_menu_bottom.png');
  await page.click('#modal-close'); await waitModalHidden(page);
  // 유효한 파일 가져오기 — 파일 input 경로로 테스트 (day 5 · hard)
  const impObj = { ...expObj, day: 5, hour: 9.25, difficulty: 'hard', difficultyLog: [{ day: 5, from: 'normal', to: 'hard' }], stats: { ...expObj.stats, health: 91, hunger: 66 } };
  const impPath = `${OUT}/_p0_import_valid.json`;
  await writeFile(impPath, JSON.stringify(impObj), 'utf8');
  await page.setInputFiles('#import-file', impPath);
  await page.waitForFunction(() => window.__island && window.__island.ready && __island.state.day === 5, null, { timeout: 60000 });
  await page.waitForTimeout(700);
  const imported = await ev(page, () => ({ day: __island.state.day, hour: +__island.state.hour.toFixed(2), difficulty: __island.difficulty.key, health: __island.state.stats.health, purified: __island.state.inv.purifiedWater, schema: __island.state.schemaVersion }));
  F.imported = imported;
  ok('valid JSON file import reloads the island with imported state (day 5, hard, health 91)', imported.day === 5 && imported.difficulty === 'hard' && Math.round(imported.health) === 91 && imported.purified === 3 && imported.schema === 3, imported);

  await ctx.close();
}

// ═══════════════════════════════════════════════════════════════
//  3) MOBILE 390×844 — 모달 하단 여백/스크롤 · HUD 접기 · 가로모드 844×390
// ═══════════════════════════════════════════════════════════════
async function runMobile() {
  const M = R.mobile;
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: 'ko-KR', timezoneId: 'Asia/Seoul' });
  const page = await open(ctx, 'mobile');
  const log = (...a) => console.log('[M]', ...a);
  const client = await ctx.newCDPSession(page);
  const touch = async (type, x, y) => client.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1 }] });

  // ── 모달 하단 여백 + 스크롤 (아이폰 크롬 툴바 잘림 대비) ──
  await ev(page, () => __island.give('wood', 20));
  await page.tap('#btn-rest'); await waitModal(page); await page.waitForTimeout(350);
  await shoot(page, 'p0_mobile_rest_modal_bottom.png');
  const restM = await ev(page, () => {
    const m = document.getElementById('modal'); const cs = getComputedStyle(m);
    const r = m.getBoundingClientRect();
    return { pb: parseFloat(cs.paddingBottom), rect: { top: +r.top.toFixed(1), bottom: +r.bottom.toFixed(1), h: +r.height.toFixed(1) }, appH: document.getElementById('app').clientHeight, vv: window.innerHeight, scrollable: m.scrollHeight > m.clientHeight, scrollH: m.scrollHeight, clientH: m.clientHeight };
  });
  M.restModal = restM;
  log('rest modal', JSON.stringify(restM));
  ok('rest modal has ≥30px bottom padding and stays inside the app viewport', restM.pb >= 30 && restM.rect.bottom <= restM.appH + 1, restM);
  await page.tap('#modal-close'); await waitModalHidden(page);
  // 메뉴 모달(긴 내용): 스크롤 끝까지 내려도 마지막 버튼이 하단 여백 위에 있다
  await page.tap('#btn-menu'); await waitModal(page); await page.waitForTimeout(350);
  const menuM = await ev(page, () => {
    const m = document.getElementById('modal'); const cs = getComputedStyle(m);
    const r = m.getBoundingClientRect();
    return { pb: parseFloat(cs.paddingBottom), maxH: cs.maxHeight, rect: { top: +r.top.toFixed(1), bottom: +r.bottom.toFixed(1), h: +r.height.toFixed(1) }, appH: document.getElementById('app').clientHeight, scrollH: m.scrollHeight, clientH: m.clientHeight };
  });
  M.menuModal = menuM;
  log('menu modal', JSON.stringify(menuM));
  ok('menu modal is scrollable (content taller than viewport height minus safe area)', menuM.scrollH > menuM.clientH, menuM);
  await ev(page, () => { const m = document.getElementById('modal'); m.scrollTop = m.scrollHeight; });
  await page.waitForTimeout(200);
  const scrollBottom = await ev(page, () => {
    const m = document.getElementById('modal'); const r = m.getBoundingClientRect();
    const kids = [...document.getElementById('modal-body').children];
    const last = kids[kids.length - 1].getBoundingClientRect();
    return { lastBottom: +last.bottom.toFixed(1), modalBottom: +r.bottom.toFixed(1), gap: +(r.bottom - last.bottom).toFixed(1), scrollTop: Math.round(m.scrollTop), pb: parseFloat(getComputedStyle(m).paddingBottom) };
  });
  M.scrollBottom = scrollBottom;
  log('modal scroll bottom', JSON.stringify(scrollBottom));
  ok('after scrolling to the end, last content sits ≥30px above the modal bottom edge (footer/safe-area room)', scrollBottom.gap >= 30 && scrollBottom.modalBottom <= menuM.appH + 1, scrollBottom);
  await shoot(page, 'p0_mobile_menu_modal_bottom.png');
  // 아이폰 크롬 하단 툴바 흉내: --app-h 를 줄여도 모달이 그 안에 들어온다
  const cutTest = await ev(page, () => new Promise(res => {
    const app = document.getElementById('app');
    const old = app.style.getPropertyValue('--app-h');
    app.style.setProperty('--app-h', '640px');
    setTimeout(() => {
      const m = document.getElementById('modal'); const r = m.getBoundingClientRect();
      const out = { appH: app.clientHeight, modalBottom: +r.bottom.toFixed(1), modalH: +r.height.toFixed(1), fits: r.bottom <= 641 };
      app.style.setProperty('--app-h', old);
      res(out);
    }, 250);
  }));
  M.cutTest = cutTest;
  ok('when the visible app height shrinks to 640px (Chrome toolbar), modal bottom fits within it', cutTest.fits === true && cutTest.modalBottom <= 641, cutTest);
  await page.tap('#modal-close'); await waitModalHidden(page);

  // ── 모바일 좌측 상태창/목표창 접기·펼치기 토글 ──
  const hs0 = await ev(page, () => ({ s: __island.hudState, statsDisp: getComputedStyle(document.getElementById('stats')).display, goalDisp: getComputedStyle(document.getElementById('goal-card')).display, toggleRect: (() => { const r = document.getElementById('hud-toggle').getBoundingClientRect(); return { x: +r.x.toFixed(1), y: +r.y.toFixed(1), w: +r.width.toFixed(1), h: +r.height.toFixed(1) }; })() }));
  M.hud0 = hs0;
  ok('mobile shows HUD collapse toggle (≥32px tap target) while stats & goal visible', hs0.s.toggleDisplay !== 'none' && hs0.statsDisp !== 'none' && hs0.goalDisp !== 'none' && hs0.toggleRect.w >= 32 && hs0.toggleRect.h >= 32, hs0);
  await page.tap('#hud-toggle'); await page.waitForTimeout(300);
  const hs1 = await ev(page, () => ({ s: __island.hudState, statsDisp: getComputedStyle(document.getElementById('stats')).display, goalDisp: getComputedStyle(document.getElementById('goal-card')).display }));
  await shoot(page, 'p0_mobile_hud_collapsed.png');
  await page.waitForTimeout(150);
  await page.tap('#hud-toggle'); await page.waitForTimeout(300);
  const hs2 = await ev(page, () => ({ s: __island.hudState, statsDisp: getComputedStyle(document.getElementById('stats')).display, goalDisp: getComputedStyle(document.getElementById('goal-card')).display }));
  M.hudToggle = { hs1, hs2 };
  log('hud toggle', JSON.stringify(M.hudToggle));
  ok('tap toggle collapses stats+goal (class, display none, saved)', hs1.s.collapsed === true && hs1.s.saved === true && hs1.statsDisp === 'none' && hs1.goalDisp === 'none', hs1);
  ok('tap again expands stats+goal and clears saved flag', hs2.s.collapsed === false && hs2.s.saved === false && hs2.statsDisp !== 'none' && hs2.goalDisp !== 'none', hs2);

  // 모바일 터치로 바닷가 낚시가 되는지 (터치 행동 버튼)
  const spots = await ev(page, () => __island.shoreSpots);
  const sp = spots[2] || spots[0];
  await ev(page, ([x, z]) => { __island.state.tools.rod = true; __island.teleport(x, z); }, [sp.x, sp.z]);
  await frames(page, 3);
  await page.tap('#hotbar .slot:nth-child(3)'); await page.waitForTimeout(350);
  await frames(page, 3);
  const mSea = await ev(page, () => __island.target);
  M.seaTarget = mSea;
  ok('mobile touch: rod at beach targets sea 낚시하기', mSea && mSea.kind === 'sea' && mSea.verb.includes('바닷가'), mSea);
  await ev(page, () => { __island.state.stats.stamina = 100; });
  await page.tap('#btn-action');
  await waitFor(page, () => __island.fishing && __island.fishing.kind === 'sea', 7000).catch(() => {});
  await waitFor(page, () => __island.fishing && __island.fishing.biteOpen === true, 7000).catch(() => {});
  const mMobileBite = await ev(page, () => ({ fishing: __island.fishing, hint: document.getElementById('action-hint-txt').textContent }));
  M.mobileBite = mMobileBite;
  ok('mobile touch: sea cast reaches bite window with 입질 hint', mMobileBite.fishing && mMobileBite.fishing.biteOpen === true && mMobileBite.hint.includes('입질'), mMobileBite);
  await page.tap('#btn-action');
  await waitFor(page, () => __island.fishing === null, 6000).catch(() => {});
  await page.waitForTimeout(150);
  await ctx.close();

  // ── 가로모드 844×390: 핫바·조이스틱·행동버튼 겹침/잘림 없음 ──
  const lctx = await browser.newContext({ viewport: { width: 844, height: 390 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: 'ko-KR', timezoneId: 'Asia/Seoul' });
  const lpage = await open(lctx, 'landscape');
  await lpage.waitForTimeout(500);
  const boxes = await ev(lpage, () => {
    const ids = ['joystick', 'btn-action', 'menu-btns', 'hotbar', 'hud-tl', 'hud-tr', 'topbar', 'goal-card', 'hud-toggle'];
    const out = {};
    for (const id of ids) {
      const el = document.getElementById(id);
      if (!el) continue;
      const cs = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      out[id] = { x: +r.x.toFixed(1), y: +r.y.toFixed(1), w: +r.width.toFixed(1), h: +r.height.toFixed(1), right: +(r.x + r.width).toFixed(1), bottom: +(r.y + r.height).toFixed(1), display: cs.display };
    }
    return { vw: window.innerWidth, vh: window.innerHeight, boxes: out, scrollW: document.documentElement.scrollWidth, scrollH: document.documentElement.scrollHeight };
  });
  M.landscape = boxes;
  log('landscape boxes', JSON.stringify(boxes.boxes));
  const b = boxes.boxes;
  const inside = id => b[id] && b[id].display !== 'none' && b[id].x >= -1 && b[id].y >= -1 && b[id].right <= boxes.vw + 1 && b[id].bottom <= boxes.vh + 1;
  ok('landscape: joystick, action button, menu buttons, hotbar all fully inside the 844×390 viewport', ['joystick', 'btn-action', 'menu-btns', 'hotbar'].every(inside), { joystick: b.joystick, btn: b['btn-action'], menu: b['menu-btns'], hotbar: b.hotbar });
  const overlap = (a, c) => !(a.right <= c.x + 0.5 || c.right <= a.x + 0.5 || a.bottom <= c.y + 0.5 || c.bottom <= a.y + 0.5);
  const pairs = [['joystick', 'hotbar'], ['joystick', 'btn-action'], ['joystick', 'menu-btns'], ['hotbar', 'menu-btns'], ['hotbar', 'btn-action'], ['hud-tl', 'topbar'], ['topbar', 'hud-tr']];
  const overlaps = pairs.filter(([a, c]) => b[a] && b[c] && b[a].display !== 'none' && b[c].display !== 'none' && overlap(b[a], b[c]));
  ok('landscape: no overlap between joystick/hotbar/action/menu and top HUD bars', overlaps.length === 0, overlaps.map(([a, c]) => [a, c, b[a], b[c]]));
  ok('landscape: goal-card & hud-toggle hidden (compact HUD), no page overflow', b['goal-card'].display === 'none' && b['hud-toggle'].display === 'none' && boxes.scrollW <= boxes.vw && boxes.scrollH <= boxes.vh, { goal: b['goal-card'].display, toggle: b['hud-toggle'].display, sw: boxes.scrollW, sh: boxes.scrollH });
  await shoot(lpage, 'p0_mobile_landscape.png');
  // 가로모드에서도 모달 하단 안전 여백
  await lpage.tap('#btn-menu'); await waitModal(lpage); await lpage.waitForTimeout(300);
  const lModal = await ev(lpage, () => { const m = document.getElementById('modal'); const r = m.getBoundingClientRect(); return { top: +r.top.toFixed(1), bottom: +r.bottom.toFixed(1), pb: parseFloat(getComputedStyle(m).paddingBottom), vh: window.innerHeight }; });
  M.landscapeModal = lModal;
  ok('landscape menu modal fits within the short viewport with bottom padding', lModal.bottom <= lModal.vh + 1 && lModal.pb >= 30, lModal);
  await lctx.close();
}

try { if (ONLY === 'all' || ONLY === 'desktop') await runDesktop(); } catch (e) { errors.push('[desktop-run] ' + e.message + '\n' + (e.stack || '').split('\n').slice(0, 5).join('\n')); }
try { if (ONLY === 'all' || ONLY === 'fresh') await runFresh(); } catch (e) { errors.push('[fresh-run] ' + e.message + '\n' + (e.stack || '').split('\n').slice(0, 5).join('\n')); }
try { if (ONLY === 'all' || ONLY === 'mobile') await runMobile(); } catch (e) { errors.push('[mobile-run] ' + e.message + '\n' + (e.stack || '').split('\n').slice(0, 5).join('\n')); }

console.log('\n===== V0.6 P0 REPORT =====');
console.log(JSON.stringify(R, null, 1));
console.log('\nFAILS (' + fails.length + '):', fails.length ? '\n - ' + fails.join('\n - ') : 'none');
console.log('\nERRORS (' + errors.length + '):', errors.length ? '\n' + errors.join('\n') : 'none');
console.log('\nRESULT:', fails.length === 0 && errors.length === 0 ? 'PASS' : 'FAIL');
await browser.close();
process.exit(fails.length === 0 && errors.length === 0 ? 0 : 1);
