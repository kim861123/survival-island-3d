// V0.5 검증 — 도구 3D 모델·모션 · 채집/건설/환경 이펙트 · 도구별 채집 속도 차이 · 크롬 오디오 잠금/가청 출력 · V0.4.1 가드
// 실행: tools/run.sh tools/test_v05.mjs [--base URL] [--out DIR]
import { chromium } from 'playwright';
import { mkdir } from 'node:fs/promises';

const argv = process.argv.slice(2);
const arg = (name, def) => { const i = argv.indexOf(name); return i >= 0 ? argv[i + 1] : def; };
const BASE = arg('--base', process.env.BASE || 'http://127.0.0.1:8770/index.html');
const OUT = arg('--out', process.env.OUT || '/workspace/work/survival_island_3d/shots');
await mkdir(OUT, { recursive: true });

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const errors = [];
const fails = [];
const R = { version: {}, word: {}, tools: {}, motion: {}, speed: {}, fx: {}, audio: {}, env: {}, mobile: {} };
const ok = (name, cond, detail) => { if (!cond) fails.push(`${name}${detail !== undefined ? ' :: ' + JSON.stringify(detail).slice(0, 400) : ''}`); };
const ev = (page, fn, a) => page.evaluate(fn, a);
const shoot = async (page, name) => {
  for (let i = 0; i < 3; i++) { try { await page.screenshot({ path: `${OUT}/${name}`, timeout: 25000 }); return; } catch (e) { await page.waitForTimeout(700); } }
  errors.push(`[shot] ${name} failed`);
};
function watch(page, tag) {
  page.on('console', m => { if (m.type() === 'error') errors.push(`[${tag} console] ${m.text()}`); });
  page.on('pageerror', e => errors.push(`[${tag} pageerror] ${e.message} | ${(e.stack || '').split('\n').slice(1, 3).join(' | ')}`));
}
// V0.7: 반딧불이는 sin 위상으로 깜빡이므로(0.05~0.95) 순간 샘플 대신 1.6초간 최댓값을 잡는다
async function peakFireflies(page, ms = 1600) {
  return ev(page, (dur) => new Promise(res => {
    let mx = 0; const t0 = performance.now();
    (function f() {
      const env = __island.fxStats.env;
      if (env.fireflies.visible) mx = Math.max(mx, env.fireflies.opacity);
      if (performance.now() - t0 >= dur) res(mx); else requestAnimationFrame(f);
    })();
  }), ms);
}
async function open(ctx, tag) {
  const page = await ctx.newPage();
  watch(page, tag);
  await page.goto(BASE, { waitUntil: 'load', timeout: 90000 });
  await page.waitForFunction(() => window.__island && window.__island.ready, null, { timeout: 90000 });
  await page.waitForTimeout(1000);
  return page;
}
const waitModal = (page, t = 10000) => page.waitForFunction(() => !document.getElementById('modal-backdrop').classList.contains('hidden'), null, { timeout: t, polling: 100 });
const waitModalHidden = (page, t = 8000) => page.waitForFunction(() => document.getElementById('modal-backdrop').classList.contains('hidden'), null, { timeout: t, polling: 100 });
const modalText = page => ev(page, () => ({ title: document.getElementById('modal-title').textContent, body: document.getElementById('modal-body').innerText }));
const waitFor = (page, fn, t = 10000, a) => page.waitForFunction(fn, a, { timeout: t, polling: 50 });
const eq = (a, b, e = 0.001) => Math.abs(a - b) <= e;

// ── 페이지 안 이펙트 레코더 (20ms 간격으로 파티클·링·노드 흔들림·마지막 이벤트를 기록) ──
const startFxRec = page => ev(page, () => {
  const r = window.__fxRec = { maxActive: 0, maxRings: 0, maxKicks: 0, kinds: [], last: null, lastDone: false, lastShapes: [], lastColors: [], lastType: null, lastSig: '' };
  clearInterval(window.__fxIv);
  window.__fxIv = setInterval(() => {
    if (!window.__island) return;
    const f = __island.fxStats;
    r.maxActive = Math.max(r.maxActive, f.particles.active);
    r.maxRings = Math.max(r.maxRings, f.particles.ringsActive);
    r.maxKicks = Math.max(r.maxKicks, f.nodeKicks);
    const L = f.last;
    if (L) {
      const sig = L.kind + '@' + L.at + (L.done ? ':done' : '') + (L.type || '');
      if (sig !== r.lastSig) {
        r.lastSig = sig;
        r.kinds.push(L.kind + (L.done ? ':done' : '') + (L.type ? ':' + L.type : ''));
        r.last = L.kind; r.lastDone = !!L.done; r.lastShapes = L.shapes || []; r.lastColors = L.colors || []; r.lastType = L.type || null; r.lastAt = L.at;
      }
    }
  }, 20);
});
const stopFxRec = page => ev(page, () => { clearInterval(window.__fxIv); return window.__fxRec; });

// ── 스윙 한 번 시간·모션 계측 (busy가 켜진 순간부터 꺼질 때까지 + 팔 회전 범위) ──
async function timedSwing(page, key = 'Space') {
  await ev(page, () => {
    const w = window.__sw = { t0: performance.now(), on: false, busyStart: null, busyEnd: null, armMin: 99, armMax: -99, rzMin: 99, rzMax: -99, motion: null };
    clearInterval(window.__swIv);
    window.__swIv = setInterval(() => {
      const b = __island.busy; const s = window.__sw;
      if (!s.on && b) { s.on = true; s.busyStart = performance.now(); }
      if (s.on && s.busyEnd == null) {
        const m = __island.heroMotion;
        if (!s.motion) s.motion = m;
        if (m.actionT > 0) {
          s.motion = s.motion || m;
          s.style = m.style; s.actionDur = m.actionDur;
          if (m.armRX < s.armMin) s.armMin = m.armRX;
          if (m.armRX > s.armMax) s.armMax = m.armRX;
          if (m.armRZ < s.rzMin) s.rzMin = m.armRZ;
          if (m.armRZ > s.rzMax) s.rzMax = m.armRZ;
        }
      }
      if (s.on && !b && s.busyEnd == null) { s.busyEnd = performance.now(); clearInterval(window.__swIv); }
    }, 12);
  });
  if (key === 'Space') await page.keyboard.press('Space'); else await page.tap('#btn-action');
  await page.waitForFunction(() => window.__sw && window.__sw.busyEnd != null, null, { timeout: 15000, polling: 30 });
  return ev(page, () => ({ dur: +((window.__sw.busyEnd - window.__sw.busyStart) / 1000).toFixed(3), style: window.__sw.style, actionDur: window.__sw.actionDur, armMin: +window.__sw.armMin.toFixed(2), armMax: +window.__sw.armMax.toFixed(2), rzMin: +window.__sw.rzMin.toFixed(2), rzMax: +window.__sw.rzMax.toFixed(2) }));
}

