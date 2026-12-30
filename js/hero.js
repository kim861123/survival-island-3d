import * as THREE from 'three';

// ─────────────────────────────────────────────────────────────
//  주인공 캐릭터 (로우폴리 카툰풍) + 도구 + 절차적 애니메이션
// ─────────────────────────────────────────────────────────────

function std(color, opts = {}) {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.82, ...opts });
}

export function createHero() {
  const SKIN = std(0xf4c096);
  const HAIR = std(0x4b2f1c, { roughness: 0.9 });
  const SHIRT = std(0xece4cf);
  const SHORTS = std(0x6e4b2a);
  // V0.4.1: Lv.1 표류자 복장 — 낡고 빛바랜 회갈색 티셔츠 · 빛바랜 반바지 · 맨발
  const SHIRT_OLD = std(0xb6ab97, { roughness: 0.96 });
  const SHORTS_OLD = std(0x8d8069, { roughness: 0.96 });
  const PATCH = std(0x9c8f79, { roughness: 0.98 });
  const TEAR = std(0x7a6e5c, { roughness: 1 });
  const BARE = std(0xefb88b, { roughness: 0.9 });
  const SANDAL = std(0x5a3d22);
  // 복장 부품 — setStage()에서 한 번에 갈아 끼운다
  const shirtMeshes = [];     // 셔츠(티셔츠) 메시: 표류자=SHIRT_OLD, 탐험가=SHIRT
  const shortsMeshes = [];    // 반바지 메시: 표류자=SHORTS_OLD, 탐험가=SHORTS
  const explorerOnly = [];    // Lv.2 생존자부터 보이는 탐험가 장비(배낭·머리띠·허리띠·신발·양말·팔 토시)
  const castawayOnly = [];    // Lv.1 표류자 전용(맨발·기운 천·찢어진 자락·허리 밧줄)
  const shoeMeshes = [];      // 신발(탐험가)
  const bareMeshes = [];      // 맨발(표류자)
  const LEATHER = std(0x8d5a2c);
  const LEATHER_D = std(0x5e3b1a);
  const ROLL = std(0xe4d8b2);
  const WOOD = std(0x8a6234);
  const IRON = std(0x9aa3ad, { roughness: 0.4, metalness: 0.65 });
  const ROPE = std(0xd8c08a, { roughness: 1 });

  const root = new THREE.Group();       // 발 위치 (지면)
  const body = new THREE.Group();       // 상체·머리 (bob 용)
  body.position.y = 0.0;
  root.add(body);

  // ── 몸통 ──
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.33, 0.6, 10), SHIRT);
  torso.position.y = 1.12;
  body.add(torso);
  const shoulders = new THREE.Mesh(new THREE.SphereGeometry(0.3, 10, 8), SHIRT);
  shoulders.scale.set(1.15, 0.5, 0.8);
  shoulders.position.y = 1.38;
  body.add(shoulders);
  shirtMeshes.push(torso, shoulders);
  const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 0.11, 10), LEATHER_D);
  belt.position.y = 0.86;
  body.add(belt);
  const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.1, 0.05), std(0xe0b040, { metalness: 0.6, roughness: 0.4 }));
  buckle.position.set(0, 0.86, 0.34);
  body.add(buckle);
  explorerOnly.push(belt, buckle);
  const waist = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.37, 0.26, 10), SHORTS);
  waist.position.y = 0.74;
  body.add(waist);
  shortsMeshes.push(waist);
  // 표류자: 허리 밧줄 + 기운 천(패치) + 찢어진 자락
  const waistCord = new THREE.Mesh(new THREE.TorusGeometry(0.365, 0.022, 5, 16), ROPE);
  waistCord.rotation.x = Math.PI / 2;
  waistCord.position.y = 0.85;
  body.add(waistCord);
  const patch = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.17, 0.025), PATCH);
  patch.position.set(-0.11, 1.19, 0.298); patch.rotation.z = 0.22;
  body.add(patch);
  const tear1 = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.035, 0.02), TEAR);
  tear1.position.set(0.13, 1.04, 0.305); tear1.rotation.z = -0.32;
  body.add(tear1);
  const tear2 = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.03, 0.02), TEAR);
  tear2.position.set(0.06, 1.31, 0.282); tear2.rotation.z = 0.16;
  body.add(tear2);
  castawayOnly.push(waistCord, patch, tear1, tear2);
  for (const [x, z] of [[0, 0.35], [0.30, 0.18], [-0.31, 0.15], [-0.12, -0.33], [0.16, -0.31]]) {
    const tri = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.16, 3), SHORTS_OLD);
    tri.rotation.x = Math.PI;
    tri.position.set(x, 0.6, z);
    body.add(tri);
    castawayOnly.push(tri);
  }

  // ── 머리 ──
  const head = new THREE.Group();
  head.position.y = 1.72;
  body.add(head);
  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.27, 14, 11), SKIN);
  skull.scale.set(0.96, 1.02, 0.96);
  head.add(skull);
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 0.12, 8), SKIN);
  neck.position.y = -0.27;
  head.add(neck);
  // 헝클어진 갈색 머리 (구슬 여러 개)
  const hairDefs = [
    [0, 0.2, -0.04, 0.24], [-0.16, 0.17, 0.02, 0.17], [0.16, 0.17, 0.02, 0.17], [0, 0.18, -0.18, 0.2],
    [-0.2, 0.08, -0.12, 0.15], [0.2, 0.08, -0.12, 0.15], [0, 0.26, 0.1, 0.14], [-0.1, 0.26, 0.12, 0.12], [0.11, 0.24, 0.14, 0.11],
  ];
  for (const [x, y, z, r] of hairDefs) {
    const h = new THREE.Mesh(new THREE.SphereGeometry(r, 9, 7), HAIR);
    h.position.set(x, y, z);
    head.add(h);
  }
  // 앞머리 삐죽
  const bang = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.22, 6), HAIR);
  bang.position.set(0.06, 0.24, 0.2); bang.rotation.x = 1.25;
  head.add(bang);
  // 눈
  for (const x of [-0.1, 0.1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.035, 6, 5), std(0x1d1410, { roughness: 0.3 }));
    eye.position.set(x, -0.01, 0.245);
    head.add(eye);
  }
  // 이마 띠 (모험가 두건) — 탐험가 복장부터
  const band = new THREE.Mesh(new THREE.TorusGeometry(0.255, 0.035, 6, 18), std(0x3f8f5a));
  band.rotation.x = Math.PI / 2 - 0.18;
  band.position.y = 0.11;
  head.add(band);
  explorerOnly.push(band);

  // ── 배낭 ──
  const pack = new THREE.Group();
  pack.position.set(0, 1.14, -0.36);
  body.add(pack);
  const packMain = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.58, 0.28), LEATHER);
  pack.add(packMain);
  const packPocket = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.24, 0.12), LEATHER_D);
  packPocket.position.set(0, -0.12, -0.17);
  pack.add(packPocket);
  const flap = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.18, 0.3), LEATHER_D);
  flap.position.set(0, 0.24, 0.0);
  pack.add(flap);
  const roll = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.58, 10), ROLL);
  roll.rotation.z = Math.PI / 2;
  roll.position.set(0, 0.39, -0.02);
  pack.add(roll);
  for (const x of [-0.17, 0.17]) {
    const strap = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.62, 0.04), LEATHER_D);
    strap.position.set(x, -0.05, -0.2);
    pack.add(strap);
  }
  // 어깨끈 (앞으로)
  const packStraps = [];
  for (const x of [-0.19, 0.19]) {
    const s = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.5, 0.04), LEATHER_D);
    s.position.set(x, 1.2, 0.27);
    s.rotation.x = -0.08;
    body.add(s);
    packStraps.push(s);
  }
  explorerOnly.push(pack, ...packStraps);

  // ── 팔 ──
  function makeArm(side) {
    const g = new THREE.Group();
    g.position.set(side * 0.4, 1.38, 0);
    const upper = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.09, 0.62, 8), SKIN);
    upper.position.y = -0.31;
    g.add(upper);
    const wrap = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.12, 8), ROPE);
    wrap.position.y = -0.5;
    g.add(wrap);
    explorerOnly.push(wrap);
    const hand = new THREE.Group();
    hand.position.y = -0.66;
    g.add(hand);
    const fist = new THREE.Mesh(new THREE.SphereGeometry(0.095, 8, 6), SKIN);
    hand.add(fist);
    // 어깨 구슬
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.115, 8, 6), SHIRT);
    g.add(cap);
    shirtMeshes.push(cap);
    body.add(g);
    return { g, hand };
  }
  const armL = makeArm(-1);
  const armR = makeArm(1);

  // ── 다리 ──
  function makeLeg(side) {
    const g = new THREE.Group();
    g.position.set(side * 0.16, 0.72, 0);
    const thigh = new THREE.Mesh(new THREE.CylinderGeometry(0.125, 0.11, 0.42, 8), SHORTS);
    thigh.position.y = -0.2;
    g.add(thigh);
    shortsMeshes.push(thigh);
    const shin = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.085, 0.36, 8), SKIN);
    shin.position.y = -0.52;
    g.add(shin);
    const sock = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.095, 0.1, 8), ROPE);
    sock.position.y = -0.66;
    g.add(sock);
    const foot = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.11, 0.32), SANDAL);
    foot.position.set(0, -0.68, 0.07);
    g.add(foot);
    // 표류자는 맨발
    const bare = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.09, 0.3), BARE);
    bare.position.set(0, -0.665, 0.07);
    g.add(bare);
    explorerOnly.push(sock, foot);
    castawayOnly.push(bare);
    shoeMeshes.push(foot);
    bareMeshes.push(bare);
    root.add(g);
    return g;
  }
  const legL = makeLeg(-1);
  const legR = makeLeg(1);

  // ── 도구들 (오른손에 장착) ──
  const toolGroup = new THREE.Group();
  armR.hand.add(toolGroup);

  function makeAxe() {
    const g = new THREE.Group();
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.04, 0.82, 7), WOOD);
    handle.rotation.x = Math.PI / 2;
    handle.position.z = 0.3;
    g.add(handle);
    const headB = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.28, 0.3), IRON);
    headB.position.set(0, -0.13, 0.62);
    g.add(headB);
    const edge = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.06, 0.33), std(0xd9e0e8, { metalness: 0.7, roughness: 0.25 }));
    edge.position.set(0, -0.26, 0.64);
    g.add(edge);
    const wrap = new THREE.Mesh(new THREE.TorusGeometry(0.045, 0.02, 5, 8), ROPE);
    wrap.position.z = 0.56;
    g.add(wrap);
    return g;
  }
  function makeSpear() {
    const g = new THREE.Group();
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.035, 1.95, 7), WOOD);
    pole.rotation.x = Math.PI / 2;
    pole.position.z = 0.78;
    g.add(pole);
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.085, 0.34, 6), std(0x8e959c, { flatShading: true, roughness: 0.8 }));
    tip.rotation.x = Math.PI / 2;
    tip.position.z = 1.9;
    g.add(tip);
    const tie = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.022, 5, 8), ROPE);
    tie.position.z = 1.68;
    g.add(tie);
    return g;
  }
  function makeRod() {
    const g = new THREE.Group();
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.03, 1.75, 6), WOOD);
    pole.rotation.x = Math.PI / 2 - 0.55;
    pole.position.set(0, 0.36, 0.55);
    g.add(pole);
    const tipPos = new THREE.Vector3(0, 0.36 + Math.sin(0.55) * 0.875, 0.55 + Math.cos(0.55) * 0.875);
    const line = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 1.5, 4), std(0xf2f2f2, { roughness: 0.3 }));
    line.position.copy(tipPos).add(new THREE.Vector3(0, -0.75, 0.35));
    g.add(line);
    const bob = new THREE.Mesh(new THREE.SphereGeometry(0.07, 7, 6), std(0xe84a3a));
    bob.position.copy(tipPos).add(new THREE.Vector3(0, -1.5, 0.35));
    g.add(bob);
    g.userData.line = line; g.userData.bob = bob; g.userData.tip = tipPos;
    return g;
  }
  function makeTorch() {
    const g = new THREE.Group();
    const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 0.7, 6), WOOD);
    stick.rotation.x = Math.PI / 2;
    stick.position.z = 0.25;
    g.add(stick);
    const wrapM = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.06, 0.2, 7), ROPE);
    wrapM.rotation.x = Math.PI / 2;
    wrapM.position.z = 0.58;
    g.add(wrapM);
    const flame = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.34, 6), new THREE.MeshBasicMaterial({ color: 0xffa030, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false }));
    flame.position.set(0, 0.12, 0.72);
    flame.rotation.x = -0.35;
    g.add(flame);
    const flame2 = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.2, 6), new THREE.MeshBasicMaterial({ color: 0xffe680, transparent: true, opacity: 1, blending: THREE.AdditiveBlending, depthWrite: false }));
    flame2.position.set(0, 0.1, 0.74);
    g.add(flame2);
    const light = new THREE.PointLight(0xffb050, 0, 14, 1.9);
    light.position.set(0, 0.2, 0.8);
    g.add(light);
    g.userData = { flame, flame2, light };
    return g;
  }

  const tools = {
    axe: makeAxe(),
    spear: makeSpear(),
    rod: makeRod(),
    torch: makeTorch(),
  };
  for (const k of Object.keys(tools)) {
    tools[k].visible = false;
    toolGroup.add(tools[k]);
  }
  // 횃불 불꽃/빛은 그림자 안 켬
  for (const k of Object.keys(tools)) {
    tools[k].traverse(o => { if (o.isMesh && o.material && o.material.blending === THREE.AdditiveBlending) o.castShadow = false; });
  }

  // 그림자 설정
  root.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = false; } });
  root.traverse(o => { if (o.isMesh && o.material && o.material.transparent) o.castShadow = false; });

  const state = {
    phase: 0,
    actionTimer: 0,
    actionDur: 0.48,
    walkBlend: 0,
    tool: null,
    fishing: false,
    yaw: Math.PI,
    fishingTime: 0,
    stage: 0,          // V0.4.1: 성장 단계 (0 = Lv.1 표류자)
  };

  // V0.4.1: 맨손이면 손에 아무것도 들지 않은 진짜 빈손
  function setTool(name) {
    state.tool = name && tools[name] ? name : null;
    for (const k of Object.keys(tools)) tools[k].visible = state.tool ? (k === state.tool) : false;
  }
  setTool(null);

  // V0.4.1: 성장 단계별 복장 — Lv.1 표류자(낡은 티셔츠·맨발·배낭 없음) / Lv.2 생존자 이상(탐험가 복장)
  function setStage(stage) {
    const s = Math.max(0, Math.floor(Number(stage) || 0));
    state.stage = s;
    const castaway = s < 1;
    for (const m of shirtMeshes) m.material = castaway ? SHIRT_OLD : SHIRT;
    for (const m of shortsMeshes) m.material = castaway ? SHORTS_OLD : SHORTS;
    for (const o of explorerOnly) o.visible = !castaway;
    for (const o of castawayOnly) o.visible = castaway;
  }
  setStage(0);

  function getLook() {
    return {
      stage: state.stage,
      outfit: state.stage < 1 ? 'castaway' : 'explorer',
      pack: pack.visible,
      headband: band.visible,
      shoes: shoeMeshes.length ? shoeMeshes[0].visible : false,
      barefoot: bareMeshes.length ? bareMeshes[0].visible : false,
      shirt: '#' + shirtMeshes[0].material.color.getHexString(),
      tool: state.tool,
      heldTools: Object.keys(tools).filter(k => tools[k].visible),
    };
  }

  function startAction(dur = 0.48) {
    state.actionTimer = dur;
    state.actionDur = dur;
  }

  function update(dt, t, opts = {}) {
    const moving = !!opts.moving;
    const speed = opts.speed || 0;
    const night = opts.night ?? 0;

    // 걷기 블렌드
    state.walkBlend += ((moving ? 1 : 0) - state.walkBlend) * Math.min(1, dt * 10);
    if (moving) state.phase += dt * (5.2 + speed * 0.9);

    const wb = state.walkBlend;
    const sw = Math.sin(state.phase);

    // 다리
    legL.rotation.x = sw * 0.78 * wb;
    legR.rotation.x = -sw * 0.78 * wb;

    // 몸통 bob / 숨쉬기
    const bob = Math.abs(Math.cos(state.phase)) * 0.07 * wb + Math.sin(t * 2.1) * 0.012 * (1 - wb);
    body.position.y = bob;
    body.rotation.x = 0.07 * wb;

    // 팔 기본 스윙
    let armLX = sw * 0.62 * wb;
    let armRX = -sw * 0.42 * wb - (state.tool ? 0.28 : 0.05);
    let armRZ = -0.08;
    let armLZ = 0.1;
    let bodyTwist = sw * 0.06 * wb;

    // 채집/벌목 스윙
    if (state.actionTimer > 0) {
      state.actionTimer = Math.max(0, state.actionTimer - dt);
      const p = 1 - state.actionTimer / state.actionDur;
      // 0 → 0.42 : 들어올림, 0.42 → 0.72 : 내려치기, → 1 : 복귀
      let a;
      if (p < 0.42) {
        const k = p / 0.42;
        a = -0.3 - 2.15 * (1 - Math.pow(1 - k, 2));
      } else if (p < 0.72) {
        const k = (p - 0.42) / 0.3;
        a = -2.45 + 3.25 * (k * k * (3 - 2 * k));
      } else {
        const k = (p - 0.72) / 0.28;
        a = 0.8 - 1.1 * k;
      }
      armRX = a;
      armRZ = -0.22;
      bodyTwist += Math.sin(p * Math.PI) * 0.22;
      body.rotation.x = 0.07 * wb + Math.sin(p * Math.PI) * 0.14;
    }

    // 낚시 자세
    if (state.fishing) {
      state.fishingTime += dt;
      armRX = -0.95 + Math.sin(t * 2.2) * 0.05;
      armRZ = -0.25;
      armLX = -0.35;
      body.rotation.x = 0.05;
      if (state.tool === 'rod') {
        const rod = tools.rod;
        const bobber = rod.userData.bob;
        bobber.position.y = rod.userData.tip.y - 1.5 + Math.sin(t * 4.2) * 0.08;
        rod.userData.line.position.y = rod.userData.tip.y - 0.75 + Math.sin(t * 4.2) * 0.04;
      }
    }

    armL.g.rotation.x += (armLX - armL.g.rotation.x) * Math.min(1, dt * 16);
    armL.g.rotation.z = armLZ;
    armR.g.rotation.x += (armRX - armR.g.rotation.x) * Math.min(1, dt * 22);
    armR.g.rotation.z = armRZ;
    body.rotation.y += (bodyTwist - body.rotation.y) * Math.min(1, dt * 14);

    // 머리 살짝 끄덕
    head.rotation.x = Math.sin(t * 1.7) * 0.025;
    head.rotation.y = -body.rotation.y * 0.5;

    // 횃불 불빛
    if (state.tool === 'torch') {
      const tu = tools.torch.userData;
      const k = 0.85 + 0.2 * Math.sin(t * 14) * Math.sin(t * 8.3);
      tu.flame.scale.set(1, k, 1);
      tu.flame2.scale.set(1, 0.9 + 0.2 * Math.sin(t * 17), 1);
      tu.light.intensity = (35 + night * 55) * k;
    }

    // 회전 (yaw 보간)
    root.rotation.y = state.yaw;
  }

  function setYaw(target, dt, instant = false) {
    if (instant) { state.yaw = target; root.rotation.y = target; return; }
    let d = target - state.yaw;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    state.yaw += d * Math.min(1, dt * 12);
  }

  function setFishing(on) {
    state.fishing = on;
    if (on) state.fishingTime = 0;
  }

  return { root, body, head, armL, armR, legL, legR, tools, state, setTool, setStage, getLook, startAction, update, setYaw, setFishing };
}
