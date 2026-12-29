import { chromium } from 'playwright';
import { mkdir } from 'node:fs/promises';
const BASE = process.env.BASE || 'http://127.0.0.1:8770/index.html';
const OUT = '/workspace/work/survival_island_3d/shots';
await mkdir(OUT, { recursive: true });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 1, locale: 'ko-KR', timezoneId: 'Asia/Seoul' });
const page = await ctx.newPage();
const errors = [];
page.on('console', m => { if (m.type() === 'error') errors.push('[console.error] ' + m.text()); if (m.type() === 'warning') errors.push('[console.warn] ' + m.text()); });
page.on('pageerror', e => errors.push('[pageerror] ' + e.message + ' ' + (e.stack || '').split('\n').slice(0,3).join(' | ')));
await page.goto(BASE, { waitUntil: 'load', timeout: 60000 });
await page.waitForFunction(() => window.__island && window.__island.ready, null, { timeout: 60000 });
await page.waitForTimeout(1200);
const log = (...a) => console.log(...a);

// FPS 측정
const fps = await page.evaluate(() => new Promise(res => { let n = 0; const t0 = performance.now(); function f() { n++; if (performance.now() - t0 < 2000) requestAnimationFrame(f); else res(n / 2); } requestAnimationFrame(f); }));
log('FPS', fps);

// 1) 키보드 이동
let h0 = await page.evaluate(() => __island.hero);
await page.keyboard.down('KeyW');
await page.waitForTimeout(1800);
await page.keyboard.up('KeyW');
await page.waitForTimeout(200);
let h1 = await page.evaluate(() => __island.hero);
log('MOVE W', JSON.stringify(h0), '->', JSON.stringify(h1), 'dz=', (h1.z - h0.z).toFixed(2));

// 2) 카메라 드래그 회전
const az0 = await page.evaluate(() => __island.camAzimuth);
await page.mouse.move(640, 420);
await page.mouse.down();
await page.mouse.move(820, 420, { steps: 10 });
await page.mouse.up();
await page.waitForTimeout(500);
const az1 = await page.evaluate(() => __island.camAzimuth);
log('CAM AZ', az0.toFixed(3), '->', az1.toFixed(3), 'delta=', (az1 - az0).toFixed(3));

// 3) 근처 노드로 순간이동 후 채집 (실제 Space 키)
const near = await page.evaluate(() => __island.nodesNear);
log('NODES NEAR', JSON.stringify(near));
const logNode = near.find(n => n.type === 'log');
let placed = false;
for (const [ox, oz] of [[0, 1.3], [1.3, 0], [-1.3, 0], [0, -1.3]]) {
  await page.evaluate(([x, z]) => __island.teleport(x, z), [logNode.x + ox, logNode.z + oz]);
  await page.waitForTimeout(400);
  const t = await page.evaluate(() => __island.target);
  log('try offset', ox, oz, 'target=', JSON.stringify(t));
  if (t && t.kind === 'node' && t.label.includes('통나무')) { placed = true; break; }
}
await page.screenshot({ path: `${OUT}/d_target_log.png` });
const w0 = await page.evaluate(() => __island.state.inv.wood);
for (let i = 0; i < 4; i++) {
  await page.keyboard.press('Space');
  await page.waitForTimeout(1300);
  const w = await page.evaluate(() => __island.state.inv.wood);
  log('after chop', i + 1, 'wood =', w);
  if (w > w0 + 2) break;
}
const invAfterWood = await page.evaluate(() => ({ inv: __island.state.inv, target: __island.target, nodesNear: __island.nodesNear }));
log('AFTER CHOP', JSON.stringify(invAfterWood));

// 4) 바위 채집
const rockNode = (await page.evaluate(() => __island.nodesNear)).find(n => n.type === 'rock');
for (const [ox, oz] of [[0, 1.3], [1.3, 0], [-1.3, 0], [0, -1.3]]) {
  await page.evaluate(([x, z]) => __island.teleport(x, z), [rockNode.x + ox, rockNode.z + oz]);
  await page.waitForTimeout(400);
  const t = await page.evaluate(() => __island.target);
  if (t && t.kind === 'node' && t.label.includes('바위')) break;
}
const st0 = await page.evaluate(() => __island.state.inv.stone);
for (let i = 0; i < 3; i++) {
  await page.keyboard.press('Space');
  await page.waitForTimeout(1300);
  const s = await page.evaluate(() => __island.state.inv.stone);
  log('after mine', i + 1, 'stone =', s);
  if (s > st0) break;
}

// 5) 건설: 모닥불 (자원 지급 후 UI 클릭)
await page.evaluate(() => { __island.give('wood', 20); __island.give('stone', 10); __island.give('leaf', 12); __island.give('rope', 6); __island.teleport(1.5, 7.2); });
await page.waitForTimeout(600);
await page.click('.mbtn[data-modal="build"]');
await page.waitForTimeout(500);
await page.screenshot({ path: `${OUT}/d_build_modal.png` });
await page.click('[data-act="build:campfire"]');
await page.waitForTimeout(600);
log('placing bar visible', await page.isVisible('#place-bar'), 'label', await page.textContent('#place-label'));
await page.screenshot({ path: `${OUT}/d_placing.png` });
await page.click('#btn-place-ok');
await page.waitForTimeout(800);
log('BUILDINGS AFTER CAMPFIRE', JSON.stringify(await page.evaluate(() => __island.buildingTypes)));
await page.screenshot({ path: `${OUT}/d_campfire.png` });

// 6) 건설: 쉘터
await page.click('.mbtn[data-modal="build"]');
await page.waitForTimeout(400);
await page.click('[data-act="build:shelter"]');
await page.waitForTimeout(500);
// 약간 이동해서 배치 위치 바꿈
await page.keyboard.down('KeyA');
await page.waitForTimeout(500);
await page.keyboard.up('KeyA');
await page.waitForTimeout(400);
await page.screenshot({ path: `${OUT}/d_placing_shelter.png` });
await page.click('#btn-place-ok');
await page.waitForTimeout(800);
log('BUILDINGS AFTER SHELTER', JSON.stringify(await page.evaluate(() => __island.buildingTypes)));
await page.screenshot({ path: `${OUT}/d_built_day.png` });

// 7) 밤 전환
await page.evaluate(() => __island.setHour(21.7));
await page.waitForTimeout(1200);
log('SKY NIGHT', JSON.stringify(await page.evaluate(() => __island.sky)));
await page.screenshot({ path: `${OUT}/d_night.png` });

log('OVERFLOW', await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth));
log('ERRORS', errors.length ? errors.join('\n') : 'none');
await ctx.close();
await browser.close();
