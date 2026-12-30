// V0.7.1 검증 — P0 버그 3종(WebGL 실패 안내 · 표류물 중복 획득 · 저장 실패 오안내) · 모바일 소리(iOS audioSession·무음 WAV 언락·잠금 안내)
//              · 그래픽/UI 결함(동굴·폭포 · 난파선 · 라벨 겹침) · 버전 0.7.1
// 실행: tools/run.sh tests/test_v071.mjs [--base URL] [--out DIR] [--only all|webgl|desktop|ctx|mobile]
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
const R = { version: {}, webgl: {}, drift: {}, save: {}, audio: {}, scenery: {}, labels: {}, ctx: {}, mobile: {} };
const ok = (name, cond, detail) => { if (!cond) fails.push(`${name}${detail !== undefined ? ' :: ' + JSON.stringify(detail).slice(0, 420) : ''}`); };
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
  await page.waitForTimeout(800);
  return page;
}
async function reloadReady(page) {
  await page.reload({ waitUntil: 'load', timeout: 90000 });
  await page.waitForFunction(() => window.__island && window.__island.ready, null, { timeout: 90000 });
  await page.waitForTimeout(600);
}
const waitUntil = async (page, fn, a, t = 15000) => { try { await page.waitForFunction(fn, a, { timeout: t, polling: 80 }); return true; } catch (e) { return false; } };
const frames = async (page, n = 3) => {
  const f0 = await ev(page, () => __island.frameNo);
  await waitUntil(page, a => __island.frameNo >= a[0] + a[1], [f0, n], 15000);
};
const waitModal = (page, t = 10000) => page.waitForFunction(() => !document.getElementById('modal-backdrop').classList.contains('hidden'), null, { timeout: t, polling: 100 });
const waitModalHidden = (page, t = 10000) => page.waitForFunction(() => document.getElementById('modal-backdrop').classList.contains('hidden'), null, { timeout: t, polling: 100 });
const closeModalIfOpen = async (page) => { if (await ev(page, () => __island.modalKind)) { await page.click('#modal-close'); await waitModalHidden(page).catch(() => {}); await frames(page, 2); return true; } return false; };
const snapInv = page => ev(page, () => { const i = __island.state.inv; return { wood: i.wood, stone: i.stone, leaf: i.leaf, fiber: i.fiber, rope: i.rope, cloth: i.cloth, berry: i.berry, coconut: i.coconut, fish: i.fish, canned: i.canned, purifiedWater: i.purifiedWater, ore: i.ore, clue: i.clue }; });
const SAVE_KEY = 'survival_island_3d_save_v2';
// 표류물 옆(섬 안쪽 + 접선 오프셋)으로 옮겨가 표류물 타깃을 잡는다 — 난파선 등 다른 타깃과 겹치는 자리를 피한다
async function standAtDrift(page) {
  const dr = await ev(page, () => __island.drift);
  if (!dr || !dr.active) return null;
  const dl = Math.hypot(dr.x, dr.z) || 1;
  const ux = -dr.x / dl, uz = -dr.z / dl;     // 섬 안쪽 방향
  const px = -uz, pz = ux;                    // 접선 방향
  for (const [a, b] of [[1.8, 0], [1.6, 0], [2.0, 0], [1.8, 0.9], [1.8, -0.9], [1.6, 1.3], [1.6, -1.3], [2.0, 0.9], [2.0, -0.9], [2.2, 0], [1.4, 0]]) {
    await ev(page, ([x, z]) => __island.teleport(x, z), [dr.x + ux * a + px * b, dr.z + uz * a + pz * b]);
    await frames(page, 3);
    const t = await ev(page, () => __island.target);
    if (t && t.kind === 'drift') return t;
  }
  return null;
}

// iOS 17+ navigator.audioSession 모킹 (Chromium 에는 없다) — type 대입을 기록한다
const AUDIO_SESSION_MOCK = () => {
  try {
    const st = { type: 'auto', sets: 0 };
    const obj = { get type() { return st.type; }, set type(v) { st.sets++; st.type = v; } };
    Object.defineProperty(navigator, 'audioSession', { configurable: true, get() { return obj; } });
    window.__audioSession = st;
  } catch (e) { /* noop */ }
};

