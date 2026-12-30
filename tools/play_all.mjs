// 전체 플레이 검증 (데스크톱 1280×900 + 모바일 390×844)
// 실행: tools/run.sh tools/play_all.mjs [--only desktop|mobile] [--base URL] [--out DIR]
import { chromium } from 'playwright';
import { mkdir } from 'node:fs/promises';

const argv = process.argv.slice(2);
const arg = (name, def) => { const i = argv.indexOf(name); return i >= 0 ? argv[i + 1] : def; };
const BASE = arg('--base', process.env.BASE || 'http://127.0.0.1:8770/index.html');
const OUT = arg('--out', process.env.OUT || '/workspace/work/survival_island_3d/shots');
const ONLY = arg('--only', 'all');
await mkdir(OUT, { recursive: true });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });

const report = { base: BASE, desktop: {}, mobile: {}, errors: [] };
const glErr = (tag, e) => report.errors.push(`[${tag}] ${e}`);

async function openPage(w, h, mobile, dpr) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: dpr, isMobile: mobile, hasTouch: mobile, locale: 'ko-KR', timezoneId: 'Asia/Seoul' });
  const page = await ctx.newPage();
  page.on('console', m => { if (m.type() === 'error') glErr('console.error', m.text()); });
  page.on('pageerror', e => glErr('pageerror', e.message + ' | ' + (e.stack || '').split('\n').slice(1, 3).join(' | ')));
  page.on('requestfailed', r => glErr('reqfail', r.url() + ' ' + (r.failure()?.errorText || '')));
  const resp = await page.goto(BASE, { waitUntil: 'load', timeout: 90000 });
  if (resp && !resp.ok()) glErr('http', resp.status() + ' ' + BASE);
  await page.waitForFunction(() => window.__island && window.__island.ready, null, { timeout: 90000 });
  await page.waitForTimeout(1500);
  return { ctx, page };
}
const shoot = (page, name) => page.screenshot({ path: `${OUT}/${name}` });
const ev = (page, fn, a) => page.evaluate(fn, a);