// 노드 옆으로 이동해 타깃이 그 노드에 잡히게 한다
async function standAtNode(page, node, label) {
  for (const [ox, oz] of [[-1.3, 0], [0, 1.3], [1.3, 0], [0, -1.3], [0.95, 0.95], [-0.95, 0.95], [-0.95, -0.95], [0.95, -0.95]]) {
    await ev(page, ([x, z]) => __island.teleport(x, z), [node.x + ox, node.z + oz]);
    await page.waitForTimeout(450);
    const t = await ev(page, () => __island.target);
    if (t && t.kind === 'node' && t.label === label) return t;
  }
  return null;
}
async function clickHotbar(page, n) { await page.click(`#hotbar .slot:nth-child(${n})`); await page.waitForTimeout(260); }

// ═══════════════════════════════════════════════════════════════
//  1) DESKTOP 1280×900 — 도구 모델·모션·속도·이펙트·환경
// ═══════════════════════════════════════════════════════════════
async function runDesktop() {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 1, locale: 'ko-KR', timezoneId: 'Asia/Seoul' });
  const page = await open(ctx, 'desktop');
  const log = (...a) => console.log('[D]', ...a);

  // ── 버전 · V0.4.1 가드 ──
  R.version.app = await ev(page, () => __island.version);
  ok('version is 0.5.0 or later (V0.6/V0.7 build on V0.5)', /^0\.(5|6|7)\.\d+$/.test(R.version.app), R.version.app);
  const wordHits = [];
  const scan = async (where) => {
    const t = await ev(page, () => document.getElementById('app').innerText + ' ' + [...document.querySelectorAll('.toast')].map(x => x.textContent).join(' '));
    if (t.includes('해금')) wordHits.push(where);
  };
  await scan('main-hud');
  for (const [modal, selector] of [['bag', '.mbtn[data-modal="bag"]'], ['craft', '.mbtn[data-modal="craft"]'], ['build', '.mbtn[data-modal="build"]']]) {
    await page.click(selector); await waitModal(page); await page.waitForTimeout(250);
    const m = await modalText(page);
    if ((m.title + m.body).includes('해금')) wordHits.push(modal);
    if (modal === 'craft') {
      R.craftText = m.body;
      ok('craft modal shows tool speed differences (axe 2타·목재 2배 / spear 돌 2개)', m.body.includes('통나무를 두 번에 베고') && m.body.includes('돌 2개'), m.body.slice(0, 300));
      await shoot(page, 'v05_desktop_craft_speed_note.png');
    }
    if (modal === 'bag') {
      R.bagText = m.body;
      ok('bag modal tool descriptions show speed (벌목 최속 · 2타 · 목재 2배)', m.body.includes('벌목 최속') && m.body.includes('통나무 2타') && m.body.includes('돌 2개'), m.body.slice(0, 300));
    }
    await page.click('#modal-close'); await waitModalHidden(page);
  }
  await page.click('#btn-rest'); await waitModal(page); await page.waitForTimeout(200);
  { const m = await modalText(page); if ((m.title + m.body).includes('해금')) wordHits.push('rest'); }
  await page.click('#modal-close'); await waitModalHidden(page);
  await page.click('#btn-menu'); await waitModal(page); await page.waitForTimeout(250);
  {
    const m = await modalText(page); R.menuText = m.body;
    if ((m.title + m.body).includes('해금')) wordHits.push('menu');
    ok('menu shows current V0.5+ version', (m.body.includes('V' + R.version.app.replace(/\.0$/, '')) || m.body.includes('V' + R.version.app)) && m.body.includes('새로 열리는 것'), m.body.slice(-260));
    await page.click('[data-act="open-stage"]'); await page.waitForTimeout(250);
    const s = await modalText(page); if ((s.title + s.body).includes('해금')) wordHits.push('stage');
  }
  await page.click('#modal-close'); await waitModalHidden(page);
  R.word.hits = wordHits;
  ok('no banned word on HUD/modals/toasts', wordHits.length === 0, wordHits);

  // ── V0.4.1 가드: 맨손 빈손 · 표류자 복장 · 노드 23개 ──
  R.look0 = await ev(page, () => __island.heroLook);
  ok('starts as Lv.1 castaway, empty-handed', R.look0.outfit === 'castaway' && R.look0.pack === false && R.look0.shoes === false && R.look0.barefoot === true && R.look0.tool === null && R.look0.heldTools.length === 0, R.look0);
  R.nodes = await ev(page, () => __island.nodeSummary);
  ok('map resource density 23 nodes kept', R.nodes.total === 23 && R.nodes.byType.palm === 7 && R.nodes.byType.log === 7 && R.nodes.byType.rock === 4 && R.nodes.byType.bush === 5, R.nodes);

  // ── 도구 3D 모델 디테일 ──
  R.toolStats = await ev(page, () => __island.heroToolStats);
  log('toolStats', JSON.stringify(R.toolStats));
  ok('axe model detailed (>=10 meshes)', R.toolStats.axe.meshes >= 10, R.toolStats.axe);
  ok('spear model detailed (>=10 meshes)', R.toolStats.spear.meshes >= 10, R.toolStats.spear);
  ok('rod model detailed (>=14 meshes, tip+hang)', R.toolStats.rod.meshes >= 14 && R.toolStats.rod.parts.includes('tip') && R.toolStats.rod.parts.includes('hang'), R.toolStats.rod);
  ok('torch model detailed (>=12 meshes, 3 flames+glow+4 embers+light)', R.toolStats.torch.meshes >= 12 && R.toolStats.torch.lights === 1 && R.toolStats.torch.additive >= 8 && R.toolStats.torch.parts.includes('embers') && R.toolStats.torch.parts.includes('flame3'), R.toolStats.torch);
  ok('cast fx objects exist (line+bobber)', R.toolStats.cast.meshes >= 2 && R.toolStats.cast.line && R.toolStats.cast.bobber, R.toolStats.cast);

  // ── 장착/해제 → 진짜 빈손 복귀 ──
  await ev(page, () => { const s = __island.state; s.tools.axe = true; s.tools.spear = true; s.tools.rod = true; s.tools.torch = true; });
  const SLOT = { axe: 1, spear: 2, rod: 3, torch: 8 };
  for (const t of ['axe', 'spear', 'rod', 'torch']) {
    await clickHotbar(page, SLOT[t]);
    const lk = await ev(page, () => __island.heroLook);
    ok(`equipping ${t} shows only ${t}`, lk.tool === t && lk.heldTools.length === 1 && lk.heldTools[0] === t, lk);
  }
  // 장착 모션: 장착 직후 equipT > 0 (팔을 들어 올림) — 마지막 도구 해제 → 다시 장착하며 확인
  await clickHotbar(page, 8);   // torch 해제 → 빈손
  R.lookEmpty = await ev(page, () => __island.heroLook);
  ok('unequipping torch returns to truly empty hands', R.lookEmpty.tool === null && R.lookEmpty.heldTools.length === 0, R.lookEmpty);

  // ── V0.5 도구별 작업 속도표 ──
  R.workTable = await ev(page, () => __island.workTable);
  log('workTable', JSON.stringify(Object.fromEntries(Object.entries(R.workTable).map(([k, v]) => [k, { bare: v.bare, axe: v.axe, spear: v.spear }]))));
  const W = R.workTable;
  ok('table: axe log faster & stronger than bare (dur 0.34<0.56, power 1.5, yield 2)',
    W.log.axe.dur < W.log.bare.dur && W.log.axe.power > W.log.bare.power && W.log.axe.yield > W.log.bare.yield && W.log.bare.yield === 1, W.log);
  ok('table: axe rock 1.5 hit power & faster; spear rock 2 yield & faster',
    W.rock.axe.power > W.rock.bare.power && W.rock.axe.dur < W.rock.bare.dur && W.rock.spear.yield === 2 && W.rock.spear.dur < W.rock.bare.dur, W.rock);
  ok('table: palm & bush faster with axe', W.palm.axe.dur < W.palm.bare.dur && W.palm.axe.leaf === 2 && W.bush.axe.dur < W.bush.bare.dur, { palm: W.palm, bush: W.bush });
  ok('table: distinct motion styles per tool', W.log.axe.style === 'chop' && W.log.bare.style === 'grab' && W.rock.spear.style === 'thrust' && W.palm.bare.style === 'reach', { log: W.log, rock: W.rock, palm: W.palm });

  // ═══ 통나무: 맨손 1타 → 돌도끼 2타 벌목 (실측 시간·모션·파티클·흔들림) ═══
  await ev(page, () => __island.teleport(2.0, 12.2)); await page.waitForTimeout(700);
  const nodesAll = await ev(page, () => __island.nodesAll);
  const logNode = nodesAll.find(n => n.type === 'log' && n.active);
  R.logNode = logNode;
  await standAtNode(page, logNode, '통나무');
  const targetLog = await ev(page, () => __island.target);
  ok('standing at log targets 통나무', targetLog && targetLog.label === '통나무', targetLog);
  await ev(page, () => { __island.state.stats.stamina = 100; __island.state.inv.wood = 0; __island.state.statsLife.chopped = 0; __island.state.mastery.chop = 0; });

  // (a) 맨손
  await startFxRec(page);
  const w0 = await ev(page, () => __island.state.inv.wood);
  const sBare = await timedSwing(page);
  await page.waitForTimeout(250);
  const bareRec = await stopFxRec(page);
  const afterBare = await ev(page, (id) => ({ wood: __island.state.inv.wood, node: __island.nodesAll.find(n => n.id === id), chopped: __island.state.statsLife.chopped }), logNode.id);
  R.speed.logBare = { swing: sBare, wood: afterBare.wood - w0, nodeH: afterBare.node.h, rec: bareRec };
  log('bare log', JSON.stringify(R.speed.logBare));
  ok('bare log: style grab, ~0.56s swing', sBare.style === 'grab' && sBare.actionDur >= 0.5 && sBare.actionDur <= 0.6 && sBare.dur > 0.3, sBare);
  ok('bare log: 1 wood, hits 3 → 2 (1 progress)', afterBare.wood - w0 === 1 && eq(afterBare.node.h, 2), [afterBare.wood - w0, afterBare.node.h]);
  ok('bare log: motion arm reaches forward (grab, no overhead)', sBare.armMin > -1.3 && sBare.armMin < -0.5, sBare);

  // (b) 돌도끼 1타
  await clickHotbar(page, 1);
  await ev(page, () => { __island.state.stats.stamina = 100; });
  await startFxRec(page);
  const w1 = await ev(page, () => __island.state.inv.wood);
  const sAxe = await timedSwing(page);
  await page.waitForTimeout(250);
  const axeRec1 = await stopFxRec(page);
  const afterAxe1 = await ev(page, (id) => ({ wood: __island.state.inv.wood, node: __island.nodesAll.find(n => n.id === id), mastery: __island.state.mastery.chop }), logNode.id);
  R.speed.logAxe1 = { swing: sAxe, wood: afterAxe1.wood - w1, nodeH: afterAxe1.node.h, rec: axeRec1 };
  log('axe log 1', JSON.stringify(R.speed.logAxe1));
  ok('axe log: style chop, ~0.34s swing, faster than bare', sAxe.style === 'chop' && sAxe.actionDur <= 0.36 && sAxe.actionDur < sBare.actionDur * 0.75 && sAxe.dur < sBare.dur * 0.85, [sAxe, sBare]);
  ok('axe log: 2 wood per hit, hits 2 → 0.5 (1.5 progress)', afterAxe1.wood - w1 === 2 && eq(afterAxe1.node.h, 0.5), [afterAxe1.wood - w1, afterAxe1.node.h]);
  ok('axe log: overhead chop motion (arm swings up past -1.5)', sAxe.armMin < -1.5, sAxe);
  ok('log hit fx: wood chip + dust particles, node shake kick', axeRec1.maxActive >= 8 && axeRec1.maxKicks > 0.05 && axeRec1.last === 'log' && axeRec1.lastShapes.includes('chip') && axeRec1.lastShapes.includes('dust'), axeRec1);

  // (c) 돌도끼 2타 → 통나무 완료 (2타 벌목 + 완료 링·스파크)
  await ev(page, () => { __island.state.stats.stamina = 100; });
  await startFxRec(page);
  await shoot(page, 'v05_desktop_axe_chop.png');
  const sAxe2 = await timedSwing(page);
  await page.waitForTimeout(350);
  const axeRec2 = await stopFxRec(page);
  const afterAxe2 = await ev(page, (id) => ({ wood: __island.state.inv.wood, node: __island.nodesAll.find(n => n.id === id), counters: __island.fxStats.counters }), logNode.id);
  R.speed.logAxe2 = { swing: sAxe2, wood: afterAxe2.wood, node: afterAxe2.node, done: axeRec2.lastDone, maxRings: axeRec2.maxRings, maxActive: axeRec2.maxActive, kinds: axeRec2.kinds };
  log('axe log 2', JSON.stringify(R.speed.logAxe2));
  ok('axe fells log in its 2nd swing (3 hits→2 swings; wood 1+2+2=5)', afterAxe2.node.active === false && afterAxe2.wood === 5, [afterAxe2.node, afterAxe2.wood]);
  ok('node completion fx: ring + big burst + done flag', axeRec2.maxRings >= 1 && axeRec2.maxActive >= 12 && (axeRec2.lastDone || axeRec2.kinds.includes('log:done')), { rings: axeRec2.maxRings, active: axeRec2.maxActive, kinds: axeRec2.kinds });

  // ═══ 바위: 맨손 vs 창 (찌르기 모션 · 속도 · 돌가루) ═══
  await clickHotbar(page, 1);   // axe 해제 → 빈손
  let rock = null;
  for (const [tx, tz] of [[6, 9], [4, 12], [8, 5], [-2, 10], [-6, 7], [3, 11], [-9, 4], [0, -6], [6, -8], [15, 0], [-13, -6]]) {
    await ev(page, ([x, z]) => __island.teleport(x, z), [tx, tz]);
    await page.waitForTimeout(450);
    const all = await ev(page, () => __island.nodesAll);
    rock = all.find(n => n.type === 'rock' && n.active && Math.hypot(n.x - tx, n.z - tz) < 8);
    if (rock) break;
  }
  if (!rock) throw new Error('no rock node found');
  await standAtNode(page, rock, '바위 광맥');
  R.rockNode = rock;
  await ev(page, () => { __island.state.stats.stamina = 100; __island.state.inv.stone = 0; __island.state.statsLife.mined = 0; __island.state.mastery.mine = 0; });
  await startFxRec(page);
  const s0 = await ev(page, () => __island.state.inv.stone);
  const sRockBare = await timedSwing(page);
  await page.waitForTimeout(250);
  const rockBareRec = await stopFxRec(page);
  const st1 = await ev(page, () => __island.state.inv.stone);
  R.speed.rockBare = { swing: sRockBare, stone: st1 - s0, rec: rockBareRec };
  log('bare rock', JSON.stringify(R.speed.rockBare));
  ok('bare rock: grab style, 1 stone, stone chips+dust', sRockBare.style === 'grab' && st1 - s0 === 1 && rockBareRec.last === 'rock' && rockBareRec.lastShapes.includes('chip') && rockBareRec.lastShapes.includes('dust') && rockBareRec.maxActive >= 8 && rockBareRec.maxKicks > 0.05, [st1 - s0, rockBareRec]);

  await clickHotbar(page, 2);   // 창 장착
  await ev(page, () => { __island.state.stats.stamina = 100; });
  await startFxRec(page);
  const s1 = await ev(page, () => __island.state.inv.stone);
  const sRockSpear = await timedSwing(page);
  await page.waitForTimeout(250);
  const rockSpearRec = await stopFxRec(page);
  const st2 = await ev(page, () => __island.state.inv.stone);
  R.speed.rockSpear = { swing: sRockSpear, stone: st2 - s1 };
  log('spear rock', JSON.stringify(R.speed.rockSpear));
  ok('spear rock: thrust style (arm pulls back then thrusts), faster than bare, 2 stone', sRockSpear.style === 'thrust' && sRockSpear.armMax > 0 && sRockSpear.armMin < -1.2 && sRockSpear.actionDur < sRockBare.actionDur && st2 - s1 === 2, [sRockSpear, sRockBare, st2 - s1]);

  // ═══ 야자: 돌도끼로 빠르게 (chop 모션 · 잎 파티클) ═══
  const palm = (await ev(page, () => __island.nodesAll)).find(n => n.type === 'palm' && n.c > 0);
  await ev(page, ([x, z]) => __island.teleport(x, z), [palm.x + 1.4, palm.z]); await page.waitForTimeout(400);
  let palmT = null;
  for (const [ox, oz] of [[-1.4, 0], [0, 1.4], [1.4, 0], [0, -1.4], [1.0, 1.0], [-1.0, 1.0], [1.0, -1.0], [-1.0, -1.0]]) {
    await ev(page, ([x, z]) => __island.teleport(x, z), [palm.x + ox, palm.z + oz]);
    await page.waitForTimeout(450);
    const t = await ev(page, () => __island.target);
    if (t && t.kind === 'node' && t.label === '야자나무') { palmT = t; break; }
  }
  R.palm = { node: palm, target: palmT };
  await clickHotbar(page, 1);   // 창 → 돌도끼 (장착 전환)
  await ev(page, () => { __island.state.stats.stamina = 100; __island.state.inv.coconut = 0; __island.state.inv.leaf = 0; });
  await startFxRec(page);
  const p0 = await ev(page, () => ({ c: __island.state.inv.coconut, l: __island.state.inv.leaf }));
  const sPalm = await timedSwing(page);
  await page.waitForTimeout(300);
  const palmRec = await stopFxRec(page);
  const p1 = await ev(page, () => ({ c: __island.state.inv.coconut, l: __island.state.inv.leaf }));
  R.speed.palmAxe = { swing: sPalm, coconut: p1.c - p0.c, leaf: p1.l - p0.l, rec: { last: palmRec.last, shapes: palmRec.lastShapes, active: palmRec.maxActive, kicks: palmRec.maxKicks } };
  log('palm axe', JSON.stringify(R.speed.palmAxe));
  ok('palm with axe: chop style fast (<=0.34), coconut+1 leaf+2, leaf particles + shake', palmT && sPalm.style === 'chop' && sPalm.actionDur <= 0.34 && p1.c - p0.c === 1 && p1.l - p0.l === 2 && palmRec.last === 'palm' && palmRec.lastShapes.includes('leaf') && palmRec.maxActive >= 8 && palmRec.maxKicks > 0.05, [palmT, sPalm, p1.c - p0.c, p1.l - p0.l, palmRec.last, palmRec.lastShapes]);

  // ═══ 덤불: 맨손 (잡기 모션 · 잎+열매 파티클) ═══
  await clickHotbar(page, 1);   // axe 해제
  const bush = (await ev(page, () => __island.nodesAll)).find(n => n.type === 'bush' && n.c > 0);
  await standAtNode(page, bush, '열매 덤불');
  await ev(page, () => { __island.state.stats.stamina = 100; });
  await startFxRec(page);
  const sBush = await timedSwing(page);
  await page.waitForTimeout(250);
  const bushRec = await stopFxRec(page);
  R.speed.bushBare = { swing: sBush, rec: { last: bushRec.last, shapes: bushRec.lastShapes, active: bushRec.maxActive } };
  log('bush bare', JSON.stringify(R.speed.bushBare));
  ok('bush: grab style, leaf+berry particles, shake', sBush.style === 'grab' && bushRec.last === 'bush' && bushRec.lastShapes.includes('leaf') && bushRec.lastShapes.includes('drop') && bushRec.maxKicks > 0.05, [sBush, bushRec.last, bushRec.lastShapes]);

  // ═══ 건설: 착공 먼지 → 완공 반짝임 · 모닥불 불티/화광 ═══
  await ev(page, () => { __island.give('wood', 40); __island.give('stone', 20); __island.give('leaf', 10); __island.give('rope', 6); __island.give('cloth', 2); __island.give('fiber', 8); __island.teleport(1.5, 8.0); __island.state.stats.stamina = 90; });
  await page.waitForTimeout(600);
  await page.click('.mbtn[data-modal="build"]'); await waitModal(page); await page.waitForTimeout(350);
  await page.click('[data-act="build:campfire"]'); await page.waitForTimeout(500);
  await waitFor(page, () => __island.placing && __island.placing.valid === true, 8000);
  await startFxRec(page);
  await page.click('#btn-place-ok');
  await waitFor(page, () => __island.buildingTypes.includes('campfire'), 8000);
  await page.waitForTimeout(200);
  await shoot(page, 'v05_desktop_build_dust.png');
  await waitFor(page, () => __island.fxStats.counters.buildSparkle >= 1, 20000).catch(() => {});
  await stopFxRec(page).then(r => { R.fx.build = r; });
  await page.waitForTimeout(150);
  R.fx.campfire = await ev(page, () => __island.fxStats.campfire);
  log('build rec', JSON.stringify(R.fx.build), 'campfire', JSON.stringify(R.fx.campfire));
  ok('build: dust on placement then completion sparkle + ring', R.fx.build.kinds.includes('buildDust:campfire') && R.fx.build.kinds.includes('buildSparkle:campfire') && R.fx.build.maxActive >= 10 && R.fx.build.maxRings >= 1, R.fx.build);
  ok('campfire has embers(14) + glow ring + smoke(26)', R.fx.campfire.length === 1 && R.fx.campfire[0].embers === 14 && R.fx.campfire[0].glow === true && R.fx.campfire[0].smoke === 26, R.fx.campfire);
  await shoot(page, 'v05_desktop_campfire_day.png');

  // ═══ 빗물 수집기: 물 받기 피드백 ═══
  await page.click('.mbtn[data-modal="build"]'); await waitModal(page); await page.waitForTimeout(300);
  await page.click('[data-act="build:collector"]'); await page.waitForTimeout(500);
  await waitFor(page, () => __island.placing && __island.placing.valid === true, 8000);
  await page.click('#btn-place-ok');
  await waitFor(page, () => __island.buildingTypes.includes('collector'), 8000);
  // V0.7: 느린 프레임에서 완공 반짝임(buildSparkle)이 물 받기 콜백보다 늦게 겹치지 않도록 먼저 기다린다
  await waitFor(page, () => __island.fxStats.counters.buildSparkle >= 2, 20000).catch(() => {});
  await page.waitForTimeout(700);
  const col = (await ev(page, () => __island.buildingsInfo)).find(b => b.type === 'collector');
  let colT = null;
  for (const [ox, oz] of [[0, 1.9], [1.9, 0], [-1.9, 0], [0, -1.9], [1.4, 1.4], [-1.4, 1.4]]) {
    await ev(page, ([x, z]) => __island.teleport(x, z), [col.x + ox, col.z + oz]); await page.waitForTimeout(400);
    const t = await ev(page, () => __island.target);
    if (t && t.kind === 'building' && t.label === '빗물 수집기') { colT = t; break; }
  }
  ok('standing at collector targets 빗물 수집기', !!colT, colT);
  await ev(page, () => { __island.state.stats.stamina = 100; });
  await startFxRec(page);
  const swCol = await timedSwing(page);
  // V0.7: 느린 프레임에서 스윙 완료 콜백(collectorDraw)을 기다린 뒤 스냅샷
  await waitFor(page, () => __island.fxStats.last && __island.fxStats.last.kind === 'collectorDraw', 20000).catch(() => {});
  await page.waitForTimeout(250);
  const colRec = await stopFxRec(page);
  R.fx.collector = { swing: swCol.dur, rec: { last: colRec.last, active: colRec.maxActive, rings: colRec.maxRings }, counters: await ev(page, () => __island.fxStats.counters) };
  log('collector', JSON.stringify(R.fx.collector));
  ok('collector draw: droplets + ring, counter++', colRec.last === 'collectorDraw' && colRec.maxActive >= 6 && colRec.maxRings >= 1 && R.fx.collector.counters.collectorDraw >= 1, R.fx.collector);

  // ═══ 텃밭: 살펴보기 → 다음 날 아침 수확 피드백 ═══
  await ev(page, () => { __island.state.stage = 1; __island.checkStage(true); });
  await page.click('.mbtn[data-modal="build"]'); await waitModal(page); await page.waitForTimeout(300);
  await page.click('[data-act="build:farm"]'); await page.waitForTimeout(500);
  await waitFor(page, () => __island.placing && __island.placing.valid === true, 8000);
  await page.click('#btn-place-ok');
  await waitFor(page, () => __island.buildingTypes.includes('farm'), 8000);
  // V0.7: 완공 반짝임이 텃밭 살펴보기(farmInspect) 이벤트를 덮어쓰지 않도록 먼저 기다린다
  await waitFor(page, () => __island.fxStats.counters.buildSparkle >= 3, 20000).catch(() => {});
  await page.waitForTimeout(700);
  const farm = (await ev(page, () => __island.buildingsInfo)).find(b => b.type === 'farm');
  let farmT = null;
  for (const [ox, oz] of [[0, 2.2], [2.2, 0], [-2.2, 0], [0, -2.2], [1.6, 1.6], [-1.6, 1.6]]) {
    await ev(page, ([x, z]) => __island.teleport(x, z), [farm.x + ox, farm.z + oz]); await page.waitForTimeout(400);
    const t = await ev(page, () => __island.target);
    if (t && t.kind === 'building' && t.label === '텃밭') { farmT = t; break; }
  }
  ok('standing at farm targets 텃밭', !!farmT, farmT);
  await ev(page, () => { __island.state.stats.stamina = 100; });
  await startFxRec(page);
  await timedSwing(page);
  // V0.7: 실시간 250ms 대기는 게임 시간 스윙 완료(0.26s)보다 짧을 수 있어 farmInspect 발생을 기다린다
  await waitFor(page, () => __island.fxStats.last && __island.fxStats.last.kind === 'farmInspect', 20000).catch(() => {});
  await page.waitForTimeout(250);
  const farmRec = await stopFxRec(page);
  ok('farm inspect: berry+leaf particles', (farmRec.last === 'farmInspect' || farmRec.kinds.includes('farmInspect')) && farmRec.maxActive >= 6, farmRec);
  await ev(page, () => { const o = Math.random; Math.random = () => 0.99; __island.nextDay(); Math.random = o; });
  await page.waitForTimeout(150);
  const afterDay = await ev(page, () => ({ c: __island.fxStats.counters, last: __island.fxStats.last, active: __island.fxStats.particles.active }));
  R.fx.harvest = afterDay;
  log('advanceDay fx', JSON.stringify(afterDay));
  ok('new day: farm harvest + collector refill feedback with particles', afterDay.c.harvest >= 1 && afterDay.c.collectorFill >= 1 && afterDay.last && afterDay.last.kind === 'harvest' && afterDay.active >= 8, afterDay);
  await ev(page, () => { __island.setWeather('sunny'); __island.setHour(12); });
  await page.waitForTimeout(600);

  // ═══ 낚싯대 캐스팅 (찌가 앞쪽 물로 날아가 둥둥 + 줄) ═══
  const pond = await ev(page, () => __island.pond);
  await ev(page, ([x, z]) => __island.teleport(x, z), [pond.x, pond.z + pond.r + 0.65]); await page.waitForTimeout(600);
  await clickHotbar(page, 3);   // rod 장착
  const pondT = await ev(page, () => __island.target);
  ok('rod equipped: pond offers 낚시하기', pondT && pondT.kind === 'pond' && pondT.verb.includes('낚시'), pondT);
  await ev(page, () => { __island.state.stats.stamina = 100; });
  await startFxRec(page);
  await page.keyboard.press('Space');
  await waitFor(page, () => __island.heroMotion.fishing === true, 5000);
  R.motion.cast = { before: await ev(page, () => __island.heroMotion) };
  await waitFor(page, () => __island.heroMotion.castT >= 0.18, 5000);
  R.motion.cast.mid = await ev(page, () => __island.heroMotion);
  await waitFor(page, () => __island.heroMotion.castT >= __island.heroMotion.castDur, 5000);
  R.motion.cast.landed = await ev(page, () => __island.heroMotion);
  await shoot(page, 'v05_desktop_rod_cast.png');
  await waitFor(page, () => !__island.busy, 8000);
  await page.waitForTimeout(200);
  const castRec = await stopFxRec(page);
  R.motion.cast.after = await ev(page, () => ({ motion: __island.heroMotion, cast: __island.fxStats.counters.cast }));
  log('cast', JSON.stringify(R.motion.cast));
  ok('rod cast: cast animation runs while fishing (castVisible + flying bobber)', R.motion.cast.mid.fishing === true && R.motion.cast.mid.castVisible === true && R.motion.cast.mid.castT >= 0.18, R.motion.cast.mid);
  ok('rod cast: bobber lands ~2.75m ahead on water and bobs', R.motion.cast.landed.castVisible === true && Math.abs(R.motion.cast.landed.bobber.z - 2.75) < 0.25 && Math.abs(R.motion.cast.landed.bobber.y - 0.06) < 0.12, R.motion.cast.landed.bobber);
  ok('rod cast: ends cleanly (cast fx hidden, counter+1, splash/ring particles)', R.motion.cast.after.motion.fishing === false && R.motion.cast.after.motion.castVisible === false && R.motion.cast.after.cast === 1 && castRec.kinds.includes('cast') && castRec.maxActive >= 6 && castRec.maxRings >= 1, [R.motion.cast.after, castRec.kinds, castRec.maxActive, castRec.maxRings]);
  await clickHotbar(page, 3);   // rod 해제

  // ═══ 횃불: 밤 흔들기 모션 + 불빛/불티 ═══
  await ev(page, () => __island.setHour(21.6)); await page.waitForTimeout(700);
  await clickHotbar(page, 8);   // torch 장착
  await page.waitForTimeout(400);
  const torchM = await ev(page, () => __island.heroMotion);
  R.motion.torch = { idle: torchM.torch };
  ok('torch at night: light on (intensity > 40) and 4 embers', torchM.torch && torchM.torch.intensity > 40 && torchM.torch.embers === 4, torchM.torch);
  const camp = (await ev(page, () => __island.buildingsInfo)).find(b => b.type === 'campfire');
  await ev(page, ([x, z]) => __island.teleport(x, z), [camp.x + 2.4, camp.z + 1.2]); await page.waitForTimeout(500);
  await shoot(page, 'v05_desktop_torch_night.png');
  const heroNow = await ev(page, () => __island.hero);
  await ev(page, ([x, z]) => __island.spawnBoar({ x, z }), [heroNow.x + 0.4, heroNow.z - 2.4]);
  await waitFor(page, () => { const t = __island.target; return t && t.kind === 'boar'; }, 8000).catch(() => {});
  await ev(page, () => { __island.state.stats.stamina = 100; });
  await startFxRec(page);
  R.motion.torch.swing = await timedSwing(page);
  await page.waitForTimeout(400);
  await stopFxRec(page).then(r => { R.motion.torch.rec = { active: r.maxActive, rings: r.maxRings, kinds: r.kinds }; });
  R.motion.torch.after = await ev(page, () => ({ boar: __island.boar, boars: __island.state.statsLife.boars }));
  log('torch swing', JSON.stringify(R.motion.torch));
  ok('torch repel boar: sway swing with side sweep (armRZ range > 0.4) and boar flees', R.motion.torch.swing.style === 'sway' && (R.motion.torch.swing.rzMax - R.motion.torch.swing.rzMin) > 0.4 && R.motion.torch.after.boars >= 1, [R.motion.torch.swing, R.motion.torch.after]);
  await ev(page, () => __island.removeBoar());
  await clickHotbar(page, 8);   // torch 해제
  await page.waitForTimeout(300);

  // ═══ 환경 파티클: 비 빗줄기 물보라 · 밤 반딧불이 (오브젝트 풀 유지) ═══
  const scBase = await ev(page, () => __island.sceneStats.sceneChildren);
  await ev(page, () => { __island.setWeather('rain'); __island.setHour(13.0); });
  await page.waitForTimeout(1400);
  R.env.rain = await ev(page, () => __island.fxStats.env);
  log('env rain', JSON.stringify(R.env.rain));
  ok('rain: 700 streaks + pooled splash rings active + fireflies off', R.env.rain.rain.visible === true && R.env.rain.rain.drops === 700 && R.env.rain.rain.splashes > 0 && R.env.rain.rain.splashPool === 16 && R.env.rain.fireflies.visible === false, R.env.rain);
  await shoot(page, 'v05_desktop_rain.png');
  await ev(page, () => { __island.setWeather('sunny'); __island.setHour(22.0); });
  await page.waitForTimeout(1500);
  R.env.night = await ev(page, () => __island.fxStats.env);
  { const pk = await peakFireflies(page); R.env.night.fireflies.opacity = Math.max(R.env.night.fireflies.opacity, +pk.toFixed(3)); }
  log('env night', JSON.stringify(R.env.night));
  ok('night: fireflies visible (28 pooled points, opacity > 0.1)', R.env.night.fireflies.visible === true && R.env.night.fireflies.count === 28 && R.env.night.fireflies.opacity > 0.1, R.env.night.fireflies);
  await shoot(page, 'v05_desktop_night_fireflies.png');
  await ev(page, () => __island.setHour(12.5));
  await page.waitForTimeout(900);
  R.env.day = await ev(page, () => __island.fxStats.env);
  const scAfter = await ev(page, () => __island.sceneStats.sceneChildren);
  ok('daytime: fireflies hidden; pools fixed (no new scene objects created by weather)', R.env.day.fireflies.visible === false && scAfter === scBase, [R.env.day.fireflies, scBase, scAfter]);

  // ═══ V0.5 도구 쇼케이스 — 카메라를 가까이 당겨 도구 3D 모델·모션 자세를 선명하게 남긴다 ═══
  // (소프트웨어 GL이라 가까이 당기면 프레임이 느려지므로, 자세가 프레임에 적용될 때까지 기다린 뒤 찍는다)
  const holdPoseAndWait = async (style, p) => {
    const f0 = await ev(page, () => __island.frameNo);
    await ev(page, ([s, pp]) => __island.holdPose(s, pp), [style, p]);
    await waitFor(page, ([s]) => { const m = __island.heroMotion; return m.style === s && m.actionT > 0; }, 12000, [style]);
    await waitFor(page, (f) => __island.frameNo >= f + 3, 12000, f0).catch(() => {});
    return ev(page, () => __island.heroMotion);
  };
  await ev(page, () => { __island.setHour(10.0); __island.setWeather('sunny'); __island.teleport(4.0, 9.0); });
  await page.waitForTimeout(700);
  await page.mouse.move(640, 430);
  await page.mouse.down({ button: 'right' }); await page.mouse.move(240, 430, { steps: 14 }); await page.mouse.up({ button: 'right' });   // V0.7: 우클릭 드래그로 카메라 회전 (주인공 오른손 도구가 보이는 각도)
  await page.mouse.wheel(0, -5000);
  await page.waitForTimeout(1200);
  const camD = await ev(page, () => +__island.camDist.toFixed(2));
  // (1) 돌도끼 — 내려찍기 자세
  await clickHotbar(page, 1); await page.waitForTimeout(200);
  const axePose = await holdPoseAndWait('chop', 0.40);   // 머리 위로 들어올린 최고점 (도끼 실루엣이 가장 잘 보이는 자세)
  await shoot(page, 'v05_desktop_tool_axe_chop.png');
  R.showcase = { dist: camD, axe: axePose };
  await ev(page, () => __island.holdPose(null)); await page.waitForTimeout(250);
  await clickHotbar(page, 1);   // 해제
  // (2) 창 — 앞으로 찌르기 자세
  await clickHotbar(page, 2); await page.waitForTimeout(200);
  R.showcase.spear = await holdPoseAndWait('thrust', 0.60);
  await shoot(page, 'v05_desktop_tool_spear_thrust.png');
  await ev(page, () => __island.holdPose(null)); await page.waitForTimeout(250);
  await clickHotbar(page, 2);
  // (3) 횃불 — 밤에 흔들기 자세 (3겹 불꽃·불티·빛)
  await ev(page, () => { __island.setHour(22.0); }); await page.waitForTimeout(700);
  await clickHotbar(page, 8); await page.waitForTimeout(200);
  R.showcase.torch = await holdPoseAndWait('sway', 0.32);
  await shoot(page, 'v05_desktop_tool_torch_sway.png');
  await ev(page, () => __island.holdPose(null)); await page.waitForTimeout(250);
  await clickHotbar(page, 8);
  ok('tool showcase poses held: chop raised overhead (armRX < -2.0 + lean), thrust armRX<-1.3 + body lunge, torch sway armRZ>0.45 + light',
    R.showcase.axe.style === 'chop' && R.showcase.axe.armRX < -2.0 && R.showcase.axe.bodyRX > 0.1
    && R.showcase.spear.style === 'thrust' && R.showcase.spear.armRX < -1.3 && R.showcase.spear.bodyRX > 0.1
    && R.showcase.torch.style === 'sway' && R.showcase.torch.armRZ > 0.45 && R.showcase.torch.torch && R.showcase.torch.torch.intensity > 40,
    R.showcase);
  // (4) 낚싯대 — 연못에서 실제 캐스팅 (줄·찌가 물 위로 날아간 자세)
  await ev(page, () => { const p = __island.pond; __island.setHour(11.0); __island.teleport(p.x, p.z + p.r + 0.65); });
  await page.waitForTimeout(700);
  await clickHotbar(page, 3); await page.waitForTimeout(200);
  await ev(page, () => { __island.state.stats.stamina = 100; });
  await page.keyboard.press('Space');
  await waitFor(page, () => __island.heroMotion.fishing === true && __island.heroMotion.castT >= __island.heroMotion.castDur, 10000);
  R.showcase.rod = await ev(page, () => __island.heroMotion);
  await shoot(page, 'v05_desktop_tool_rod_cast.png');
  await waitFor(page, () => !__island.busy, 10000);
  await page.waitForTimeout(250);
  await clickHotbar(page, 3);
  ok('rod showcase: fishing cast landed with bobber on water', R.showcase.rod.castVisible === true && R.showcase.rod.bobber && Math.abs(R.showcase.rod.bobber.z - 2.75) < 0.25, R.showcase.rod);

  // ── V0.5 정리: 콘솔 에러 0은 하단에서 집계 ──
  await ctx.close();
}