// ═══════════════════════════════════════════════════════════════
//  1) WEBGL — WebGL 비활성 모킹 시 로딩 종료 + 오류 안내 + 다시 시도
// ═══════════════════════════════════════════════════════════════
async function runWebgl() {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 1, locale: 'ko-KR', timezoneId: 'Asia/Seoul' });
  await ctx.addInitScript(() => {
    const orig = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, ...rest) {
      if (/webgl/i.test(String(type))) return null;   // WebGL 비활성/미지원 기기 모킹
      return orig.call(this, type, ...rest);
    };
  });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', e => errs.push(e.message));
  page.on('console', m => {
    if (m.type() !== 'error') return;
    // THREE.WebGLRenderer 가 실패 직전에 남기는 표준 로그 (우리가 잡아서 안내 화면을 띄움)
    if (/THREE\.WebGLRenderer: Error creating WebGL context/.test(m.text())) return;
    errs.push('[console] ' + m.text());
  });
  await page.goto(BASE, { waitUntil: 'load', timeout: 90000 });
  const shown = await waitUntil(page, () => { const g = document.getElementById('glerr'); return g && !g.classList.contains('hidden'); }, null, 15000);
  await page.waitForTimeout(800);   // 로딩 화면 페이드 아웃·제거 대기
  const info = await ev(page, () => ({
    glerr: !!document.getElementById('glerr') && !document.getElementById('glerr').classList.contains('hidden'),
    glerrCount: document.querySelectorAll('#glerr').length,
    loadingGone: !document.getElementById('loading'),
    loadingMsg: '',
    title: (document.querySelector('#glerr h2') || {}).textContent || '',
    msg: (document.getElementById('glerr-msg') || {}).textContent || '',
    tips: [...document.querySelectorAll('#glerr-tips li')].map(x => x.textContent.trim()),
    retry: (() => { const b = document.getElementById('glerr-retry'); if (!b) return null; const r = b.getBoundingClientRect(); return { text: b.textContent.trim(), w: Math.round(r.width), h: Math.round(r.height), visible: r.width > 0 && r.height > 0 && getComputedStyle(b).display !== 'none' }; })(),
    boot: window.__islandBoot || null,
    islandReady: !!(window.__island && window.__island.ready),
    canvases: document.querySelectorAll('canvas').length,
    bodyText: document.body.innerText.slice(0, 600),
  }));
  R.webgl.first = info;
  console.log('[W] first', JSON.stringify({ shown, loadingGone: info.loadingGone, title: info.title, msg: info.msg.slice(0, 50), tips: info.tips.length, retry: info.retry, boot: info.boot, islandReady: info.islandReady }));
  ok('WebGL 실패: 로딩 화면이 끝난다 (#loading 제거)', shown && info.loadingGone === true, { shown, loadingGone: info.loadingGone });
  ok('WebGL 실패: 오류 화면에 원인 안내(제목·WebGL 문구·해결 팁 3개 이상)', info.glerr && info.title.includes('3D 화면을 시작할 수 없어요') && /WebGL/.test(info.msg) && /하드웨어 가속/.test(info.msg) && info.tips.length >= 3, info);
  ok('WebGL 실패: 다시 시도 버튼이 보인다', !!info.retry && info.retry.visible && info.retry.text.includes('다시 시도'), info.retry);
  ok('WebGL 실패: 게임이 반쯤 부팅되지 않는다 (__island 없음 · __islandBoot.failed=webgl)', info.islandReady === false && info.boot && info.boot.failed === 'webgl' && info.glerrCount === 1, info.boot);
  ok('WebGL 실패: 페이지 오류 없음(우리 스크립트의 예외 없음)', errs.length === 0, errs);

  // 다시 시도 → 새로고침 → 같은 오류 화면이 하나만 다시 뜬다 (씬·리스너 중복 없음)
  await Promise.all([
    page.waitForNavigation({ waitUntil: 'load', timeout: 40000 }).catch(() => null),
    page.click('#glerr-retry'),
  ]);
  await page.waitForFunction(() => { const g = document.getElementById('glerr'); return g && !g.classList.contains('hidden'); }, null, { timeout: 20000 });
  await page.waitForTimeout(700);
  const after = await ev(page, () => ({
    glerrCount: document.querySelectorAll('#glerr').length,
    boot: window.__islandBoot || null,
    loadingGone: !document.getElementById('loading'),
    canvases: document.querySelectorAll('canvas').length,
    islandReady: !!(window.__island && window.__island.ready),
  }));
  R.webgl.afterRetry = after;
  console.log('[W] after retry', JSON.stringify(after));
  ok('다시 시도: 새로고침 후 오류 화면 1개만 · 재시도 횟수 2 · 캔버스 중복 없음 (씬+미니맵 2개 그대로)', after.glerrCount === 1 && after.boot && after.boot.attempts === 2 && after.canvases === info.canvases && after.canvases === 2 && after.loadingGone === true && after.islandReady === false, after);
  ok('다시 시도 후에도 페이지 오류 없음', errs.length === 0, errs);
  await ctx.close();
}

