// V0.3 검증 — iOS 스크롤 잠금(터치) · 밤 멧돼지 · 성장 단계/숙련도 · 다중 엔딩 · 구세이브 호환
// 실행: tools/run.sh tools/test_v03.mjs [--base URL]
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
const R = { scroll: {}, desktop: {}, mobile: {}, compat: {} };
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

// ── 공통 헬퍼 ───────────────────────────────────────────────
// swiftshader에서는 프레임이 느려 시뮬레이션 시간이 실시간보다 느리게 흐른다 → 고정 대기 대신 조건 폴링
const waitFor = (page, fn, timeout = 25000, arg) => page.waitForFunction(fn, arg, { timeout, polling: 100 });
const modalShown = page => !page.evaluate(() => document.getElementById('modal-backdrop').classList.contains('hidden')).catch(() => true);
const waitModal = (page, timeout = 20000) => waitFor(page, () => !document.getElementById('modal-backdrop').classList.contains('hidden'), timeout);
const waitModalHidden = (page, timeout = 10000) => waitFor(page, () => document.getElementById('modal-backdrop').classList.contains('hidden'), timeout);
async function pressAction(page) {
  await waitFor(page, () => !__island.busy, 12000).catch(() => {});
  await page.keyboard.press('Space');
}
async function closeModal(page) {
  if (await page.evaluate(() => !document.getElementById('modal-backdrop').classList.contains('hidden'))) {
    await page.click('#modal-close').catch(() => {});
    await page.waitForTimeout(300);
  }
}
async function placeBuilding(page, type) {
  await closeModal(page);
  await page.click('.mbtn[data-modal="build"]'); await page.waitForTimeout(500);
  const btn = page.locator(`[data-act="build:${type}"]`);
  if (await btn.count() === 0 || !(await btn.isEnabled())) return { ok: false, why: 'no-enabled-button', types: await ev(page, () => __island.buildingTypes) };
  await btn.click(); await page.waitForTimeout(650);
  let pl = await ev(page, () => __island.placing);
  for (const k of ['KeyA', 'KeyD', 'KeyW', 'KeyS']) {
    if (pl && pl.valid) break;
    await page.keyboard.down(k); await page.waitForTimeout(420); await page.keyboard.up(k);
    await page.waitForTimeout(300);
    pl = await ev(page, () => __island.placing);
  }
  // 그래도 자리가 안 나오면 다른 빈터로 이동 (테스트 환경: 카메라 각도가 고정되어 있어 자리 탐색을 돕는다)
  for (const [tx, tz] of [[-4, 9.5], [6.5, 9.5], [1.5, 12.5], [8, 7], [-7, 6], [1.5, 8.0]]) {
    if (pl && pl.valid) break;
    await ev(page, ([x, z]) => __island.teleport(x, z), [tx, tz]); await page.waitForTimeout(500);
    pl = await ev(page, () => __island.placing);
  }
  if (pl && pl.valid) { await page.click('#btn-place-ok'); await page.waitForTimeout(1100); }
  return { ok: !!(pl && pl.valid), placing: pl, types: await ev(page, () => __island.buildingTypes) };
}
const SLOT = { axe: 1, spear: 2, rod: 3, torch: 8 };
async function equip(page, want) {
  let cur = await ev(page, () => __island.state.equipped);
  if (cur === want) return cur;
  if (cur) { await page.click(`#hotbar .slot:nth-child(${SLOT[cur]})`); await page.waitForTimeout(350); }
  cur = await ev(page, () => __island.state.equipped);
  if (want && cur !== want) { await page.click(`#hotbar .slot:nth-child(${SLOT[want]})`); await page.waitForTimeout(350); }
  return await ev(page, () => __island.state.equipped);
}
const BNAME = { campfire: '모닥불', shelter: '야자수 쉘터', workbench: '작업대', collector: '빗물 수집기', farm: '텃밭', beacon: '봉화대', raft: '탈출 뗏목' };
async function teleportNearTarget(page, type) {
  const b = (await ev(page, () => __island.buildingsInfo)).find(x => x.type === type);
  if (!b) return null;
  const offsets = [[1.1, 0.4], [-1.1, 0.4], [0.4, 1.1], [0.4, -1.1], [0.8, 0.8], [-0.8, 0.8], [0.8, -0.8], [-0.8, -0.8], [1.5, 0.2], [-1.5, 0.2]];
  for (const [ox, oz] of offsets) {
    await ev(page, ([x, z]) => __island.teleport(x, z), [b.x + ox, b.z + oz]);
    await page.waitForTimeout(450);
    const t = await ev(page, () => __island.target);
    if (t && t.kind === 'building' && t.label === BNAME[type]) return t;
  }
  return await ev(page, () => __island.target);
}

