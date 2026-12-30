// V0.4.1 검증 — 단어 교체(해금 0건) · 맨손 빈손 · 표류자/탐험가 복장 · 자원 노드 수 · iOS 오디오 잠금 해제
// 실행: tools/run.sh tools/test_v041.mjs [--base URL] [--out DIR]
import { chromium } from 'playwright';
import { mkdir } from 'node:fs/promises';

const argv = process.argv.slice(2);
const arg = (name, def) => { const i = argv.indexOf(name); return i >= 0 ? argv[i + 1] : def; };
const BASE = arg('--base', process.env.BASE || 'http://127.0.0.1:8770/index.html');
const OUT = arg('--out', process.env.OUT || '/workspace/work/survival_island_3d/shots');
await mkdir(OUT, { recursive: true });

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const errors = [];
const fails = [];
const R = { word: {}, look: {}, nodes: {}, audio: {} };
const ok = (name, cond, detail) => { if (!cond) fails.push(`${name}${detail !== undefined ? ' :: ' + JSON.stringify(detail) : ''}`); };
const ev = (page, fn, a) => page.evaluate(fn, a);
const shoot = async (page, name) => {
  for (let i = 0; i < 3; i++) { try { await page.screenshot({ path: `${OUT}/${name}`, timeout: 20000 }); return; } catch (e) { await page.waitForTimeout(700); } }
  errors.push(`[shot] ${name} failed`);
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
  await page.waitForTimeout(1000);
  return page;
}
const waitModal = (page, t = 10000) => page.waitForFunction(() => !document.getElementById('modal-backdrop').classList.contains('hidden'), null, { timeout: t, polling: 100 });
const waitModalHidden = (page, t = 8000) => page.waitForFunction(() => document.getElementById('modal-backdrop').classList.contains('hidden'), null, { timeout: t, polling: 100 });
const modalText = page => ev(page, () => ({ title: document.getElementById('modal-title').textContent, body: document.getElementById('modal-body').innerText }));