// ═══════════════════════════════════════════════════════════════
//  2) DESKTOP — 버전 · 표류물 중복 방지 · 저장 실패 · 오디오 · 그래픽 · 라벨
// ═══════════════════════════════════════════════════════════════
async function runDesktop() {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 1, locale: 'ko-KR', timezoneId: 'Asia/Seoul' });
  await ctx.addInitScript(AUDIO_SESSION_MOCK);
  const page = await open(ctx, 'desktop');
  const log = (...a) => console.log('[D]', ...a);
  await ev(page, () => localStorage.clear());
  await reloadReady(page);

  // ── 버전 0.7.1 ──
  R.version.app = await ev(page, () => __island.version);
  R.version.schema = await ev(page, () => __island.schemaVersion);
  ok('version is 0.7.1 (schemaVersion 3)', R.version.app === '0.7.1' && R.version.schema === 3, R.version);
  await page.click('#btn-menu'); await waitModal(page); await page.waitForTimeout(200);
  const menuBody = await ev(page, () => document.getElementById('modal-body').innerText);
  await page.click('#modal-close'); await waitModalHidden(page);
  ok('settings menu shows V0.7.1', menuBody.includes('V0.7.1') && menuBody.includes('schemaVersion 3'), menuBody.slice(-200));
  // 캐시 버스팅 쿼리 (index.html · 모듈 import)
  const cacheBust = await ev(page, () => ({
    script: [...document.scripts].filter(s => s.type === 'module').map(s => s.src),
  }));
  ok('index.html module script carries ?v=0.7.1 cache-busting query', cacheBust.script.length === 1 && /game\.js\?v=0\.7\.1$/.test(cacheBust.script[0]), cacheBust);
  R.version.cacheBust = cacheBust;

  // ── 표류물 중복 획득 방지 ──
  const d0 = await ev(page, () => ({ drift: __island.drift, ds: __island.driftState, day: __island.state.day }));
  log('drift init', JSON.stringify(d0));
  ok('fresh DAY 1: one active drift with saved state (day 1, active 1)', !!d0.drift && d0.drift.active === true && d0.ds.saved && d0.ds.saved.day === 1 && d0.ds.saved.active === 1, d0);
  if (d0.drift) {
    const tgt2 = await standAtDrift(page);
    log('drift target', JSON.stringify(tgt2));
    ok('standing at drift targets 표류물', !!tgt2 && tgt2.kind === 'drift', tgt2);
    const invBefore = await snapInv(page);
    await page.keyboard.press('Space');
    const opened = await waitUntil(page, () => __island.state.driftOpened >= 1, null, 15000);
    await frames(page, 2);
    const afterOpen = await ev(page, () => ({ ds: __island.driftState, opened: __island.state.driftOpened, inv: __island.state.inv }));
    const invAfter = await snapInv(page);
    R.drift.open = { opened, afterOpen: afterOpen.ds, openedCount: afterOpen.opened, invAfter };
    log('drift opened', JSON.stringify({ opened, ds: afterOpen.ds, openedCount: afterOpen.opened }));
    ok('drift opens (driftOpened 1) and state.drift is marked opened today (active 0, openedDay=day)', opened && afterOpen.opened === 1 && afterOpen.ds.runtime && afterOpen.ds.runtime.active === false && afterOpen.ds.saved.active === 0 && afterOpen.ds.saved.day === d0.day && afterOpen.ds.saved.openedDay === d0.day, afterOpen.ds);
    ok('drift opening grants loot (inventory changed)', JSON.stringify(invBefore) !== JSON.stringify(invAfter), { invBefore, invAfter });

    // 새로고침 5회 — 재스폰·보상 중복·driftOpened 증가 0회
    const reloads = [];
    for (let i = 0; i < 5; i++) {
      await reloadReady(page);
      reloads.push(await ev(page, () => ({ drift: __island.drift, ds: __island.driftState, opened: __island.state.driftOpened, inv: __island.state.inv, day: __island.state.day })));
    }
    R.drift.reloads = reloads.map(r => ({ drift: r.drift, saved: r.ds.saved, opened: r.opened, day: r.day }));
    log('drift reloads', JSON.stringify(R.drift.reloads.slice(0, 2)));
    ok('reload x5 after opening: no drift respawns (runtime null, saved.active 0) every time', reloads.every(r => r.drift === null && r.ds.saved && r.ds.saved.active === 0 && r.ds.saved.day === r.day), R.drift.reloads);
    ok('reload x5: driftOpened stays 1 and inventory unchanged (no duplicate loot)', reloads.every(r => r.opened === 1) && reloads.every(r => JSON.stringify(r.inv) === JSON.stringify(afterOpen.inv)), { opened: reloads.map(r => r.opened) });

    // 다음 날 아침(day 변경) — 새 표류물이 딱 1개 생성
    const nd = await ev(page, () => { const d = __island.nextDay(); return { d, drift: __island.drift, ds: __island.driftState, opened: __island.state.driftOpened, day: __island.state.day }; });
    await page.waitForTimeout(400); await closeModalIfOpen(page); await frames(page, 3);
    const ndAfter = await ev(page, () => ({ drift: __island.drift, ds: __island.driftState, opened: __island.state.driftOpened, day: __island.state.day }));
    R.drift.nextDay = { nd, ndAfter };
    log('nextDay drift', JSON.stringify({ day: ndAfter.day, drift: ndAfter.drift, saved: ndAfter.ds.saved }));
    ok('next day (day 2): exactly one new drift spawns (runtime active, saved day 2 active 1), driftOpened still 1', ndAfter.day === 2 && ndAfter.drift && ndAfter.drift.active === true && ndAfter.ds.saved.day === 2 && ndAfter.ds.saved.active === 1 && ndAfter.opened === 1, ndAfter);
    // 날이 바뀐 뒤 아직 안 연 표류물은 새로고침해도 같은 위치·종류 유지 (새로 만들지 않음)
    const posBefore = { x: ndAfter.drift.x, z: ndAfter.drift.z, variant: ndAfter.drift.variant };
    await reloadReady(page);
    const keep1 = await ev(page, () => ({ drift: __island.drift, ds: __island.driftState }));
    await reloadReady(page);
    const keep2 = await ev(page, () => ({ drift: __island.drift, ds: __island.driftState }));
    R.drift.keep = { posBefore, keep1: keep1.drift, keep2: keep2.drift };
    log('unopened drift kept', JSON.stringify({ posBefore, k1: keep1.drift, k2: keep2.drift }));
    ok('unopened drift keeps position & variant across reloads (no re-roll)', !!keep1.drift && !!keep2.drift && keep1.drift.active && keep2.drift.active && keep1.drift.x === posBefore.x && keep1.drift.z === posBefore.z && keep1.drift.variant === posBefore.variant && keep2.drift.x === posBefore.x && keep2.drift.variant === posBefore.variant, { posBefore, k1: keep1.drift, k2: keep2.drift });

    // DAY 2 표류물 열기 → driftOpened 2, 다시 새로고침해도 재스폰 없음
    await closeModalIfOpen(page);
    if (keep2.drift) {
      const t2 = await standAtDrift(page);
      ok('day 2 drift can be targeted at its kept position', !!t2 && t2.kind === 'drift', t2);
      await page.keyboard.press('Space');
      const opened2 = await waitUntil(page, () => __island.state.driftOpened >= 2, null, 15000);
      await frames(page, 2);
      await reloadReady(page);
      const after2 = await ev(page, () => ({ drift: __island.drift, ds: __island.driftState, opened: __island.state.driftOpened }));
      R.drift.day2Open = { opened2, after2 };
      log('day2 open', JSON.stringify(after2));
      ok('day 2 drift opens (driftOpened 2); reload afterwards has no respawn', opened2 && after2.opened === 2 && after2.drift === null && after2.ds.saved.active === 0 && after2.ds.saved.day === 2, after2);
    }
  }

  // ── 저장 실패에도 성공 안내 방지 ──
  await closeModalIfOpen(page);
  await ev(page, () => { __island.save(); document.querySelectorAll('.toast').forEach(t => t.remove()); });
  const beforeSave = await ev(page, () => ({ raw: localStorage.getItem('survival_island_3d_save_v2'), last: __island.lastSave, savedAt: __island.state.savedAt }));
  await ev(page, () => {
    window.__origSetItem = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k, v) {
      if (k === 'survival_island_3d_save_v2') { const e = new DOMException('quota', 'QuotaExceededError'); throw e; }
      return window.__origSetItem.call(this, k, v);
    };
    document.querySelectorAll('.toast').forEach(t => t.remove());
  });
  await page.click('#btn-menu'); await waitModal(page); await page.waitForTimeout(200);
  await page.click('[data-act="save"]');
  await page.waitForTimeout(450);
  const failInfo = await ev(page, () => ({
    toasts: [...document.querySelectorAll('.toast')].map(t => t.textContent),
    last: __island.lastSave,
    savedAt: __island.state.savedAt,
    raw: localStorage.getItem('survival_island_3d_save_v2'),
    modal: __island.modalKind,
  }));
  R.save.fail = { toasts: failInfo.toasts, last: failInfo.last, savedAt: failInfo.savedAt, rawSame: failInfo.raw === beforeSave.raw, modal: failInfo.modal };
  log('save fail', JSON.stringify(R.save.fail));
  ok("save failure: '저장했어요' toast NEVER appears", !failInfo.toasts.some(t => t.includes('저장했어요')), failInfo.toasts);
  ok('save failure: 안내 토스트가 뜬다 (저장하지 못했어요 · 공간 부족/비공개 모드 · JSON 내보내기 백업 안내)', failInfo.toasts.some(t => t.includes('저장하지 못했어요') && t.includes('공간') && t.includes('내보내기') && t.includes('JSON')), failInfo.toasts);
  ok('save failure: lastSave.okAt not updated, failCount +1, in-memory savedAt rolled back', failInfo.last.okAt === beforeSave.last.okAt && failInfo.last.failCount > beforeSave.last.failCount && failInfo.savedAt === beforeSave.savedAt, { before: beforeSave.last, after: failInfo.last, savedAt: failInfo.savedAt });
  ok('save failure: existing saved payload preserved byte-for-byte', failInfo.raw === beforeSave.raw && failInfo.raw !== null, { same: failInfo.raw === beforeSave.raw });
  // 실패한 저장은 __island.save() 도 false 를 반환
  const retFalse = await ev(page, () => __island.save());
  ok('save() returns false on failure', retFalse === false, retFalse);
  // 복구 → 수동 저장 성공 시에만 성공 안내
  await ev(page, () => { Storage.prototype.setItem = window.__origSetItem; document.querySelectorAll('.toast').forEach(t => t.remove()); });
  await page.click('[data-act="save"]');
  await page.waitForTimeout(450);
  const okInfo = await ev(page, () => ({ toasts: [...document.querySelectorAll('.toast')].map(t => t.textContent), last: __island.lastSave, savedAt: __island.state.savedAt, raw: localStorage.getItem('survival_island_3d_save_v2') }));
  R.save.recovered = { toasts: okInfo.toasts, last: okInfo.last, savedAtOk: JSON.parse(okInfo.raw || '{}').savedAt === okInfo.last.okAt };
  log('save recovered', JSON.stringify(R.save.recovered));
  ok("after storage recovers: manual save shows '저장했어요 💾' and updates last save time", okInfo.toasts.some(t => t.includes('저장했어요')) && okInfo.last.okAt > beforeSave.last.okAt && okInfo.last.okAt === okInfo.savedAt && JSON.parse(okInfo.raw || '{}').savedAt === okInfo.last.okAt, okInfo.last);
  await page.click('#modal-close'); await waitModalHidden(page);

  // ── 오디오 (데스크톱) — audioSession 분기 · resume 호출 · PCM 출력 ──
  // (이 페이지는 이미 여러 번 클릭해 오디오가 켜진 상태 → 새 페이지에서 첫 제스처부터 확인)
  {
    const p2 = await ctx.newPage();
    watch(p2, 'audio');
    await p2.goto(BASE, { waitUntil: 'load', timeout: 90000 });
    await p2.waitForFunction(() => window.__island && window.__island.ready, null, { timeout: 90000 });
    await p2.waitForTimeout(700);
    const before = await ev(p2, () => ({ audio: __island.audio, nav: navigator.audioSession ? navigator.audioSession.type : null, sets: window.__audioSession ? window.__audioSession.sets : null }));
    ok('desktop: no AudioContext before any gesture', before.audio === null, before);
    await p2.mouse.click(640, 450);
    const running = await waitUntil(p2, () => __island.audio && __island.audio.state === 'running', null, 8000);
    await frames(p2, 12);
    await p2.waitForTimeout(250);
    const a1 = await ev(p2, () => ({ a: __island.audio, nav: navigator.audioSession ? navigator.audioSession.type : null, sets: window.__audioSession ? window.__audioSession.sets : null }));
    R.audio.desktop = { before: { nav: before.nav }, running, nav: a1.nav, sets: a1.sets, state: a1.a && a1.a.state, unlocked: a1.a && a1.a.unlocked, sessionType: a1.a && a1.a.sessionType, resumeCalls: a1.a && a1.a.resumeCalls, level: a1.a && a1.a.level, rmsHold: a1.a && a1.a.rmsHold, peakHold: a1.a && a1.a.peakHold, silentEl: a1.a && a1.a.silentEl };
    log('audio desktop', JSON.stringify(R.audio.desktop));
    ok('desktop click: AudioContext running, unlocked, resume called', running && a1.a && a1.a.state === 'running' && a1.a.unlocked === true && a1.a.resumeCalls >= 1, a1.a && { state: a1.a.state, unlocked: a1.a.unlocked, resumeCalls: a1.a.resumeCalls });
    ok('desktop: navigator.audioSession.type set to playback (session branch)', a1.nav === 'playback' && a1.a.sessionType === 'playback' && a1.sets >= 1, { nav: a1.nav, sets: a1.sets });
    ok('desktop: real PCM output non-zero (AnalyserNode rms > 0, peak > 0)', a1.a.level.rms > 0.0005 && a1.a.level.peak > 0.002 && a1.a.rmsHold > 0.0005 && a1.a.peakHold > 0.002, a1.a && { level: a1.a.level, rmsHold: a1.a.rmsHold, peakHold: a1.a.peakHold });
    ok('desktop: no iOS silent <audio> element created', a1.a.silentEl === false, a1.a.silentEl);
    // resume() 호출 경로: suspend → 안내 표시 → 안내 탭 → 다시 running
    await ev(p2, () => __island.audioSuspend());
    const suspended = await waitUntil(p2, () => __island.audio && __island.audio.state !== 'running', null, 5000);
    const hintShown = await waitUntil(p2, () => __island.audioHint.visible === true, null, 5000);
    const hint = await ev(p2, () => ({ hint: __island.audioHint, state: __island.audio && __island.audio.state, rect: (() => { const e = document.getElementById('sound-hint'); const r = e.getBoundingClientRect(); return { l: Math.round(r.left), t: Math.round(r.top), r: Math.round(r.right), b: Math.round(r.bottom), vw: innerWidth }; })(), mute: (() => { const r = document.getElementById('btn-mute').getBoundingClientRect(); return { l: Math.round(r.left), t: Math.round(r.top), r: Math.round(r.right), b: Math.round(r.bottom) }; })(), sys: (() => { const r = document.getElementById('sys-buttons').getBoundingClientRect(); return { l: Math.round(r.left), t: Math.round(r.top), r: Math.round(r.right), b: Math.round(r.bottom) }; })() }));
    const rc0 = await ev(p2, () => __island.audio.resumeCalls);
    await p2.click('#sound-hint');
    const resumed = await waitUntil(p2, () => __island.audio && __island.audio.state === 'running', null, 8000);
    const hintHidden = await waitUntil(p2, () => __island.audioHint.visible === false, null, 5000);
    await frames(p2, 8);
    const rc1 = await ev(p2, () => __island.audio.resumeCalls);
    R.audio.hint = { suspended, hintShown, hint, resumed, hintHidden, rc0, rc1 };
    log('audio hint', JSON.stringify({ suspended, hintShown, resumed, hintHidden, rc0, rc1, rect: hint.rect, mute: hint.mute }));
    ok('locked audio (suspended): hint appears next to mute button with tap instruction', suspended && hintShown && hint.hint.text.includes('소리') && hint.hint.text.includes('탭'), hint);
    ok('hint sits next to the top mute button row inside the viewport', hint.rect.r <= hint.rect.vw + 1 && Math.abs(hint.rect.r - hint.sys.r) <= 12 && hint.rect.t >= hint.sys.t && hint.rect.t - hint.sys.b <= 90, { hint: hint.rect, mute: hint.mute, sys: hint.sys });
    ok('tapping the hint calls resume() and unblocks audio (running, hint hidden)', resumed && hintHidden && rc1 > rc0, { resumed, hintHidden, rc0, rc1 });
    // visibilitychange 로 복귀할 때도 오디오 세션·resume 을 다시 잡는다
    const vc = await ev(p2, () => { const before = __island.audio.resumeCalls; document.dispatchEvent(new Event('visibilitychange')); return { before, after: __island.audio.resumeCalls, vis: document.visibilityState }; });
    R.audio.visibility = vc;
    ok('visibilitychange(visible) re-applies audio resume/session on return', vc.after > vc.before, vc);
    // 음소거 버튼: muted 상태 반영·복원
    await p2.click('#btn-mute'); await p2.waitForTimeout(350);
    const muted = await ev(p2, () => ({ muted: __island.audio.muted, master: __island.audio.master, savedMuted: __island.state.muted, icon: document.querySelector('#btn-mute use').getAttribute('href') }));
    await p2.click('#btn-mute'); await p2.waitForTimeout(450);
    const unmuted = await ev(p2, () => ({ muted: __island.audio.muted, master: __island.audio.master, savedMuted: __island.state.muted, icon: document.querySelector('#btn-mute use').getAttribute('href') }));
    R.audio.mute = { muted, unmuted };
    log('audio mute', JSON.stringify(R.audio.mute));
    ok('mute button: mutes (master→~0, icon mute, saved), then unmutes (master→~0.85, icon sound)', muted.muted === true && muted.master < 0.05 && muted.savedMuted === true && muted.icon === '#i-mute' && unmuted.muted === false && unmuted.master > 0.8 && unmuted.savedMuted === false && unmuted.icon === '#i-sound', { muted, unmuted });
    await p2.close();
  }

  // ── 그래픽: 동굴·폭포·난파선 ──
  const sc = await ev(page, () => __island.scenery);
  R.scenery = sc;
  log('scenery', JSON.stringify(sc));
  const wf = sc.waterfall;
  ok('waterfall: bottom reaches below pond water surface and lands inside the pond', !!wf && wf.bottomY < sc.pond.waterY && wf.bottomZ > sc.pond.z - sc.pond.r && Math.hypot(wf.bottomZ - sc.pond.z) < sc.pond.r && wf.topY >= 7.5 && wf.topZ <= -12, { wf, pond: sc.pond });
  ok('waterfall: splash sits on the plunge point inside the pond + 2 foam rings + richer mist (≥60)', !!wf && Math.hypot(wf.splashZ - sc.pond.z) < sc.pond.r && wf.foamRings >= 2 && wf.mistN >= 60, wf);
  ok('cave: framed by rim stones (≥8) + deep tunnel + warm glow + inner detail (≥30 meshes)', sc.cave.tunnel === true && sc.cave.rimStones >= 8 && sc.cave.warmLight === true && sc.cave.meshes >= 30, sc.cave);
  ok('shipwreck: bigger, detailed model (≥40 meshes, length ≥ 7m, height ≥ 4.5m)', sc.wreck.meshes >= 40 && sc.wreck.length >= 7 && sc.wreck.height >= 4.5, sc.wreck);

  // ── 라벨 겹침 정리 (캠프 · 난파선) ──
  await ev(page, () => {
    const s = __island.state;
    s.day = 4; s.hour = 13.5; s.stage = 3;
    s.buildings = [
      { type: 'shelter', x: -1.6, z: 5.2, rot: 0.2, stage: 1, level: 2 },
      { type: 'campfire', x: 1.1, z: 4.7, rot: 0.0, stage: 1, level: 2 },
      { type: 'workbench', x: 0.5, z: 2.6, rot: 0.4, stage: 1, level: 1 },
      { type: 'collector', x: 4.4, z: 2.6, rot: 0.1, stage: 1, level: 2 },
      { type: 'farm', x: -2.2, z: 9.2, rot: 0.1, stage: 1, level: 2 },
    ];
    __island.save();
  });
  await reloadReady(page);
  await ev(page, () => { const s = __island.state; s.hour = 13.5; s.stats.stamina = 100; __island.teleport(1.4, 7.4); __island.setCameraAzimuth(0.3, 0.82, 22); });
  await frames(page, 6);
  await closeModalIfOpen(page);
  const liCamp = await ev(page, () => __island.labelsInfo);
  R.labels.camp = { total: liCamp.total, shown: liCamp.shown, hidden: liCamp.hidden, overlaps: liCamp.overlaps, pairs: liCamp.pairs, texts: liCamp.labels.map(l => l.text) };
  log('labels camp', JSON.stringify(R.labels.camp));
  ok('camp labels: zero overlapping labels', liCamp.overlaps === 0, liCamp.pairs);
  ok('camp labels: all 5 building names + pond label shown', ['견고한 오두막', '작업대', '화덕', '대형 정수 수집기', '풍요로운 텃밭'].every(n => liCamp.labels.some(l => l.text.includes(n) && !l.compact)) && liCamp.labels.some(l => l.text.includes('연못')), liCamp.labels.map(l => l.text));
  ok('camp labels: cluttered duplicates culled (some labels hidden instead of piling up)', liCamp.hidden >= 1 && liCamp.shown >= 5 && liCamp.shown <= 22, { shown: liCamp.shown, hidden: liCamp.hidden, total: liCamp.total });
  await shoot(page, 'v071_desktop_camp.png');

  // 난파선 근처 라벨 겹침
  await ev(page, () => { const w = __island.landmarks.wreck; __island.teleport(w.x - 2.2, w.z - 2.0); __island.setCameraAzimuth(0.3, 0.95, 20); });
  await frames(page, 6);
  const liWreck = await ev(page, () => __island.labelsInfo);
  R.labels.wreck = { total: liWreck.total, shown: liWreck.shown, hidden: liWreck.hidden, overlaps: liWreck.overlaps, pairs: liWreck.pairs, texts: liWreck.labels.map(l => l.text) };
  log('labels wreck', JSON.stringify(R.labels.wreck));
  ok('wreck view: zero overlapping labels, wreck tag visible', liWreck.overlaps === 0 && liWreck.labels.some(l => l.text.includes('난파선')), { overlaps: liWreck.overlaps, pairs: liWreck.pairs, texts: liWreck.labels.map(l => l.text) });
  await shoot(page, 'v071_desktop_wreck.png');

  // 동굴 스크린샷 (동굴 앞)
  await ev(page, () => { const c = __island.landmarks.cave; __island.teleport(-5.7, -7.6); __island.setCameraAzimuth(0.2, 0.95, 20); __island.setHour(15); });
  await frames(page, 6);
  const liCave = await ev(page, () => __island.labelsInfo);
  R.labels.cave = { overlaps: liCave.overlaps, pairs: liCave.pairs, texts: liCave.labels.map(l => l.text) };
  log('labels cave', JSON.stringify(R.labels.cave));
  ok('cave view: zero overlapping labels, cave tag visible', liCave.overlaps === 0 && liCave.labels.some(l => l.text.includes('동굴')), { overlaps: liCave.overlaps, pairs: liCave.pairs });
  await shoot(page, 'v071_desktop_cave.png');
  await ctx.close();
}