// ═══════════════════════════════════════════════════════════
//  1) MOBILE 390×844 — iOS 스크롤 잠금 (터치 드래그 · 모달 스크롤)
// ═══════════════════════════════════════════════════════════
async function runScroll() {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: 'ko-KR', timezoneId: 'Asia/Seoul' });
  const page = await open(ctx, 'scroll');
  const S = R.scroll;
  const client = await ctx.newCDPSession(page);
  const touch = async (type, x, y) => client.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1 }] });
  async function drag(x0, y0, x1, y1, steps = 10) {
    await touch('touchStart', x0, y0);
    for (let i = 1; i <= steps; i++) { const t = i / steps; await touch('touchMove', x0 + (x1 - x0) * t, y0 + (y1 - y0) * t); await page.waitForTimeout(28); }
    await touch('touchEnd', x1, y1);
    await page.waitForTimeout(350);
  }
  S.css = await ev(page, () => {
    const cs = el => getComputedStyle(el);
    const body = cs(document.body), html = cs(document.documentElement), app = cs(document.getElementById('app')), cv = cs(document.getElementById('scene'));
    return { bodyPos: body.position, bodyTouch: body.touchAction, bodyCallout: body.webkitTouchCallout || body.getPropertyValue('-webkit-touch-callout'), htmlPos: html.position, htmlTouch: html.touchAction, appTouch: app.touchAction, canvasTouch: cv.touchAction, appHeight: Math.round(document.getElementById('app').getBoundingClientRect().height), vv: Math.round(window.visualViewport ? window.visualViewport.height : window.innerHeight) };
  });
  ok('css body fixed', S.css.bodyPos === 'fixed', S.css);
  ok('css touch-action none', S.css.bodyTouch === 'none' && S.css.htmlTouch === 'none' && S.css.canvasTouch === 'none', S.css);
  ok('app height matches visualViewport', Math.abs(S.css.appHeight - S.css.vv) <= 1, [S.css.appHeight, S.css.vv]);

  // 합성 TouchEvent의 defaultPrevented 확인
  S.synth = await ev(page, () => {
    const mk = target => new TouchEvent('touchmove', { bubbles: true, cancelable: true, touches: [new Touch({ identifier: 1, target, clientX: 100, clientY: 500 })] });
    const c = document.getElementById('scene');
    const e1 = mk(c); c.dispatchEvent(e1);
    const mb = document.getElementById('modal-body');
    const e2 = mk(mb); mb.dispatchEvent(e2);
    const g = new Event('gesturestart', { bubbles: true, cancelable: true }); document.dispatchEvent(g);
    const d = new MouseEvent('dblclick', { bubbles: true, cancelable: true }); c.dispatchEvent(d);
    return { canvasPrevented: e1.defaultPrevented, modalPrevented: e2.defaultPrevented, gesturePrevented: g.defaultPrevented, dblPrevented: d.defaultPrevented };
  });
  ok('touchmove on canvas prevented', S.synth.canvasPrevented === true, S.synth);
  ok('touchmove in modal allowed', S.synth.modalPrevented === false, S.synth);
  ok('gesturestart prevented', S.synth.gesturePrevented === true, S.synth);
  ok('dblclick prevented', S.synth.dblPrevented === true, S.synth);

  // 실제 터치로 캔버스 드래그 → 카메라 회전 + 페이지는 안 움직임
  S.az0 = +(await ev(page, () => __island.camAzimuth)).toFixed(3);
  await drag(240, 470, 120, 470);
  S.az1 = +(await ev(page, () => __island.camAzimuth)).toFixed(3);
  S.afterCanvasDrag = await ev(page, () => ({ scrollY: window.scrollY, docTop: document.scrollingElement.scrollTop, bodyTop: document.body.scrollTop, vvTop: window.visualViewport ? window.visualViewport.offsetTop : 0 }));
  // 위로 쓸어올리는(스크롤처럼 보이는) 터치 드래그
  await drag(200, 620, 200, 300, 12);
  S.afterVerticalDrag = await ev(page, () => ({ scrollY: window.scrollY, docTop: document.scrollingElement.scrollTop, bodyTop: document.body.scrollTop, vvTop: window.visualViewport ? window.visualViewport.offsetTop : 0 }));
  ok('camera rotated by touch drag', Math.abs(S.az1 - S.az0) > 0.1, [S.az0, S.az1]);
  ok('no page scroll after canvas drag', S.afterCanvasDrag.scrollY === 0 && S.afterCanvasDrag.docTop === 0 && S.afterCanvasDrag.vvTop === 0, S.afterCanvasDrag);
  ok('no page scroll after vertical drag', S.afterVerticalDrag.scrollY === 0 && S.afterVerticalDrag.docTop === 0 && S.afterVerticalDrag.vvTop === 0, S.afterVerticalDrag);

  // 모달 내부 스크롤은 계속 동작해야 한다
  await ev(page, () => __island.state.lastRaidNight = 9999);
  await page.tap('#btn-menu'); await page.waitForTimeout(650);
  S.modalOpen = await page.isVisible('#modal');
  S.modalMetrics0 = await ev(page, () => { const m = document.getElementById('modal'); return { sh: m.scrollHeight, ch: m.clientHeight, top: m.scrollTop, overflowY: getComputedStyle(m).overflowY, touchAction: getComputedStyle(m).touchAction }; });
  await drag(195, 720, 195, 320, 12);
  S.modalMetrics1 = await ev(page, () => { const m = document.getElementById('modal'); return { top: m.scrollTop, scrollY: window.scrollY, vvTop: window.visualViewport ? window.visualViewport.offsetTop : 0 }; });
  ok('modal scrollable content', S.modalMetrics0.sh > S.modalMetrics0.ch, S.modalMetrics0);
  // 드래그로 모달이 끝까지 스크롤되면 성공 (콘텐츠가 짧은 경우 끝값 = scrollHeight - clientHeight)
  const maxScroll = S.modalMetrics0.sh - S.modalMetrics0.ch;
  ok('modal touch scroll works', S.modalMetrics1.top > 0 && S.modalMetrics1.top <= maxScroll + 1, [S.modalMetrics1.top, maxScroll]);
  ok('page stays fixed while modal scrolls', S.modalMetrics1.scrollY === 0 && S.modalMetrics1.vvTop === 0, S.modalMetrics1);
  await shoot(page, 'v03_scroll_modal.png');
  S.overflow = await ev(page, () => document.documentElement.scrollWidth - window.innerWidth);
  S.overflowH = await ev(page, () => document.documentElement.scrollHeight - window.innerHeight);
  ok('no horizontal overflow (scroll test)', S.overflow === 0, S.overflow);
  ok('no vertical page overflow', S.overflowH === 0, S.overflowH);
  await ctx.close();
}