// ═══════════════════════════════════════════════════════════
//  1) DESKTOP — 단어 · 복장 · 빈손 · 노드 수 · 모달 전수 검사
// ═══════════════════════════════════════════════════════════
async function runDesktop() {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 1, locale: 'ko-KR', timezoneId: 'Asia/Seoul' });
  const page = await open(ctx, 'desktop');
  const log = (...a) => console.log('[D]', ...a);

  R.version = await ev(page, () => __island.version);
  ok('version is 0.4.1 or later (V0.5/V0.6/V0.7 build on V0.4.1)', /^0\.(4\.1|5\.\d+|6\.\d+|7\.\d+)$/.test(R.version), R.version);

  // ── ③ 자원 노드 수 ──
  R.nodes = await ev(page, () => __island.nodeSummary);
  log('nodeSummary', JSON.stringify(R.nodes));
  ok('node total is reduced (around 40~50% of 47 → 19~24)', R.nodes.total >= 19 && R.nodes.total <= 24, R.nodes);
  ok('node types reduced (palm<=9, log<=7, rock<=5, bush<=6)', R.nodes.byType.palm <= 9 && R.nodes.byType.log <= 7 && R.nodes.byType.rock <= 5 && R.nodes.byType.bush <= 6, R.nodes.byType);
  R.nodesNear = await ev(page, () => __island.nodesNear.map(n => ({ type: n.type, d: n.d })));
  log('nodesNear start', JSON.stringify(R.nodesNear));
  ok('no wild node within 3.5m of spawn', R.nodesNear.every(n => n.d >= 3.5), R.nodesNear);
  ok('one guaranteed log/rock/bush near spawn (palm at ~9.6m, outside nodesNear 8m)', ['log', 'rock', 'bush'].every(t => R.nodesNear.some(n => n.type === t && n.d < 8)), R.nodesNear);
  R.palmGuar = await ev(page, () => { const h = __island.hero; return __island.nodeSummary; });

  // ── ② 시작: 맨손(진짜 빈손) + 표류자 복장 ──
  R.look0 = await ev(page, () => __island.heroLook);
  log('heroLook stage0', JSON.stringify(R.look0));
  ok('starts as Lv.1 castaway outfit (no pack, no headband, no shoes, barefoot, faded shirt)',
    R.look0.stage === 0 && R.look0.outfit === 'castaway' && R.look0.pack === false && R.look0.headband === false && R.look0.shoes === false && R.look0.barefoot === true && R.look0.shirt === '#b6ab97', R.look0);
  ok('starts empty-handed (no tool model visible, state.tool null)', R.look0.tool === null && R.look0.heldTools.length === 0, R.look0);
  // 가까이 당겨서 복장 스크린샷 (표류자)
  await page.mouse.move(640, 430);
  await page.mouse.wheel(0, -3000);
  await page.waitForTimeout(900);
  await shoot(page, 'v041_desktop_castaway_start.png');
  R.distStart = await ev(page, () => +__island.camDist.toFixed(2));

  // ── ① 화면·모달 내 '해금' 0건 ──
  const wordHits = [];
  const scan = async (where) => {
    const t = await ev(page, () => document.getElementById('app').innerText + ' ' + [...document.querySelectorAll('.toast')].map(x => x.textContent).join(' '));
    if (t.includes('해금')) wordHits.push(where);
    return t;
  };
  await scan('main-hud');
  for (const [modal, selector] of [['bag', '.mbtn[data-modal="bag"]'], ['craft', '.mbtn[data-modal="craft"]'], ['build', '.mbtn[data-modal="build"]']]) {
    await page.click(selector); await waitModal(page); await page.waitForTimeout(250);
    const m = await modalText(page); R.word[modal] = m.body.slice(0, 400);
    if ((m.title + m.body).includes('해금')) wordHits.push(modal);
    if (modal === 'build') await shoot(page, 'v041_desktop_build_modal.png');
    await page.click('#modal-close'); await waitModalHidden(page);
  }
  await page.click('#btn-rest'); await waitModal(page); await page.waitForTimeout(200);
  { const m = await modalText(page); if ((m.title + m.body).includes('해금')) wordHits.push('rest'); }
  await page.click('#modal-close'); await waitModalHidden(page);
  await page.click('#btn-menu'); await waitModal(page); await page.waitForTimeout(200);
  { const m = await modalText(page); R.word.menu = m.body; if ((m.title + m.body).includes('해금')) wordHits.push('menu');
    ok('menu shows current version and 새로 열리는 것 wording', (m.body.includes('V' + R.version) || m.body.includes('V' + R.version.replace(/\.0$/, ''))) && m.body.includes('새로 열리는 것'), m.body.slice(0, 200));
    await page.click('[data-act="open-stage"]'); await page.waitForTimeout(300);
    const s = await modalText(page); R.word.stage = s.body;
    if ((s.title + s.body).includes('해금')) wordHits.push('stage-modal');
    ok('stage modal uses 열리는 것 (not 해금)', s.body.includes('열리는 것: 텃밭') && !s.body.includes('해금'), s.body.slice(0, 160));
  }
  await shoot(page, 'v041_desktop_stage_modal.png');
  await page.click('#modal-close'); await waitModalHidden(page);
  // 목표 카드 구조 칩 (엔딩 패널, stage 0 → '탐험가 단계에 열려요')
  await ev(page, () => { __island.state.goalIndex = 6; __island.give('wood', 1); });
  await page.waitForTimeout(500);
  R.word.goalChips = await ev(page, () => document.getElementById('goal-chips').innerText);
  if (R.word.goalChips.includes('해금')) wordHits.push('goal-chips');
  ok('goal card rescue chip says 탐험가 단계에 열려요', R.word.goalChips.includes('탐험가 단계에 열려요') && !R.word.goalChips.includes('해금'), R.word.goalChips);
  await shoot(page, 'v041_desktop_goal_ending_panel.png');

  // ── 단계 상승 토스트 문구 + 복장 전환 (Lv.2 생존자) ──
  await ev(page, () => {
    const s = __island.state; s.goalIndex = 0; s.driftOpened = 1;
    s.buildings.push({ type: 'campfire', x: 1.5, z: 5.5, rot: 0, stage: 1 });
    __island.state.stage = 0;
  });
  await page.waitForTimeout(1200);
  R.stage1 = await ev(page, () => ({ stage: __island.stage, look: __island.heroLook, toasts: [...document.querySelectorAll('.toast')].map(t => t.textContent) }));
  log('stage1', JSON.stringify(R.stage1));
  ok('stage up toast says 이제 텃밭을 지을 수 있어요 (no 해금)', R.stage1.toasts.some(t => t.includes('이제 텃밭을 지을 수 있어요')) && !R.stage1.toasts.some(t => t.includes('해금')), R.stage1.toasts);
  if (R.stage1.toasts.some(t => t.includes('해금'))) wordHits.push('stage1-toast');
  // V0.6 변경: Lv.1~2는 표류자 복장 유지, Lv.3 탐험가부터 탐험가 복장
  ok('Lv.2 survivor keeps castaway outfit (V0.6 outfit moves to Lv.3)', R.stage1.stage.index === 1 && R.stage1.look.outfit === 'castaway' && R.stage1.look.pack === false && R.stage1.look.headband === false && R.stage1.look.shoes === false && R.stage1.look.barefoot === true && R.stage1.look.shirt === '#b6ab97', R.stage1.look);
  await page.waitForTimeout(500);
  await shoot(page, 'v041_desktop_explorer_lv2.png');
  R.look1 = R.stage1.look;

  // ── Lv.4 개척자 토스트 (unlock: paradise) — 잠재 오류 없이 새 문구 ──
  await ev(page, () => {
    const s = __island.state;
    s.stage = 2; s.buildings.push({ type: 'farm', x: 4.5, z: 5.5, rot: 0, stage: 1 }, { type: 'workbench', x: 6.5, z: 5.5, rot: 0, stage: 1 }, { type: 'shelter', x: 8.5, z: 5.5, rot: 0, stage: 1 }, { type: 'collector', x: 10, z: 5.5, rot: 0, stage: 1 });
    s.tools.axe = true; s.tools.spear = true; s.tools.rod = true; s.statsLife.cooked = 1; s.statsLife.boars = 1;
    __island.checkStage();
  });
  await page.waitForTimeout(600);
  R.stage3 = await ev(page, () => ({ stage: __island.stage, look: __island.heroLook, toasts: [...document.querySelectorAll('.toast')].map(t => t.textContent) }));
  log('stage3', JSON.stringify(R.stage3));
  ok('Lv.4 pioneer toast says 이 섬에 남기로 결심할 수 있어요 (no crash, no 해금)', R.stage3.stage.index === 3 && R.stage3.toasts.some(t => t.includes('이 섬에 남기로 결심할 수 있어요')) && !R.stage3.toasts.some(t => t.includes('해금')), R.stage3);
  ok('Lv.3+ explorer switches to explorer outfit (V0.6)', R.stage3.look.outfit === 'explorer' && R.stage3.look.pack === true && R.stage3.look.headband === true && R.stage3.look.shoes === true && R.stage3.look.barefoot === false && R.stage3.look.shirt === '#ece4cf', R.stage3.look);
  if (R.stage3.toasts.some(t => t.includes('해금'))) wordHits.push('stage3-toast');
  // 성장 단계 모달에도 '열리는 것'이 '해금' 대신
  await page.click('#stage-chip'); await waitModal(page); await page.waitForTimeout(250);
  { const s = await modalText(page); if ((s.title + s.body).includes('해금')) wordHits.push('stage-modal-lv4'); R.word.stageLv4 = s.body.slice(0, 300); }
  await page.click('#modal-close'); await waitModalHidden(page);

  R.wordHits = wordHits;
  ok('no 해금 word anywhere on screen/modals/toasts', wordHits.length === 0, wordHits);

  // ── 도구 장착 → 해제하면 다시 진짜 빈손 ──
  await ev(page, () => { __island.state.tools.axe = true; });
  await page.click('#hotbar .slot:nth-child(1)'); await page.waitForTimeout(300);
  R.lookAxe = await ev(page, () => __island.heroLook);
  ok('equipping axe shows only axe', R.lookAxe.tool === 'axe' && R.lookAxe.heldTools.length === 1 && R.lookAxe.heldTools[0] === 'axe', R.lookAxe);
  await shoot(page, 'v041_desktop_explorer_axe.png');
  await page.click('#hotbar .slot:nth-child(1)'); await page.waitForTimeout(300);
  R.lookEmpty = await ev(page, () => __island.heroLook);
  ok('unequipping returns to truly empty hands (no stick)', R.lookEmpty.tool === null && R.lookEmpty.heldTools.length === 0, R.lookEmpty);

  // ── 세이브 로드 시 복장 적용 ──
  // V0.6: Lv.2로 로드해도 표류자 복장 — 자동 승급을 막기 위해 탐험가 조건(쉼터·작업대·도끼·창·수집기)을 비운 상태로 저장
  await ev(page, () => {
    const s = __island.state;
    s.buildings = s.buildings.filter(b => !['shelter', 'workbench', 'collector'].includes(b.type));
    s.tools = { axe: false, spear: false, rod: false, torch: false };
    s.stage = 1; __island.save();
  });
  await page.reload({ waitUntil: 'load' });
  await page.waitForFunction(() => window.__island && window.__island.ready, null, { timeout: 90000 });
  await page.waitForTimeout(900);
  R.lookReload = await ev(page, () => __island.heroLook);
  ok('saved stage 2 (index 1) loads with castaway outfit (V0.6)', R.lookReload.stage === 1 && R.lookReload.outfit === 'castaway' && R.lookReload.pack === false, R.lookReload);
  await ev(page, () => { __island.state.stage = 3; __island.save(); });
  await page.reload({ waitUntil: 'load' });
  await page.waitForFunction(() => window.__island && window.__island.ready, null, { timeout: 90000 });
  await page.waitForTimeout(900);
  R.lookReload3 = await ev(page, () => __island.heroLook);
  ok('saved stage 3 loads with explorer outfit (V0.6)', R.lookReload3.outfit === 'explorer' && R.lookReload3.pack === true, R.lookReload3);

  // ── ④ 클릭 후 AudioContext state ──
  await page.click('#scene', { position: { x: 640, y: 300 } });
  await page.waitForTimeout(500);
  R.audioClick = await ev(page, () => __island.audio);
  log('audio after click', JSON.stringify(R.audioClick));
  ok('audio.ctx.state is running after pointer/click', !!R.audioClick && R.audioClick.state === 'running', R.audioClick);
  ok('ocean loop gain audible (V0.4.1 0.08 → V0.5 0.13)', !!R.audioClick && R.audioClick.ocean >= 0.08, R.audioClick);

  await ctx.close();
}