// ═══════════════════════════════════════════════════════════════
//  3) CTX — webglcontextlost / webglcontextrestored 방어
// ═══════════════════════════════════════════════════════════════
async function runCtx() {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 1, locale: 'ko-KR', timezoneId: 'Asia/Seoul' });
  const page = await open(ctx, 'ctx');
  await ev(page, () => localStorage.clear());
  await reloadReady(page);
  const lost = await ev(page, () => {
    const c = document.getElementById('scene');
    const e = new Event('webglcontextlost', { cancelable: true });
    c.dispatchEvent(e);
    return { prevented: e.defaultPrevented, st: __island.ctxLostState, bannerText: document.getElementById('ctxlost').textContent };
  });
  await frames(page, 3);
  const lost2 = await ev(page, () => ({ st: __island.ctxLostState, f: __island.frameNo }));
  await frames(page, 3);
  const lost3 = await ev(page, () => ({ st: __island.ctxLostState, f: __island.frameNo }));
  const restored = await ev(page, () => {
    const c = document.getElementById('scene');
    c.dispatchEvent(new Event('webglcontextrestored'));
    return __island.ctxLostState;
  });
  await frames(page, 5);
  const after = await ev(page, () => ({ st: __island.ctxLostState, ready: __island.ready, stats: __island.sceneStats }));
  R.ctx = { lost, lost2, lost3, restored, after };
  console.log('[X] ctx', JSON.stringify(R.ctx));
  ok('webglcontextlost: default prevented + banner shown + loop keeps running', lost.prevented === true && lost.st.lost === true && lost.st.banner === true && lost2.st.banner === true && lost3.f > lost2.f, { lost, lost2, lost3 });
  ok('webglcontextrestored: banner hidden, rendering resumes, game still ready', restored.lost === false && restored.banner === false && after.st.banner === false && after.ready === true && after.stats.calls > 0, { restored, after });
  await ctx.close();
}