// ═══════════════════════════════════════════════════════════
//  2) DESKTOP 1280×900 — 성장 단계 · 숙련도 · 멧돼지 · 다중 엔딩
// ═══════════════════════════════════════════════════════════
async function runDesktop() {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 1, locale: 'ko-KR', timezoneId: 'Asia/Seoul' });
  const page = await open(ctx, 'desktop');
  const D = R.desktop;
  const log = (...a) => console.log('[D]', ...a);
  await ev(page, () => { __island.state.lastRaidNight = 9999; });
  D.stage0 = await ev(page, () => __island.stage);
  ok('starts at 표류자', D.stage0.name === '표류자' && D.stage0.index === 0, D.stage0);
  D.stageChip0 = await ev(page, () => document.getElementById('stage-chip').innerText.replace(/\s+/g, ' ').trim());
  ok('stage chip shows 표류자', D.stageChip0.includes('표류자'), D.stageChip0);

  // 성장 단계 모달
  await page.click('#stage-chip'); await page.waitForTimeout(500);
  D.stageModalTitle = await page.textContent('#modal-title');
  D.stageModalText = await ev(page, () => document.getElementById('modal-body').innerText);
  ok('stage modal opens', D.stageModalTitle === '성장 단계', D.stageModalTitle);
  ok('stage modal has no 해금 word and shows 열리는 것', !D.stageModalText.includes('해금'), D.stageModalText.slice(0, 120));
  ok('stage modal lists next stage checklist', D.stageModalText.includes('생존자') && D.stageModalText.includes('표류물 1개 열기') && D.stageModalText.includes('열리는 것'), D.stageModalText.slice(0, 120));
  await shoot(page, 'v03_desktop_stage_modal.png');
  await closeModal(page);

  // 건설 모달: 텃밭·봉화대 잠김
  await page.click('.mbtn[data-modal="build"]'); await page.waitForTimeout(500);
  D.buildLocked = await ev(page, () => ({ farmBtn: !!document.querySelector('[data-act="build:farm"]'), beaconBtn: !!document.querySelector('[data-act="build:beacon"]'), txt: document.getElementById('modal-body').innerText.includes('탐험가 단계') && !document.getElementById('modal-body').innerText.includes('해금') }));
  ok('farm & beacon locked at start (탐험가 단계 badge)', !D.buildLocked.farmBtn && !D.buildLocked.beaconBtn && D.buildLocked.txt, D.buildLocked);
  await shoot(page, 'v03_desktop_build_locked.png');
  await closeModal(page);

  // 목표 1: 표류물 열기 (실제 이동+Space)
  const dr = await ev(page, () => __island.drift);
  const dl = Math.hypot(dr.x, dr.z);
  await ev(page, ([x, z]) => __island.teleport(x, z), [dr.x * (1 - 2.2 / dl), dr.z * (1 - 2.2 / dl)]);
  await page.waitForTimeout(900);
  for (let i = 0; i < 4; i++) { await pressAction(page); await page.waitForTimeout(2300); if (await ev(page, () => __island.state.driftOpened > 0)) break; }
  D.driftOpened = await ev(page, () => __island.state.driftOpened);
  ok('drift opened', D.driftOpened >= 1, D.driftOpened);

  // 목표 2: 모닥불 (건설 흐름)
  await ev(page, () => { __island.give('wood', 80); __island.give('stone', 30); __island.give('leaf', 30); __island.give('rope', 12); __island.give('cloth', 8); __island.give('fiber', 16); __island.teleport(1.5, 8.0); });
  await page.waitForTimeout(600);
  D.bCampfire = await placeBuilding(page, 'campfire');
  ok('campfire placed', D.bCampfire.ok, D.bCampfire);
  await waitFor(page, () => __island.stage.index >= 1, 20000); // 성장 타이머(0.4 sim s)
  D.stage1 = await ev(page, () => __island.stage);
  D.toastsAfterStage1 = await ev(page, () => [...document.querySelectorAll('.toast')].map(t => t.textContent));
  ok('stage 1 생존자 reached via actions', D.stage1.index === 1 && D.stage1.name === '생존자', D.stage1);
  D.stageChip1 = await ev(page, () => document.getElementById('stage-chip').innerText.replace(/\s+/g, ' ').trim());
  ok('stage chip updated', D.stageChip1.includes('생존자'), D.stageChip1);

  // 텃밭 열림 확인 (단계 상승 토스트) + 건설
  await closeModal(page);
  await page.click('.mbtn[data-modal="build"]'); await page.waitForTimeout(500);
  D.farmBtnEnabled = await page.isEnabled('[data-act="build:farm"]').catch(() => false);
  await shoot(page, 'v03_desktop_build_unlocked.png');
  await closeModal(page);
  ok('farm unlocked after stage 1', D.farmBtnEnabled === true);
  ok('stage-up toast mentions 텃밭 unlock', D.toastsAfterStage1.some(t => t.includes('텃밭')), D.toastsAfterStage1);
  D.bFarm = await placeBuilding(page, 'farm');
  ok('farm placed', D.bFarm.ok, D.bFarm);
  await ev(page, () => __island.teleport(1.5, 9.5)); await page.waitForTimeout(500);

  // 목표 3~6: 쉼터, 작업대, 도구, 빗물 수집기
  D.bShelter = await placeBuilding(page, 'shelter');
  D.bBench = await placeBuilding(page, 'workbench');
  ok('shelter placed', D.bShelter.ok, D.bShelter);
  ok('bench placed', D.bBench.ok, D.bBench);
  const wb = (await ev(page, () => __island.buildingsInfo)).find(b => b.type === 'workbench');
  await ev(page, ([x, z]) => __island.teleport(x, z), [wb.x, wb.z + 2.2]); await page.waitForTimeout(600);
  await closeModal(page);
  await page.click('.mbtn[data-modal="craft"]'); await page.waitForTimeout(500);
  for (const r of ['axe', 'spear', 'rod', 'torch']) { await page.click(`[data-act="craft:${r}"]`); await page.waitForTimeout(450); }
  await closeModal(page);
  D.tools = await ev(page, () => __island.state.tools);
  ok('tools crafted', D.tools.axe && D.tools.spear && D.tools.rod && D.tools.torch, D.tools);
  D.bCollector = await placeBuilding(page, 'collector');
  ok('collector placed', D.bCollector.ok, D.bCollector);
  await waitFor(page, () => __island.state.goalIndex >= 6, 15000);
  await waitFor(page, () => __island.stage.index >= 2, 15000);
  D.goalIndex = await ev(page, () => __island.state.goalIndex);
  D.goalChips = await ev(page, () => document.getElementById('goal-chips').innerText.replace(/\s+/g, ' ').trim());
  D.goalText = await ev(page, () => document.getElementById('goal-text').innerText);
  ok('goal chain (6 intro goals) finished', D.goalIndex === 6, D.goalIndex);
  ok('ending panel appears on goal card', D.goalChips.includes('탈출') && D.goalChips.includes('구조') && D.goalChips.includes('낙원'), D.goalChips);
  D.stage2 = await ev(page, () => __island.stage);
  ok('stage 2 탐험가 reached', D.stage2.index === 2 && D.stage2.name === '탐험가', D.stage2);
  await shoot(page, 'v03_desktop_ending_panel.png');

  // 숙련도: 벌목 4xp + 통나무 타격 1회 → Lv.2
  await ev(page, () => { __island.state.mastery.chop = 4; });
  let logFound = null;
  for (const [tx, tz] of [[-2, 10], [6, 9], [8, 5], [-6, 7], [3, 11], [-9, 4], [4, 12]]) {
    await ev(page, ([x, z]) => __island.teleport(x, z), [tx, tz]); await page.waitForTimeout(400);
    logFound = await ev(page, () => __island.nodesNear.find(n => n.type === 'log') || null);
    if (logFound) break;
  }
  D.logFound = logFound;
  if (logFound) {
    for (const [ox, oz] of [[-1.3, 0], [0, 1.3], [1.3, 0], [0, -1.3], [0.95, 0.95], [-0.95, 0.95]]) {
      await ev(page, ([x, z]) => __island.teleport(x, z), [logFound.x + ox, logFound.z + oz]); await page.waitForTimeout(450);
      const t = await ev(page, () => __island.target);
      if (t && t.kind === 'node' && t.label === '통나무') break;
    }
    await equip(page, 'axe');
    await pressAction(page);
    await waitFor(page, () => __island.state.mastery.chop >= 5, 20000);
    D.masteryAfterChop = await ev(page, () => __island.mastery);
    ok('chop mastery level up to Lv.2', D.masteryAfterChop.chop.lv === 2, D.masteryAfterChop);
    ok('mastery xp incremented by chop', D.masteryAfterChop.chop.xp >= 5, D.masteryAfterChop);
  } else {
    fails.push('could not find log node for mastery test');
  }

  // ── 봉화대: 탐험가 단계 확인 + 건설
  await closeModal(page);
  await ev(page, () => { __island.give('wood', 60); __island.give('stone', 20); __island.give('cloth', 6); __island.give('rope', 8); __island.teleport(1.5, 8.0); });
  await page.waitForTimeout(600);
  D.bBeacon = await placeBuilding(page, 'beacon');
  ok('beacon placed', D.bBeacon.ok, D.bBeacon);
  // 낮에는 피울 수 없음
  await ev(page, () => __island.setHour(10.5)); await page.waitForTimeout(700);
  let tg = await teleportNearTarget(page, 'beacon');
  D.beaconDayTarget = tg;
  ok('beacon target found', tg && tg.verb.includes('봉화 피우기'), tg);
  await pressAction(page); await page.waitForTimeout(1500);
  D.beaconLitDay = await ev(page, () => !!__island.state.buildings.find(b => b.type === 'beacon' && b.lit));
  ok('beacon cannot be lit at daytime', D.beaconLitDay === false);
  // 밤에 피우기
  await ev(page, () => __island.setHour(21.4)); await page.waitForTimeout(900);
  await teleportNearTarget(page, 'beacon');
  await pressAction(page);
  await waitFor(page, () => !!__island.state.buildings.find(b => b.type === 'beacon' && b.lit), 20000);
  D.beaconLit = await ev(page, () => !!__island.state.buildings.find(b => b.type === 'beacon' && b.lit));
  ok('beacon lit at night', D.beaconLit === true);
  await page.waitForTimeout(600);
  await shoot(page, 'v03_desktop_beacon_night.png');
  // 다음 날 아침 → 구조선 도착
  D.dayBeforeShip = await ev(page, () => __island.nextDay());
  await waitFor(page, () => __island.state.rescueShip === 1, 8000);
  D.endingsAfterShip = await ev(page, () => __island.endings);
  D.goalChipsShip = await ev(page, () => document.getElementById('goal-chips').innerText.replace(/\s+/g, ' ').trim());
  ok('rescue ship arrives next morning (action-driven)', D.endingsAfterShip.rescueShip === 1, D.endingsAfterShip);
  ok('goal card shows ship arrival', D.goalChipsShip.includes('구조 도착'), D.goalChipsShip);
  await teleportNearTarget(page, 'beacon');
  D.rescueTarget = await ev(page, () => __island.target);
  ok('beacon target becomes rescue response', D.rescueTarget && D.rescueTarget.verb.includes('구조선에 응답'), D.rescueTarget);
  await pressAction(page);
  await waitModal(page, 15000);
  D.rescueModalTitle = await page.textContent('#modal-title');
  D.rescueChoices = await ev(page, () => [...document.querySelectorAll('#modal-body [data-act]')].map(b => b.dataset.act));
  ok('rescue choice modal (2 choices)', D.rescueModalTitle === '구조선 도착' && D.rescueChoices.includes('rescue-go') && D.rescueChoices.includes('rescue-stay'), D.rescueChoices);
  await shoot(page, 'v03_desktop_rescue_choice.png');
  // 먼저 '남기' 선택 → 엔딩 아님, 구조선 떠남
  await page.click('[data-act="rescue-stay"]');
  await waitModalHidden(page, 8000);
  D.afterRefuse = await ev(page, () => __island.endings);
  ok('refusing rescue does not grant an ending', D.afterRefuse.rescueShip === 0 && D.afterRefuse.rescue === 0, D.afterRefuse);
  // 다시 봉화 피우고 → 구조선 → '타고 떠나기' → 구조 엔딩
  await teleportNearTarget(page, 'beacon');
  await pressAction(page);
  await waitFor(page, () => !!__island.state.buildings.find(b => b.type === 'beacon' && b.lit), 25000);
  await ev(page, () => __island.nextDay());
  await waitFor(page, () => __island.state.rescueShip === 1, 8000);
  await teleportNearTarget(page, 'beacon');
  await pressAction(page);
  await waitModal(page, 15000);
  await page.click('[data-act="rescue-go"]');
  await waitFor(page, () => document.getElementById('modal-title').textContent === '구조 엔딩', 8000);
  D.rescueEndingTitle = await page.textContent('#modal-title');
  D.endingsAfterRescue = await ev(page, () => __island.endings);
  ok('rescue ending reached', D.rescueEndingTitle === '구조 엔딩' && D.endingsAfterRescue.rescue === 1, [D.rescueEndingTitle, D.endingsAfterRescue]);
  await shoot(page, 'v03_desktop_ending_rescue.png');
  await page.click('[data-act="continue"]');
  await waitModalHidden(page, 8000);

  // ── 밤의 위협: 멧돼지 — 창으로 격퇴 → 고기 → 굽기
  await ev(page, () => __island.setHour(21.6)); await page.waitForTimeout(800);
  await ev(page, () => __island.teleport(2.0, 12.8)); await page.waitForTimeout(500);
  await equip(page, 'spear');
  await ev(page, () => __island.spawnBoar({ x: 2.4, z: 9.6 }));
  await waitFor(page, () => { const t = __island.target; return t && t.kind === 'boar'; }, 10000).catch(() => {});
  D.boarSpawn = await ev(page, () => __island.boar);
  D.threatChipVisible = await page.isVisible('#threat-chip');
  D.boarTag = await ev(page, () => [...document.querySelectorAll('#labels .tag')].some(t => t.textContent.includes('멧돼지')));
  D.boarTargetWarn = await ev(page, () => __island.target);
  ok('boar spawned with threat chip', !!D.boarSpawn && D.threatChipVisible === true, D.boarSpawn);
  ok('boar world tag shown', D.boarTag === true);
  ok('boar target with spear (warn phase)', D.boarTargetWarn && D.boarTargetWarn.kind === 'boar' && D.boarTargetWarn.verb.includes('창'), D.boarTargetWarn);
  await shoot(page, 'v03_desktop_boar_night.png');
  await waitFor(page, () => { const b = __island.boar; return b && b.phase === 'approach'; }, 25000);
  const bp = await ev(page, () => __island.boar);
  await ev(page, ([x, z]) => __island.teleport(x, z), [bp.x, bp.z + 1.7]);
  await page.waitForTimeout(450);
  D.boarTarget = await ev(page, () => __island.target);
  ok('boar target with spear', D.boarTarget && D.boarTarget.kind === 'boar' && D.boarTarget.verb.includes('창'), D.boarTarget);
  const meat0 = await ev(page, () => __island.state.inv.meat || 0);
  const boars0 = await ev(page, () => __island.state.statsLife.boars || 0);
  await pressAction(page);
  await waitFor(page, n => (__island.state.statsLife.boars || 0) >= n, 15000, boars0 + 1);
  D.boarAfterSpear = await ev(page, () => ({ boar: __island.boar, meat: __island.state.inv.meat || 0, boars: __island.state.statsLife.boars || 0 }));
  ok('spear repels boar and drops 2 meat', D.boarAfterSpear.boars === boars0 + 1 && D.boarAfterSpear.meat === meat0 + 2, D.boarAfterSpear);
  ok('boar flees after repel', D.boarAfterSpear.boar === null || D.boarAfterSpear.boar.phase === 'flee', D.boarAfterSpear.boar);
  await ev(page, () => __island.removeBoar());
  await page.waitForTimeout(300);

  // 고기 굽기 (모닥불)
  D.cookTarget = await teleportNearTarget(page, 'campfire');
  ok('campfire offers meat cooking', D.cookTarget && D.cookTarget.verb.includes('멧돼지 고기 굽기'), D.cookTarget);
  const cm0 = await ev(page, () => __island.state.inv.cookedMeat || 0);
  await pressAction(page);
  await waitFor(page, n => (__island.state.inv.cookedMeat || 0) >= n, 15000, cm0 + 1);
  D.cookedMeat = await ev(page, () => ({ cookedMeat: __island.state.inv.cookedMeat || 0, cooked: __island.state.statsLife.cooked || 0, meat: __island.state.inv.meat || 0 }));
  ok('meat cooked at campfire', D.cookedMeat.cookedMeat === cm0 + 1 && D.cookedMeat.cooked >= 1, D.cookedMeat);
  // 구운 고기 먹기 (가방)
  await ev(page, () => { __island.state.stats.hunger = 20; });
  await page.click('.mbtn[data-modal="bag"]'); await page.waitForTimeout(500);
  await page.click('[data-act="eat:cookedMeat"]'); await page.waitForTimeout(400);
  D.hungerAfterMeat = await ev(page, () => Math.round(__island.state.stats.hunger));
  ok('cooked meat restores hunger', D.hungerAfterMeat >= 60, D.hungerAfterMeat);
  await closeModal(page);

  // 멧돼지 습격: 텃밭을 짓밟으면 다음 아침 수확 없음
  const farm = (await ev(page, () => __island.buildingsInfo)).find(b => b.type === 'farm');
  await ev(page, () => __island.teleport(1.5, 11.5)); await page.waitForTimeout(400);
  const berries0 = await ev(page, () => __island.state.inv.berry || 0);
  const harv0 = await ev(page, () => __island.state.statsLife.harvests || 0);
  await ev(page, ([x, z]) => __island.spawnBoar({ x, z, phase: 'approach' }), [farm.x + 2.6, farm.z]);
  await waitFor(page, () => { const f = __island.state.buildings.find(b => b.type === 'farm'); return f && f.ruinedDay > 0; }, 20000);
  D.afterRaid = await ev(page, () => ({ berry: __island.state.inv.berry || 0, boar: __island.boar, farm: __island.state.buildings.find(b => b.type === 'farm') }));
  ok('boar raids farm (ruined next morning)', D.afterRaid.farm && D.afterRaid.farm.ruinedDay > 0, D.afterRaid.farm);
  const dayNow = await ev(page, () => __island.state.day);
  ok('raid marks the next day as ruined', D.afterRaid.farm && D.afterRaid.farm.ruinedDay === dayNow + 1, [D.afterRaid.farm && D.afterRaid.farm.ruinedDay, dayNow]);
  await ev(page, () => __island.removeBoar());
  await ev(page, () => __island.nextDay()); await page.waitForTimeout(500);
  D.afterRuinedMorning = await ev(page, () => ({ berry: __island.state.inv.berry || 0, harvests: __island.state.statsLife.harvests || 0 }));
  ok('no harvest on ruined morning', D.afterRuinedMorning.berry === berries0 && D.afterRuinedMorning.harvests === harv0, [D.afterRuinedMorning, berries0, harv0]);
  await ev(page, () => __island.nextDay()); await page.waitForTimeout(500);
  D.afterNormalMorning = await ev(page, () => ({ berry: __island.state.inv.berry || 0, harvests: __island.state.statsLife.harvests || 0 }));
  ok('farm harvest resumes next morning (+2 berry)', D.afterNormalMorning.berry === berries0 + 2 && D.afterNormalMorning.harvests === harv0 + 1, D.afterNormalMorning);

  // 횃불로 쫓기 (고기 없음) + 맨손은 피해
  await ev(page, () => __island.setHour(21.5)); await page.waitForTimeout(700);
  await ev(page, () => __island.teleport(2.5, 11)); await page.waitForTimeout(400);
  await equip(page, 'torch');
  await ev(page, () => __island.spawnBoar());
  await waitFor(page, () => { const b = __island.boar; return b && b.phase === 'approach'; }, 25000);
  const bp2 = await ev(page, () => __island.boar);
  await ev(page, ([x, z]) => __island.teleport(x, z), [bp2.x + 1.6, bp2.z]); await page.waitForTimeout(450);
  D.torchTarget = await ev(page, () => __island.target);
  ok('boar target with torch', D.torchTarget && D.torchTarget.kind === 'boar' && D.torchTarget.verb.includes('횃불'), D.torchTarget);
  const meat1 = await ev(page, () => __island.state.inv.meat || 0);
  const boars1 = await ev(page, () => __island.state.statsLife.boars || 0);
  await pressAction(page);
  await waitFor(page, n => (__island.state.statsLife.boars || 0) >= n, 15000, boars1 + 1);
  D.afterTorch = await ev(page, () => ({ boars: __island.state.statsLife.boars || 0, meat: __island.state.inv.meat || 0 }));
  ok('torch repels boar without meat', D.afterTorch.boars === boars1 + 1 && D.afterTorch.meat === meat1, D.afterTorch);
  await ev(page, () => __island.removeBoar());
  // 맨손 → 들이받혀 체력 -12
  await equip(page, null);
  await ev(page, () => { __island.state.stats.health = 90; __island.teleport(2.5, 11); }); await page.waitForTimeout(400);
  await ev(page, () => __island.spawnBoar());
  await waitFor(page, () => { const b = __island.boar; return b && b.phase === 'approach'; }, 25000);
  const bp3 = await ev(page, () => __island.boar);
  await ev(page, ([x, z]) => __island.teleport(x, z), [bp3.x + 1.6, bp3.z]); await page.waitForTimeout(450);
  D.bareTarget = await ev(page, () => __island.target);
  await pressAction(page);
  await waitFor(page, () => __island.state.stats.health <= 80, 15000);
  D.healthAfterCharge = await ev(page, () => Math.round(__island.state.stats.health));
  ok('bare hand vs boar costs health', D.healthAfterCharge <= 80, [D.healthAfterCharge, D.bareTarget]);
  await ev(page, () => { __island.removeBoar(); __island.state.stats.health = 100; });

  // ── 개척자 단계 → 낙원 엔딩 (쉼터에서 결심)
  await ev(page, () => __island.checkStage()); await page.waitForTimeout(400);
  D.stage3 = await ev(page, () => __island.stage);
  ok('stage 3 개척자 reached (farm·rod·cooked·boar)', D.stage3.index === 3 && D.stage3.name === '개척자', D.stage3);
  D.paradiseReady = await ev(page, () => __island.endings.paradiseReady);
  ok('paradise choice unlocked', D.paradiseReady === true, D.paradiseReady);
  await closeModal(page);
  await ev(page, () => { const sh = __island.buildingsInfo.find(b => b.type === 'shelter'); __island.teleport(sh.x, sh.z + 2.6); });
  await page.waitForTimeout(700);
  await page.click('#btn-rest'); await page.waitForTimeout(600);
  D.restHasParadise = await page.isVisible('[data-act="paradise"]');
  ok('rest modal offers 낙원 결심', D.restHasParadise === true);
  await page.click('[data-act="paradise"]'); await page.waitForTimeout(500);
  D.paradiseConfirmTitle = await page.textContent('#modal-title');
  await shoot(page, 'v03_desktop_paradise_confirm.png');
  await page.click('[data-act="paradise-go"]');
  await waitFor(page, () => document.getElementById('modal-title').textContent === '낙원 엔딩', 8000);
  D.paradiseEndingTitle = await page.textContent('#modal-title');
  D.endingsAfterParadise = await ev(page, () => __island.endings);
  ok('paradise ending reached', D.paradiseEndingTitle === '낙원 엔딩' && D.endingsAfterParadise.paradise === 1, [D.paradiseEndingTitle, D.endingsAfterParadise]);
  await shoot(page, 'v03_desktop_ending_paradise.png');
  await page.click('[data-act="continue"]');
  await waitModalHidden(page, 8000);

  // 엔딩 도감/숙련도 표시 확인 (설정 → 성장 단계)
  await page.click('#btn-menu'); await page.waitForTimeout(600);
  D.menuText = await ev(page, () => document.getElementById('modal-body').innerText);
  ok('menu shows endings count', D.menuText.includes('2 / 3'), D.menuText.slice(0, 200));
  await page.click('[data-act="open-stage"]'); await page.waitForTimeout(600);
  D.stageModalEnd = await ev(page, () => document.getElementById('modal-body').innerText);
  ok('stage modal shows found endings', D.stageModalEnd.includes('발견한 엔딩 2/3'), D.stageModalEnd.slice(0, 200));
  await shoot(page, 'v03_desktop_stage_modal_late.png');
  await closeModal(page);

  // 저장 내용 확인
  D.saved = await ev(page, () => { const s = JSON.parse(localStorage.getItem('survival_island_3d_save_v2')); return { stage: s.stage, endings: s.endings, mastery: s.mastery, goalIndex: s.goalIndex, buildings: s.buildings.length }; });
  ok('save persists V0.3 fields', D.saved.stage >= 3 && D.saved.endings.rescue === 1 && D.saved.endings.paradise === 1, D.saved);
  D.overflow = await ev(page, () => document.documentElement.scrollWidth - window.innerWidth);
  ok('desktop no horizontal overflow', D.overflow === 0, D.overflow);
  await ctx.close();
}

