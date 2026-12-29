import { chromium } from 'playwright';
import { mkdir } from 'node:fs/promises';
const BASE = process.env.BASE || 'http://127.0.0.1:8770/index.html';
const OUT = '/workspace/work/survival_island_3d/shots';
await mkdir(OUT, { recursive: true });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const errors = [];
async function open(w, h, mobile) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: mobile ? 2 : 1, isMobile: mobile, hasTouch: mobile, locale: 'ko-KR', timezoneId: 'Asia/Seoul' });
  const page = await ctx.newPage();
  page.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') errors.push(`[console.${m.type()}] ${m.text()}`); });
  page.on('pageerror', e => errors.push('[pageerror] ' + e.message + '\n' + (e.stack || '')));
  page.on('requestfailed', r => errors.push('[reqfail] ' + r.url() + ' ' + (r.failure()?.errorText || '')));
  await page.goto(BASE, { waitUntil: 'load', timeout: 60000 });
  await page.waitForFunction(() => window.__island && window.__island.ready, null, { timeout: 60000 });
  await page.waitForTimeout(1500);
  return { ctx, page };
}
// desktop
{
  const { ctx, page } = await open(1280, 900, false);
  await page.screenshot({ path: `${OUT}/smoke_desktop.png` });
  const info = await page.evaluate(() => ({ state: { day: __island.state.day, hour: __island.state.hour, weather: __island.state.weather, inv: __island.state.inv, stats: __island.state.stats }, hero: __island.hero, target: __island.target, nodes: __island.nodeCount, activeNodes: __island.activeNodes, drift: __island.drift, sky: __island.sky, stats3d: __island.sceneStats, overflow: document.documentElement.scrollWidth - window.innerWidth }));
  console.log('DESKTOP', JSON.stringify(info));
  await ctx.close();
}
// mobile
{
  const { ctx, page } = await open(390, 844, true);
  await page.screenshot({ path: `${OUT}/smoke_mobile.png` });
  const info = await page.evaluate(() => ({ hero: __island.hero, target: __island.target, overflow: document.documentElement.scrollWidth - window.innerWidth, sky: __island.sky, stats3d: __island.sceneStats }));
  console.log('MOBILE', JSON.stringify(info));
  await ctx.close();
}
console.log('ERRORS:', errors.length ? '\n' + errors.join('\n') : 'none');
await browser.close();