// ═══════════════════════════════════════════════════════════
//  2) MOBILE 390×844 — 터치(touchstart/touchend)로 오디오 잠금 해제 + 터치 화면 단어 검사
// ═══════════════════════════════════════════════════════════
async function runMobile() {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: 'ko-KR', timezoneId: 'Asia/Seoul' });
  const page = await open(ctx, 'mobile');
  const log = (...a) => console.log('[M]', ...a);
  const client = await ctx.newCDPSession(page);
  const touch = async (type, x, y) => client.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1 }] });

  R.audioBeforeTouch = await ev(page, () => __island.audio);
  log('audio before touch', JSON.stringify(R.audioBeforeTouch));
  // 터치 시작·끝만으로(click 이벤트 없이) 오디오가 열린다
  await touch('touchStart', 195, 420); await page.waitForTimeout(80); await touch('touchEnd', 195, 420);
  await page.waitForTimeout(500);
  R.audioTouchOnly = await ev(page, () => __island.audio);
  log('audio after touch', JSON.stringify(R.audioTouchOnly));
  ok('touchend/touchstart alone unlocks audio (state running)', !!R.audioTouchOnly && R.audioTouchOnly.state === 'running', R.audioTouchOnly);
  // 탭(click) 경로도
  await page.tap('.mbtn[data-modal="build"]'); await waitModal(page); await page.waitForTimeout(300);
  R.audioAfterTap = await ev(page, () => __island.audio);
  ok('audio still running after tap', !!R.audioAfterTap && R.audioAfterTap.state === 'running', R.audioAfterTap);
  const m = await modalText(page);
  R.word.mobileBuild = m.body.slice(0, 300);
  ok('mobile build modal has 탐험가 단계 and no 해금', m.body.includes('탐험가 단계') && !m.body.includes('해금'), m.body.slice(0, 200));
  await shoot(page, 'v041_mobile_build_modal.png');
  await page.tap('#modal-close'); await waitModalHidden(page);
  await shoot(page, 'v041_mobile_start_castaway.png');
  R.lookMobile = await ev(page, () => __island.heroLook);
  ok('mobile starts as castaway with empty hands', R.lookMobile.outfit === 'castaway' && R.lookMobile.heldTools.length === 0 && R.lookMobile.pack === false, R.lookMobile);
  R.overflow = await ev(page, () => document.documentElement.scrollWidth - window.innerWidth);
  ok('mobile no horizontal overflow', R.overflow === 0, R.overflow);
  await ctx.close();
}

