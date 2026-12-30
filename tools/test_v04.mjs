// V0.4 검증 — 랜덤 일일 이벤트·선택지(12종) + 밸런스(스태미나 소모/초반 자원 축소)
//              + '물 마시기인데 도끼질' 타깃 버그 수정 + 건설 배치 UX(탭 앵커·사유 표시·취소)
// 실행: tools/run.sh tools/test_v04.mjs [--base URL] [--only desktop|mobile|compat] [--out DIR]
import { chromium } from 'playwright';
import { mkdir } from 'node:fs/promises';

const argv = process.argv.slice(2);
const arg = (name, def) => { const i = argv.indexOf(name); return i >= 0 ? argv[i + 1] : def; };
const BASE = arg('--base', process.env.BASE || 'http://127.0.0.1:8770/index.html');
const ONLY = arg('--only', 'all');
const OUT = arg('--out', process.env.OUT || '/workspace/work/survival_island_3d/shots');
await mkdir(OUT, { recursive: true });

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const errors = [];
const fails = [];
const R = { desktop: {}, mobile: {}, compat: {} };
const ok = (name, cond, detail) => { if (!cond) fails.push(`${name}${detail !== undefined ? ' :: ' + JSON.stringify(detail) : ''}`); };
const ev = (page, fn, a) => page.evaluate(fn, a);
const shoot = async (page, name) => {
  for (let i = 0; i < 3; i++) {
    try { await page.screenshot({ path: `${OUT}/${name}`, timeout: 20000 }); return; } catch (e) { await page.waitForTimeout(700); }
  }
  errors.push(`[shot] ${name} failed`);
};

function watch(page, tag) {
  page.on('console', m => { if (m.type() === 'error') errors.push(`[${tag} console] ${m.text()}`); });
  page.on('pageerror', e => errors.push(`[${tag} pageerror] ${e.message} | ${(e.stack || '').split('\n').slice(1, 3).join(' | ')}`));
  page.on('requestfailed', r => errors.push(`[${tag} reqfail] ${r.url()} ${r.failure()?.errorText || ''}`));
}
async function open(ctx, tag) {
  const page = await ctx.newPage();
  watch(page, tag);
  const resp = await page.goto(BASE, { waitUntil: 'load', timeout: 90000 });
  if (resp && !resp.ok()) errors.push(`[${tag}] http ${resp.status()}`);
  await page.waitForFunction(() => window.__island && window.__island.ready, null, { timeout: 90000 });
  await page.waitForTimeout(1200);
  return page;
}
async function reload(page) {
  await page.reload({ waitUntil: 'load' });
  await page.waitForFunction(() => window.__island && window.__island.ready, null, { timeout: 90000 });
  await page.waitForTimeout(1300);
}

const waitFor = (page, fn, timeout = 25000, arg) => page.waitForFunction(fn, arg, { timeout, polling: 100 });
const waitModal = (page, timeout = 15000) => waitFor(page, () => !document.getElementById('modal-backdrop').classList.contains('hidden'), timeout);
const waitModalHidden = (page, timeout = 10000) => waitFor(page, () => document.getElementById('modal-backdrop').classList.contains('hidden'), timeout);
const modalHidden = page => ev(page, () => document.getElementById('modal-backdrop').classList.contains('hidden'));
// swiftshader의 느린 프레임을 견디도록 상태 변화를 폴링으로 기다린다 (실패해도 계속 진행)
const waitPlacing = (page, predSrc, timeout = 8000) => page.waitForFunction(new Function(`const p = window.__island && __island.placing; return !!p && (${predSrc});`), null, { timeout, polling: 100 }).catch(() => {});
const snapStats = page => ev(page, () => ({ stats: { ...__island.state.stats }, inv: { ...__island.state.inv }, mods: JSON.parse(JSON.stringify(__island.state.eventMods)), mastery: { ...__island.state.mastery }, events: __island.state.statsLife.events || 0 }));
const diffSnap = (a, b) => {
  const d = { stats: {}, inv: {}, mastery: {}, events: (b.events - a.events) };
  for (const k of Object.keys(a.stats)) { const v = +(b.stats[k] - a.stats[k]).toFixed(3); if (Math.abs(v) > 1e-6) d.stats[k] = v; }
  for (const k of Object.keys(a.inv)) { const v = b.inv[k] - a.inv[k]; if (v) d.inv[k] = v; }
  for (const k of Object.keys(a.mastery)) { const v = b.mastery[k] - a.mastery[k]; if (v) d.mastery[k] = v; }
  d.mods = b.mods;
  return d;
};

