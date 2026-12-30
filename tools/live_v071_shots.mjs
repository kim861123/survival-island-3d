// V0.7.1 라이브(https://island.sokkup-nori.kr/) 실물 검수 — 스크린샷 4장 저장 + 핵심 상태 로그
// 실행: tools/run.sh tools/live_v071_shots.mjs [--base https://island.sokkup-nori.kr/] [--out shots/live]
import { chromium } from 'playwright';
import { mkdir } from 'node:fs/promises';

const argv = process.argv.slice(2);
const arg = (name, def) => { const i = argv.indexOf(name); return i >= 0 ? argv[i + 1] : def; };
const LIVE = arg('--base', 'https://island.sokkup-nori.kr/');
const OUT = arg('--out', '/workspace/work/survival_island_3d/shots/live');
await mkdir(OUT, { recursive: true });

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const errors = [];
const shoot = async (page, name) => { await page.screenshot({ path: `${OUT}/${name}`, timeout: 30000 }); return `${OUT}/${name}`; };
const frames = async (page, n = 4) => { const f0 = await page.evaluate(() => __island.frameNo); await page.waitForFunction(a => __island.frameNo >= a[0] + a[1], [f0, n], { timeout: 20000 }); };
const closeModalIfOpen = async (page) => { if (await page.evaluate(() => __island.modalKind)) { await page.click('#modal-close'); await page.waitForFunction(() => document.getElementById('modal-backdrop').classList.contains('hidden'), null, { timeout: 8000 }).catch(() => {}); } };

// ── 1) 데스크톱: 캠프 · 동굴 · 난파선 ──
{
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 1, locale: 'ko-KR', timezoneId: 'Asia/Seoul' });
  const page = await ctx.newPage();
  page.on('pageerror', e => errors.push('[desktop pageerror] ' + e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push('[desktop console] ' + m.text()); });
  const resp = await page.goto(LIVE, { waitUntil: 'load', timeout: 90000 });
  await page.waitForFunction(() => window.__island && window.__island.ready, null, { timeout: 90000 });
  await page.waitForTimeout(1200);
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'load', timeout: 90000 });
  await page.waitForFunction(() => window.__island && window.__island.ready, null, { timeout: 90000 });
  await page.waitForTimeout(900);
  const meta = await page.evaluate(() => ({ status: document.readyState, version: __island.version, schema: __island.schemaVersion, script: [...document.scripts].filter(s => s.type === 'module').map(s => s.src)[0], title: document.title }));
  console.log('LIVE', httpStatus(resp), JSON.stringify(meta));

  // 캠프 (Lv.2 건물 5종)
  await page.evaluate(() => {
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
  await page.reload({ waitUntil: 'load', timeout: 90000 });
  await page.waitForFunction(() => window.__island && window.__island.ready, null, { timeout: 90000 });
  await page.waitForTimeout(800);
  await page.evaluate(() => { const s = __island.state; s.hour = 13.5; s.stats.stamina = 100; s.weather = 'sunny'; __island.setWeather && __island.setWeather('sunny'); __island.teleport(1.4, 7.4); __island.setCameraAzimuth(0.3, 0.82, 22); });
  await frames(page, 6);
  await closeModalIfOpen(page);
  await frames(page, 3);
  const liCamp = await page.evaluate(() => { const l = __island.labelsInfo; return { shown: l.shown, hidden: l.hidden, overlaps: l.overlaps, pairs: l.pairs, texts: l.labels.map(x => x.text) }; });
  console.log('CAMP shot', await shoot(page, 'v071_desktop_camp.png'), JSON.stringify(liCamp));

  // 동굴 (낮)
  await page.evaluate(() => { __island.setHour(15); __island.teleport(-5.7, -7.6); __island.setCameraAzimuth(0.2, 0.95, 20); });
  await frames(page, 6);
  await closeModalIfOpen(page);
  const liCave = await page.evaluate(() => { const l = __island.labelsInfo; return { shown: l.shown, overlaps: l.overlaps }; });
  console.log('CAVE shot', await shoot(page, 'v071_desktop_cave.png'), JSON.stringify(liCave));

  // 난파선
  await page.evaluate(() => { const w = __island.landmarks.wreck; __island.teleport(w.x - 2.2, w.z - 2.0); __island.setCameraAzimuth(0.3, 0.95, 20); });
  await frames(page, 6);
  const liWreck = await page.evaluate(() => { const l = __island.labelsInfo; return { shown: l.shown, overlaps: l.overlaps, texts: l.labels.map(x => x.text) }; });
  const sc = await page.evaluate(() => __island.scenery);
  console.log('WRECK shot', await shoot(page, 'v071_desktop_wreck.png'), JSON.stringify({ liWreck, scenery: sc }));
  await ctx.close();
}

// ── 2) WebGL 비활성 모킹 → 폴백 화면 ──
{
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 1, locale: 'ko-KR', timezoneId: 'Asia/Seoul' });
  await ctx.addInitScript(() => {
    const orig = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, ...rest) {
      if (/webgl/i.test(String(type))) return null;
      return orig.call(this, type, ...rest);
    };
  });
  const page = await ctx.newPage();
  page.on('pageerror', e => errors.push('[fallback pageerror] ' + e.message));
  await page.goto(LIVE, { waitUntil: 'load', timeout: 90000 });
  await page.waitForFunction(() => { const g = document.getElementById('glerr'); return g && !g.classList.contains('hidden'); }, null, { timeout: 20000 });
  await page.waitForTimeout(900);
  const fb = await page.evaluate(() => ({ loadingGone: !document.getElementById('loading'), boot: window.__islandBoot, title: (document.querySelector('#glerr h2') || {}).textContent, tips: document.querySelectorAll('#glerr-tips li').length, retry: (document.getElementById('glerr-retry') || {}).textContent }));
  console.log('FALLBACK shot', await shoot(page, 'v071_webgl_fallback.png'), JSON.stringify(fb));
  await ctx.close();
}

function httpStatus(resp) { try { return resp ? resp.status() : null; } catch (e) { return null; } }
console.log('ERRORS:', errors.length ? '\n' + errors.join('\n') : 'none');
await browser.close();
process.exit(errors.length ? 1 : 0);