// ═══════════════════════════════════════════════════════════
//  3) FRESH DESKTOP — 키보드 입력만으로 오디오 잠금 해제
// ═══════════════════════════════════════════════════════════
async function runKeyboard() {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 1, locale: 'ko-KR', timezoneId: 'Asia/Seoul' });
  const page = await open(ctx, 'keyboard');
  R.audioBeforeKey = await ev(page, () => __island.audio);
  await page.keyboard.press('KeyW');
  await page.waitForTimeout(500);
  R.audioAfterKey = await ev(page, () => __island.audio);
  console.log('[K] audio before/after key', JSON.stringify(R.audioBeforeKey), JSON.stringify(R.audioAfterKey));
  ok('keydown unlocks audio (state running)', !!R.audioAfterKey && R.audioAfterKey.state === 'running', R.audioAfterKey);
  await ctx.close();
}

try { await runDesktop(); } catch (e) { errors.push('[desktop-run] ' + e.message + '\n' + (e.stack || '').split('\n').slice(0, 4).join('\n')); }
try { await runMobile(); } catch (e) { errors.push('[mobile-run] ' + e.message + '\n' + (e.stack || '').split('\n').slice(0, 4).join('\n')); }
try { await runKeyboard(); } catch (e) { errors.push('[keyboard-run] ' + e.message + '\n' + (e.stack || '').split('\n').slice(0, 4).join('\n')); }

console.log('\n===== V0.4.1 REPORT =====');
console.log(JSON.stringify(R, null, 1));
console.log('\nFAILS (' + fails.length + '):', fails.length ? '\n - ' + fails.join('\n - ') : 'none');
console.log('\nERRORS (' + errors.length + '):', errors.length ? '\n' + errors.join('\n') : 'none');
console.log('\nRESULT:', fails.length === 0 && errors.length === 0 ? 'PASS' : 'FAIL');
await browser.close();
