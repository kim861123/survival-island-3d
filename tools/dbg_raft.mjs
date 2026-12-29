import { chromium } from 'playwright';
const BASE = 'http://127.0.0.1:8770/index.html';
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await (await browser.newContext({ viewport: { width: 900, height: 600 }, deviceScaleFactor: 1 })).newPage();
page.on('pageerror', e => console.log('PAGEERR', e.message));
page.on('console', m => { if (m.type() === 'error') console.log('CONSOLE', m.text()); });
await page.goto(BASE, { waitUntil: 'load' });
await page.waitForFunction(() => window.__island && window.__island.ready);
await page.waitForTimeout(1500);
await page.evaluate(() => {
  const d = __island.dock; const dx = d.raft.x - d.shore.x, dz = d.raft.z - d.shore.z; const len = Math.hypot(dx, dz);
  __island.teleport(d.raft.x - dx / len * 1.8, d.raft.z - dz / len * 1.8);
  __island.give('wood', 30); __island.give('rope', 12); __island.give('cloth', 6);
});
await page.waitForTimeout(800);
console.log('at dock', JSON.stringify(await page.evaluate(() => ({ hero: __island.hero, target: __island.target, inv: __island.state.inv }))));
await page.click('.mbtn[data-modal="build"]'); await page.waitForTimeout(500);
await page.click('[data-act="build:raft"]'); await page.waitForTimeout(1500);
console.log('after raft1', JSON.stringify(await page.evaluate(() => ({ bt: __island.buildingTypes, target: __island.target, inv: __island.state.inv, modal: document.getElementById('modal-backdrop').className }))));
for (let i = 0; i < 4; i++) {
  await page.keyboard.press('Space');
  await page.waitForTimeout(3500);
  const info = await page.evaluate(() => ({ bt: __island.buildingTypes, target: __island.target, inv: __island.state.inv, toasts: [...document.querySelectorAll('.toast')].map(t => t.textContent), goal: __island.state.goalIndex, escaped: __island.state.escaped, modalTitle: document.getElementById('modal-backdrop').classList.contains('hidden') ? null : document.getElementById('modal-title').textContent }));
  console.log('press', i + 1, JSON.stringify(info));
  if (info.escaped) break;
}
await browser.close();