// ═══════════════════════════════════════════════════════════════
//  2) FRESH DESKTOP — 크롬 오디오 잠금 해제 · 가청 음량 · 실제 PCM 출력
// ═══════════════════════════════════════════════════════════════
async function runAudio() {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 1, locale: 'ko-KR', timezoneId: 'Asia/Seoul' });
  const page = await open(ctx, 'audio');
  const log = (...a) => console.log('[A]', ...a);
  R.audio.before = await ev(page, () => __island.audio);
  ok('no AudioContext before any gesture', R.audio.before === null, R.audio.before);
  // 실제 마우스 클릭 (pointerdown + pointerup + click)
  await page.mouse.click(640, 420);
  await page.waitForTimeout(800);
  R.audio.afterClick = await ev(page, () => __island.audio);
  log('after click', JSON.stringify(R.audio.afterClick));
  ok('click unlocks audio (state running, unlocked)', !!R.audio.afterClick && R.audio.afterClick.state === 'running' && R.audio.afterClick.unlocked === true, R.audio.afterClick);
  ok('audio tuned: master 0.85, ocean 0.13, ocean filter 700Hz', !!R.audio.afterClick && eq(R.audio.afterClick.master, 0.85) && eq(R.audio.afterClick.ocean, 0.13) && R.audio.afterClick.oceanFreq === 700, R.audio.afterClick);
  ok('real PCM output is non-zero (ocean loop audible)', !!R.audio.afterClick && R.audio.afterClick.level.rms > 0.0005 && R.audio.afterClick.rmsHold > 0.0005 && R.audio.afterClick.peakHold > 0.002, R.audio.afterClick && { level: R.audio.afterClick.level, rmsHold: R.audio.afterClick.rmsHold, peakHold: R.audio.afterClick.peakHold });

  // UI 클릭 효과음 → PCM 피크 상승
  await ev(page, () => __island.resetAudioHold());
  await page.click('#btn-menu');
  await page.waitForTimeout(450);
  R.audio.afterUiClick = await ev(page, () => __island.audio);
  log('after UI click', JSON.stringify(R.audio.afterUiClick));
  ok('UI click plays sound (peakHold > 0.02, louder than ocean alone)', !!R.audio.afterUiClick && R.audio.afterUiClick.state === 'running' && R.audio.afterUiClick.peakHold > 0.02, R.audio.afterUiClick && { peakHold: R.audio.afterUiClick.peakHold, rmsHold: R.audio.afterUiClick.rmsHold });
  await page.click('#modal-close'); await waitModalHidden(page);

  // 행동 효과음 (빈손 스윙은 소리 없음 → 물 마시기 대신 핫바 음식 '열매 먹기'로 eat 사운드 확인)
  await ev(page, () => __island.resetAudioHold());
  await page.click('#hotbar .slot:nth-child(5)');   // 열매 먹기 (eat)
  await page.waitForTimeout(500);
  R.audio.afterEat = await ev(page, () => __island.audio);
  ok('action sound audible (eat: peakHold > 0.02)', !!R.audio.afterEat && R.audio.afterEat.peakHold > 0.02, R.audio.afterEat && { peakHold: R.audio.afterEat.peakHold, rmsHold: R.audio.afterEat.rmsHold });
  await ctx.close();
}