// ═══════════════════════════════════════════════════════════
//  3) MOBILE 390×844 — V0.3 UI 실플레이 (단계 모달 · 멧돼지 · 엔딩)
// ═══════════════════════════════════════════════════════════
async function runMobile() {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: 'ko-KR', timezoneId: 'Asia/Seoul' });
  const page = await open(ctx, 'mobile');
  const M = R.mobile;
  const log = (...a) => console.log('[M]', ...a);
  await ev(page, () => { __island.state.lastRaidNight = 9999; });

  // 성장 단계 모달 (탭)
  await page.tap('#stage-chip'); await page.waitForTimeout(600);
  M.stageModal = await page.textContent('#modal-title');
  M.stageScroll = await ev(page, () => { const m = document.getElementById('modal'); return { sh: m.scrollHeight, ch: m.clientHeight }; });
  ok('mobile stage modal opens', M.stageModal === '성장 단계', M.stageModal);
  await shoot(page, 'v03_mobile_stage_modal.png');
  await closeModal(page);

  // 목표 완료 상태 만들기: 가짜 진행 대신 실제 건설로 단계 달성
  await ev(page, () => { __island.state.driftOpened = 1; __island.give('wood', 80); __island.give('stone', 40); __island.give('leaf', 30); __island.give('rope', 12); __island.give('cloth', 8); __island.give('fiber', 16); __island.teleport(1.5, 8.0); });
  await page.waitForTimeout(600);
  for (const t of ['campfire', 'shelter', 'workbench', 'collector', 'farm']) {
    const res = await placeBuilding(page, t);
    if (!res.ok) log('place failed', t, JSON.stringify(res));
    await ev(page, () => __island.teleport(1.5, 9.0)); await page.waitForTimeout(300);
  }
  await ev(page, () => { __island.state.tools.axe = true; __island.state.tools.spear = true; __island.state.tools.rod = true; __island.checkStage(); });
  await page.waitForTimeout(600);
  M.stageBeforeBeacon = await ev(page, () => __island.stage);
  { const res = await placeBuilding(page, 'beacon'); if (!res.ok) log('place failed beacon', JSON.stringify(res)); }
  await page.waitForTimeout(500);
  M.stage = await ev(page, () => __island.stage);
  M.types = await ev(page, () => __island.buildingTypes);
  ok('mobile built farm/beacon via UI', M.types.includes('farm') && M.types.includes('beacon'), M.types);
  ok('mobile stage >= 2', M.stage.index >= 2, M.stage);
  await shoot(page, 'v03_mobile_built.png');

  // 건설 모달 (모바일)
  await closeModal(page);
  await page.tap('.mbtn[data-modal="build"]'); await page.waitForTimeout(600);
  await shoot(page, 'v03_mobile_build_modal.png');
  M.buildModalOverflow = await ev(page, () => document.documentElement.scrollWidth - window.innerWidth);
  await closeModal(page);

  // 밤 + 멧돼지
  await ev(page, () => __island.setHour(21.5)); await page.waitForTimeout(1200);
  await ev(page, () => { __island.teleport(2.0, 12.8); __island.state.tools.spear = true; });
  await page.waitForTimeout(400);
  await page.tap('#hotbar .slot:nth-child(2)'); await page.waitForTimeout(400); // 창 장착
  M.equipped = await ev(page, () => __island.state.equipped);
  await ev(page, () => __island.spawnBoar({ x: 2.4, z: 9.6 }));
  await waitFor(page, () => { const t = __island.target; return t && t.kind === 'boar'; }, 10000).catch(() => {});
  M.threatChip = await page.isVisible('#threat-chip');
  M.clockBox = await ev(page, () => { const r = document.getElementById('clock').getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top), Math.round(r.right), Math.round(r.bottom)]; });
  M.boarTarget = await ev(page, () => __island.target);
  ok('mobile threat chip visible', M.threatChip === true, M.clockBox);
  ok('mobile boar target with spear', M.boarTarget && M.boarTarget.kind === 'boar' && M.boarTarget.verb.includes('창'), M.boarTarget);
  await shoot(page, 'v03_mobile_boar_night.png');
  await ev(page, () => __island.removeBoar());

  // 구조 엔딩 모달 (모바일 UI)
  await ev(page, () => { __island.state.rescueShip = 1; });
  await page.waitForTimeout(300);
  M.beaconTarget = await teleportNearTarget(page, 'beacon');
  await waitFor(page, () => !__island.busy, 12000).catch(() => {});
  await page.tap('#btn-action');
  await waitModal(page, 15000);
  M.rescueModal = await page.textContent('#modal-title');
  await shoot(page, 'v03_mobile_rescue_choice.png');
  ok('mobile rescue modal', M.rescueModal === '구조선 도착', M.rescueModal);
  await page.tap('[data-act="rescue-go"]');
  await waitFor(page, () => document.getElementById('modal-title').textContent === '구조 엔딩', 8000);
  M.endingModal = await page.textContent('#modal-title');
  await shoot(page, 'v03_mobile_ending_rescue.png');
  ok('mobile rescue ending', M.endingModal === '구조 엔딩', M.endingModal);
  await page.tap('[data-act="continue"]'); await page.waitForTimeout(500);

  // 엔딩 패널이 뜬 뒤 목표 카드와 토스트가 겹치지 않는지 박스 확인
  await ev(page, () => { __island.state.goalIndex = 6; __island.state.driftOpened = 2; }); // goalIndex 6 → 엔딩 패널
  await ev(page, () => __island.save()); await page.reload({ waitUntil: 'load' });
  await page.waitForFunction(() => window.__island && window.__island.ready, null, { timeout: 90000 });
  await page.waitForTimeout(1500);
  await ev(page, () => __island.toast ? 0 : 0);
  M.boxesEnding = await ev(page, () => {
    const g = document.getElementById('goal-card').getBoundingClientRect();
    const t = document.getElementById('toasts').getBoundingClientRect();
    return { goal: [Math.round(g.left), Math.round(g.top), Math.round(g.right), Math.round(g.bottom)], toastsTop: Math.round(t.top), goalChips: document.getElementById('goal-chips').innerText.replace(/\s+/g, ' ').trim() };
  });
  await shoot(page, 'v03_mobile_ending_panel.png');
  M.overflow = await ev(page, () => document.documentElement.scrollWidth - window.innerWidth);
  M.overflowH = await ev(page, () => document.documentElement.scrollHeight - window.innerHeight);
  ok('mobile no horizontal overflow', M.overflow === 0, M.overflow);
  ok('mobile no vertical overflow', M.overflowH === 0, M.overflowH);
  ok('ending panel chips on mobile', M.boxesEnding.goalChips.includes('탈출') && M.boxesEnding.goalChips.includes('낙원'), M.boxesEnding.goalChips);
  log('boxes', JSON.stringify(M.boxesEnding));
  await ctx.close();
}