// ═══════════════════════════════════════════════════════════
//  1) DESKTOP 1280×900
// ═══════════════════════════════════════════════════════════
async function runDesktop() {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 1, locale: 'ko-KR', timezoneId: 'Asia/Seoul' });
  const page = await open(ctx, 'desktop');
  const D = R.desktop;
  const log = (...a) => console.log('[D]', ...a);

  // ── 1) 초기 상태 · 자원 밸런스 ──
  D.init = await ev(page, () => ({ inv: __island.state.inv, pool: __island.eventPool, daily: __island.dailyEvent, mods: __island.eventMods, events: __island.state.statsLife.events, miss: __island.eventMiss }));
  log('init', JSON.stringify({ pool: D.init.pool, inv: D.init.inv, mods: D.init.mods }));
  ok('event pool has 12 events', D.init.pool.length === 12, D.init.pool);
  ok('no event on fresh DAY 1', D.init.daily === null, D.init.daily);
  ok('lean start inventory (berry1 coconut1 water0)', D.init.inv.wood === 0 && D.init.inv.stone === 0 && D.init.inv.berry === 1 && D.init.inv.coconut === 1 && D.init.inv.water === 0 && D.init.inv.canned === 0, D.init.inv);
  ok('eventMods defaults', D.init.mods.raidProb === 0 && D.init.mods.raidNight === 0 && D.init.mods.collector === 0 && D.init.mods.fishDay === 0 && Object.keys(D.init.mods.nextStats).length === 0 && Object.keys(D.init.mods.nextItems).length === 0, D.init.mods);
  ok('statsLife.events default 0', D.init.events === 0, D.init.events);

  // ── 2) 스태미나 소모 (밸런스 #1) ──
  const nearN = await ev(page, () => __island.nodesNear);
  const logNode = nearN.find(n => n.type === 'log');
  ok('log node near start', !!logNode, nearN);
  let logTarget = null;
  for (const [ox, oz] of [[-1.3, 0], [0, 1.3], [1.3, 0], [0, -1.3], [0.95, 0.95], [-0.95, 0.95]]) {
    await ev(page, ([x, z]) => __island.teleport(x, z), [logNode.x + ox, logNode.z + oz]);
    await page.waitForTimeout(420);
    logTarget = await ev(page, () => __island.target);
    if (logTarget && logTarget.kind === 'node' && logTarget.label === '통나무') break;
  }
  ok('standing at log targets 통나무', logTarget && logTarget.kind === 'node' && logTarget.label === '통나무', logTarget);
  await ev(page, () => { __island.state.stats.stamina = 100; });
  await page.waitForTimeout(120);
  const s0 = await ev(page, () => __island.state.stats.stamina);
  const w0 = await ev(page, () => __island.state.inv.wood);
  const hitsBefore = await ev(page, () => __island.state.statsLife.chopped);
  // 한 대 칠 때마다 스태미나가 정확히 얼마나 빠지는지 페이지 안에서 바로 잡는다 (프레임이 느린 환경 대응)
  await ev(page, () => {
    const s = __island.state; window.__hitSnap = []; let last = s.statsLife.chopped;
    if (window.__hitIv) clearInterval(window.__hitIv);
    window.__hitIv = setInterval(() => {
      if (s.statsLife.chopped > last) { last = s.statsLife.chopped; window.__hitSnap.push({ st: +s.stats.stamina.toFixed(2), wood: s.inv.wood, c: last }); }
    }, 15);
  });
  for (let i = 0; i < 4; i++) {
    await waitFor(page, () => !__island.busy, 12000).catch(() => {});
    await page.keyboard.press('Space');
    await waitFor(page, () => __island.busy, 4000).catch(() => {});
    await waitFor(page, () => !__island.busy, 12000).catch(() => {});
    await page.waitForTimeout(60);
  }
  D.chop = await ev(page, () => ({ stamina: __island.state.stats.stamina, wood: __island.state.inv.wood, chopped: __island.state.statsLife.chopped, hits: (clearInterval(window.__hitIv), window.__hitSnap) }));
  log('chop', JSON.stringify({ s0, dStamina: D.chop.stamina - s0, dWood: D.chop.wood - w0, hits: D.chop.chopped - hitsBefore, snaps: D.chop.hits }));
  // 첫 타의 직전 스태미나(100) 대비 약 -4 (한 프레임 재생이 섞여도 -3 이상)
  ok('each chop drains about 4 stamina', D.chop.hits.length >= 3 && D.chop.hits[0].st <= 100 - 3.2, D.chop.hits.slice(0, 2));
  ok('chopping drains stamina noticeably (net over 4 hits)', s0 - D.chop.stamina >= 5, [s0, D.chop.stamina]);
  ok('barehand chop gives 1 wood per hit', D.chop.wood - w0 === D.chop.chopped - hitsBefore, [D.chop.wood - w0, D.chop.chopped - hitsBefore]);
  ok('barehand chop gained 1~4 wood', D.chop.wood - w0 >= 1 && D.chop.wood - w0 <= 4, D.chop.wood - w0);

  // 이동 중 스태미나 감소 (이동하는 동안은 회복이 없고 계속 줄어든다)
  await ev(page, () => { __island.state.stats.stamina = 60; __island.teleport(2.0, 12.2); });
  await page.waitForTimeout(250);
  const mv0 = await ev(page, () => ({ st: __island.state.stats.stamina, h: __island.hero }));
  await ev(page, () => { window.__minSt = __island.state.stats.stamina; window.__stInt = setInterval(() => { window.__minSt = Math.min(window.__minSt, __island.state.stats.stamina); }, 25); });
  await page.keyboard.down('KeyA'); await page.waitForTimeout(2300);
  const mvMid = await ev(page, () => ({ min: __island.state.stats.stamina, h: __island.hero, minTracked: window.__minSt }));
  await page.keyboard.up('KeyA');
  await ev(page, () => clearInterval(window.__stInt));
  log('move stamina', mv0.st, '-> min', mvMid.minTracked, 'moved', mvMid.h.x - mv0.h.x);
  ok('hero actually moved while holding KeyA', Math.abs(mvMid.h.x - mv0.h.x) > 0.2, [mv0.h, mvMid.h]);
  ok('moving drains stamina', mv0.st - Math.min(mvMid.minTracked, mvMid.min) >= 0.8, [mv0.st, mvMid.minTracked, mvMid.min]);
  // 가만히 있으면 천천히 회복
  await ev(page, () => { __island.state.stats.stamina = 50; });
  await page.waitForTimeout(1600);
  const is1 = await ev(page, () => __island.state.stats.stamina);
  log('idle stamina', 50, '->', is1);
  ok('idle regenerates stamina slowly (not to full quickly)', is1 > 50.3 && is1 < 62, is1);
  // 물 마시기(핫바 6번) → 스태미나 +4
  await ev(page, () => { __island.give('water', 1); __island.state.stats.stamina = 20; __island.state.stats.thirst = 30; });
  const hw0 = await ev(page, () => ({ w: __island.state.inv.water, th: __island.state.stats.thirst, st: __island.state.stats.stamina }));
  await page.click('#hotbar .slot:nth-child(6)'); await page.waitForTimeout(350);
  const hw1 = await ev(page, () => ({ w: __island.state.inv.water, th: __island.state.stats.thirst, st: __island.state.stats.stamina }));
  log('hotbar water', JSON.stringify([hw0, hw1]));
  ok('hotbar water restores thirst & stamina', hw1.w === hw0.w - 1 && hw1.th - hw0.th >= 30 && hw1.st - hw0.st >= 3.5, [hw0, hw1]);

  // 덤불 열매 채집: 열매 +1 · 섬유 +1 (밸런스 #3)
  await ev(page, () => __island.teleport(2.0, 12.2));
  await page.waitForTimeout(420);
  const nearB = await ev(page, () => __island.nodesNear);
  const bushNode = nearB.find(n => n.type === 'bush');
  ok('bush node near start', !!bushNode, nearB);
  if (bushNode) {
    let bt = null;
    for (const [ox, oz] of [[-1.1, 0], [0, 1.1], [1.1, 0], [0, -1.1], [0.8, 0.8], [-0.8, 0.8]]) {
      await ev(page, ([x, z]) => __island.teleport(x, z), [bushNode.x + ox, bushNode.z + oz]);
      await page.waitForTimeout(400);
      bt = await ev(page, () => __island.target);
      if (bt && bt.kind === 'node' && bt.label === '열매 덤불') break;
    }
    ok('standing at bush targets 열매 덤불', bt && bt.label === '열매 덤불', bt);
    const bb = await ev(page, () => ({ berry: __island.state.inv.berry, fiber: __island.state.inv.fiber, st: __island.state.stats.stamina }));
    await ev(page, () => {
      const s = __island.state; s.stats.stamina = 50;
      window.__bushSnap = null; window.__b0 = s.inv.berry;
      if (window.__bIv) clearInterval(window.__bIv);
      window.__bIv = setInterval(() => {
        if (window.__bushSnap == null && s.inv.berry !== window.__b0) { window.__bushSnap = +s.stats.stamina.toFixed(2); clearInterval(window.__bIv); }
      }, 15);
    });
    await page.keyboard.press('Space');
    await waitFor(page, () => !__island.busy, 12000).catch(() => {});
    await page.waitForTimeout(150);
    const ba = await ev(page, () => ({ berry: __island.state.inv.berry, fiber: __island.state.inv.fiber, st: __island.state.stats.stamina, snap: (clearInterval(window.__bIv), window.__bushSnap) }));
    D.bush = { before: bb, after: ba };
    ok('bush pick yields berry +1 & fiber +1', ba.berry - bb.berry === 1 && ba.fiber - bb.fiber === 1, [bb, ba]);
    ok('bush pick costs stamina (-2)', ba.snap != null && ba.snap <= 50 - 1.0, [ba.snap, ba.st]);
  }

  // 표류물 보상: 합계 3개 (기존 5개에서 축소)
  const dr = await ev(page, () => __island.drift);
  if (dr && dr.active) {
    const dl = Math.hypot(dr.x, dr.z);
    await ev(page, ([x, z]) => __island.teleport(x, z), [dr.x * (1 - 2.2 / dl), dr.z * (1 - 2.2 / dl)]);
    await page.waitForTimeout(600);
    const dtg = await ev(page, () => __island.target);
    ok('standing at drift targets 표류물', dtg && dtg.kind === 'drift', dtg);
    const db = await snapStats(page);
    await page.keyboard.press('Space');
    await waitFor(page, () => __island.state.driftOpened > 0, 12000).catch(() => {});
    await page.waitForTimeout(200);
    const da = await snapStats(page);
    const dd = diffSnap(db, da);
    let total = 0; for (const [k, v] of Object.entries(dd.inv)) if (v > 0) total += v;
    D.driftLoot = { variant: dr.variant, total, inv: dd.inv };
    log('drift loot', JSON.stringify(D.driftLoot));
    ok('drift loot total is 3 items (reduced)', total === 3, D.driftLoot);
  }

  // ── 3) '물 마시기인데 도끼질' 수정 검증 ──
  const pond = await ev(page, () => __island.pond);
  const scan = [];
  let bugSpot = null;
  for (let i = 0; i < 12; i++) {
    const a = i / 12 * Math.PI * 2;
    const x = pond.x + Math.cos(a) * (pond.r + 0.6), z = pond.z + Math.sin(a) * (pond.r + 0.6);
    const f0 = await ev(page, () => __island.frameNo);
    await ev(page, ([x, z]) => __island.teleport(x, z), [x, z]);
    // 텔레포트 뒤 최소 두 프레임이 지나 타깃이 새 위치 기준으로 다시 계산될 때까지 기다린다
    await waitFor(page, (f) => __island.frameNo >= f + 2, 5000, f0).catch(() => {});
    const t = await ev(page, () => __island.target);
    const near = await ev(page, () => { const h = __island.hero; return __island.nodesNear.filter(n => Math.hypot(n.x - h.x, n.z - h.z) < 2.1).map(n => ({ type: n.type, d: n.d })); });
    scan.push({ a: +a.toFixed(2), target: t && t.kind + ':' + t.verb, near });
    // 예전 로직(점수 d/반경 < 연못 0.85)에서는 노드가 이겼을 자리 = 버그 재현 지점
    if (!bugSpot && near.length) {
      const nr = { palm: 2.6, log: 2.5, rock: 2.4, bush: 2.3 }[near[0].type] || 2.5;
      if (near[0].d / nr < 0.85) bugSpot = { x, z, near: near[0], target: t };
    }
  }
  D.pondScan = scan;
  log('pond scan targets', JSON.stringify(scan.map(s => [s.a, s.target, s.near.length])));
  ok('every pond rim spot targets pond (no chop hijack)', scan.every(s => s.target === 'pond:물 마시기'), scan.filter(s => s.target !== 'pond:물 마시기'));
  ok('found spot where old logic would have picked a node (regression case)', !!bugSpot, scan);
  if (bugSpot) {
    const f0 = await ev(page, () => __island.frameNo);
    await ev(page, ([x, z]) => { __island.state.tools.axe = true; __island.state.equipped = 'axe'; __island.teleport(x, z); __island.state.stats.thirst = 30; }, [bugSpot.x, bugSpot.z]);
    await waitFor(page, (f) => __island.frameNo >= f + 2, 5000, f0).catch(() => {});
    await page.waitForTimeout(80);
    const tg = await ev(page, () => __island.target);
    const b0 = await ev(page, () => ({ wood: __island.state.inv.wood, stone: __island.state.inv.stone, berry: __island.state.inv.berry, coconut: __island.state.inv.coconut, leaf: __island.state.inv.leaf, charges: __island.nodesNear.map(n => n.type + n.c + n.h) }));
    await waitFor(page, () => !__island.busy, 5000).catch(() => {});
    await page.keyboard.press('Space');
    await waitFor(page, () => __island.state.stats.thirst >= 55, 6000).catch(() => {});
    await page.waitForTimeout(150);
    const b1 = await ev(page, () => ({ thirst: __island.state.stats.thirst, wood: __island.state.inv.wood, stone: __island.state.inv.stone, berry: __island.state.inv.berry, coconut: __island.state.inv.coconut, leaf: __island.state.inv.leaf, charges: __island.nodesNear.map(n => n.type + n.c + n.h) }));
    D.drinkAxe = { near: bugSpot.near, target: tg, before: b0, after: b1 };
    log('drink w/ axe near node', JSON.stringify(D.drinkAxe.near), JSON.stringify(tg), 'thirst', b1.thirst);
    ok('axe equipped: pond still offers 물 마시기', tg && tg.kind === 'pond' && tg.verb === '물 마시기', tg);
    ok('drinking with axe raises thirst (+26) and does not gather', b1.thirst >= 55 && b1.wood === b0.wood && b1.stone === b0.stone && b1.berry === b0.berry && b1.coconut === b0.coconut && b1.leaf === b0.leaf && JSON.stringify(b1.charges) === JSON.stringify(b0.charges), [b0, b1]);
  }
  // 낚싯대 장착 시 같은 자리에서 '낚시하기'
  await ev(page, () => { __island.state.tools.rod = true; __island.state.equipped = 'rod'; });
  const fRod = await ev(page, () => __island.frameNo);
  await waitFor(page, (f) => __island.frameNo >= f + 2, 5000, fRod).catch(() => {});
  D.pondRodTarget = await ev(page, () => __island.target);
  ok('rod equipped: pond offers 낚시하기', D.pondRodTarget && D.pondRodTarget.kind === 'pond' && D.pondRodTarget.verb.includes('낚시'), D.pondRodTarget);
  await ev(page, () => { __island.state.equipped = null; });

  // ── 4) 건설 배치 UX (데스크톱) ──
  await ev(page, () => { __island.give('wood', 40); __island.give('stone', 20); __island.give('leaf', 10); __island.give('fiber', 6); __island.give('rope', 4); __island.give('cloth', 2); __island.teleport(1.5, 8.0); __island.state.stats.stamina = 90; });
  await page.waitForTimeout(550);
  await page.click('.mbtn[data-modal="build"]');
  await waitModal(page, 6000);
  await page.click('[data-act="build:collector"]');
  await waitPlacing(page, 'p.type === "collector" && p.valid === true');
  D.placing0 = await ev(page, () => __island.placing);
  ok('placement starts valid with install label', !!D.placing0 && D.placing0.valid === true && /설치 가능/.test(D.placing0.label), D.placing0);
  await shoot(page, 'v04_desktop_placing_valid.png');
  await ev(page, ([x, z]) => __island.placeAnchor(x, z), [pond.x, pond.z]);
  await waitPlacing(page, 'p.valid === false');
  D.placingBad = await ev(page, () => __island.placing);
  ok('invalid spot shows reason in label', !!D.placingBad && D.placingBad.valid === false && !!D.placingBad.issue && D.placingBad.label.includes('불가'), D.placingBad);
  const cnt0 = await ev(page, () => __island.buildingCount);
  await page.click('#btn-place-ok'); await page.waitForTimeout(400);
  D.afterBadConfirm = await ev(page, () => ({ count: __island.buildingCount, toasts: [...document.querySelectorAll('.toast')].map(t => t.textContent).join(' | ') }));
  ok('confirm blocked on invalid spot with reason toast', D.afterBadConfirm.count === cnt0 && D.afterBadConfirm.toasts.includes('지을 수 없어요'), D.afterBadConfirm);
  await shoot(page, 'v04_desktop_placing_invalid.png');
  await page.click('#btn-place-follow');
  await waitPlacing(page, 'p.anchored === false && p.valid === true');
  D.afterFollow = await ev(page, () => __island.placing);
  ok('"내 주변" clears anchor and returns to valid follow', !!D.afterFollow && D.afterFollow.anchored === false && D.afterFollow.valid === true, D.afterFollow);
  // 카메라를 돌려도 미리보기가 튀지 않는다 (시작 시점 카메라 방향 고정)
  const azBefore = await ev(page, () => +__island.camAzimuth.toFixed(3));
  await page.mouse.move(640, 420); await page.mouse.down({ button: 'right' }); await page.mouse.move(840, 420, { steps: 10 }); await page.mouse.up({ button: 'right' });   // V0.7: 카메라 회전은 우클릭 드래그
  await page.waitForTimeout(600);
  D.afterOrbit = await ev(page, () => ({ placing: __island.placing, az: +__island.camAzimuth.toFixed(3) }));
  ok('camera actually rotated during placement', Math.abs(D.afterOrbit.az - azBefore) > 0.05, [azBefore, D.afterOrbit.az]);
  ok('ghost keeps position while camera orbits', Math.abs(D.afterOrbit.placing.x - D.afterFollow.x) < 0.05 && Math.abs(D.afterOrbit.placing.z - D.afterFollow.z) < 0.05, [D.afterFollow, D.afterOrbit.placing]);
  // 지면 클릭 → 그 자리로 앵커 이동
  const hs = await ev(page, () => { const h = __island.hero; return __island.worldToScreen(h.x, h.y, h.z); });
  const expTap = await ev(page, ([sx, sy]) => __island.screenToGround(sx, sy), [hs.x, hs.y - 40]);
  await page.mouse.click(hs.x, hs.y - 40);
  await waitPlacing(page, 'p.anchored === true');
  if (expTap) await waitPlacing(page, `p.anchored === true && Math.abs(p.x - ${expTap.x}) < 0.08 && Math.abs(p.z - ${expTap.z}) < 0.08`);
  D.afterTap = await ev(page, () => __island.placing);
  ok('clicking the ground anchors the preview there', !!D.afterTap && D.afterTap.anchored === true && !!expTap && Math.abs(D.afterTap.x - expTap.x) < 0.08 && Math.abs(D.afterTap.z - expTap.z) < 0.08, [D.afterTap, expTap]);
  await shoot(page, 'v04_desktop_placing_anchor.png');
  if (!D.afterTap.valid) { await page.click('#btn-place-follow'); await waitPlacing(page, 'p.anchored === false && p.valid === true'); }
  const pst0 = await ev(page, () => __island.state.stats.stamina);
  await page.click('#btn-place-ok');
  await waitFor(page, () => __island.buildingTypes.includes('collector'), 8000).catch(() => {});
  D.afterPlace = await ev(page, () => ({ types: __island.buildingTypes, placing: __island.placing, stamina: __island.state.stats.stamina }));
  ok('collector placed from preview', D.afterPlace.types.includes('collector') && D.afterPlace.placing === null, D.afterPlace);
  ok('placing a building costs stamina (-6)', D.afterPlace.stamina <= pst0 - 4.5, [pst0, D.afterPlace.stamina]);
  // 취소 버튼
  await page.click('.mbtn[data-modal="build"]'); await waitModal(page, 6000);
  await page.click('[data-act="build:workbench"]');
  await waitPlacing(page, 'p.type === "workbench"');
  D.cancelBefore = await ev(page, () => !!__island.placing);
  await page.click('#btn-place-cancel');
  await waitFor(page, () => __island.placing === null, 6000).catch(() => {});
  await page.waitForTimeout(200);
  D.cancelAfter = await ev(page, () => ({ placing: __island.placing, barHidden: document.getElementById('place-bar').classList.contains('hidden'), count: __island.buildingCount }));
  ok('cancel button exits placement', D.cancelBefore === true && D.cancelAfter.placing === null && D.cancelAfter.barHidden === true, D.cancelAfter);

  // ── 5) 일일 이벤트: 자연 판정 → 아침 자동 표시 → 선택 → 결과 ──
  D.roll = await ev(page, () => {
    __island.setHour(7.0);
    const o = Math.random; Math.random = () => 0.01;
    __island.nextDay();
    Math.random = o;
    return { daily: __island.dailyEvent, day: __island.state.day };
  });
  ok('new day rolls a pending event', D.roll.day === 2 && D.roll.daily && D.roll.daily.status === 'pending' && !!D.roll.daily.id && D.roll.daily.day === 2, D.roll);
  D.rollAgain = await ev(page, () => __island.rollDailyEvent());
  ok('same day never rolls a second event', D.rollAgain === D.roll.daily.id, [D.roll.daily.id, D.rollAgain]);
  await waitModal(page, 15000);
  D.auto = await ev(page, () => ({ title: document.getElementById('modal-title').textContent, daily: __island.dailyEvent, scene: __island.eventScene, choices: document.querySelectorAll('#modal-body .ev-choice').length, ignore: !!document.querySelector('#modal-body .ev-ignore'), desc: (document.querySelector('#modal-body .ev-desc') || {}).textContent || '' }));
  log('auto-open', JSON.stringify({ title: D.auto.title, id: D.auto.daily.id, choices: D.auto.choices, scene: D.auto.scene }));
  ok('event modal auto-opens in the morning', D.auto.title === '오늘의 사건' && D.auto.daily.id === D.roll.daily.id, D.auto.title);
  ok('event modal has 2~3 choices + ignore option + desc', D.auto.choices >= 2 && D.auto.choices <= 3 && D.auto.ignore === true && D.auto.desc.length > 10, D.auto);
  ok('event scene staging active', D.auto.scene.active >= 1, D.auto.scene);
  await shoot(page, 'v04_desktop_event_choice.png');
  // 첫 이벤트(drought) 선택 0: 물 +2 · 스태미나 -16
  const nb = await snapStats(page);
  await page.click('[data-act="event-choice:0"]');
  await page.waitForTimeout(400);
  const na = await snapStats(page);
  D.firstDiff = diffSnap(nb, na);
  D.firstAfter = await ev(page, () => ({ daily: __island.dailyEvent, resultBox: !!document.querySelector('#modal-body .ev-result-box'), body: (document.getElementById('modal-body') || {}).textContent || '' }));
  log('first choice diff', JSON.stringify(D.firstDiff));
  ok('choice applies immediate effect (water +2, stamina -16)', D.firstDiff.inv.water === 2 && Math.abs(D.firstDiff.stats.stamina + 16) < 0.01, D.firstDiff);
  ok('result feedback shown in modal', D.firstAfter.daily.status === 'done' && D.firstAfter.daily.choiceId === 0 && D.firstAfter.resultBox === true && D.firstAfter.body.includes('물'), D.firstAfter.daily);
  ok('statsLife.events incremented', D.firstDiff.events === 1, D.firstDiff.events);
  await shoot(page, 'v04_desktop_event_result.png');
  await page.click('[data-act="event-close"]'); await waitModalHidden(page, 6000);
  await page.waitForTimeout(1300);
  D.noReopen = await ev(page, () => ({ hidden: document.getElementById('modal-backdrop').classList.contains('hidden'), daily: __island.dailyEvent.status, scene: __island.eventScene }));
  ok('finished event does not reopen', D.noReopen.hidden === true && D.noReopen.daily === 'done' && D.noReopen.scene.active === 0, D.noReopen);

  // ── 6) 이벤트 풀 12종 전수: 열기 → 선택지 0 클릭 → 결과 → 확인 ──
  const ids = await ev(page, () => __island.eventPool);
  D.pool = {};
  for (const id of ids) {
    await ev(page, (id) => {
      const s = __island.state;
      s.stats.stamina = 80; s.stats.health = 90; s.stats.sanity = 70; s.stats.warmth = 60; s.stats.thirst = 50; s.stats.hunger = 50;
      return __island.openDailyEvent(id);
    }, id);
    await waitModal(page, 8000);
    if (id === 'plane') await page.waitForTimeout(1100);
    const info = await ev(page, () => ({ title: document.getElementById('modal-title').textContent, ev: __island.dailyEvent, choices: document.querySelectorAll('#modal-body .ev-choice').length, hints: [...document.querySelectorAll('#modal-body .ev-c-hint')].map(e => e.textContent.trim()), labels: [...document.querySelectorAll('#modal-body .ev-c-label')].map(e => e.textContent.trim()), scene: __island.eventScene, header: (document.querySelector('#modal-body .ev-hero') || {}).textContent || '' }));
    // 선택지 화면 스크린샷
    const SHOT_CHOICE = ['mystery_box', 'plane', 'storm_sign', 'dolphins', 'fish_school', 'treasure_shard', 'chill_morning', 'drift_wood', 'survivor_trace', 'night_tracks', 'berry_bloom'];
    if (SHOT_CHOICE.includes(id)) await shoot(page, `v04_desktop_event_${id}.png`);
    const b = await snapStats(page);
    if (id === 'mystery_box') await ev(page, () => { const o = Math.random; Math.random = () => 0.01; document.querySelector('[data-act="event-choice:0"]').click(); Math.random = o; });
    else await page.click('[data-act="event-choice:0"]');
    await page.waitForTimeout(350);
    const a = await snapStats(page);
    const de = await ev(page, () => ({ daily: __island.dailyEvent, resultBox: !!document.querySelector('#modal-body .ev-result-box'), body: (document.getElementById('modal-body') || {}).textContent || '' }));
    const d = diffSnap(b, a);
    const changed = Object.keys(d.stats).length + Object.keys(d.inv).length + Object.keys(d.mastery).length + (d.mods.raidProb || 0) + (d.mods.collector || 0) + (d.mods.fishDay ? 1 : 0) > 0;
    D.pool[id] = { choices: info.choices, title: info.title, labels: info.labels, scene: info.scene, changed, status: de.daily.status, resultLen: (de.daily.result || '').length, outcome: de.daily.outcome, diff: { stats: d.stats, inv: d.inv, mastery: d.mastery } };
    ok(`event ${id}: modal + choices(2~3) + scene`, info.title === '오늘의 사건' && info.choices >= 2 && info.choices <= 3 && info.scene.active >= 1 && info.labels[0].length > 3, { title: info.title, choices: info.choices, scene: info.scene });
    ok(`event ${id}: choice sets done + result + effect`, de.daily.status === 'done' && de.daily.id === id && de.daily.choiceId === 0 && de.daily.result.length > 8 && de.resultBox === true && changed, { de: de.daily, d });
    if (['mystery_box', 'storm_sign'].includes(id)) await shoot(page, `v04_desktop_event_${id}_result.png`);
    await page.click('[data-act="event-close"]'); await waitModalHidden(page, 6000);
    await page.waitForTimeout(120);
  }
  log('pool results', JSON.stringify(Object.fromEntries(Object.entries(D.pool).map(([k, v]) => [k, { ch: v.choices, changed: v.changed, st: v.status, scene: v.scene.ids }]))));

  // ── 7) 이벤트 효과가 게임 규칙에 실제로 연결되는지 ──
  // (a) fish_school → 오늘 낚시 성공률 +12% : lv1 기본 0.82, 보너스 시 0.94 → random 0.93이면 성공/실패가 갈린다
  await ev(page, () => { __island.state.tools.rod = true; __island.state.equipped = null; __island.state.stats.stamina = 90; __island.state.inv.fish = 0; __island.state.mastery.fish = 0; __island.state.eventMods.fishDay = 0; __island.state.eventMods.fishSucc = 0; __island.state.eventMods.fishDouble = 0; });
  await ev(page, ([x, z]) => __island.teleport(x, z), [pond.x, pond.z + pond.r + 0.6]);
  await page.waitForTimeout(400);
  await page.click('#hotbar .slot:nth-child(3)'); await page.waitForTimeout(300);
  D.rodEquipped = await ev(page, () => __island.state.equipped);
  ok('rod equipped via hotbar', D.rodEquipped === 'rod', D.rodEquipped);
  await ev(page, () => __island.openDailyEvent('fish_school'));
  await waitModal(page, 8000);
  await page.click('[data-act="event-choice:0"]'); await page.waitForTimeout(300);
  await page.click('[data-act="event-close"]'); await waitModalHidden(page, 6000);
  D.fishMods = await ev(page, () => __island.eventMods);
  ok('fish_school choice queues today fishing buff', D.fishMods.fishDay === (await ev(page, () => __island.state.day)) && D.fishMods.fishSucc >= 0.12, D.fishMods);
  await waitFor(page, () => !__island.busy, 8000).catch(() => {});
  await ev(page, () => { const o = Math.random; Math.random = () => 0.93; window.__o = o; });
  await page.keyboard.press('Space');
  await waitFor(page, () => __island.state.inv.fish > 0, 15000).catch(() => {});
  await ev(page, () => { Math.random = window.__o; });
  D.fishWithBuff = await ev(page, () => ({ fish: __island.state.inv.fish, succ: __island.eventMods.fishSucc }));
  ok('fishing succeeds at random 0.93 only thanks to event buff', D.fishWithBuff.fish === 1, D.fishWithBuff);
  // 같은 조건, 버프 없이 → 0.93은 실패(0.82)
  await ev(page, () => { __island.state.inv.fish = 0; __island.state.mastery.fish = 0; __island.state.eventMods.fishDay = 0; __island.state.eventMods.fishSucc = 0; __island.state.eventMods.fishDouble = 0; __island.state.stats.stamina = 90; });
  await waitFor(page, () => !__island.busy, 8000).catch(() => {});
  await ev(page, () => { const o = Math.random; Math.random = () => 0.93; window.__o = o; });
  await page.keyboard.press('Space');
  await waitFor(page, () => __island.busy, 5000).catch(() => {});
  await waitFor(page, () => !__island.busy, 15000).catch(() => {});
  await ev(page, () => { Math.random = window.__o; });
  D.fishNoBuff = await ev(page, () => __island.state.inv.fish);
  ok('without buff same roll misses (buff was the difference)', D.fishNoBuff === 0, D.fishNoBuff);
  await page.click('#hotbar .slot:nth-child(3)'); await page.waitForTimeout(250);   // 낚싯대 해제

  // (b) night_tracks 선택 1: 목재 -2 · 체온 +8 · 오늘 밤 멧돼지 확률 -10%
  await ev(page, () => { __island.state.stats.warmth = 60; __island.state.inv.wood = 5; __island.state.eventMods.raidProb = 0; __island.state.eventMods.raidNight = 0; });
  await ev(page, () => __island.openDailyEvent('night_tracks'));
  await waitModal(page, 8000);
  await page.click('[data-act="event-choice:1"]'); await page.waitForTimeout(300);
  await page.click('[data-act="event-close"]'); await waitModalHidden(page, 6000);
  D.nightTracks = await ev(page, () => ({ wood: __island.state.inv.wood, warmth: __island.state.stats.warmth, mods: __island.eventMods, day: __island.state.day }));
  ok('night_tracks choice 1: wood -2, warmth +8, raid -0.10 tonight', D.nightTracks.wood === 3 && D.nightTracks.warmth >= 67.9 && Math.abs(D.nightTracks.mods.raidProb + 0.10) < 1e-6 && D.nightTracks.mods.raidNight === D.nightTracks.day, D.nightTracks);

  // (c) raidProb가 실제 밤 습격 판정에 쓰이는지: -0.5(0.55→0.05)에서 random 0.3 → 안 옴 / +0.4(0.55→0.95)에서 0.8 → 옴
  D.raidLow = await ev(page, () => {
    __island.removeBoar();
    const s = __island.state;
    s.eventMods.raidProb = -0.5; s.eventMods.raidNight = s.day; s.lastRaidNight = 0; s.raidMiss = 0;
    __island.setHour(19.7);
    const o = Math.random; Math.random = () => 0.3; window.__o = o;
    return { day: s.day };
  });
  await page.waitForTimeout(1300);
  D.raidLowAfter = await ev(page, () => { Math.random = window.__o; const s = __island.state; return { boar: __island.boar, lastRaidNight: s.lastRaidNight, mods: __island.eventMods, day: s.day }; });
  ok('negative raidProb blocks a boar that base 0.55 would have spawned', D.raidLowAfter.boar === null && D.raidLowAfter.lastRaidNight === D.raidLow.day && D.raidLowAfter.mods.raidProb === 0, D.raidLowAfter);
  D.raidHigh = await ev(page, () => {
    __island.removeBoar();
    const s = __island.state;
    s.eventMods.raidProb = 0.4; s.eventMods.raidNight = s.day; s.lastRaidNight = 0; s.raidMiss = 0;
    __island.setHour(19.8);
    const o = Math.random; Math.random = () => 0.8; window.__o = o;
    return true;
  });
  await page.waitForTimeout(1300);
  D.raidHighAfter = await ev(page, () => { Math.random = window.__o; return { boar: !!__island.boar, mods: __island.eventMods }; });
  ok('positive raidProb makes a boar spawn at a roll base 0.55 would miss', D.raidHighAfter.boar === true && D.raidHighAfter.mods.raidProb === 0, D.raidHighAfter);
  await ev(page, () => { __island.removeBoar(); __island.setHour(9.0); });   // 낮으로 (이벤트는 done 상태라 자동 표시 없음)
  await page.waitForTimeout(500);

  // (d) storm_sign 무시 → 다음 날 아침 체온 -10 (이월 효과)
  await ev(page, () => { __island.state.stats.warmth = 70; __island.state.eventMods.nextStats = {}; });
  await ev(page, () => __island.openDailyEvent('storm_sign'));
  await waitModal(page, 8000);
  await page.click('[data-act="event-ignore"]'); await page.waitForTimeout(300);
  D.stormIgnore = await ev(page, () => ({ daily: __island.dailyEvent, mods: __island.eventMods, resultBox: !!document.querySelector('#modal-body .ev-result-box') }));
  ok('ignore shows result text and marks ignored', D.stormIgnore.daily.status === 'ignored' && D.stormIgnore.daily.result.includes('폭풍') && D.stormIgnore.resultBox === true, D.stormIgnore.daily);
  ok('ignore queues next-day warmth -10', D.stormIgnore.mods.nextStats.warmth === -10, D.stormIgnore.mods.nextStats);
  await page.click('[data-act="event-close"]'); await waitModalHidden(page, 6000);
  D.dawn1 = await ev(page, () => { const o = Math.random; Math.random = () => 0.99; __island.nextDay(); Math.random = o; return { day: __island.state.day, warmth: __island.state.stats.warmth, mods: __island.eventMods, daily: __island.dailyEvent }; });
  ok('deferred warmth -10 applied at next dawn', Math.abs(D.dawn1.warmth - 60) < 0.01 && Object.keys(D.dawn1.mods.nextStats).length === 0, D.dawn1);

  // (e) drought 선택 1 → 다음 날 아침 빗물 수집기 -1 (비 오는 날 2-1=1)
  await ev(page, () => { const c = __island.state.buildings.find(b => b.type === 'collector'); if (c) c.charge = 0; __island.state.eventMods.collector = 0; });
  await ev(page, () => __island.openDailyEvent('drought'));
  await waitModal(page, 8000);
  await page.click('[data-act="event-choice:1"]'); await page.waitForTimeout(300);
  await page.click('[data-act="event-close"]'); await waitModalHidden(page, 6000);
  D.droughtMods = await ev(page, () => __island.eventMods);
  ok('drought choice 1 queues collector -1', D.droughtMods.collector === -1, D.droughtMods.collector);
  D.dawn2 = await ev(page, () => { const o = Math.random; Math.random = () => 0.85; __island.nextDay(); Math.random = o; const c = __island.state.buildings.find(b => b.type === 'collector'); return { weather: __island.state.weather, charge: c ? c.charge : null, mods: __island.eventMods, daily: __island.dailyEvent }; });
  ok('drought defers collector charge (rain 2 - 1 = 1)', D.dawn2.weather === 'rain' && D.dawn2.charge === 1 && D.dawn2.mods.collector === 0, D.dawn2);

  // (f) mystery_box 확률형: random 0.01 → good(통조림+1, 천+1) / 0.99 → bad(체력-8, 정신력-6)
  async function gamble(rnd) {
    await ev(page, () => { const s = __island.state; s.stats.health = 90; s.stats.sanity = 80; s.stats.stamina = 80; return __island.openDailyEvent('mystery_box'); });
    await waitModal(page, 8000);
    const b = await snapStats(page);
    await ev(page, (r) => { const o = Math.random; Math.random = () => r; document.querySelector('[data-act="event-choice:0"]').click(); Math.random = o; }, rnd);
    await page.waitForTimeout(250);
    const a = await snapStats(page);
    const de = await ev(page, () => __island.dailyEvent);
    await page.click('[data-act="event-close"]'); await waitModalHidden(page, 6000);
    return { de, d: diffSnap(b, a) };
  }
  D.gambleGood = await gamble(0.01);
  D.gambleBad = await gamble(0.99);
  ok('mystery_box good outcome grants canned+1 & cloth+1', D.gambleGood.de.outcome === 'good' && D.gambleGood.d.inv.canned === 1 && D.gambleGood.d.inv.cloth === 1, D.gambleGood);
  ok('mystery_box bad outcome costs health -8 & sanity -6', D.gambleBad.de.outcome === 'bad' && D.gambleBad.d.stats.health === -8 && D.gambleBad.d.stats.sanity === -6, D.gambleBad);

  // ── 8) 저장 · 새로고침 ──
  await ev(page, () => __island.save());
  D.saved = await ev(page, () => { const s = JSON.parse(localStorage.getItem('survival_island_3d_save_v2')); return { day: s.day, dailyEvent: s.dailyEvent, eventMods: s.eventMods, events: s.statsLife.events, eventMiss: s.eventMiss, lastEventId: s.lastEventId }; });
  ok('save persists V0.4 fields', !!D.saved.dailyEvent && typeof D.saved.eventMods === 'object' && D.saved.events >= 14 && typeof D.saved.eventMiss === 'number' && typeof D.saved.lastEventId === 'string', { dailyEvent: D.saved.dailyEvent, events: D.saved.events, eventMiss: D.saved.eventMiss });
  await reload(page);
  D.afterReload = await ev(page, () => ({ hidden: document.getElementById('modal-backdrop').classList.contains('hidden'), daily: __island.dailyEvent, mods: __island.eventMods, day: __island.state.day }));
  ok('reload keeps event record and does not reopen a finished event', D.afterReload.hidden === true && D.afterReload.daily && D.afterReload.daily.status === 'done' && D.afterReload.daily.id === 'mystery_box' && D.afterReload.day === D.saved.day, D.afterReload);

  D.overflow = await ev(page, () => document.documentElement.scrollWidth - window.innerWidth);
  ok('desktop no horizontal overflow', D.overflow === 0, D.overflow);
  await ctx.close();
}

