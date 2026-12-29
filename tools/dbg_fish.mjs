import { chromium } from 'playwright';
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await (await browser.newContext({ viewport: { width: 800, height: 600 } })).newPage();
page.on('pageerror', e => console.log('PAGEERR', e.message));
page.on('console', m => { if (m.type() !== 'log') console.log('CONSOLE', m.type(), m.text()); });
await page.goto('http://127.0.0.1:8770/index.html', { waitUntil: 'load' });
await page.waitForFunction(() => window.__island && window.__island.ready);
await page.waitForTimeout(1200);
await page.evaluate(() => { __island.state.tools.rod = true; });
await page.click('#hotbar .slot:nth-child(3)'); await page.waitForTimeout(400);
const pond = await page.evaluate(() => __island.pond);
await page.evaluate((p) => __island.teleport(p.x, p.z + p.r + 0.75), pond);
await page.waitForTimeout(800);
console.log('target', JSON.stringify(await page.evaluate(() => __island.target)), 'eq', await page.evaluate(() => __island.state.equipped));
for (let i = 0; i < 2; i++) {
  await page.keyboard.press('Space');
  for (let k = 0; k < 6; k++) {
    await page.waitForTimeout(700);
    console.log('t+' + (k + 1) * 0.7, JSON.stringify(await page.evaluate(() => ({ fish: __island.state.inv.fish, toasts: [...document.querySelectorAll('.toast')].map(t => t.textContent), gains: [...document.querySelectorAll('.gain')].map(t => t.textContent) }))));
  }
}
await browser.close();