// ═══════════════════════════════════════════════════════════
//  4) 구세이브(V0.2) 호환
// ═══════════════════════════════════════════════════════════
async function runCompat() {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 1, locale: 'ko-KR', timezoneId: 'Asia/Seoul' });
  const page = await open(ctx, 'compat');
  const C = R.compat;
  // V0.2 세이브 모양 (V0.3 필드 없음)
  C.loaded = await ev(page, () => {
    const old = {
      ver: 2, day: 7, hour: 9.5, weather: 'sunny',
      stats: { health: 88, hunger: 60, thirst: 55, stamina: 90, warmth: 70, sanity: 75 },
      inv: { wood: 14, stone: 6, leaf: 5, fiber: 3, rope: 2, cloth: 1, berry: 4, coconut: 2, fish: 1, cookedFish: 0, canned: 1, water: 2, bamboo: 0 },
      tools: { axe: true, spear: true, rod: false, torch: false }, equipped: 'axe', equippedAt: 0,
      buildings: [
        { type: 'campfire', x: 1.5, z: 5.5, rot: 0.2, stage: 1 },
        { type: 'shelter', x: 4.2, z: 7.25, rot: 0.1, stage: 1 },
        { type: 'raft', x: -23.7, z: 13.6, rot: 1.27, stage: 2 },
      ],
      nodes: null, drift: null, collector: {},
      hero: { x: 2, z: 10.6, rot: 3.14 },
      goalIndex: 8, driftOpened: 2, escaped: 0, muted: false, chosenGoal: null,
      statsLife: { chopped: 11, mined: 4, built: 3, days: 7 }, savedAt: 1700000000000,
    };
    localStorage.setItem('survival_island_3d_save_v2', JSON.stringify(old));
    return true;
  });
  await page.reload({ waitUntil: 'load' });
  await page.waitForFunction(() => window.__island && window.__island.ready, null, { timeout: 90000 });
  await page.waitForTimeout(1600);
  C.after = await ev(page, () => {
    const s = __island.state;
    return { day: s.day, goalIndex: s.goalIndex, stage: __island.stage, endings: __island.endings, mastery: __island.mastery, inv: { meat: s.inv.meat, cookedMeat: s.inv.cookedMeat, wood: s.inv.wood }, tools: s.tools, buildings: __island.buildingTypes, statsLife: s.statsLife, hero: __island.hero };
  });
  await shoot(page, 'v03_compat_old_save.png');
  ok('old save loads (day/hero/buildings kept)', C.after.day === 7 && C.after.buildings.includes('campfire') && C.after.buildings.includes('raft:2') && C.after.tools.axe === true, C.after);
  ok('old save goalIndex clamped to ending phase (6)', C.after.goalIndex === 6, C.after.goalIndex);
  ok('old save gets V0.3 defaults', typeof C.after.stage.index === 'number' && typeof C.after.endings.escape === 'number' && C.after.inv.meat === 0 && C.after.inv.cookedMeat === 0, C.after);
  ok('old save statsLife extended with defaults', C.after.statsLife.cooked === 0 && C.after.statsLife.harvests === 0 && C.after.statsLife.boars === 0, C.after.statsLife);
  // 구세이브에서도 정상 동작: 이동 + stage 재계산
  await page.keyboard.down('KeyW'); await page.waitForTimeout(900); await page.keyboard.up('KeyW'); await page.waitForTimeout(300);
  C.heroAfterMove = await ev(page, () => __island.hero);
  ok('old save still playable (moves)', Math.abs(C.heroAfterMove.z - C.after.hero.z) > 0.2, [C.after.hero, C.heroAfterMove]);
  // 구세이브에서도 다음 날 진행 (advanceDay) 에러 없음
  C.nextDay = await ev(page, () => __island.nextDay());
  await page.waitForTimeout(500);
  ok('old save advanceDay works', C.nextDay === 8, C.nextDay);
  C.overflow = await ev(page, () => document.documentElement.scrollWidth - window.innerWidth);
  await ctx.close();
}