// ──────────────────────────────────────────────
//  DESKTOP 1280×900
// ──────────────────────────────────────────────
async function runDesktop() {
  const { ctx, page } = await openPage(1280, 900, false, 1);
  const R = report.desktop;
  const log = (...a) => console.log('[D]', ...a);

  R.fps = await ev(page, () => new Promise(res => { let n = 0; const t0 = performance.now(); (function f() { n++; performance.now() - t0 < 2000 ? requestAnimationFrame(f) : res(Math.round(n / 2)); })(); }));
  log('FPS', R.fps);
  await shoot(page, 'desktop_3d.png');

  // 1) 키보드 이동
  R.move0 = await ev(page, () => __island.hero);
  await page.keyboard.down('KeyW'); await page.waitForTimeout(1800); await page.keyboard.up('KeyW');
  await page.waitForTimeout(300);
  R.move1 = await ev(page, () => __island.hero);
  R.moveDelta = +(R.move1.z - R.move0.z).toFixed(2);
  await page.keyboard.down('KeyD'); await page.waitForTimeout(1200); await page.keyboard.up('KeyD');
  await page.waitForTimeout(300);
  const hD = await ev(page, () => __island.hero);
  R.strafeDelta = +(hD.x - R.move1.x).toFixed(2);
  log('W move dz =', R.moveDelta, ' D strafe dx =', R.strafeDelta);

  // 2) 카메라 드래그 회전 + 휠 줌
  R.az0 = +(await ev(page, () => __island.camAzimuth)).toFixed(3);
  R.dist0 = +(await ev(page, () => __island.camDist)).toFixed(2);
  await page.mouse.move(660, 420); await page.mouse.down(); await page.mouse.move(860, 420, { steps: 12 }); await page.mouse.up();
  await page.mouse.wheel(0, -400);
  await page.waitForTimeout(800);
  R.az1 = +(await ev(page, () => __island.camAzimuth)).toFixed(3);
  R.dist1 = +(await ev(page, () => __island.camDist)).toFixed(2);
  log('camera az', R.az0, '->', R.az1, ' dist', R.dist0, '->', R.dist1);
  await page.mouse.move(860, 420); await page.mouse.down(); await page.mouse.move(660, 420, { steps: 12 }); await page.mouse.up();
  await page.mouse.wheel(0, 400);
  await page.waitForTimeout(500);

  // 3) 통나무 채집 (실제 Space 키)
  const near = await ev(page, () => __island.nodesNear);
  const logNode = near.find(n => n.type === 'log');
  let okTarget = false;
  for (const [ox, oz] of [[-1.3, 0], [0, 1.3], [1.3, 0], [0, -1.3], [-0.95, 0.95], [0.95, 0.95], [-0.95, -0.95], [0.95, -0.95]]) {
    await ev(page, ([x, z]) => __island.teleport(x, z), [logNode.x + ox, logNode.z + oz]);
    await page.waitForTimeout(600);
    const t = await ev(page, () => __island.target);
    if (t && t.kind === 'node' && t.label === '통나무') { okTarget = true; break; }
  }
  R.logTargetOk = okTarget;
  const w0 = await ev(page, () => __island.state.inv.wood);
  for (let i = 0; i < 4; i++) {
    await page.keyboard.press('Space');
    await page.waitForTimeout(2300);
    if ((await ev(page, () => __island.state.inv.wood)) > w0 + 2) break;
  }
  R.woodGained = (await ev(page, () => __island.state.inv.wood)) - w0;
  log('wood gained', R.woodGained);
  await shoot(page, 'desktop_3d_gather.png');

  // 4) 바위 채집 (행동 버튼 클릭)
  // V0.4.1: 맵 노드 밀도가 낮아져 시작 통나무 주변(8m)에 광맥이 없을 수 있다 → 가까운 바위 지대로 이동해 찾는다
  let rockNode = (await ev(page, () => __island.nodesNear)).find(n => n.type === 'rock');
  if (!rockNode) {
    for (const [tx, tz] of [[6, 9], [4, 12], [8, 5], [-2, 10], [-6, 7], [3, 11], [-9, 4], [0, -6], [6, -8], [15, 0], [-13, -6]]) {
      await ev(page, ([x, z]) => __island.teleport(x, z), [tx, tz]);
      await page.waitForTimeout(550);
      rockNode = (await ev(page, () => __island.nodesNear)).find(n => n.type === 'rock');
      if (rockNode) break;
    }
  }
  if (!rockNode) throw new Error('no rock node found near any search spot');
  for (const [ox, oz] of [[-1.3, 0], [0, 1.3], [1.3, 0], [0, -1.3], [0.95, 0.95], [-0.95, 0.95]]) {
    await ev(page, ([x, z]) => __island.teleport(x, z), [rockNode.x + ox, rockNode.z + oz]);
    await page.waitForTimeout(600);
    const t = await ev(page, () => __island.target);
    if (t && t.kind === 'node' && t.label.startsWith('바위')) break;
  }
  const s0 = await ev(page, () => __island.state.inv.stone);
  for (let i = 0; i < 3; i++) {
    await page.click('#btn-action');
    await page.waitForTimeout(2300);
    if ((await ev(page, () => __island.state.inv.stone)) > s0) break;
  }
  R.stoneGained = (await ev(page, () => __island.state.inv.stone)) - s0;
  log('stone gained', R.stoneGained);

  // 4b) 표류물 열기
  const dr = await ev(page, () => __island.drift);
  const dl = Math.hypot(dr.x, dr.z);
  await ev(page, ([x, z]) => __island.teleport(x, z), [dr.x * (1 - 2.2 / dl), dr.z * (1 - 2.2 / dl)]);
  await page.waitForTimeout(800);
  R.driftTarget = await ev(page, () => __island.target);
  log('drift target', JSON.stringify(R.driftTarget));
  await shoot(page, 'desktop_3d_drift.png');
  for (let i = 0; i < 3; i++) {
    await page.keyboard.press('Space'); await page.waitForTimeout(2600);
    if (await ev(page, () => __island.state.driftOpened > 0)) break;
  }
  R.driftOpened = await ev(page, () => __island.state.driftOpened);
  R.goalAfterDrift = await ev(page, () => __island.state.goalIndex);
  log('driftOpened', R.driftOpened, 'goal', R.goalAfterDrift);

  // 5) 모닥불 건설 (건설 모달 → 짓기 → 설치)
  await ev(page, () => { __island.give('wood', 30); __island.give('stone', 12); __island.give('leaf', 12); __island.give('rope', 8); __island.give('cloth', 4); __island.give('fiber', 12); __island.teleport(1.5, 8.0); });
  await page.waitForTimeout(700);
  await page.click('.mbtn[data-modal="build"]'); await page.waitForTimeout(500);
  R.buildModalVisible = await page.isVisible('#modal');
  await page.click('[data-act="build:campfire"]'); await page.waitForTimeout(700);
  R.placeBarVisible = await page.isVisible('#place-bar');
  R.placingCampfire = await ev(page, () => __island.placing);
  await shoot(page, 'desktop_3d_placing.png');
  await page.click('#btn-place-ok'); await page.waitForTimeout(1100);
  R.afterCampfire = await ev(page, () => __island.buildingTypes);
  log('after campfire', JSON.stringify(R.afterCampfire), 'placing', JSON.stringify(R.placingCampfire));
  R.goalAfterCampfire = await ev(page, () => __island.state.goalIndex);

  // 6) 야자수 쉘터 건설
  await page.click('.mbtn[data-modal="build"]'); await page.waitForTimeout(450);
  await page.click('[data-act="build:shelter"]'); await page.waitForTimeout(700);
  R.placingShelter = await ev(page, () => __island.placing);
  await page.keyboard.down('KeyA'); await page.waitForTimeout(600); await page.keyboard.up('KeyA');
  await page.waitForTimeout(400);
  await shoot(page, 'desktop_3d_placing_shelter.png');
  await page.click('#btn-place-ok'); await page.waitForTimeout(1100);
  R.afterShelter = await ev(page, () => __island.buildingTypes);
  log('after shelter', JSON.stringify(R.afterShelter), 'placing', JSON.stringify(R.placingShelter));
  await shoot(page, 'desktop_3d_built.png');

  // 7) 작업대 건설 + 도구 제작
  await page.click('.mbtn[data-modal="build"]'); await page.waitForTimeout(450);
  await page.click('[data-act="build:workbench"]'); await page.waitForTimeout(700);
  R.placingBench = await ev(page, () => __island.placing);
  await page.click('#btn-place-ok'); await page.waitForTimeout(1100);
  R.afterWorkbench = await ev(page, () => __island.buildingTypes);
  log('after workbench', JSON.stringify(R.afterWorkbench), 'placing', JSON.stringify(R.placingBench));
  await page.click('.mbtn[data-modal="craft"]'); await page.waitForTimeout(500);
  await shoot(page, 'desktop_3d_craft.png');
  await page.click('[data-act="craft:axe"]'); await page.waitForTimeout(600);
  await page.click('[data-act="craft:spear"]'); await page.waitForTimeout(600);
  R.tools = await ev(page, () => __island.state.tools);
  R.equipped = await ev(page, () => __island.state.equipped);
  log('tools', JSON.stringify(R.tools), 'equipped', R.equipped);
  await page.click('#modal-close'); await page.waitForTimeout(400);
  R.goalAfterTools = await ev(page, () => __island.state.goalIndex);

  // 8) 뗏목: 부두로 이동해 3단계 건조 → 탈출
  await ev(page, () => {
    const d = __island.dock;
    const dx = d.raft.x - d.shore.x, dz = d.raft.z - d.shore.z;
    const len = Math.hypot(dx, dz);
    __island.teleport(d.raft.x - dx / len * 1.8, d.raft.z - dz / len * 1.8);
    __island.give('wood', 25); __island.give('rope', 10); __island.give('cloth', 5);
  });
  await page.waitForTimeout(900);
  R.dockHero = await ev(page, () => ({ hero: __island.hero, target: __island.target }));
  log('at dock', JSON.stringify(R.dockHero));
  await shoot(page, 'desktop_3d_dock.png');
  await page.click('.mbtn[data-modal="build"]'); await page.waitForTimeout(500);
  await page.click('[data-act="build:raft"]'); await page.waitForTimeout(1400);
  R.afterRaft1 = await ev(page, () => __island.buildingTypes);
  log('raft stage 1', JSON.stringify(R.afterRaft1));
  for (let i = 0; i < 2; i++) {
    const tg = await ev(page, () => __island.target);
    await page.keyboard.press('Space');
    await page.waitForTimeout(4200);
    R['afterRaft' + (i + 2)] = await ev(page, () => __island.buildingTypes);
    const dbg = await ev(page, () => ({ target: __island.target, toasts: [...document.querySelectorAll('.toast')].map(t => t.textContent), inv: __island.state.inv }));
    log('raft stage', i + 2, JSON.stringify(R['afterRaft' + (i + 2)]), 'prevTarget', JSON.stringify(tg), 'dbg', JSON.stringify(dbg.target), dbg.toasts.join(' / '));
  }
  await shoot(page, 'desktop_3d_raft.png');
  for (let i = 0; i < 2; i++) {
    await page.keyboard.press('Space'); await page.waitForTimeout(2200);
    R.escaped = await ev(page, () => __island.state.escaped);
    if (R.escaped) break;
  }
  R.escaped = await ev(page, () => __island.state.escaped);
  R.endingTitle = await page.isVisible('#modal') ? await page.textContent('#modal-title') : null;
  log('escaped', R.escaped, 'ending modal:', R.endingTitle);
  await shoot(page, 'desktop_3d_ending.png');
  if (R.endingTitle) { await page.click('[data-act="continue"]'); await page.waitForTimeout(500); }

  // 9) 휴식 모달 → 잠들기 (쉘터 앞으로 이동)
  await ev(page, () => {
    const sh = __island.buildingsInfo.find(b => b.type === 'shelter');
    if (sh) __island.teleport(sh.x, sh.z + 2.6);
  });
  await page.waitForTimeout(900);
  const day0 = await ev(page, () => __island.state.day);
  await page.click('#btn-rest'); await page.waitForTimeout(500);
  await shoot(page, 'desktop_3d_rest.png');
  R.restSleepBtn = await page.isVisible('[data-act="sleep"]');
  if (R.restSleepBtn) { await page.click('[data-act="sleep"]'); await page.waitForTimeout(3000); }
  R.day0 = day0;
  R.dayAfterSleep = await ev(page, () => __island.state.day);
  log('sleep day', day0, '->', R.dayAfterSleep, ' hour', (await ev(page, () => __island.state.hour)).toFixed(2));

  // 10) 밤 → 낮 조명 확인
  await ev(page, () => __island.setHour(21.6)); await page.waitForTimeout(1600);
  R.nightSky = await ev(page, () => __island.sky);
  log('night sky', JSON.stringify(R.nightSky));
  await shoot(page, 'desktop_3d_night.png');
  await ev(page, () => __island.setHour(12.5)); await page.waitForTimeout(1400);
  R.noonSky = await ev(page, () => __island.sky);
  log('noon sky', JSON.stringify(R.noonSky));

  // 11) 저장 · 넘침 확인
  R.saved = await ev(page, () => { try { const s = JSON.parse(localStorage.getItem('survival_island_3d_save_v2')); return s ? { day: s.day, buildings: s.buildings.length, tools: s.tools } : null; } catch (e) { return 'err ' + e.message; } });
  R.overflow = await ev(page, () => document.documentElement.scrollWidth - window.innerWidth);
  log('saved', JSON.stringify(R.saved), 'overflow', R.overflow);
  await ctx.close();
}