// ═══════════════════════════════════════════════════════════════
//  4) MOBILE — iPhone UA · audioSession · 무음 <audio> 언락 · resume · PCM
// ═══════════════════════════════════════════════════════════════
async function runMobile() {
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: 'ko-KR', timezoneId: 'Asia/Seoul',
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1',
  });
  await ctx.addInitScript(AUDIO_SESSION_MOCK);
  const page = await ctx.newPage();
  watch(page, 'mobile');
  await page.goto(BASE, { waitUntil: 'load', timeout: 90000 });
  await page.waitForFunction(() => window.__island && window.__island.ready, null, { timeout: 90000 });
  await page.waitForTimeout(800);
  await ev(page, () => localStorage.clear());
  await reloadReady(page);
  const M = R.mobile;
  M.touchUi = await ev(page, () => __island.touchUi);
  ok('mobile: touch UI active (joystick shown)', M.touchUi.active === true, M.touchUi);
  const before = await ev(page, () => ({ audio: __island.audio, hint: __island.audioHint, nav: navigator.audioSession ? navigator.audioSession.type : null }));
  ok('mobile: no AudioContext before first touch, hint hidden until then', before.audio === null && before.hint.visible === false && before.nav === 'auto', before.hint);
  // 첫 터치 → audioSession playback · AudioContext running · 무음 WAV <audio> 언락 · resume · PCM 출력
  await page.touchscreen.tap(195, 470);
  const running = await waitUntil(page, () => __island.audio && __island.audio.state === 'running', null, 8000);
  await frames(page, 14);
  await page.waitForTimeout(300);
  const a1 = await ev(page, () => ({ a: __island.audio, nav: navigator.audioSession ? navigator.audioSession.type : null, sets: window.__audioSession ? window.__audioSession.sets : null, silentEl: !!document.querySelector('audio[playsinline]'), silentSrc: (document.querySelector('audio[playsinline]') || {}).src ? document.querySelector('audio[playsinline]').src.slice(0, 22) : null }));
  M.afterTouch = { running, nav: a1.nav, sets: a1.sets, state: a1.a && a1.a.state, unlocked: a1.a && a1.a.unlocked, sessionType: a1.a && a1.a.sessionType, resumeCalls: a1.a && a1.a.resumeCalls, level: a1.a && a1.a.level, rmsHold: a1.a && a1.a.rmsHold, peakHold: a1.a && a1.a.peakHold, silentEl: a1.a && a1.a.silentEl, silentHtmlUnlocked: a1.a && a1.a.silentHtmlUnlocked, silentDom: a1.silentEl, silentSrc: a1.silentSrc };
  console.log('[M] after touch', JSON.stringify(M.afterTouch));
  ok('mobile first tap: AudioContext running & unlocked, resume() called', running && a1.a && a1.a.state === 'running' && a1.a.unlocked === true && a1.a.resumeCalls >= 1, a1.a && { state: a1.a.state, unlocked: a1.a.unlocked, resumeCalls: a1.a.resumeCalls });
  ok('mobile: navigator.audioSession.type = playback (iOS 17+ silent-switch fix)', a1.nav === 'playback' && a1.a.sessionType === 'playback' && a1.sets >= 1, { nav: a1.nav, sets: a1.sets });
  ok('mobile iOS: silent WAV <audio playsinline> unlock element created with data:audio/wav URI', a1.a.silentEl === true && a1.silentEl === true && a1.silentSrc === 'data:audio/wav;base64,', { silentEl: a1.a.silentEl, dom: a1.silentEl, src: a1.silentSrc });
  ok('mobile: real PCM output non-zero (rms > 0, peak > 0)', a1.a.level.rms > 0.0005 && a1.a.level.peak > 0.002 && a1.a.rmsHold > 0.0005 && a1.a.peakHold > 0.002, a1.a && { level: a1.a.level, rmsHold: a1.a.rmsHold, peakHold: a1.a.peakHold });
  ok('mobile: sound hint hidden while audio runs', (await ev(page, () => __island.audioHint.visible)) === false, await ev(page, () => __island.audioHint));
  // 잠긴 상태(무음 스위치 등으로 interrupted/suspended) → 안내 표시 → 탭 → resume
  await ev(page, () => __island.audioSuspend());
  const suspended = await waitUntil(page, () => __island.audio && __island.audio.state !== 'running', null, 5000);
  const hintShown = await waitUntil(page, () => __island.audioHint.visible === true, null, 5000);
  const hintInfo = await ev(page, () => ({ hint: __island.audioHint, rect: (() => { const r = document.getElementById('sound-hint').getBoundingClientRect(); return { l: Math.round(r.left), t: Math.round(r.top), r: Math.round(r.right), b: Math.round(r.bottom), vw: innerWidth, vh: innerHeight }; })(), mute: (() => { const r = document.getElementById('btn-mute').getBoundingClientRect(); return { l: Math.round(r.left), t: Math.round(r.top), r: Math.round(r.right), b: Math.round(r.bottom) }; })(), sys: (() => { const r = document.getElementById('sys-buttons').getBoundingClientRect(); return { l: Math.round(r.left), t: Math.round(r.top), r: Math.round(r.right), b: Math.round(r.bottom) }; })() }));
  const rc0 = await ev(page, () => __island.audio.resumeCalls);
  await page.tap('#sound-hint');
  const resumed = await waitUntil(page, () => __island.audio && __island.audio.state === 'running', null, 8000);
  const hintHidden = await waitUntil(page, () => __island.audioHint.visible === false, null, 5000);
  const rc1 = await ev(page, () => __island.audio.resumeCalls);
  M.hint = { suspended, hintShown, resumed, hintHidden, rc0, rc1, rect: hintInfo.rect, mute: hintInfo.mute, sys: hintInfo.sys, text: hintInfo.hint.text };
  console.log('[M] hint', JSON.stringify(M.hint));
  ok('mobile locked audio: hint visible next to mute button, tap calls resume() and hides it', suspended && hintShown && resumed && hintHidden && rc1 > rc0 && hintInfo.hint.text.includes('소리') && hintInfo.hint.text.includes('탭'), M.hint);
  ok('mobile hint inside viewport, aligned near mute button row', hintInfo.rect.l >= 0 && hintInfo.rect.r <= hintInfo.rect.vw + 1 && hintInfo.rect.t >= 0 && Math.abs(hintInfo.rect.r - hintInfo.sys.r) <= 12 && hintInfo.rect.t >= hintInfo.sys.t && hintInfo.rect.t - hintInfo.sys.b <= 90, { hint: hintInfo.rect, mute: hintInfo.mute, sys: hintInfo.sys });
  ok('mobile: after resume still playing PCM (rms/peak > 0)', (await ev(page, () => { __island.resetAudioHold(); return true; })) && (await frames(page, 10), true) && (await ev(page, () => { const a = __island.audio; return a.rmsHold > 0.0005 && a.peakHold > 0.002; })), await ev(page, () => ({ rmsHold: __island.audio.rmsHold, peakHold: __island.audio.peakHold })));
  await ctx.close();
}

const DESKTOP = { viewport: { width: 1280, height: 900 }, deviceScaleFactor: 1, locale: 'ko-KR', timezoneId: 'Asia/Seoul' };
for (const [name, fn] of [['webgl', runWebgl], ['desktop', runDesktop], ['ctx', runCtx], ['mobile', runMobile]]) {
  if (ONLY !== 'all' && ONLY !== name) continue;
  try { await fn(); } catch (e) { errors.push(`[${name}-run] ` + e.message + '\n' + (e.stack || '').split('\n').slice(0, 5).join('\n')); }
}

console.log('\n===== V0.7.1 REPORT =====');
console.log(JSON.stringify(R, null, 1));
console.log('\nFAILS (' + fails.length + '):', fails.length ? '\n - ' + fails.join('\n - ') : 'none');
console.log('\nERRORS (' + errors.length + '):', errors.length ? '\n' + errors.join('\n') : 'none');
console.log('\nRESULT:', fails.length === 0 && errors.length === 0 ? 'PASS' : 'FAIL');
await browser.close();
process.exit(fails.length === 0 && errors.length === 0 ? 0 : 1);
