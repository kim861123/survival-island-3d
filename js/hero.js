import * as THREE from 'three';

// ─────────────────────────────────────────────────────────────
//  주인공 캐릭터 (로우폴리 카툰풍) + 도구(3D 디테일) + 절차적 애니메이션
//  V0.5: 도구별 3D 메시 업그레이드(돌도끼·창·낚싯대·횃불) + 도구별 전용 모션
//        (도끼질 chop · 창 찌르기 thrust · 손 뻗기 reach · 횃불 흔들기 sway · 잡아당기기 grab) + 낚싯대 캐스팅
// ─────────────────────────────────────────────────────────────

function std(color, opts = {}) {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.82, ...opts });
}

const EQUIP_DUR = 0.32;   // 도구를 새로 들 때 팔을 들어 올리는 장착 모션 길이
const CAST_DUR = 0.55;    // 낚싯대 캐스팅 모션(뒤로 들었다가 앞으로 채찍) 길이
const UP = new THREE.Vector3(0, 1, 0);
const clamp01 = v => Math.max(0, Math.min(1, v));
const smooth = k => k * k * (3 - 2 * k);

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
  // V0.4.1: 복장 부품 — Lv.1~2 표류자(낡은 티셔츠·맨발·배낭 없음) / Lv.3 탐험가 이상(탐험가 장비)
  const explorerOnly = [];    // V0.6: Lv.3 탐험가부터 보이는 장비(배낭·머리띠·허리띠·신발·양말·팔 토시)
  const castawayOnly = [];    // V0.6: Lv.1~2 표류자 전용(맨발·기운 천·찢어진 자락·허리 밧줄)
  const shoeMeshes = [];      // 신발(탐험가)
  const bareMeshes = [];      // 맨발(표류자)
  const LEATHER = std(0x8d5a2c);
  const LEATHER_D = std(0x5e3b1a);
  const ROLL = std(0xe4d8b2);
  const WOOD = std(0x8a6234);
  const WOOD_L = std(0xa5773f, { roughness: 0.85 });
  const WOOD_D = std(0x6f4c24, { roughness: 0.92 });
  const IRON = std(0x9aa3ad, { roughness: 0.4, metalness: 0.65 });
  const ROPE = std(0xd8c08a, { roughness: 1 });
  const STONE = std(0x8f959c, { roughness: 0.7, flatShading: true });
  const STONE_DK = std(0x717880, { roughness: 0.75, flatShading: true });
  const STONE_EDGE = std(0xd8dee6, { roughness: 0.3, metalness: 0.25, flatShading: true });
  const CLOTH_WRAP = std(0xcbb283, { roughness: 1 });
  const CHAR = std(0x3d3028, { roughness: 0.98 });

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

  // ── 도구들 (오른손에 장착) ─────────────────────────────────
  //  V0.5: 각 도구를 여러 부품의 3D 메시로 조립 — 손잡이 감김·석기 날·묶음 끈·격자 등 디테일 추가
  const toolGroup = new THREE.Group();
  armR.hand.add(toolGroup);

  // +Z를 축으로 하는 원기둥 조각 (시작점 from, 길이 len, 기울기 tilt)
  function stick(from, len, r0, r1, mat, opts = {}) {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r1, r0, len, opts.seg || 7), mat);
    const dir = new THREE.Vector3(opts.dx || 0, opts.dy || 0, opts.dz ?? 1).normalize();
    m.position.copy(from).addScaledVector(dir, len / 2);
    m.quaternion.setFromUnitVectors(UP, dir);
    return { mesh: m, end: from.clone().addScaledVector(dir, len) };
  }
  function bandRing(z, r, tube = 0.016, mat = ROPE, x = 0, y = 0) {
    const t = new THREE.Mesh(new THREE.TorusGeometry(r, tube, 5, 10), mat);
    t.position.set(x, y, z);
    return t;
  }

  function makeAxe() {
    const g = new THREE.Group();
    // 자루: 아래 손잡이(짙은 나무) + 위 자루(밝은 나무) — 살짝 굽은 느낌
    let s = stick(new THREE.Vector3(0, 0, -0.1), 0.36, 0.04, 0.036, WOOD_D);
    g.add(s.mesh);
    const s2 = stick(s.end, 0.5, 0.036, 0.044, WOOD_L);
    s2.mesh.position.y += 0.012;   // 살짝 위로 꺾인 자루
    g.add(s2.mesh);
    // 손잡이 감김 밧줄 3겹
    for (const z of [0.0, 0.08, 0.16]) g.add(bandRing(z, 0.045, 0.016));
    // 자루 끝 (장식 나무쐐기)
    const butt = new THREE.Mesh(new THREE.SphereGeometry(0.045, 7, 6), WOOD_D);
    butt.position.z = -0.11; g.add(butt);
    // 석기 머리 — 중심 덩어리 + 넓은 날 + 날 끝 하이라이트
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.19, 0.27), STONE);
    head.position.set(0, -0.11, 0.66); head.rotation.z = 0.04;
    g.add(head);
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.2, 0.31), STONE_EDGE);
    blade.position.set(0, -0.29, 0.675); blade.rotation.z = 0.05;
    g.add(blade);
    const bladeEdge = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.05, 0.32), std(0xeef3f8, { roughness: 0.2, metalness: 0.35 }));
    bladeEdge.position.set(0, -0.395, 0.68);
    g.add(bladeEdge);
    // 뒤쪽 둔탁한 돌망치
    const poll = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.11, 0.13), STONE_DK);
    poll.position.set(0, 0.04, 0.665);
    g.add(poll);
    // 자루에 머리를 X자로 동여맨 밧줄
    g.add(bandRing(0.53, 0.055, 0.018));
    g.add(bandRing(0.63, 0.055, 0.018));
    for (const sgn of [-1, 1]) {
      const strap = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.36, 0.035), ROPE);
      strap.position.set(0, -0.1, 0.66);
      strap.rotation.z = sgn * 0.55;
      g.add(strap);
    }
    // 쐐기 돌 조각
    const chip = new THREE.Mesh(new THREE.TetrahedronGeometry(0.045, 0), STONE_DK);
    chip.position.set(0.05, -0.02, 0.6); chip.rotation.set(0.4, 0.2, 0.3);
    g.add(chip);
    return g;
  }

  function makeSpear() {
    const g = new THREE.Group();
    // 긴 자루 (2단: 손잡이 부분은 짙게, 앞은 밝게)
    let s = stick(new THREE.Vector3(0, 0, -0.16), 0.84, 0.034, 0.03, WOOD_D);
    g.add(s.mesh);
    const s2 = stick(s.end, 1.12, 0.03, 0.024, WOOD_L);
    g.add(s2.mesh);
    // 손잡이 감김
    for (const z of [-0.04, 0.06, 0.16]) g.add(bandRing(z, 0.04, 0.017));
    // 자루 끝 장식
    const butt = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.1, 6), STONE_DK);
    butt.position.z = -0.22; butt.rotation.x = -Math.PI / 2;
    g.add(butt);
    // 결속 밧줄 (창날을 자루에 단단히 묶음)
    const collarA = bandRing(1.72, 0.05, 0.02);
    const collarB = bandRing(1.79, 0.05, 0.02);
    g.add(collarA, collarB);
    // 석기 창날: 대형 + 좌우 배코(가시)
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.095, 0.4, 5), STONE);
    tip.rotation.x = Math.PI / 2;
    tip.position.z = 2.02;
    tip.rotation.y = Math.PI / 5;
    g.add(tip);
    const tipEdge = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.22, 4), STONE_EDGE);
    tipEdge.rotation.x = Math.PI / 2;
    tipEdge.position.z = 2.12;
    g.add(tipEdge);
    for (const sgn of [-1, 1]) {
      const barb = new THREE.Mesh(new THREE.ConeGeometry(0.035, 0.18, 4), STONE_DK);
      barb.position.set(sgn * 0.075, 0, 1.8);
      barb.rotation.z = sgn * -1.05;
      g.add(barb);
    }
    // 날 아래 장식 깃(붉은 천 조각 2장)
    for (const sgn of [-1, 1]) {
      const feather = new THREE.Mesh(new THREE.PlaneGeometry(0.06, 0.24), std(0xc9473a, { roughness: 0.9, side: THREE.DoubleSide }));
      feather.position.set(sgn * 0.05, -0.02, 1.6);
      feather.rotation.set(0.5, sgn * 0.5, sgn * 0.3);
      g.add(feather);
    }
    return g;
  }

  function makeRod() {
    const g = new THREE.Group();
    // 손잡이 (짙은 나무 + 가죽 감김)
    let h = stick(new THREE.Vector3(0, 0, 0.02), 0.34, 0.042, 0.036, WOOD_D);
    g.add(h.mesh);
    for (const z of [0.06, 0.14, 0.22]) g.add(bandRing(z, 0.046, 0.017, LEATHER_D));
    // 릴 (원통 + 손잡이 크랭크)
    const reel = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 0.055, 10), IRON);
    reel.rotation.z = Math.PI / 2;
    reel.position.set(0.075, -0.04, 0.36);
    g.add(reel);
    const reelCore = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.07, 8), ROPE);
    reelCore.rotation.z = Math.PI / 2;
    reelCore.position.copy(reel.position);
    g.add(reelCore);
    const crank = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.11, 0.025), WOOD_D);
    crank.position.set(0.11, -0.09, 0.38);
    g.add(crank);
    // 3단으로 가늘어지는 낚싯대 (뒤로 갈수록 위로 휘는 곡선)
    let from = new THREE.Vector3(0, 0.02, 0.32);
    const segs = [[0.62, 0.028, 0.02, 0.10], [0.58, 0.02, 0.014, 0.27], [0.5, 0.014, 0.007, 0.5]];
    for (const [len, r0, r1, tilt] of segs) {
      const sg = stick(from, len, r0, r1, WOOD_L, { dy: Math.sin(tilt), dz: Math.cos(tilt), seg: 6 });
      g.add(sg.mesh);
      from = sg.end;
    }
    const tipPos = from.clone();
    // 가이드 링 2개
    for (const f of [0.55, 0.3]) {
      const p = new THREE.Vector3(0, 0.02, 0.32 + (tipPos.z - 0.32) * f);
      p.y = 0.02 + (tipPos.y - 0.02) * f * f;
      const guide = new THREE.Mesh(new THREE.TorusGeometry(0.024, 0.008, 5, 8), IRON);
      guide.position.copy(p);
      guide.rotation.y = Math.PI / 2;
      g.add(guide);
    }
    // 낚싯줄 + 찌 (도구 안에 매달린 기본 상태 — 캐스팅 중에는 castGroup이 대신 그린다)
    const hang = new THREE.Group();
    hang.position.copy(tipPos);
    const line = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 1.05, 4), std(0xf2f2f2, { roughness: 0.3 }));
    line.position.y = -0.525;
    hang.add(line);
    const bob = new THREE.Mesh(new THREE.SphereGeometry(0.07, 7, 6), std(0xe84a3a));
    bob.position.y = -1.08;
    hang.add(bob);
    const bobCap = new THREE.Mesh(new THREE.SphereGeometry(0.045, 6, 5), std(0xf8f4ea));
    bobCap.position.y = -0.03;
    bob.add(bobCap);
    g.add(hang);
    g.userData = { tip: tipPos, hang, line, bob, hangBob: bob };
    return g;
  }

  function makeTorch() {
    const g = new THREE.Group();
    // 자루
    let s = stick(new THREE.Vector3(0, 0, -0.08), 0.7, 0.045, 0.036, WOOD_D);
    g.add(s.mesh);
    // 손잡이 감김 2겹
    g.add(bandRing(0.04, 0.047, 0.017));
    g.add(bandRing(0.14, 0.047, 0.017));
    // 불머리: 천을 감은 굵은 머리 + 그을린 윗부분
    const headWrap = new THREE.Mesh(new THREE.CylinderGeometry(0.082, 0.07, 0.24, 8), CLOTH_WRAP);
    headWrap.rotation.x = Math.PI / 2;
    headWrap.position.z = 0.62;
    g.add(headWrap);
    const headTop = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.082, 0.12, 8), CHAR);
    headTop.rotation.x = Math.PI / 2;
    headTop.position.z = 0.76;
    g.add(headTop);
    for (const z of [0.5, 0.58, 0.66]) g.add(bandRing(z, 0.086, 0.016));
    // 불꽃 3겹 (바깥 주황 → 가운데 노랑 → 속심 밝은 노랑) — 가산 혼합
    const flameMatO = new THREE.MeshBasicMaterial({ color: 0xff5a1a, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false });
    const flameMatM = new THREE.MeshBasicMaterial({ color: 0xffa030, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false });
    const flameMatI = new THREE.MeshBasicMaterial({ color: 0xffe680, transparent: true, opacity: 1, blending: THREE.AdditiveBlending, depthWrite: false });
    const flame = new THREE.Mesh(new THREE.ConeGeometry(0.125, 0.42, 6), flameMatO);
    flame.position.set(0, 0.16, 0.82); flame.rotation.x = -0.32;
    g.add(flame);
    const flame2 = new THREE.Mesh(new THREE.ConeGeometry(0.085, 0.3, 6), flameMatM);
    flame2.position.set(0, 0.14, 0.84); flame2.rotation.x = -0.32;
    g.add(flame2);
    const flame3 = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.2, 7), flameMatI);
    flame3.position.set(0, 0.12, 0.85); flame3.rotation.x = -0.32;
    g.add(flame3);
    // 불꽃 코어 빛무리
    const glow = new THREE.Mesh(new THREE.SphereGeometry(0.15, 7, 6), new THREE.MeshBasicMaterial({ color: 0xffb24a, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false }));
    glow.position.set(0, 0.12, 0.86);
    g.add(glow);
    // 불티 4개 (작은 팔면체가 위로 떠오름)
    const embers = [];
    for (let i = 0; i < 4; i++) {
      const e = new THREE.Mesh(new THREE.OctahedronGeometry(0.024, 0), new THREE.MeshBasicMaterial({ color: 0xffc04a, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false }));
      e.userData = { ox: (i - 1.5) * 0.05, oz: (i % 2 ? 0.04 : -0.03) };
      e.position.set(e.userData.ox, 0.18, 0.84);
      g.add(e);
      embers.push(e);
    }
    // 횃불 빛
    const light = new THREE.PointLight(0xffb050, 0, 14, 1.9);
    light.position.set(0, 0.22, 0.86);
    g.add(light);
    g.userData = { flame, flame2, flame3, glow, light, embers };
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
  // 불꽃·불티·빛무리는 그림자 안 켬
  for (const k of Object.keys(tools)) {
    tools[k].traverse(o => {
      if (o.isMesh && o.material && o.material.blending === THREE.AdditiveBlending) { o.castShadow = false; o.receiveShadow = false; }
    });
  }

  // ── 낚싯대 캐스팅 연출 (hero root 기준: 앞쪽 +Z 물 위로 찌가 날아가 둥둥) ──
  const castGroup = new THREE.Group();
  root.add(castGroup);
  const castLine = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 1, 4), std(0xf6f6f6, { roughness: 0.3 }));
  castLine.geometry.translate(0, 0.5, 0);   // 밑동이 원점 → quaternion+scale.y로 끝점까지 잇는다
  castLine.frustumCulled = false;
  const castBob = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 6), std(0xe84a3a));
  const castBobCap = new THREE.Mesh(new THREE.SphereGeometry(0.05, 6, 5), std(0xf8f4ea));
  castBobCap.position.y = 0.065;
  castBob.add(castBobCap);
  castGroup.add(castLine, castBob);
  castGroup.visible = false;

  // 그림자 설정
  root.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = false; } });
  root.traverse(o => { if (o.isMesh && o.material && o.material.transparent) o.castShadow = false; });
  castGroup.traverse(o => { if (o.isMesh) o.castShadow = false; });

  const state = {
    phase: 0,
    actionTimer: 0,
    actionDur: 0.48,
    actionStyle: 'grab',
    walkBlend: 0,
    tool: null,
    fishing: false,
    yaw: Math.PI,
    fishingTime: 0,
    castT: 0,
    equipT: 0,
    stage: 0,          // V0.4.1: 성장 단계 (0 = Lv.1 표류자)
    bite: false,       // V0.6: 입질 순간 — 찌가 쫄깃쫄깃 흔들린다
  };

  // V0.4.1: 맨손이면 손에 아무것도 들지 않은 진짜 빈손
  // V0.5: 도구를 바꿔 들면 장착 모션(팔을 한 번 들어 올림) 재생
  function setTool(name) {
    const next = name && tools[name] ? name : null;
    if (next !== state.tool) state.equipT = next ? EQUIP_DUR : 0;
    state.tool = next;
    for (const k of Object.keys(tools)) tools[k].visible = state.tool ? (k === state.tool) : false;
    if (state.tool !== 'rod') { state.fishing = false; state.castT = 0; state.bite = false; castGroup.visible = false; }
    tools.rod.userData.hang.visible = !(state.fishing && state.tool === 'rod');
  }
  setTool(null);

  // V0.4.1: 성장 단계별 복장 — V0.6: Lv.1~2 표류자 유지 / Lv.3 탐험가부터 탐험가 복장
  function setStage(stage) {
    const s = Math.max(0, Math.floor(Number(stage) || 0));
    state.stage = s;
    const castaway = s < 2;
    for (const m of shirtMeshes) m.material = castaway ? SHIRT_OLD : SHIRT;
    for (const m of shortsMeshes) m.material = castaway ? SHORTS_OLD : SHORTS;
    for (const o of explorerOnly) o.visible = !castaway;
    for (const o of castawayOnly) o.visible = castaway;
  }
  setStage(0);

  function getLook() {
    return {
      stage: state.stage,
      outfit: state.stage < 2 ? 'castaway' : 'explorer',
      pack: pack.visible,
      headband: band.visible,
      shoes: shoeMeshes.length ? shoeMeshes[0].visible : false,
      barefoot: bareMeshes.length ? bareMeshes[0].visible : false,
      shirt: '#' + shirtMeshes[0].material.color.getHexString(),
      tool: state.tool,
      heldTools: Object.keys(tools).filter(k => tools[k].visible),
    };
  }

  // V0.5: 도구별 3D 모델 디테일 요약 (테스트·검증용)
  function getToolStats() {
    const out = {};
    for (const k of Object.keys(tools)) {
      let meshes = 0, lights = 0, additive = 0;
      tools[k].traverse(o => {
        if (o.isMesh) { meshes++; if (o.material && o.material.blending === THREE.AdditiveBlending) additive++; }
        if (o.isLight) lights++;
      });
      out[k] = { meshes, lights, additive, visible: tools[k].visible, parts: Object.keys(tools[k].userData || {}) };
    }
    out.cast = { visible: castGroup.visible, meshes: castGroup.children.length, line: !!castLine, bobber: !!castBob };
    return out;
  }

  // V0.5: 현재 모션 상태 (테스트·검증용)
  function getMotion() {
    return {
      style: state.actionStyle,
      actionT: +state.actionTimer.toFixed(3),
      actionDur: +state.actionDur.toFixed(3),
      armRX: +armR.g.rotation.x.toFixed(3),
      armRZ: +armR.g.rotation.z.toFixed(3),
      armLX: +armL.g.rotation.x.toFixed(3),
      bodyRX: +body.rotation.x.toFixed(3),
      equipT: +state.equipT.toFixed(3),
      fishing: state.fishing,
      castT: +state.castT.toFixed(3),
      castDur: CAST_DUR,
      castVisible: castGroup.visible,
      bite: state.bite,
      bobber: castGroup.visible ? { x: +castBob.position.x.toFixed(2), y: +castBob.position.y.toFixed(2), z: +castBob.position.z.toFixed(2) } : null,
      torch: state.tool === 'torch' ? { intensity: +tools.torch.userData.light.intensity.toFixed(1), embers: tools.torch.userData.embers.length } : null,
      hold: poseHold ? { style: poseHold.style, p: poseHold.p } : null,
      tool: state.tool,
    };
  }

  // style: chop(도끼질) · thrust(창 찌르기) · reach(손 뻗기) · sway(흔들기) · grab(잡아당기기)
  function startAction(dur = 0.48, style = null) {
    const auto = state.tool === 'axe' ? 'chop' : state.tool === 'spear' ? 'thrust' : state.tool === 'torch' ? 'sway' : 'grab';
    state.actionTimer = dur;
    state.actionDur = dur;
    state.actionStyle = style || auto;
  }

  const tmpTip = new THREE.Vector3();
  const tmpDir = new THREE.Vector3();
  let poseHold = null;
  // V0.5: 스크린샷·검증용 — 특정 모션의 지정한 진행률(p)에서 자세를 고정한다 (null이면 해제)
  function holdPose(style, p = 0.5) {
    poseHold = style ? { style, p: Math.max(0.02, Math.min(0.96, p)) } : null;
    return !!poseHold;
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
    let armRX = sw * 0.42 * wb - (state.tool ? 0.3 : 0.05);
    let armRZ = -0.08;
    let armLZ = 0.1;
    let bodyTwist = sw * 0.06 * wb;

    // V0.5: 도구 장착 모션 — 팔을 위로 한 번 들어 올렸다가 자세를 잡는다
    if (state.equipT > 0) {
      state.equipT = Math.max(0, state.equipT - dt);
      const e = state.equipT / EQUIP_DUR;
      armRX += -1.1 * e * e;
      armRZ += -0.22 * e;
    }

    // V0.5: 도구·대상별 스윙 모션 (poseHold 중에는 지정 자세를 유지)
    if (poseHold) {
      state.actionStyle = poseHold.style;
      state.actionDur = 1;
      state.actionTimer = 1 - poseHold.p + dt;   // 아래에서 dt만큼 줄어 정확히 p에 머문다
    }
    if (state.actionTimer > 0) {
      state.actionTimer = Math.max(0, state.actionTimer - dt);
      const p = 1 - state.actionTimer / state.actionDur;
      const st = state.actionStyle;
      if (st === 'chop') {
        // 도끼질: 어깨 위로 크게 들어올렸다가 내려찍기
        let a;
        if (p < 0.40) { const k = p / 0.40; a = -0.3 - 2.2 * (1 - Math.pow(1 - k, 2)); }
        else if (p < 0.70) { const k = (p - 0.40) / 0.30; a = -2.5 + 3.35 * smooth(k); }
        else { const k = (p - 0.70) / 0.30; a = 0.85 - 1.15 * k; }
        armRX = a; armRZ = -0.22;
        bodyTwist += Math.sin(p * Math.PI) * 0.24;
        body.rotation.x = 0.07 * wb + Math.sin(p * Math.PI) * 0.15;
      } else if (st === 'thrust') {
        // 창 찌르기: 팔을 뒤로 당겼다가(양수) 앞으로 곧게 뻗는다(음수) + 몸이 앞으로 쏠림
        let a, lunge;
        if (p < 0.34) { const k = p / 0.34; a = -0.3 + 0.55 * smooth(k); lunge = -0.45 * smooth(k); }
        else if (p < 0.58) { const k = (p - 0.34) / 0.24; a = 0.25 - 1.85 * smooth(k); lunge = -0.45 + 1.45 * k; }
        else { const k = (p - 0.58) / 0.42; a = -1.6 + 1.3 * k; lunge = 1.0 - k; }
        armRX = a; armRZ = -0.28;
        body.rotation.x = 0.07 * wb + lunge * 0.12;
        bodyTwist += Math.sin(p * Math.PI) * 0.32;
      } else if (st === 'reach') {
        // 손 뻗어 따기(야자·열매): 위로 뻗었다가 아래로 당김
        let a;
        if (p < 0.45) { const k = p / 0.45; a = -0.2 - 1.55 * smooth(k); }
        else if (p < 0.70) { const k = (p - 0.45) / 0.25; a = -1.75 - 0.25 * k; }
        else { const k = (p - 0.70) / 0.30; a = -2.0 + 1.75 * k; }
        armRX = a; armRZ = 0.05; armLX = -0.45 * Math.sin(p * Math.PI);
        body.rotation.x = 0.07 * wb - Math.sin(p * Math.PI) * 0.06;
      } else if (st === 'sway') {
        // 횃불 흔들기: 좌우로 크게 부채꼴 스윕
        armRX = -0.95 + 0.12 * Math.sin(p * Math.PI * 2);
        armRZ = -0.15 + 0.85 * Math.sin(p * Math.PI * 1.4);
        bodyTwist += Math.sin(p * Math.PI) * 0.25;
        body.rotation.x = 0.07 * wb + Math.sin(p * Math.PI) * 0.04;
      } else {
        // grab: 맨손으로 잡아당기기 — 짧게 앞으로 뻗었다 당김
        let a;
        if (p < 0.35) { const k = p / 0.35; a = -0.05 - 1.0 * smooth(k); }
        else if (p < 0.62) { const k = (p - 0.35) / 0.27; a = -1.05 + 0.55 * k; }
        else { const k = (p - 0.62) / 0.38; a = -0.5 + 0.4 * k; }
        armRX = a; armRZ = -0.12; armLX = -0.3 * Math.sin(p * Math.PI);
        bodyTwist += Math.sin(p * Math.PI) * 0.1;
      }
    }

    // V0.5: 낚시 자세 + 캐스팅 모션 (뒤로 들어올렸다가 앞으로 채찍처럼 휘두름)
    if (state.fishing) {
      state.fishingTime += dt;
      if (state.castT < CAST_DUR) state.castT = Math.min(CAST_DUR, state.castT + dt);
      const k = clamp01(state.castT / CAST_DUR);
      if (k < 0.36) {
        const a = k / 0.36;
        armRX = -0.95 - 1.35 * smooth(a);
        armRZ = -0.25; armLX = -0.35;
        body.rotation.x = 0.05 - 0.04 * a;
      } else if (k < 0.68) {
        const a = (k - 0.36) / 0.32;
        armRX = -2.3 + 1.9 * smooth(a);
        armRZ = -0.25; armLX = -0.35;
        body.rotation.x = 0.05 + Math.sin(a * Math.PI) * 0.08;
      } else {
        const a = (k - 0.68) / 0.32;
        armRX = -0.4 - 0.55 * a;
        armRZ = -0.25; armLX = -0.35;
        body.rotation.x = 0.05;
      }
      if (k >= 1) armRX = -0.95 + Math.sin(t * 2.2) * 0.05;
    }

    armL.g.rotation.x += (armLX - armL.g.rotation.x) * Math.min(1, dt * 16);
    armL.g.rotation.z = armLZ;
    armR.g.rotation.x += (armRX - armR.g.rotation.x) * Math.min(1, dt * 22);
    armR.g.rotation.z = armRZ;
    body.rotation.y += (bodyTwist - body.rotation.y) * Math.min(1, dt * 14);

    // 머리 살짝 끄덕
    head.rotation.x = Math.sin(t * 1.7) * 0.025;
    head.rotation.y = -body.rotation.y * 0.5;

    // V0.5: 횃불 불꽃(3겹)·빛무리·불티·빛
    if (state.tool === 'torch') {
      const tu = tools.torch.userData;
      const k = 0.85 + 0.2 * Math.sin(t * 14) * Math.sin(t * 8.3);
      tu.flame.scale.set(1, k, 1);
      tu.flame.rotation.z = Math.sin(t * 5.2) * 0.12;
      tu.flame2.scale.set(1, 0.9 + 0.2 * Math.sin(t * 17), 1);
      tu.flame2.rotation.z = Math.sin(t * 6.4 + 1) * 0.1;
      tu.flame3.scale.set(1, 0.9 + 0.25 * Math.sin(t * 21 + 1), 1);
      tu.glow.scale.setScalar(0.9 + 0.2 * Math.sin(t * 12));
      tu.light.intensity = (35 + night * 55) * k;
      for (let i = 0; i < tu.embers.length; i++) {
        const e = tu.embers[i];
        const u = (t * (0.75 + i * 0.13) + i * 0.37) % 1;
        e.position.set(e.userData.ox * (1 - u * 0.5) + Math.sin(t * 6 + i) * 0.035, 0.18 + u * 0.55, 0.84 + e.userData.oz + u * 0.16);
        e.scale.setScalar(0.25 + (1 - u) * 0.9);
      }
    }

    // 회전 (yaw 보간)
    root.rotation.y = state.yaw;

    // V0.5: 낚싯대 캐스팅 — 찌와 줄을 hero 기준으로 실제 물 위치까지 날려 보낸다
    if (state.fishing && state.tool === 'rod') {
      castGroup.visible = true;
      tools.rod.userData.hang.visible = false;
      root.updateMatrixWorld(true);
      tools.rod.userData.tip && tools.rod.localToWorld(tmpTip.copy(tools.rod.userData.tip));
      root.worldToLocal(tmpTip);
      const k = clamp01(state.castT / CAST_DUR);
      const f = clamp01((k - 0.42) / 0.38);   // 팔이 앞으로 휘둘러질 때 찌가 날아간다
      const tx = 0.28, ty = 0.06, tz = 2.75;
      if (f < 1) {
        castBob.position.set(
          tmpTip.x + (tx - tmpTip.x) * f,
          tmpTip.y + (ty - tmpTip.y) * f + Math.sin(f * Math.PI) * 0.7,
          tmpTip.z + (tz - tmpTip.z) * f
        );
      } else if (state.bite) {
        // V0.6 입질: 찌가 빠르게 쫄깃쫄깃 흔들리며 물속으로 톡톡 당겨진다
        castBob.position.set(tx + Math.sin(t * 41) * 0.05, ty - 0.05 + Math.sin(t * 33) * 0.07, tz + Math.cos(t * 37) * 0.05);
      } else {
        castBob.position.set(tx, ty + Math.sin(t * 4.2) * 0.045, tz + Math.sin(t * 1.7) * 0.04);
      }
      tmpDir.copy(castBob.position).sub(tmpTip);
      const len = tmpDir.length() || 0.001;
      castLine.position.copy(tmpTip);
      castLine.quaternion.setFromUnitVectors(UP, tmpDir.normalize());
      castLine.scale.set(1, len, 1);
    } else if (castGroup.visible) {
      castGroup.visible = false;
      tools.rod.userData.hang.visible = true;
    }
  }

  function setYaw(target, dt, instant = false) {
    if (instant) { state.yaw = target; root.rotation.y = target; return; }
    let d = target - state.yaw;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    state.yaw += d * Math.min(1, dt * 12);
  }

  function setFishing(on) {
    state.fishing = !!on && state.tool === 'rod';
    if (state.fishing) { state.fishingTime = 0; state.castT = 0; }
    else { state.castT = 0; castGroup.visible = false; state.bite = false; }
  }
  function setBite(on) { state.bite = !!on; }

  return { root, body, head, armL, armR, legL, legR, tools, state, setTool, setStage, getLook, getToolStats, getMotion, holdPose, startAction, update, setYaw, setFishing, setBite };
}
