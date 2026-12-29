import { chromium } from 'playwright';
const BASE = process.env.BASE || 'http://127.0.0.1:8770/index.html';
const OUT = '/workspace/work/survival_island_3d/shots';
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 1, locale: 'ko-KR', timezoneId: 'Asia/Seoul' });
const page = await ctx.newPage();
const errors = [];
page.on('console', m => { if (m.type() === 'error') errors.push('[console] ' + m.text()); });
page.on('pageerror', e => errors.push('[pageerror] ' + e.message + ' | ' + (e.stack || '').split('\n')[1]));
await page.goto(BASE, { waitUntil: 'load' });
await page.waitForFunction(() => window.__island && window.__island.ready, null, { timeout: 90000 });
await page.waitForTimeout(1500);
const log = (...a) => console.log('[T]', ...a);
const out = {};

// 1) 비 날씨 + 노을
await page.evaluate(() => { __island.setWeather('rain'); __island.setHour(15.0); });
await page.waitForTimeout(1500);
await page.screenshot({ path: `${OUT}/t_rain.png` });
out.rain = await page.evaluate(() => __island.sky);
log('rain sky', JSON.stringify(out.rain));
await page.evaluate(() => { __island.setWeather('sunny'); __island.setHour(17.75); });
await page.waitForTimeout(1500);
await page.screenshot({ path: `${OUT}/t_sunset.png` });
out.sunset = await page.evaluate(() => __island.sky);
log('sunset sky', JSON.stringify(out.sunset));
await page.evaluate(() => __island.setHour(10.0));
await page.waitForTimeout(800);

// 2) 낚싯대 장착(핫바 3번) + 낚시 + 연못 물 마시기
await page.evaluate(() => { __island.state.tools.rod = true; });
await page.waitForTimeout(200);
await page.click('#hotbar .slot:nth-child(3)'); await page.waitForTimeout(500);
out.equippedAfterRod = await page.evaluate(() => __island.state.equipped);
log('equipped rod', out.equippedAfterRod);
// 연못 남쪽 가장자리로 이동
const pond = await page.evaluate(() => __island.pond);
await page.evaluate((p) => __island.teleport(p.x, p.z + p.r + 0.75), pond);
await page.waitForTimeout(900);
out.pondTarget = await page.evaluate(() => __island.target);
log('pond target (rod)', JSON.stringify(out.pondTarget));
for (let i = 0; i < 4; i++) {
  await page.keyboard.press('Space'); await page.waitForTimeout(5600);
  if ((await page.evaluate(() => __island.state.inv.fish)) > 0) break;
}
out.fish = await page.evaluate(() => __island.state.inv.fish);
log('fish caught', out.fish);
// 낚싯대 해제(핫바 3번) 후 물 마시기
await page.click('#hotbar .slot:nth-child(3)'); await page.waitForTimeout(400);
out.equippedAfterToggle = await page.evaluate(() => __island.state.equipped);
await page.evaluate(() => { __island.state.stats.thirst = 30; });
await page.waitForTimeout(400);
for (let i = 0; i < 3; i++) {
  await page.keyboard.press('Space'); await page.waitForTimeout(2200);
  if ((await page.evaluate(() => __island.state.stats.thirst)) > 45) break;
}
out.thirstAfterDrink = await page.evaluate(() => __island.state.stats.thirst);
log('drink thirst', out.thirstAfterDrink);

// 3) 모닥불 건설 → 생선 굽기
await page.evaluate(() => { __island.give('wood', 20); __island.give('stone', 10); __island.teleport(1.5, 8.0); });
await page.waitForTimeout(600);
await page.click('.mbtn[data-modal="build"]'); await page.waitForTimeout(400);
await page.click('[data-act="build:campfire"]'); await page.waitForTimeout(700);
await page.click('#btn-place-ok'); await page.waitForTimeout(1000);
const cf = (await page.evaluate(() => __island.buildingsInfo)).find(b => b.type === 'campfire');
await page.evaluate((b) => __island.teleport(b.x, b.z + 1.9), cf);
await page.waitForTimeout(900);
out.campTarget = await page.evaluate(() => __island.target);
log('campfire target', JSON.stringify(out.campTarget));
for (let i = 0; i < 3; i++) {
  await page.keyboard.press('Space'); await page.waitForTimeout(2400);
  if ((await page.evaluate(() => __island.state.inv.cookedFish)) > 0) break;
}
out.cookedFish = await page.evaluate(() => __island.state.inv.cookedFish);
log('cooked', out.cookedFish);

// 4) 새로고침 후 저장 복원
const before = await page.evaluate(() => ({ day: __island.state.day, inv: __island.state.inv, tools: __island.state.tools, bt: __island.buildingTypes, hero: __island.hero }));
await page.waitForTimeout(300);
await page.evaluate(() => __island.save());
await page.reload({ waitUntil: 'load' });
await page.waitForFunction(() => window.__island && window.__island.ready, null, { timeout: 90000 });
await page.waitForTimeout(1500);
const after = await page.evaluate(() => ({ day: __island.state.day, inv: __island.state.inv, tools: __island.state.tools, bt: __island.buildingTypes, hero: __island.hero }));
out.persist = { before: { bt: before.bt, tools: before.tools, wood: before.inv.wood }, after: { bt: after.bt, tools: after.tools, wood: after.inv.wood } };
log('persist', JSON.stringify(out.persist));
await page.screenshot({ path: `${OUT}/t_reloaded.png` });

// 5) 게임오버 → 다시 도전
await page.evaluate(() => { __island.state.stats.health = 0.01; __island.state.stats.hunger = 0; __island.state.stats.thirst = 0; });
await page.waitForTimeout(2500);
out.gameoverTitle = await page.evaluate(() => document.getElementById('modal-backdrop').classList.contains('hidden') ? null : document.getElementById('modal-title').textContent);
log('gameover modal:', out.gameoverTitle);
await page.screenshot({ path: `${OUT}/t_gameover.png` });
if (out.gameoverTitle) {
  await page.click('[data-act="newgame-now"]'); await page.waitForTimeout(1200);
  out.afterRestart = await page.evaluate(() => ({ day: __island.state.day, bt: __island.buildingTypes, wood: __island.state.inv.wood, health: Math.round(__island.state.stats.health) }));
  log('after restart', JSON.stringify(out.afterRestart));
}
out.overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
log('ERRORS', errors.length ? errors.join('\n') : 'none');
console.log('RESULT', JSON.stringify(out));
await browser.close();