// ──────────────────────────────────────────────
//  MOBILE 390×844
// ──────────────────────────────────────────────
async function runMobile() {
  const { ctx, page } = await openPage(390, 844, true, 2);
  const R = report.mobile;
  const log = (...a) => console.log('[M]', ...a);
  R.fps = await ev(page, () => new Promise(res => { let n = 0; const t0 = performance.now(); (function f() { n++; performance.now() - t0 < 2000 ? requestAnimationFrame(f) : res(Math.round(n / 2)); })(); }));
  log('FPS', R.fps);
  R.overflow0 = await ev(page, () => document.documentElement.scrollWidth - window.innerWidth);
  await shoot(page, 'mobile_3d_start.png');
  R.boxes = await ev(page, () => {
    const o = {};
    for (const id of ['stats', 'goal-card', 'clock', 'minimap-wrap', 'joy-base', 'btn-action', 'hotbar', 'menu-btns']) {
      const el = document.getElementById(id) || document.querySelector('.' + id);
      if (!el) continue;
      const r = el.getBoundingClientRect();
      o[id] = [Math.round(r.left), Math.round(r.top), Math.round(r.right), Math.round(r.bottom)];
    }
    return o;
  });
  log('boxes', JSON.stringify(R.boxes));

  // 1) 조이스틱 이동
  R.move0 = await ev(page, () => __island.hero);
  const jb = await page.locator('#joy-base').boundingBox();
  const jx = jb.x + jb.width / 2, jy = jb.y + jb.height / 2;
  await page.mouse.move(jx, jy); await page.mouse.down(); await page.mouse.move(jx, jy - 32, { steps: 6 });
  await page.waitForTimeout(2200);
  await page.mouse.up();
  await page.waitForTimeout(400);
  R.move1 = await ev(page, () => __island.hero);
  R.joyDelta = +Math.hypot(R.move1.x - R.move0.x, R.move1.z - R.move0.z).toFixed(2);
  log('joystick moved', R.joyDelta, JSON.stringify(R.move1));

  // 2) 한 손가락 드래그 카메라 회전
  R.az0 = +(await ev(page, () => __island.camAzimuth)).toFixed(3);
  await page.mouse.move(250, 430); await page.mouse.down(); await page.mouse.move(130, 430, { steps: 10 }); await page.mouse.up();
  await page.waitForTimeout(800);
  R.az1 = +(await ev(page, () => __island.camAzimuth)).toFixed(3);
  log('camera az', R.az0, '->', R.az1);
  await page.mouse.move(130, 430); await page.mouse.down(); await page.mouse.move(250, 430, { steps: 10 }); await page.mouse.up();
  await page.waitForTimeout(600);

  // 3) 통나무 채집 (행동 버튼 탭)
  const near = await ev(page, () => __island.nodesNear);
  const logNode = near.find(n => n.type === 'log');
  for (const [ox, oz] of [[-1.3, 0], [0, 1.3], [1.3, 0], [0, -1.3], [0.95, 0.95], [-0.95, 0.95]]) {
    await ev(page, ([x, z]) => __island.teleport(x, z), [logNode.x + ox, logNode.z + oz]);
    await page.waitForTimeout(800);
    const t = await ev(page, () => __island.target);
    if (t && t.kind === 'node' && t.label === '통나무') break;
  }
  const w0 = await ev(page, () => __island.state.inv.wood);
  for (let i = 0; i < 4; i++) {
    await page.tap('#btn-action');
    await page.waitForTimeout(2800);
    if ((await ev(page, () => __island.state.inv.wood)) > w0) break;
  }
  R.woodGained = (await ev(page, () => __island.state.inv.wood)) - w0;
  log('wood gained', R.woodGained);
  await shoot(page, 'mobile_3d_gather.png');

  // 4) 건설: 모닥불 + 쉘터
  await ev(page, () => { __island.give('wood', 30); __island.give('stone', 12); __island.give('leaf', 12); __island.give('rope', 8); __island.teleport(1.5, 8.0); });
  await page.waitForTimeout(800);
  await page.tap('.mbtn[data-modal="build"]'); await page.waitForTimeout(600);
  await shoot(page, 'mobile_3d_build_modal.png');
  await page.tap('[data-act="build:campfire"]'); await page.waitForTimeout(800);
  R.placingCampfire = await ev(page, () => __island.placing);
  await page.tap('#btn-place-ok'); await page.waitForTimeout(1300);
  R.afterCampfire = await ev(page, () => __island.buildingTypes);
  await page.tap('.mbtn[data-modal="build"]'); await page.waitForTimeout(600);
  await page.tap('[data-act="build:shelter"]'); await page.waitForTimeout(800);
  R.placingShelter = await ev(page, () => __island.placing);
  await page.tap('#btn-place-ok'); await page.waitForTimeout(1300);
  R.afterBuild = await ev(page, () => __island.buildingTypes);
  log('buildings', JSON.stringify(R.afterCampfire), JSON.stringify(R.afterBuild), 'placingShelter', JSON.stringify(R.placingShelter));
  await shoot(page, 'mobile_3d_built_day.png');

  // 5) 밤 전환 + 스크린샷
  await ev(page, () => __island.setHour(21.4)); await page.waitForTimeout(2200);
  R.nightSky = await ev(page, () => __island.sky);
  log('night sky', JSON.stringify(R.nightSky));
  await shoot(page, 'mobile_3d_built_night.png');

  R.overflow1 = await ev(page, () => document.documentElement.scrollWidth - window.innerWidth);
  R.overflow1h = await ev(page, () => document.documentElement.scrollHeight - window.innerHeight);
  log('overflow', R.overflow1, R.overflow1h);
  await ctx.close();
}

try { if (ONLY === 'all' || ONLY === 'desktop') await runDesktop(); } catch (e) { glErr('desktop-run', e.message + '\n' + (e.stack || '').split('\n').slice(0, 4).join('\n')); }
try { if (ONLY === 'all' || ONLY === 'mobile') await runMobile(); } catch (e) { glErr('mobile-run', e.message + '\n' + (e.stack || '').split('\n').slice(0, 4).join('\n')); }

console.log('\n===== REPORT =====');
console.log(JSON.stringify(report, null, 1));
await browser.close();