try { if (ONLY === 'all' || ONLY === 'scroll') await runScroll(); } catch (e) { errors.push('[scroll-run] ' + e.message + '\n' + (e.stack || '').split('\n').slice(0, 4).join('\n')); }
try { if (ONLY === 'all' || ONLY === 'desktop') await runDesktop(); } catch (e) { errors.push('[desktop-run] ' + e.message + '\n' + (e.stack || '').split('\n').slice(0, 4).join('\n')); }
try { if (ONLY === 'all' || ONLY === 'mobile') await runMobile(); } catch (e) { errors.push('[mobile-run] ' + e.message + '\n' + (e.stack || '').split('\n').slice(0, 4).join('\n')); }
try { if (ONLY === 'all' || ONLY === 'compat') await runCompat(); } catch (e) { errors.push('[compat-run] ' + e.message + '\n' + (e.stack || '').split('\n').slice(0, 4).join('\n')); }

console.log('\n===== V0.3 REPORT =====');
console.log(JSON.stringify(R, null, 1));
console.log('\nFAILS (' + fails.length + '):', fails.length ? '\n - ' + fails.join('\n - ') : 'none');
console.log('\nERRORS (' + errors.length + '):', errors.length ? '\n' + errors.join('\n') : 'none');
console.log('\nRESULT:', fails.length === 0 && errors.length === 0 ? 'PASS' : 'FAIL');
await browser.close();