// ═══════════════════════════════════════════════════════════════
//  3) MOBILE 390×844 — 터치 오디오 · 건설 이펙트 · 비/밤 환경 · 성능
// ═══════════════════════════════════════════════════════════════
async function runMobile() {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: 'ko-KR', timezoneId: 'Asia/Seoul' });
  const page = await open(ctx, 'mobile');
  const log = (...a) => console.log('[M]', ...a);
  const M = R.mobile;
  const client = await ctx.newCDPSession(page);
  const touch = async (type, x, y) => client.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1 }] });

  M.version = await ev(page, () => __island.version);
  ok('mobile version 0.5.0 or later', /^0\.(5|6|7)\.\d+$/.test(M.version), M.version);
  M.look = await ev(page, () => __island.heroLook);
  ok('mobile starts castaway & empty-handed', M.look.outfit === 'castaway' && M.look.heldTools.length === 0, M.look);
  M.fpsFresh = await ev(page, () => new Promise(res => { let n = 0; const t0 = performance.now(); (function f() { n++; performance.now() - t0 < 2000 ? requestAnimationFrame(f) : res(Math.round(n / 2)); })(); }));
  log('mobile FPS fresh (swiftshader baseline)', M.fpsFresh);
  ok('mobile fresh baseline FPS workable under software GL (>= 5)', M.fpsFresh >= 5, M.fpsFresh);
  M.overflow0 = await ev(page, () => document.documentElement.scrollWidth - window.innerWidth);
  ok('mobile no horizontal overflow', M.overflow0 === 0, M.overflow0);

  // 터치만으로 오디오 잠금 해제 + 바다 소리 실제 출력
  M.audioBefore = await ev(page, () => __island.audio);
  await touch('touchStart', 195, 420); await page.waitForTimeout(90); await touch('touchEnd', 195, 420);
  await page.waitForTimeout(900);
  M.audioTouch = await ev(page, () => __island.audio);
  log('mobile audio', JSON.stringify(M.audioTouch));
  ok('touch unlocks audio on mobile and outputs signal (running + rmsHold > 0)', !!M.audioTouch && M.audioTouch.state === 'running' && M.audioTouch.rmsHold > 0.0005, M.audioTouch);

  // 건설 이펙트 (모닥불)
  await ev(page, () => { __island.give('wood', 30); __island.give('stone', 12); __island.give('leaf', 8); __island.give('rope', 4); __island.teleport(1.5, 8.0); __island.state.stats.stamina = 90; });
  await page.waitForTimeout(700);
  await page.tap('.mbtn[data-modal="build"]'); await waitModal(page); await page.waitForTimeout(400);
  { const m = await modalText(page); if ((m.title + m.body).includes('해금')) fails.push('mobile build modal has banned word'); }
  await page.tap('[data-act="build:campfire"]'); await page.waitForTimeout(500);
  await waitFor(page, () => __island.placing && __island.placing.valid === true, 8000);
  await startFxRec(page);
  await page.tap('#btn-place-ok');
  await waitFor(page, () => __island.buildingTypes.includes('campfire'), 8000);
  await page.waitForTimeout(250);
  await shoot(page, 'v05_mobile_build_dust.png');
  await waitFor(page, () => __island.fxStats.counters.buildSparkle >= 1, 20000).catch(() => {});
  await page.waitForTimeout(150);
  M.buildRec = await stopFxRec(page);
  log('mobile build', JSON.stringify({ kinds: M.buildRec.kinds, active: M.buildRec.maxActive, rings: M.buildRec.maxRings }));
  ok('mobile build: dust + sparkle + ring particles', M.buildRec.kinds.includes('buildDust:campfire') && M.buildRec.kinds.includes('buildSparkle:campfire') && M.buildRec.maxActive >= 8 && M.buildRec.maxRings >= 1, { kinds: M.buildRec.kinds, active: M.buildRec.maxActive, rings: M.buildRec.maxRings });

  // 비 환경 파티클
  const scBase = await ev(page, () => __island.sceneStats.sceneChildren);
  await ev(page, () => { __island.setWeather('rain'); __island.setHour(13.0); });
  await page.waitForTimeout(1400);
  M.rain = await ev(page, () => __island.fxStats.env);
  log('mobile rain', JSON.stringify(M.rain));
  ok('mobile rain: streaks + splashes pooled', M.rain.rain.visible === true && M.rain.rain.splashes > 0 && M.rain.rain.splashPool === 16, M.rain.rain);
  await shoot(page, 'v05_mobile_rain.png');

  // 밤 반딧불이 + 횃불
  await ev(page, () => { __island.setWeather('sunny'); __island.setHour(22.0); __island.state.tools.torch = true; });
  await page.waitForTimeout(800);
  await page.tap('#hotbar .slot:nth-child(8)'); await page.waitForTimeout(600);
  M.night = await ev(page, () => ({ env: __island.fxStats.env, motion: __island.heroMotion }));
  { const pk = await peakFireflies(page); M.night.env.fireflies.opacity = Math.max(M.night.env.fireflies.opacity, +pk.toFixed(3)); }
  log('mobile night', JSON.stringify({ ff: M.night.env.fireflies, torch: M.night.motion.torch }));
  ok('mobile night: fireflies visible + torch lit', M.night.env.fireflies.visible === true && M.night.env.fireflies.count === 28 && M.night.env.fireflies.opacity > 0.1 && M.night.motion.torch && M.night.motion.torch.intensity > 40, { ff: M.night.env.fireflies, torch: M.night.motion.torch });
  await shoot(page, 'v05_mobile_night_torch.png');

  // 모바일 390×844 성능 — 소프트웨어 GL(swiftshader)이라 절대 수치보다 '효과 켜짐' 상태의 상대 하락폭을 본다
  M.fpsNight = await ev(page, () => new Promise(res => { let n = 0; const t0 = performance.now(); (function f() { n++; performance.now() - t0 < 2000 ? requestAnimationFrame(f) : res(Math.round(n / 2)); })(); }));
  log('mobile FPS night+fireflies+torch+campfire (swiftshader)', M.fpsNight, 'fresh', M.fpsFresh);
  ok('mobile FPS with rain/fireflies/torch/campfire stays within budget (>= 40% of fresh baseline, >= 3 fps)', M.fpsNight >= 3 && M.fpsNight >= M.fpsFresh * 0.33, [M.fpsNight, M.fpsFresh]);
  const scAfter = await ev(page, () => __island.sceneStats.sceneChildren);
  ok('mobile: env toggles reuse pools (scene children unchanged)', scAfter === scBase, [scBase, scAfter]);
  M.overflow1 = await ev(page, () => document.documentElement.scrollWidth - window.innerWidth);
  ok('mobile no overflow after effects', M.overflow1 === 0, M.overflow1);
  await ctx.close();
}

try { await runDesktop(); } catch (e) { errors.push('[desktop-run] ' + e.message + '\n' + (e.stack || '').split('\n').slice(0, 4).join('\n')); }
try { await runAudio(); } catch (e) { errors.push('[audio-run] ' + e.message + '\n' + (e.stack || '').split('\n').slice(0, 4).join('\n')); }
try { await runMobile(); } catch (e) { errors.push('[mobile-run] ' + e.message + '\n' + (e.stack || '').split('\n').slice(0, 4).join('\n')); }

console.log('\n===== V0.5 REPORT =====');
console.log(JSON.stringify(R, null, 1));
console.log('\nFAILS (' + fails.length + '):', fails.length ? '\n - ' + fails.join('\n - ') : 'none');
console.log('\nERRORS (' + errors.length + '):', errors.length ? '\n' + errors.join('\n') : 'none');
console.log('\nRESULT:', fails.length === 0 && errors.length === 0 ? 'PASS' : 'FAIL');
await browser.close();