// ═══════════════════════════════════════════════════════════
//  2) MOBILE 390×844 — 터치 이벤트 모달 · 배치 탭 · 스크롤 잠금
// ═══════════════════════════════════════════════════════════
async function runMobile() {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: 'ko-KR', timezoneId: 'Asia/Seoul' });
  const page = await open(ctx, 'mobile');
  const M = R.mobile;
  const log = (...a) => console.log('[M]', ...a);
  const client = await ctx.newCDPSession(page);
  const touch = async (type, x, y) => client.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1 }] });
  async function drag(x0, y0, x1, y1, steps = 10) {
    await touch('touchStart', x0, y0);
    for (let i = 1; i <= steps; i++) { const t = i / steps; await touch('touchMove', x0 + (x1 - x0) * t, y0 + (y1 - y0) * t); await page.waitForTimeout(26); }
    await touch('touchEnd', x1, y1);
    await page.waitForTimeout(320);
  }
  const pageScroll = () => ev(page, () => ({ scrollY: window.scrollY, docTop: document.scrollingElement.scrollTop, bodyTop: document.body.scrollTop, vvTop: window.visualViewport ? window.visualViewport.offsetTop : 0 }));

  M.overflow0 = await ev(page, () => document.documentElement.scrollWidth - window.innerWidth);
  ok('mobile no horizontal overflow at start', M.overflow0 === 0, M.overflow0);

  // 이벤트 모달 (터치)
  await ev(page, () => __island.openDailyEvent('mystery_box'));
  await waitModal(page, 8000);
  await page.waitForTimeout(600);
  M.evModal = await ev(page, () => {
    const m = document.getElementById('modal').getBoundingClientRect();
    const chs = [...document.querySelectorAll('#modal-body .ev-choice')].map(e => { const r = e.getBoundingClientRect(); return { w: Math.round(r.width), h: Math.round(r.height), top: Math.round(r.top), bottom: Math.round(r.bottom) }; });
    const ig = document.querySelector('#modal-body .ev-ignore').getBoundingClientRect();
    return { title: document.getElementById('modal-title').textContent, box: [Math.round(m.left), Math.round(m.top), Math.round(m.right), Math.round(m.bottom)], chs, ignore: { w: Math.round(ig.width), h: Math.round(ig.height), bottom: Math.round(ig.bottom) }, vw: window.innerWidth, vh: window.innerHeight };
  });
  log('event modal boxes', JSON.stringify(M.evModal));
  ok('mobile event modal visible & choices tappable (>=44px tall, inside viewport)', M.evModal.title === '오늘의 사건' && M.evModal.chs.length === 3 && M.evModal.chs.every(c => c.h >= 44 && c.w > 250) && M.evModal.chs.every(c => c.bottom <= M.evModal.vh) && M.evModal.ignore.h >= 36, M.evModal);
  await shoot(page, 'v04_mobile_event.png');
  // 모달 위 터치 드래그 → 페이지 스크롤은 그대로 0
  await drag(195, 620, 195, 300, 10);
  M.afterEvDrag = await pageScroll();
  ok('page stays fixed while dragging inside event modal', M.afterEvDrag.scrollY === 0 && M.afterEvDrag.docTop === 0 && M.afterEvDrag.vvTop === 0, M.afterEvDrag);
  // 선택지 탭 → 결과 → 확인 탭
  await page.tap('[data-act="event-choice:1"]');
  await waitFor(page, () => !!document.querySelector('#modal-body .ev-result-box'), 8000);
  await page.waitForTimeout(300);
  M.resultText = await ev(page, () => ({ body: document.getElementById('modal-body').textContent, de: __island.dailyEvent }));
  ok('mobile tap on choice shows result view', M.resultText.de.status === 'done' && M.resultText.de.choiceId === 1 && M.resultText.body.includes('상자'), M.resultText.de);
  await shoot(page, 'v04_mobile_event_result.png');
  await page.tap('[data-act="event-close"]'); await waitModalHidden(page, 6000);
  M.afterClose = await pageScroll();
  ok('page stays fixed after closing event modal', M.afterClose.scrollY === 0 && M.afterClose.vvTop === 0, M.afterClose);

  // 기존 모달 내부 스크롤 유지 확인 (설정 모달)
  await page.tap('#btn-menu'); await page.waitForTimeout(650);
  M.menuMetrics0 = await ev(page, () => { const m = document.getElementById('modal'); return { sh: m.scrollHeight, ch: m.clientHeight, top: m.scrollTop }; });
  await drag(195, 720, 195, 320, 12);
  M.menuMetrics1 = await ev(page, () => { const m = document.getElementById('modal'); return { top: m.scrollTop, scrollY: window.scrollY, vvTop: window.visualViewport ? window.visualViewport.offsetTop : 0 }; });
  ok('menu modal still scrolls inside on touch', M.menuMetrics0.sh > M.menuMetrics0.ch && M.menuMetrics1.top > 0 && M.menuMetrics1.scrollY === 0 && M.menuMetrics1.vvTop === 0, [M.menuMetrics0, M.menuMetrics1]);
  await page.tap('#modal-close'); await waitModalHidden(page, 6000);

  // 건설 배치 (터치 탭으로 위치 지정 → 설치)
  await ev(page, () => { __island.give('wood', 40); __island.give('stone', 20); __island.give('leaf', 12); __island.give('rope', 4); __island.give('fiber', 6); __island.teleport(1.5, 8.0); __island.state.stats.stamina = 90; });
  await page.waitForTimeout(550);
  await page.tap('.mbtn[data-modal="build"]'); await page.waitForTimeout(550);
  await page.tap('[data-act="build:campfire"]'); await page.waitForTimeout(700);
  await waitPlacing(page, 'p.type === "campfire"');
  M.placing0 = await ev(page, () => __island.placing);
  ok('mobile placement starts (build modal closed)', !!M.placing0 && M.placing0.type === 'campfire', M.placing0);
  // 지면 후보 지점을 탭해 미리보기 앵커 이동 (느린 프레임을 견디게 상태를 폴링)
  const candidates = [[195, 430], [240, 470], [150, 470], [195, 500], [120, 400], [270, 400], [195, 380]];
  M.tapTries = [];
  for (const [x, y] of candidates) {
    await ev(page, () => __island.placeAnchor(null, null));
    await waitPlacing(page, 'p.anchored === false');
    const exp = await ev(page, ([sx, sy]) => __island.screenToGround(sx, sy), [x, y]);
    if (!exp) { M.tapTries.push({ x, y, miss: true }); continue; }
    await page.touchscreen.tap(x, y);
    await waitPlacing(page, `p.anchored === true && Math.abs(p.x - ${exp.x}) < 0.08 && Math.abs(p.z - ${exp.z}) < 0.08`);
    const p = await ev(page, () => __island.placing);
    M.tapTries.push({ x, y, exp, anchored: p && p.anchored, valid: p && p.valid, issue: p && p.issue, gx: p && p.x, gz: p && p.z });
    if (p && p.anchored && p.valid) break;
  }
  M.placingTap = await ev(page, () => __island.placing);
  log('mobile placing taps', JSON.stringify(M.tapTries));
  ok('mobile tap on ground anchors preview at a valid spot', !!M.placingTap && M.placingTap.anchored === true && M.placingTap.valid === true && /설치 가능/.test(M.placingTap.label), M.placingTap);
  // 불가 지점 표시(사유 라벨) 확인
  const pond = await ev(page, () => __island.pond);
  await ev(page, ([x, z]) => __island.placeAnchor(x, z), [pond.x, pond.z]);
  await waitPlacing(page, 'p.valid === false && p.issue === "연못 근처예요"');
  M.placingBad = await ev(page, () => __island.placing);
  ok('mobile invalid preview shows reason', !!M.placingBad && M.placingBad.valid === false && !!M.placingBad.issue && M.placingBad.label.includes('불가'), M.placingBad);
  await shoot(page, 'v04_mobile_placing_invalid.png');
  // 다시 유효 자리로 (탭 후보 중 유효했던 곳을 다시 탭)
  const goodTry = M.tapTries.find(t => t.anchored && t.valid) || candidates[0];
  await page.touchscreen.tap(goodTry.x, goodTry.y);
  await waitPlacing(page, 'p.valid === true');
  M.placingBack = await ev(page, () => __island.placing);
  if (!(M.placingBack && M.placingBack.valid)) { await page.tap('#btn-place-follow'); await waitPlacing(page, 'p.anchored === false && p.valid === true'); M.placingBack = await ev(page, () => __island.placing); }
  ok('mobile preview valid again before install', !!M.placingBack && M.placingBack.valid === true, M.placingBack);
  await shoot(page, 'v04_mobile_placing.png');
  const st0 = await ev(page, () => __island.state.stats.stamina);
  await page.tap('#btn-place-ok');
  await waitFor(page, () => __island.buildingTypes.includes('campfire'), 12000).catch(() => {});
  M.built = await ev(page, () => ({ types: __island.buildingTypes, placing: __island.placing, stamina: __island.state.stats.stamina, barHidden: document.getElementById('place-bar').classList.contains('hidden') }));
  log('mobile built', JSON.stringify(M.built));
  ok('mobile tap on 설치 places the campfire', M.built.types.includes('campfire') && M.built.placing === null && M.built.barHidden === true, M.built);
  ok('mobile placing costs stamina (-6)', M.built.stamina <= st0 - 4.0, [st0, M.built.stamina]);

  // 취소 버튼 (터치)
  await page.tap('.mbtn[data-modal="build"]'); await page.waitForTimeout(500);
  await page.tap('[data-act="build:shelter"]'); await page.waitForTimeout(650);
  M.cancelBefore = await ev(page, () => !!__island.placing);
  await page.tap('#btn-place-cancel'); await page.waitForTimeout(350);
  M.cancelAfter = await ev(page, () => ({ placing: __island.placing, count: __island.buildingCount }));
  ok('mobile cancel button exits placement', M.cancelBefore === true && M.cancelAfter.placing === null && M.cancelAfter.count === M.built.types.length, [M.cancelBefore, M.cancelAfter]);
  await shoot(page, 'v04_mobile_built.png');

  M.overflow = await ev(page, () => document.documentElement.scrollWidth - window.innerWidth);
  M.overflowH = await ev(page, () => document.documentElement.scrollHeight - window.innerHeight);
  ok('mobile no horizontal overflow', M.overflow === 0, M.overflow);
  ok('mobile no vertical page overflow', M.overflowH === 0, M.overflowH);
  await ctx.close();
}

// ═══════════════════════════════════════════════════════════
//  3) 구세이브(V0.3) 호환 · 이벤트 저장/자동 표시
// ═══════════════════════════════════════════════════════════
async function runCompat() {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 1, locale: 'ko-KR', timezoneId: 'Asia/Seoul' });
  const page = await open(ctx, 'compat');
  const C = R.compat;
  // V0.3 세이브 모양 (V0.4 필드 없음: dailyEvent/eventMods/eventMiss/lastEventId/statsLife.events 없음)
  C.loaded = await ev(page, () => {
    const old = {
      ver: 2, day: 7, hour: 9.5, weather: 'sunny',
      stats: { health: 88, hunger: 60, thirst: 55, stamina: 90, warmth: 70, sanity: 75 },
      inv: { wood: 14, stone: 6, leaf: 5, fiber: 3, rope: 2, cloth: 1, berry: 4, coconut: 2, fish: 1, cookedFish: 0, canned: 1, water: 2, bamboo: 0, meat: 0, cookedMeat: 0 },
      tools: { axe: true, spear: true, rod: false, torch: false }, equipped: 'axe', equippedAt: 0,
      buildings: [
        { type: 'campfire', x: 1.5, z: 5.5, rot: 0.2, stage: 1 },
        { type: 'shelter', x: 4.2, z: 7.25, rot: 0.1, stage: 1 },
        { type: 'raft', x: -23.7, z: 13.6, rot: 1.27, stage: 2 },
      ],
      nodes: null, drift: null, collector: {},
      hero: { x: 2, z: 10.6, rot: 3.14 },
      goalIndex: 8, driftOpened: 2, escaped: 0, muted: false, chosenGoal: null,
      statsLife: { chopped: 11, mined: 4, built: 3, days: 7, cooked: 1, harvests: 1, boars: 1, raids: 0 },
      stage: 3, endings: { escape: 0, rescue: 1, paradise: 0 }, mastery: { chop: 12, mine: 3, fish: 0 }, rescueShip: 0, lastRaidNight: 7, raidMiss: 1,
      savedAt: 1700000000000,
    };
    localStorage.setItem('survival_island_3d_save_v2', JSON.stringify(old));
    return true;
  });
  await reload(page);
  C.after = await ev(page, () => ({
    day: __island.state.day, hour: Math.round(__island.state.hour * 10) / 10, daily: __island.dailyEvent, mods: __island.eventMods, events: __island.state.statsLife.events,
    stage: __island.stage, endings: __island.endings, buildings: __island.buildingTypes, tools: __island.state.tools, inv: { wood: __island.state.inv.wood, water: __island.state.inv.water },
    hidden: document.getElementById('modal-backdrop').classList.contains('hidden'), hero: __island.hero,
  }));
  ok('V0.3 save loads with new V0.4 defaults', C.after.day === 7 && C.after.daily === null && C.after.events === 0 && C.after.mods.raidProb === 0 && C.after.mods.collector === 0 && Object.keys(C.after.mods.nextStats).length === 0 && C.after.mods.fishDay === 0, C.after);
  ok('V0.3 save keeps progress (stage/endings/buildings/tools)', C.after.stage.index === 3 && C.after.endings.rescue === 1 && C.after.buildings.includes('campfire') && C.after.buildings.includes('raft:2') && C.after.tools.axe === true, C.after);
  ok('V0.3 save loads quietly (no auto modal)', C.after.hidden === true, C.after.hidden);
  // 플레이 가능 (이동 + 이벤트 열고 선택)
  await page.keyboard.down('KeyW'); await page.waitForTimeout(700); await page.keyboard.up('KeyW'); await page.waitForTimeout(200);
  C.moved = await ev(page, () => __island.hero);
  ok('V0.3 save still playable (moves)', Math.abs(C.moved.z - C.after.hero.z) > 0.15, [C.after.hero, C.moved]);
  await ev(page, () => __island.openDailyEvent('treasure_shard'));
  await waitModal(page, 8000);
  const tb = await snapStats(page);
  await page.click('[data-act="event-choice:0"]'); await page.waitForTimeout(300);
  const ta = await snapStats(page);
  await page.click('[data-act="event-close"]'); await waitModalHidden(page, 6000);
  C.eventOnOldSave = { de: await ev(page, () => __island.dailyEvent), d: diffSnap(tb, ta) };
  ok('event works on V0.3 save (treasure_shard: cloth+1 stone+1 sanity+5)', C.eventOnOldSave.de.status === 'done' && C.eventOnOldSave.d.inv.cloth === 1 && C.eventOnOldSave.d.inv.stone === 1 && C.eventOnOldSave.d.stats.sanity === 5, C.eventOnOldSave);
  await ev(page, () => __island.save());
  C.stored = await ev(page, () => { const s = JSON.parse(localStorage.getItem('survival_island_3d_save_v2')); return { dailyEvent: s.dailyEvent, eventMods: s.eventMods, events: s.statsLife.events, lastEventId: s.lastEventId, eventMiss: s.eventMiss, cloth: s.inv.cloth }; });
  ok('V0.4 fields saved after old-save upgrade', C.stored.dailyEvent && C.stored.dailyEvent.id === 'treasure_shard' && C.stored.dailyEvent.status === 'done' && C.stored.events === 1 && C.stored.lastEventId === 'treasure_shard' && C.stored.cloth === 2, C.stored);
  await reload(page);
  C.afterReload = await ev(page, () => ({ hidden: document.getElementById('modal-backdrop').classList.contains('hidden'), daily: __island.dailyEvent, events: __island.state.statsLife.events }));
  ok('reload keeps done event without reopening', C.afterReload.hidden === true && C.afterReload.daily && C.afterReload.daily.status === 'done' && C.afterReload.events === 1, C.afterReload);

  // 대기(pending) 이벤트를 저장하고 아침에 다시 열면 자동으로 뜬다 · 닫기 = 무시
  C.pendingSave = await ev(page, () => {
    const s = __island.state;
    s.hour = 7.0; s.dailyEvent = { day: s.day, id: 'dolphins', status: 'pending', choiceId: null, result: '', outcome: '' };
    __island.save(); return true;
  });
  await reload(page);
  await waitModal(page, 15000);
  C.pendingShown = await ev(page, () => ({ title: document.getElementById('modal-title').textContent, daily: __island.dailyEvent, scene: __island.eventScene }));
  ok('pending event saved → auto-opens at morning after reload', C.pendingShown.title === '오늘의 사건' && C.pendingShown.daily.id === 'dolphins' && C.pendingShown.daily.status === 'pending' && C.pendingShown.scene.active >= 1, C.pendingShown);
  await page.click('#modal-close'); await waitModalHidden(page, 6000);
  await page.waitForTimeout(1200);
  C.closedIgnore = await ev(page, () => ({ hidden: document.getElementById('modal-backdrop').classList.contains('hidden'), daily: __island.dailyEvent, scene: __island.eventScene }));
  ok('closing with X counts as ignore and does not reopen', C.closedIgnore.hidden === true && C.closedIgnore.daily.status === 'ignored' && C.closedIgnore.daily.result.includes('돌고래') && C.closedIgnore.scene.active === 0, C.closedIgnore);

  C.overflow = await ev(page, () => document.documentElement.scrollWidth - window.innerWidth);
  ok('compat no horizontal overflow', C.overflow === 0, C.overflow);
  await ctx.close();
}

try { if (ONLY === 'all' || ONLY === 'desktop') await runDesktop(); } catch (e) { errors.push('[desktop-run] ' + e.message + '\n' + (e.stack || '').split('\n').slice(0, 4).join('\n')); }
try { if (ONLY === 'all' || ONLY === 'mobile') await runMobile(); } catch (e) { errors.push('[mobile-run] ' + e.message + '\n' + (e.stack || '').split('\n').slice(0, 4).join('\n')); }
try { if (ONLY === 'all' || ONLY === 'compat') await runCompat(); } catch (e) { errors.push('[compat-run] ' + e.message + '\n' + (e.stack || '').split('\n').slice(0, 4).join('\n')); }

console.log('\n===== V0.4 REPORT =====');
console.log(JSON.stringify(R, null, 1));
console.log('\nFAILS (' + fails.length + '):', fails.length ? '\n - ' + fails.join('\n - ') : 'none');
console.log('\nERRORS (' + errors.length + '):', errors.length ? '\n' + errors.join('\n') : 'none');
console.log('\nRESULT:', fails.length === 0 && errors.length === 0 ? 'PASS' : 'FAIL');
await browser.close();
