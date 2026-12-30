import * as THREE from 'three';

// 부드러운 원형 파티클 텍스처 (연기·불씨용)
let _softTex = null;
function softDotTexture() {
  if (_softTex) return _softTex;
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(32, 32, 2, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.5, 'rgba(255,255,255,.5)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  _softTex = new THREE.CanvasTexture(c);
  return _softTex;
}

// ─────────────────────────────────────────────────────────────
//  3D 소품 · 자원 노드 · 건물 팩토리 + 파티클
// ─────────────────────────────────────────────────────────────

const M = {};
function mat(key, params) {
  if (!M[key]) M[key] = new THREE.MeshStandardMaterial(params);
  return M[key];
}
const MATS = {
  bark: () => mat('bark', { color: 0x8a6a42, roughness: 0.92 }),
  barkDark: () => mat('barkDark', { color: 0x74562f, roughness: 0.95 }),
  leaf: () => mat('leaf', { color: 0x3da33e, roughness: 0.8, side: THREE.DoubleSide }),
  leafDark: () => mat('leafDark', { color: 0x2b7f32, roughness: 0.85 }),
  coconut: () => mat('coconut', { color: 0x5c3d1e, roughness: 0.85 }),
  wood: () => mat('wood', { color: 0xa5773f, roughness: 0.85 }),
  woodDark: () => mat('woodDark', { color: 0x7c5629, roughness: 0.9 }),
  woodLight: () => mat('woodLight', { color: 0xcf9a55, roughness: 0.8 }),
  cutWood: () => mat('cutWood', { color: 0xe2b878, roughness: 0.85 }),
  stone: () => mat('stone', { color: 0x8e959c, roughness: 0.95, flatShading: true }),
  stoneDark: () => mat('stoneDark', { color: 0x6d747b, roughness: 0.95, flatShading: true }),
  stoneLight: () => mat('stoneLight', { color: 0xb9c0c6, roughness: 0.9, flatShading: true }),
  rope: () => mat('rope', { color: 0xd8c08a, roughness: 1 }),
  cloth: () => mat('cloth', { color: 0xf0e4c4, roughness: 0.95 }),
  clothBlue: () => mat('clothBlue', { color: 0x3f8fd0, roughness: 0.9, side: THREE.DoubleSide }),
  clothRed: () => mat('clothRed', { color: 0xd84a3a, roughness: 0.9, side: THREE.DoubleSide }),
  thatch: () => mat('thatch', { color: 0xb99a4a, roughness: 0.95 }),
  thatchGreen: () => mat('thatchGreen', { color: 0x7fa64a, roughness: 0.92 }),
  metal: () => mat('metal', { color: 0xb8c2cc, roughness: 0.35, metalness: 0.7 }),
  gold: () => mat('gold', { color: 0xe8b83a, roughness: 0.4, metalness: 0.7 }),
  leather: () => mat('leather', { color: 0x8b5a2b, roughness: 0.8 }),
  leatherDark: () => mat('leatherDark', { color: 0x5f3d1d, roughness: 0.85 }),
  berry: () => mat('berry', { color: 0xe33d52, roughness: 0.5 }),
  bush: () => mat('bush', { color: 0x2f7d3a, roughness: 0.9 }),
  bushLight: () => mat('bushLight', { color: 0x3f9a45, roughness: 0.9 }),
  clothTarp: () => mat('clothTarp', { color: 0x3a86c8, roughness: 0.9, side: THREE.DoubleSide }),
  iron: () => mat('iron', { color: 0x4a4f55, roughness: 0.5, metalness: 0.6 }),
  darkHole: () => mat('darkHole', { color: 0x1c1a18, roughness: 1 }),
  pillow: () => mat('pillow', { color: 0xf6f1e0, roughness: 1 }),
  lantern: () => new THREE.MeshStandardMaterial({ color: 0xffe6a8, emissive: 0xffb040, emissiveIntensity: 1.8 }),
};

function shadow(obj, cast = true, recv = true) {
  obj.traverse(o => { if (o.isMesh) { o.castShadow = cast; o.receiveShadow = recv; } });
  return obj;
}

function rnd(seed) { // 결정적 난수 (같은 인덱스 → 같은 나무 모양)
  let s = seed * 9301 + 49297;
  return () => { s = (s * 9301 + 49297) % 233280; return s / 233280; };
}

// ── 야자수 잎 지오메트리 ──
let _frondGeo = null;
function frondGeometry() {
  if (_frondGeo) return _frondGeo;
  const L = 3.5, N = 8, droop = 1.55;
  const pos = [], idx = [], uv = [];
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    const z = t * L;
    const y = -droop * Math.pow(t, 1.9);
    const w = 0.6 * Math.pow(Math.max(0, Math.sin(Math.PI * Math.pow(t, 0.8))), 0.75) + 0.03;
    pos.push(0, y, z); uv.push(0.5, t);
    pos.push(-w, y - 0.26 * w, z); uv.push(0, t);
    pos.push(w, y - 0.26 * w, z); uv.push(1, t);
  }
  for (let i = 0; i < N; i++) {
    const a = i * 3, b = (i + 1) * 3;
    idx.push(a, b, a + 1, a + 1, b, b + 1);
    idx.push(a, a + 2, b, a + 2, b + 2, b);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  _frondGeo = g;
  return g;
}

export function makePalm(seed = 1) {
  const R = rnd(seed);
  const g = new THREE.Group();
  const height = 4.6 + R() * 1.4;
  const leanX = (R() - 0.5) * 1.1, leanZ = (R() - 0.5) * 1.1;
  const segs = 6;
  const curve = t => new THREE.Vector3(leanX * t * t, height * t, leanZ * t * t);
  for (let i = 0; i < segs; i++) {
    const t0 = i / segs, t1 = (i + 1) / segs;
    const p0 = curve(t0), p1 = curve(t1);
    const len = p0.distanceTo(p1);
    const rB = 0.34 - 0.11 * t0, rT = 0.34 - 0.11 * t1;
    const seg = new THREE.Mesh(new THREE.CylinderGeometry(rT, rB, len * 1.04, 7), i % 2 ? MATS.bark() : MATS.barkDark());
    seg.position.copy(p0).lerp(p1, 0.5);
    seg.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), p1.clone().sub(p0).normalize());
    g.add(seg);
  }
  const top = curve(1);
  const crown = new THREE.Group();
  crown.position.copy(top);
  const fGeo = frondGeometry();
  const nF = 8;
  for (let i = 0; i < nF; i++) {
    const fr = new THREE.Mesh(fGeo, i % 2 ? MATS.leaf() : MATS.leafDark());
    fr.rotation.y = (i / nF) * Math.PI * 2 + R() * 0.3;
    fr.rotation.x = 0.28 + R() * 0.35; // 위로 살짝 들림
    fr.scale.setScalar(0.85 + R() * 0.3);
    crown.add(fr);
  }
  // 야자열매 3개
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + R();
    const nut = new THREE.Mesh(new THREE.SphereGeometry(0.23, 8, 6), MATS.coconut());
    nut.position.set(Math.cos(a) * 0.32, -0.25 - R() * 0.1, Math.sin(a) * 0.32);
    crown.add(nut);
  }
  g.add(crown);
  shadow(g);
  g.userData.crown = crown;
  g.userData.phase = R() * 6.28;
  g.userData.height = height;
  return g;
}

export function makeLog(seed = 1) {
  const R = rnd(seed);
  const g = new THREE.Group();
  const mats = [MATS.bark(), MATS.cutWood(), MATS.cutWood()];
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.44, 2.5, 10), mats);
  body.rotation.z = Math.PI / 2;
  body.position.y = 0.42;
  g.add(body);
  // 나뭇가지 토막
  const stub = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.13, 0.55, 6), MATS.barkDark());
  stub.position.set(0.5, 0.72, 0.1);
  stub.rotation.z = 0.5;
  g.add(stub);
  // 이끼
  const moss = new THREE.Mesh(new THREE.SphereGeometry(0.3, 7, 5), mat('moss', { color: 0x5fa042, roughness: 1 }));
  moss.scale.set(1.3, 0.28, 0.65);
  moss.position.set(-0.5, 0.78, 0.05);
  g.add(moss);
  g.rotation.y = R() * 6.28;
  shadow(g);
  return g;
}

export function makeRock(seed = 1) {
  const R = rnd(seed);
  const g = new THREE.Group();
  const main = new THREE.Mesh(new THREE.IcosahedronGeometry(0.95, 0), MATS.stone());
  main.scale.set(1.15, 0.88, 1.0);
  main.position.y = 0.62;
  main.rotation.set(R(), R() * 6, R());
  g.add(main);
  const s1 = new THREE.Mesh(new THREE.IcosahedronGeometry(0.5, 0), MATS.stoneDark());
  s1.position.set(0.85, 0.3, 0.35); s1.rotation.set(R() * 3, R() * 3, 0);
  g.add(s1);
  const s2 = new THREE.Mesh(new THREE.IcosahedronGeometry(0.38, 0), MATS.stone());
  s2.position.set(-0.7, 0.24, -0.45);
  g.add(s2);
  // 광맥 반짝임
  for (let i = 0; i < 3; i++) {
    const ore = new THREE.Mesh(new THREE.SphereGeometry(0.11, 6, 5), MATS.stoneLight());
    const a = R() * 6.28;
    ore.position.set(Math.cos(a) * 0.62, 0.95 + R() * 0.2, Math.sin(a) * 0.5);
    g.add(ore);
  }
  shadow(g);
  return g;
}

export function makeBush(seed = 1) {
  const R = rnd(seed);
  const g = new THREE.Group();
  const blobs = [[0, 0.5, 0, 0.62], [0.5, 0.4, 0.15, 0.48], [-0.45, 0.42, -0.12, 0.5], [0.08, 0.42, -0.48, 0.44], [-0.1, 0.78, 0.1, 0.42]];
  blobs.forEach(([x, y, z, s], i) => {
    const m = new THREE.Mesh(new THREE.IcosahedronGeometry(s, 1), i % 2 ? MATS.bush() : MATS.bushLight());
    m.position.set(x, y, z);
    g.add(m);
  });
  const berries = [];
  for (let i = 0; i < 9; i++) {
    const a = R() * 6.28, el = R() * 1.1 + 0.1;
    const rr = 0.62;
    const b = new THREE.Mesh(new THREE.SphereGeometry(0.11, 6, 5), MATS.berry());
    b.position.set(Math.cos(a) * Math.cos(el) * rr, 0.55 + Math.sin(el) * rr * 0.75, Math.sin(a) * Math.cos(el) * rr);
    g.add(b);
    berries.push(b);
  }
  shadow(g);
  g.userData.berries = berries;
  return g;
}

export function makeDrift(type, seed = 1) {
  const R = rnd(seed);
  const g = new THREE.Group();
  if (type === 'chest') {
    const box = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.62, 0.82), MATS.wood());
    box.position.y = 0.38;
    g.add(box);
    const lid = new THREE.Mesh(new THREE.BoxGeometry(1.28, 0.22, 0.86), MATS.woodLight());
    lid.position.set(0, 0.79, -0.05); lid.rotation.x = -0.28;
    g.add(lid);
    for (const x of [-0.44, 0.44]) {
      const band = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.68, 0.86), MATS.gold());
      band.position.set(x, 0.39, 0);
      g.add(band);
    }
    const lock = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.22, 0.08), MATS.gold());
    lock.position.set(0, 0.52, 0.43);
    g.add(lock);
  } else if (type === 'suitcase') {
    const body = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.6, 0.4), MATS.leather());
    body.position.y = 0.34;
    g.add(body);
    for (const x of [-0.3, 0.3]) {
      const strap = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.64, 0.43), MATS.leatherDark());
      strap.position.set(x, 0.34, 0);
      g.add(strap);
    }
    const handle = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.045, 6, 12, Math.PI), MATS.leatherDark());
    handle.position.set(0, 0.66, 0);
    g.add(handle);
    const tag = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.14, 0.03), MATS.cloth());
    tag.position.set(0.36, 0.42, 0.22); tag.rotation.z = -0.2;
    g.add(tag);
  } else { // crate (통조림 상자)
    const crate = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.7, 0.85), MATS.woodLight());
    crate.position.y = 0.37;
    g.add(crate);
    for (const y of [0.16, 0.58]) {
      const slat = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.1, 0.9), MATS.woodDark());
      slat.position.y = y;
      g.add(slat);
    }
    for (let i = 0; i < 3; i++) {
      const can = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.3, 10), i === 1 ? MATS.clothRed() : MATS.metal());
      can.position.set(-0.25 + i * 0.25, 0.86, 0.05 * (i - 1));
      g.add(can);
    }
  }
  g.rotation.y = R() * 6.28;
  shadow(g);
  return g;
}

// ─────────────────────────────────────────────────────────────
//  건물들
// ─────────────────────────────────────────────────────────────

export function makeBuilding(type, level = 1) {
  const lv = level >= 2 ? 2 : 1;
  switch (type) {
    case 'campfire': return makeCampfire(lv);
    case 'shelter': return makeShelter(lv);
    case 'workbench': return makeWorkbench();
    case 'collector': return makeCollector(lv);
    case 'farm': return makeFarm(lv);
    case 'beacon': return makeBeacon();
    case 'raft': return makeRaft();
    default: return makeCampfire(lv);
  }
}

function makeCampfire(level = 1) {
  const g = new THREE.Group();
  const up = level >= 2;
  g.userData.level = level;
  // 돌 링
  const ringN = up ? 12 : 8;
  const ringR = up ? 1.16 : 0.92;
  for (let i = 0; i < ringN; i++) {
    const a = (i / ringN) * Math.PI * 2;
    const s = new THREE.Mesh(new THREE.DodecahedronGeometry(up ? 0.3 : 0.24, 0), i % 2 ? MATS.stone() : MATS.stoneDark());
    s.position.set(Math.cos(a) * ringR, up ? 0.2 : 0.16, Math.sin(a) * ringR);
    s.scale.y = 0.75;
    s.rotation.set(a, a * 2, 0);
    g.add(s);
  }
  // 장작
  for (let i = 0; i < 4; i++) {
    const log = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, 1.25, 6), MATS.barkDark());
    log.position.set(0, 0.28, 0);
    log.rotation.z = Math.PI / 2 - 0.25;
    log.rotation.y = (i / 4) * Math.PI;
    g.add(log);
  }
  // 불꽃 (겹겹의 원뿔, 가산 혼합)
  const flames = [];
  const fmats = [
    new THREE.MeshBasicMaterial({ color: 0xff5a1a, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false }),
    new THREE.MeshBasicMaterial({ color: 0xff9a2a, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false }),
    new THREE.MeshBasicMaterial({ color: 0xffe27a, transparent: true, opacity: 1.0, blending: THREE.AdditiveBlending, depthWrite: false }),
  ];
  const fk = up ? 1.18 : 1;   // V0.7 화덕: 불꽃이 한층 커진다
  const fdefs = [[0, 0.86, 0, 0.34, 0.95, 0], [-0.24, 0.66, 0.08, 0.22, 0.66, 1], [0.24, 0.66, -0.07, 0.21, 0.62, 2], [0.02, 0.58, 0.24, 0.19, 0.54, 1], [-0.05, 0.56, -0.23, 0.18, 0.5, 2]]
    .map(([x, y, z, r, h, mi]) => [x * fk, y * fk, z * fk, r * fk, h * fk, mi]);
  for (const [x, y, z, r, h, mi] of fdefs) {
    const f = new THREE.Mesh(new THREE.ConeGeometry(r, h, 7), fmats[mi]);
    f.position.set(x, y, z);
    f.userData = { bx: x, by: y, bz: z, r, h, ph: Math.random() * 6 };
    g.add(f);
    flames.push(f);
  }
  // 연기 (점)
  const N = 26;
  const sp = new Float32Array(N * 3);
  const seeds = [];
  for (let i = 0; i < N; i++) seeds.push({ p: Math.random(), ox: (Math.random() - 0.5) * 0.5, oz: (Math.random() - 0.5) * 0.5, sp: 0.18 + Math.random() * 0.15 });
  const sg = new THREE.BufferGeometry();
  sg.setAttribute('position', new THREE.BufferAttribute(sp, 3));
  const sm = new THREE.PointsMaterial({ color: 0x9a9a9a, size: 0.9, map: softDotTexture(), transparent: true, opacity: 0.4, depthWrite: false, alphaTest: 0.02 });
  const smoke = new THREE.Points(sg, sm);
  smoke.frustumCulled = false;
  g.add(smoke);
  // 불빛
  const light = new THREE.PointLight(0xff9640, 50, up ? 21 : 16, 1.9);
  light.position.set(0, 1.35, 0);
  g.add(light);
  // 불씨 코어
  const glow = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffb040, transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false }));
  glow.position.y = 0.38;
  g.add(glow);
  // V0.5: 불티(작은 가산 점) — 불꽃 위로 톡톡 튀어 오른다
  const EN = 14;
  const epos = new Float32Array(EN * 3);
  const eseeds = [];
  for (let i = 0; i < EN; i++) { eseeds.push({ p: Math.random(), ox: (Math.random() - 0.5) * 0.36, oz: (Math.random() - 0.5) * 0.36, sp: 0.42 + Math.random() * 0.38, sw: Math.random() * 6.28 }); epos[i * 3 + 1] = -99; }
  const eg = new THREE.BufferGeometry();
  eg.setAttribute('position', new THREE.BufferAttribute(epos, 3));
  const embers = new THREE.Points(eg, new THREE.PointsMaterial({ color: 0xffb24a, size: 0.24, map: softDotTexture(), transparent: true, opacity: 0.95, depthWrite: false, blending: THREE.AdditiveBlending, alphaTest: 0.02 }));
  embers.frustumCulled = false;
  g.add(embers);
  // V0.5: 바닥으로 퍼지는 화광(가산 원)
  const glowRing = new THREE.Mesh(new THREE.CircleGeometry(up ? 2.7 : 2.0, 24), new THREE.MeshBasicMaterial({ map: softDotTexture(), color: 0xff9a3a, transparent: true, opacity: 0.14, depthWrite: false, blending: THREE.AdditiveBlending }));
  glowRing.rotation.x = -Math.PI / 2;
  glowRing.position.y = 0.07;
  g.add(glowRing);
  // V0.7 화덕(Lv.2): 돌 오븐 아치 + 굴뚝 + 쇠가마솥 — 모닥불과 한눈에 다른 실루엣
  if (up) {
    // 뒤쪽 돌 오븐 돔 (반구) + 아치 입구
    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.92, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.55), MATS.stone());
    dome.position.set(0, 0.28, -1.55);
    g.add(dome);
    const mouth = new THREE.Mesh(new THREE.CircleGeometry(0.42, 12), MATS.darkHole());
    mouth.position.set(0, 0.62, -0.71);
    g.add(mouth);
    // 아치 테두리 돌
    for (let i = 0; i < 5; i++) {
      const a = Math.PI * (i / 4);
      const st = new THREE.Mesh(new THREE.DodecahedronGeometry(0.16, 0), i % 2 ? MATS.stoneDark() : MATS.stoneLight());
      st.position.set(Math.cos(a) * 0.5, 0.6 + Math.sin(a) * 0.5, -0.68);
      g.add(st);
    }
    // 굴뚝
    const chim = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.32, 1.5, 8), MATS.stoneDark());
    chim.position.set(0, 1.75, -1.7);
    g.add(chim);
    const chimCap = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.26, 0.18, 8), MATS.stone());
    chimCap.position.set(0, 2.55, -1.7);
    g.add(chimCap);
    // 가마솥 (세 발 받침 위)
    const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.34, 0.42, 12), MATS.iron());
    pot.position.set(0, 1.28, 0);
    g.add(pot);
    const potRim = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.05, 6, 16), MATS.iron());
    potRim.rotation.x = Math.PI / 2;
    potRim.position.set(0, 1.5, 0);
    g.add(potRim);
    const soup = new THREE.Mesh(new THREE.CircleGeometry(0.34, 12), new THREE.MeshStandardMaterial({ color: 0xffb04a, emissive: 0xff7a2a, emissiveIntensity: 0.8, roughness: 0.3 }));
    soup.rotation.x = -Math.PI / 2;
    soup.position.set(0, 1.47, 0);
    g.add(soup);
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 + 0.4;
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 0.95, 5), MATS.iron());
      leg.position.set(Math.cos(a) * 0.36, 0.62, Math.sin(a) * 0.36);
      leg.rotation.z = -Math.cos(a) * 0.22; leg.rotation.x = Math.sin(a) * 0.22;
      g.add(leg);
    }
    // 장작 더미
    for (let i = 0; i < 5; i++) {
      const log = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 1.0, 6), i % 2 ? MATS.barkDark() : MATS.bark());
      log.rotation.z = Math.PI / 2 - 0.18;
      log.rotation.y = 0.5 + i * 0.55;
      log.position.set(Math.cos(0.9 + i * 1.25) * 1.25, 0.32, Math.sin(0.9 + i * 1.25) * 1.25);
      g.add(log);
    }
  }
  shadow(g, true, true);
  flames.forEach(f => { f.castShadow = false; });
  smoke.castShadow = false; embers.castShadow = false; glowRing.castShadow = false;
  glow.castShadow = false;
  smoke.userData.isFx = true;
  embers.userData.isFx = true;
  g.userData.campfire = { flames, smoke, seeds, light, glow, embers, eseeds, glowRing, level };
  g.userData.update = (dt, t, night) => {
    const cf = g.userData.campfire;
    for (const f of cf.flames) {
      const u = f.userData;
      const k = 0.82 + 0.28 * Math.sin(t * 9 + u.ph) + 0.12 * Math.sin(t * 17 + u.ph * 2);
      f.scale.set(0.9 + 0.12 * Math.sin(t * 11 + u.ph), k, 0.9 + 0.12 * Math.cos(t * 13 + u.ph));
      f.position.y = u.by + (k - 1) * u.h * 0.35;
      f.rotation.z = Math.sin(t * 4.6 + u.ph) * 0.07;
    }
    cf.glow.scale.setScalar(0.9 + 0.15 * Math.sin(t * 12));
    cf.light.intensity = (16 + night * 56) * (up ? 1.4 : 1) * (0.88 + 0.12 * Math.sin(t * 13.7) * Math.sin(t * 7.3));
    cf.glowRing.material.opacity = (0.06 + night * 0.42) * (0.85 + 0.15 * Math.sin(t * 8.5));
    cf.glowRing.scale.setScalar(1 + 0.04 * Math.sin(t * 6.1));
    const arr = cf.smoke.geometry.attributes.position.array;
    cf.seeds.forEach((s, i) => {
      const u = (t * s.sp + s.p) % 1;
      arr[i * 3] = s.ox * (1 + u * 2.4) + Math.sin(t + i) * 0.18 * u;
      arr[i * 3 + 1] = 1.15 + u * 4.6;
      arr[i * 3 + 2] = s.oz * (1 + u * 2.4);
    });
    cf.smoke.geometry.attributes.position.needsUpdate = true;
    const ea = cf.embers.geometry.attributes.position.array;
    cf.eseeds.forEach((s, i) => {
      const u = (t * s.sp + s.p) % 1;
      ea[i * 3] = s.ox * (1 + u * 1.3) + Math.sin(t * 7 + s.sw + i) * 0.16 * u;
      ea[i * 3 + 1] = 0.55 + u * 2.9;
      ea[i * 3 + 2] = s.oz * (1 + u * 1.3) + Math.cos(t * 6 + s.sw) * 0.12 * u;
    });
    cf.embers.geometry.attributes.position.needsUpdate = true;
  };
  return g;
}

function makeShelter(level = 1) {
  if (level >= 2) return makeCabin();
  const g = new THREE.Group();
  g.userData.level = 1;
  const W = 3.4, D = 3.2;
  // 바닥 데크
  const floor = new THREE.Mesh(new THREE.BoxGeometry(W, 0.24, D), MATS.wood());
  floor.position.y = 0.3;
  g.add(floor);
  const edge = new THREE.Mesh(new THREE.BoxGeometry(W + 0.2, 0.16, D + 0.2), MATS.woodDark());
  edge.position.y = 0.17;
  g.add(edge);
  // 기둥 4개
  for (const [x, z] of [[-W / 2 + 0.12, -D / 2 + 0.12], [W / 2 - 0.12, -D / 2 + 0.12], [-W / 2 + 0.12, D / 2 - 0.12], [W / 2 - 0.12, D / 2 - 0.12]]) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 2.5, 7), MATS.woodDark());
    post.position.set(x, 1.5, z);
    g.add(post);
  }
  // 뒷벽 판자
  const back = new THREE.Mesh(new THREE.BoxGeometry(W, 1.9, 0.12), MATS.woodDark());
  back.position.set(0, 1.42, -D / 2 + 0.06);
  g.add(back);
  for (let i = 0; i < 4; i++) {
    const slat = new THREE.Mesh(new THREE.BoxGeometry(W + 0.06, 0.08, 0.16), MATS.woodLight());
    slat.position.set(0, 0.7 + i * 0.52, -D / 2 + 0.11);
    g.add(slat);
  }
  // 지붕 (A형 초가지붕 + 야자잎 층)
  const roofL = new THREE.Mesh(new THREE.BoxGeometry(W + 0.9, 0.16, 2.55), MATS.thatch());
  roofL.position.set(0, 2.95, -0.86); roofL.rotation.x = 0.72;
  g.add(roofL);
  const roofR = new THREE.Mesh(new THREE.BoxGeometry(W + 0.9, 0.16, 2.55), MATS.thatch());
  roofR.position.set(0, 2.95, 0.86); roofR.rotation.x = -0.72;
  g.add(roofR);
  const leafL = new THREE.Mesh(new THREE.BoxGeometry(W + 1.0, 0.1, 2.3), MATS.thatchGreen());
  leafL.position.set(0, 3.12, -0.86); leafL.rotation.x = 0.72;
  g.add(leafL);
  const leafR = new THREE.Mesh(new THREE.BoxGeometry(W + 1.0, 0.1, 2.3), MATS.thatchGreen());
  leafR.position.set(0, 3.12, 0.86); leafR.rotation.x = -0.72;
  g.add(leafR);
  // 용마루 통나무
  const ridge = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, W + 1.2, 8), MATS.barkDark());
  ridge.rotation.z = Math.PI / 2;
  ridge.position.set(0, 3.82, 0);
  g.add(ridge);
  // 지붕 앞 처마 장식 (짚 다발)
  for (let i = 0; i < 5; i++) {
    const x = -W / 2 + 0.2 + i * (W - 0.4) / 4;
    const fr = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.8, 5), MATS.thatch());
    fr.position.set(x, 2.3, D / 2 + 0.15);
    fr.rotation.x = Math.PI;
    g.add(fr);
  }
  // 침대 (야자 매트 + 베개 + 담요)
  const bed = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.2, 2.3), mat('bedMat', { color: 0xe8d9b0, roughness: 1 }));
  bed.position.set(-0.55, 0.52, -0.15);
  g.add(bed);
  const pillow = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.18, 0.5), MATS.pillow());
  pillow.position.set(-0.55, 0.68, -1.0);
  g.add(pillow);
  const blanket = new THREE.Mesh(new THREE.BoxGeometry(1.65, 0.1, 1.35), mat('blanket', { color: 0x4e9b95, roughness: 1 }));
  blanket.position.set(-0.55, 0.66, 0.35);
  g.add(blanket);
  // 랜턴
  const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.32, 0.24), MATS.lantern());
  lamp.position.set(W / 2 - 0.1, 2.05, D / 2 - 0.1);
  g.add(lamp);
  const light = new THREE.PointLight(0xffc066, 0, 12, 1.8);
  light.position.set(W / 2 - 0.1, 2.0, D / 2 - 0.1);
  g.add(light);
  // 바깥쪽에 상자 하나
  const crate = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.5, 0.55), MATS.woodLight());
  crate.position.set(W / 2 + 0.5, 0.25, D / 2 - 0.2);
  g.add(crate);
  shadow(g);
  g.userData.update = (dt, t, night) => {
    light.intensity = night * (16 + 3 * Math.sin(t * 6.3)) ;
  };
  return g;
}

// V0.7 야자수 쉘터 → 견고한 오두막 (Lv.2) — 통나무 벽 · 판자 지붕 · 돌 굴뚝 · 문
function makeCabin() {
  const g = new THREE.Group();
  g.userData.level = 2;
  const W = 3.6, D = 3.4;
  // 돌 기단
  const base = new THREE.Mesh(new THREE.BoxGeometry(W + 0.5, 0.42, D + 0.5), MATS.stoneDark());
  base.position.y = 0.21;
  g.add(base);
  const deck = new THREE.Mesh(new THREE.BoxGeometry(W + 0.7, 0.16, D + 0.7), MATS.woodDark());
  deck.position.y = 0.46;
  g.add(deck);
  // 통나무 벽 — 앞뒤(x 방향) 6단, 좌우(z 방향) 5단
  for (let r = 0; r < 6; r++) {
    const y = 0.72 + r * 0.34;
    const m = r % 2 ? MATS.bark() : MATS.barkDark();
    const bf = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, W, 7), m);
    bf.rotation.z = Math.PI / 2;
    bf.position.set(0, y, D / 2 - 0.1);
    g.add(bf);
    const bb = bf.clone(); bb.position.z = -D / 2 + 0.1; g.add(bb);
  }
  for (let r = 0; r < 5; r++) {
    const y = 0.89 + r * 0.34;
    const m = r % 2 ? MATS.barkDark() : MATS.bark();
    const bl = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, D, 7), m);
    bl.rotation.x = Math.PI / 2;
    bl.position.set(-W / 2 + 0.1, y, 0);
    g.add(bl);
    const br = bl.clone(); br.position.x = W / 2 - 0.1; g.add(br);
  }
  // 문 (+z 정면): 어두운 입구 + 반쯤 열린 문짝 + 따뜻한 창
  const doorway = new THREE.Mesh(new THREE.BoxGeometry(0.95, 1.75, 0.12), MATS.darkHole());
  doorway.position.set(-0.25, 1.36, D / 2 + 0.03);
  g.add(doorway);
  const door = new THREE.Mesh(new THREE.BoxGeometry(0.55, 1.72, 0.08), MATS.woodLight());
  door.position.set(0.12, 1.36, D / 2 + 0.12);
  door.rotation.y = -0.5;
  g.add(door);
  const winMat = new THREE.MeshStandardMaterial({ color: 0xffe6a8, emissive: 0xffb040, emissiveIntensity: 1.4, roughness: 0.6 });
  const win = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.56, 0.08), winMat);
  win.position.set(0.95, 1.62, D / 2 + 0.06);
  g.add(win);
  const winFrame = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.7, 0.05), MATS.woodDark());
  winFrame.position.set(0.95, 1.62, D / 2 + 0.02);
  g.add(winFrame);
  // 판자 박공지붕
  const roofL = new THREE.Mesh(new THREE.BoxGeometry(W + 1.0, 0.16, 2.55), MATS.wood());
  roofL.position.set(0, 3.12, -0.86); roofL.rotation.x = 0.62;
  g.add(roofL);
  const roofR = new THREE.Mesh(new THREE.BoxGeometry(W + 1.0, 0.16, 2.55), MATS.wood());
  roofR.position.set(0, 3.12, 0.86); roofR.rotation.x = -0.62;
  g.add(roofR);
  for (let i = 0; i < 5; i++) {
    const x = -W / 2 - 0.2 + i * (W + 0.4) / 4;
    const rl = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.08, 2.6), MATS.woodDark());
    rl.position.set(x, 3.25, -0.86); rl.rotation.x = 0.62; g.add(rl);
    const rr = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.08, 2.6), MATS.woodDark());
    rr.position.set(x, 3.25, 0.86); rr.rotation.x = -0.62; g.add(rr);
  }
  const ridge = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, W + 1.2, 8), MATS.barkDark());
  ridge.rotation.z = Math.PI / 2;
  ridge.position.set(0, 3.92, 0);
  g.add(ridge);
  // 돌 굴뚝
  const chimney = new THREE.Mesh(new THREE.BoxGeometry(0.62, 1.9, 0.62), MATS.stone());
  chimney.position.set(1.15, 4.15, -0.7);
  g.add(chimney);
  const chimTop = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.18, 0.78), MATS.stoneDark());
  chimTop.position.set(1.15, 5.18, -0.7);
  g.add(chimTop);
  // 등롱 + 포인트 라이트 (밤에 창처럼 밝아진다)
  const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.34, 0.26), MATS.lantern());
  lamp.position.set(-1.05, 2.05, D / 2 + 0.22);
  g.add(lamp);
  const light = new THREE.PointLight(0xffc066, 0, 14, 1.8);
  light.position.set(0.4, 2.1, D / 2 + 0.5);
  g.add(light);
  // 바깥 상자·통나무 의자
  const crate = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.56, 0.62), MATS.woodLight());
  crate.position.set(W / 2 + 0.55, 0.28, D / 2 - 0.4);
  g.add(crate);
  const stool = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.34, 0.16, 10), MATS.woodDark());
  stool.position.set(W / 2 + 0.7, 0.52, D / 2 - 1.1);
  g.add(stool);
  shadow(g);
  g.userData.update = (dt, t, night) => {
    light.intensity = night * (20 + 3 * Math.sin(t * 6.3));
    winMat.emissiveIntensity = 0.5 + night * 1.6 + 0.15 * Math.sin(t * 5.1);
  };
  return g;
}

function makeWorkbench() {
  const g = new THREE.Group();
  const W = 2.2, D = 1.05;
  const top = new THREE.Mesh(new THREE.BoxGeometry(W, 0.16, D), MATS.woodLight());
  top.position.y = 0.95;
  g.add(top);
  const apron = new THREE.Mesh(new THREE.BoxGeometry(W - 0.1, 0.16, D - 0.08), MATS.wood());
  apron.position.y = 0.78;
  g.add(apron);
  for (const [x, z] of [[-W / 2 + 0.12, -D / 2 + 0.12], [W / 2 - 0.12, -D / 2 + 0.12], [-W / 2 + 0.12, D / 2 - 0.12], [W / 2 - 0.12, D / 2 - 0.12]]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.9, 0.16), MATS.woodDark());
    leg.position.set(x, 0.45, z);
    g.add(leg);
  }
  const shelf = new THREE.Mesh(new THREE.BoxGeometry(W - 0.3, 0.08, D - 0.25), MATS.wood());
  shelf.position.y = 0.32;
  g.add(shelf);
  // 도구들: 망치, 톱, 설계도, 목재 조각
  const hammerH = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.04, 0.55, 6), MATS.woodDark());
  hammerH.position.set(-0.6, 1.05, 0.05); hammerH.rotation.z = Math.PI / 2; hammerH.rotation.y = 0.4;
  g.add(hammerH);
  const hammerHead = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.13, 0.26), MATS.iron());
  hammerHead.position.set(-0.86, 1.06, 0.17); hammerHead.rotation.y = 0.4;
  g.add(hammerHead);
  const saw = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.02, 0.6), MATS.metal());
  saw.position.set(0.15, 1.04, 0.1); saw.rotation.y = -0.25;
  g.add(saw);
  const sawHandle = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.12, 0.16), MATS.woodDark());
  sawHandle.position.set(0.26, 1.06, -0.12); sawHandle.rotation.y = -0.25;
  g.add(sawHandle);
  const paper = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.02, 0.45), MATS.cloth());
  paper.position.set(0.62, 1.04, -0.05); paper.rotation.y = 0.18;
  g.add(paper);
  const plank = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.07, 0.24), MATS.wood());
  plank.position.set(-0.35, 1.07, -0.28);
  g.add(plank);
  // 바이스
  const vise = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.3, 0.3), MATS.iron());
  vise.position.set(0.9, 1.16, 0.25);
  g.add(vise);
  // 작업대 뒷 기둥 + 공구걸이 판
  const board = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.9, 0.08), MATS.wood());
  board.position.set(0, 1.75, -D / 2 + 0.05);
  g.add(board);
  for (const x of [-0.65, 0.65]) {
    const p = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.9, 0.1), MATS.woodDark());
    p.position.set(x, 1.0, -D / 2 + 0.08);
    g.add(p);
  }
  const t1 = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.42, 0.06), MATS.woodDark());
  t1.position.set(-0.3, 1.7, -D / 2 + 0.13);
  g.add(t1);
  const t2 = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.08, 0.06), MATS.metal());
  t2.position.set(-0.3, 1.94, -D / 2 + 0.13);
  g.add(t2);
  shadow(g);
  return g;
}

function makeCollector(level = 1) {
  if (level >= 2) return makePurifier();
  const g = new THREE.Group();
  g.userData.level = 1;
  g.userData.capacity = 3;
  // 나무 물통
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.68, 1.15, 14), MATS.wood());
  barrel.position.y = 0.6;
  g.add(barrel);
  for (const y of [0.25, 0.95]) {
    const hoop = new THREE.Mesh(new THREE.TorusGeometry(0.65, 0.045, 6, 18), MATS.iron());
    hoop.rotation.x = Math.PI / 2;
    hoop.position.y = y;
    g.add(hoop);
  }
  // 깔때기 (파란 천)
  const funnel = new THREE.Mesh(new THREE.ConeGeometry(1.08, 0.55, 14, 1, true), MATS.clothTarp());
  funnel.position.y = 1.48;
  g.add(funnel);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(1.08, 0.05, 6, 20), MATS.rope());
  rim.rotation.x = Math.PI / 2;
  rim.position.y = 1.75;
  g.add(rim);
  const hole = new THREE.Mesh(new THREE.CircleGeometry(0.2, 12), MATS.darkHole());
  hole.rotation.x = -Math.PI / 2;
  hole.position.y = 1.76;
  g.add(hole);
  // 물 저장면
  const water = new THREE.Mesh(new THREE.CircleGeometry(0.5, 16), new THREE.MeshStandardMaterial({ color: 0x39b8e8, roughness: 0.15, metalness: 0.2, emissive: 0x114466, emissiveIntensity: 0.35 }));
  water.rotation.x = -Math.PI / 2;
  water.position.y = 1.18;
  g.add(water);
  // 출수관 + 물병 거치대
  const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.9, 6), MATS.bark());
  pipe.position.set(0.68, 0.65, 0);
  g.add(pipe);
  const spout = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.3, 6), MATS.bark());
  spout.rotation.z = Math.PI / 2.5;
  spout.position.set(0.85, 1.05, 0);
  g.add(spout);
  // 지지대
  for (const [x, z] of [[-0.7, -0.5], [0.7, -0.5], [-0.7, 0.5], [0.7, 0.5]]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 1.6, 6), MATS.woodDark());
    leg.position.set(x, 0.8, z);
    g.add(leg);
  }
  shadow(g);
  g.userData.water = water;
  g.userData.setWater = (charge) => {
    water.visible = charge > 0;
    water.position.y = 0.4 + Math.min(1, charge / 3) * 0.78;
  };
  return g;
}

// V0.7 빗물 수집기 → 대형 정수 수집기 (Lv.2) — 큰 물탱크 + 여과탑(모래·숯·자갈) + 수도꼭지, 저장 5
function makePurifier() {
  const g = new THREE.Group();
  g.userData.level = 2;
  g.userData.capacity = 5;
  // 큰 통 (나무 원통)
  const tank = new THREE.Mesh(new THREE.CylinderGeometry(0.92, 1.02, 1.85, 16), MATS.wood());
  tank.position.y = 1.0;
  g.add(tank);
  for (const y of [0.35, 1.0, 1.66]) {
    const hoop = new THREE.Mesh(new THREE.TorusGeometry(0.97, 0.055, 6, 20), MATS.iron());
    hoop.rotation.x = Math.PI / 2;
    hoop.position.y = y;
    g.add(hoop);
  }
  // 넓은 모아들이는 깔때기 지붕
  const funnel = new THREE.Mesh(new THREE.ConeGeometry(1.5, 0.72, 16, 1, true), MATS.clothTarp());
  funnel.position.y = 2.3;
  g.add(funnel);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(1.5, 0.06, 6, 24), MATS.rope());
  rim.rotation.x = Math.PI / 2;
  rim.position.y = 2.66;
  g.add(rim);
  const hole = new THREE.Mesh(new THREE.CircleGeometry(0.26, 12), MATS.darkHole());
  hole.rotation.x = -Math.PI / 2;
  hole.position.y = 2.67;
  g.add(hole);
  // 물 저장면
  const water = new THREE.Mesh(new THREE.CircleGeometry(0.78, 18), new THREE.MeshStandardMaterial({ color: 0x39b8e8, roughness: 0.15, metalness: 0.2, emissive: 0x114466, emissiveIntensity: 0.35 }));
  water.rotation.x = -Math.PI / 2;
  water.position.y = 1.2;
  g.add(water);
  // 여과탑 — 모래 · 숯 · 자갈 3층 + 나무 거치대
  const col = new THREE.Group();
  col.position.set(1.45, 0, 0.25);
  const layers = [[0xdbc48a, 0.55, 0.5], [0x2c2a28, 0.95, 0.5], [0xaab2ba, 1.35, 0.5]];
  for (const [c, y, h] of layers) {
    const seg = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, h, 12), new THREE.MeshStandardMaterial({ color: c, roughness: 0.95, flatShading: true }));
    seg.position.y = y;
    col.add(seg);
  }
  const topCap = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.38, 0.12, 12), MATS.woodDark());
  topCap.position.y = 1.66;
  col.add(topCap);
  const botCap = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.38, 0.12, 12), MATS.woodDark());
  botCap.position.y = 0.24;
  col.add(botCap);
  for (const x of [-0.32, 0.32]) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.065, 1.7, 6), MATS.woodDark());
    post.position.set(x, 0.9, 0.36);
    col.add(post);
  }
  g.add(col);
  // 탱크 → 여과탑 연결 파이프
  const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 1.25, 6), MATS.bark());
  pipe.rotation.z = Math.PI / 2;
  pipe.position.set(0.82, 1.85, 0.25);
  g.add(pipe);
  // 출수 꼭지
  const tapBody = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 0.42, 6), MATS.bark());
  tapBody.position.set(1.62, 0.72, 0.25);
  g.add(tapBody);
  const tapHead = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.3, 6), MATS.iron());
  tapHead.rotation.z = Math.PI / 2.4;
  tapHead.position.set(1.86, 0.6, 0.25);
  g.add(tapHead);
  // 받침대 4개
  for (const [x, z] of [[-0.85, -0.65], [0.85, -0.65], [-0.85, 0.65], [0.85, 0.65]]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.09, 0.5, 6), MATS.woodDark());
    leg.position.set(x, 0.25, z);
    g.add(leg);
  }
  shadow(g);
  g.userData.water = water;
  g.userData.setWater = (charge) => {
    water.visible = charge > 0;
    water.position.y = 0.45 + Math.min(1, charge / 5) * 1.28;
  };
  return g;
}

function makeRaft() {
  const g = new THREE.Group();
  const stageGroups = [new THREE.Group(), new THREE.Group(), new THREE.Group()];
  stageGroups.forEach(sg => g.add(sg));
  const logMat = MATS.bark();
  const woodMat = MATS.wood();

  // 1단계: 통나무 6개 + 가로대 2개 + 밧줄
  for (let i = 0; i < 6; i++) {
    const log = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 3.8, 9), i % 2 ? logMat : MATS.barkDark());
    log.rotation.x = Math.PI / 2; // z축 방향? Cylinder는 y축 → x축 90 회전 시 z축
    log.position.set(-1.35 + i * 0.54, 0.0, 0);
    stageGroups[0].add(log);
  }
  for (const z of [-1.2, 0, 1.2]) {
    const beam = new THREE.Mesh(new THREE.BoxGeometry(3.5, 0.12, 0.24), woodMat);
    beam.position.set(0, 0.3, z);
    stageGroups[0].add(beam);
  }
  for (const z of [-1.2, 1.2]) {
    const rope = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.05, 6, 10), MATS.rope());
    rope.rotation.y = Math.PI / 2;
    rope.position.set(0.54, 0.05, z);
    rope.scale.set(1, 1, 1.6);
    stageGroups[0].add(rope);
  }
  // 2단계: 돛대 + 크로스바 + 밧줄 + 옆 통나무 보강
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.17, 4.2, 8), MATS.barkDark());
  mast.position.set(0, 2.4, -1.65);
  stageGroups[1].add(mast);
  const cross = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 2.6, 7), woodMat);
  cross.rotation.z = Math.PI / 2;
  cross.position.set(0, 4.15, -1.65);
  stageGroups[1].add(cross);
  for (const x of [-0.9, 0.9]) {
    const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 4.3, 5), MATS.rope());
    rope.position.set(x, 2.0, -1.6);
    rope.rotation.z = x > 0 ? 0.22 : -0.22;
    stageGroups[1].add(rope);
  }
  // 돛대 잭 (삼각 지지)
  for (const x of [-1.2, 1.2]) {
    const brace = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 2.2, 6), woodMat);
    brace.position.set(x * 0.5, 1.0, -1.35);
    brace.rotation.z = x > 0 ? -0.5 : 0.5;
    stageGroups[1].add(brace);
  }
  // 3단계: 돛 + 깃발 + 키 + 상자
  const sailCurve = new THREE.PlaneGeometry(2.5, 2.5, 8, 6);
  {
    const p = sailCurve.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i);
      p.setZ(i, Math.sin((x / 2.5 + 0.5) * Math.PI) * 0.4 + Math.sin(y * 1.5) * 0.06);
    }
    sailCurve.computeVertexNormals();
  }
  const sail = new THREE.Mesh(sailCurve, MATS.cloth());
  sail.position.set(0, 2.85, -1.52);
  stageGroups[2].add(sail);
  const flag = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 0.4), MATS.clothRed());
  flag.position.set(0.42, 4.4, -1.65);
  stageGroups[2].add(flag);
  const rudder = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.12, 1.4), woodMat);
  rudder.position.set(1.75, 0.4, 0.6); rudder.rotation.y = 0.25;
  stageGroups[2].add(rudder);
  const lid = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.45, 0.55), MATS.woodLight());
  lid.position.set(-1.1, 0.55, 0.9);
  stageGroups[2].add(lid);
  stageGroups.forEach(sg => shadow(sg));
  g.userData.setStage = (stage) => {
    stageGroups[0].visible = stage >= 1;
    stageGroups[1].visible = stage >= 2;
    stageGroups[2].visible = stage >= 3;
  };
  g.userData.setStage(0);
  g.userData.update = (dt, t) => {
    g.position.y = Math.sin(t * 1.25) * 0.09;
    g.rotation.z = Math.sin(t * 0.9) * 0.025;
    g.rotation.x = Math.sin(t * 1.1 + 1) * 0.02;
  };
  return g;
}

// ─────────────────────────────────────────────────────────────
//  V0.3 신규 건물: 텃밭 · 봉화대 · 야생 멧돼지
// ─────────────────────────────────────────────────────────────
function makeFarm(level = 1) {
  if (level >= 2) return makeBigFarm();
  const g = new THREE.Group();
  g.userData.level = 1;
  const soilMat = mat('soil', { color: 0x6b4423, roughness: 1 });
  const soilDark = mat('soilDark', { color: 0x53331a, roughness: 1 });
  // 흙밭 3이랑
  for (let r = 0; r < 3; r++) {
    const bed = new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.26, 0.56), r % 2 ? soilMat : soilDark);
    bed.position.set(0, 0.16, -0.72 + r * 0.72);
    g.add(bed);
  }
  // 나무 테두리
  for (const z of [-1.12, 1.12]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(2.7, 0.14, 0.12), MATS.woodDark());
    rail.position.set(0, 0.22, z);
    g.add(rail);
  }
  // 작물 (싱싱한 잎 + 열매)
  const berries = [];
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 4; c++) {
      const x = -0.9 + c * 0.6, z = -0.72 + r * 0.72;
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.04, 0.34, 5), mat('sproutStem', { color: 0x3f8f36, roughness: 0.9 }));
      stem.position.set(x, 0.44, z);
      g.add(stem);
      for (let k = 0; k < 3; k++) {
        const a = (k / 3) * Math.PI * 2 + r;
        const leaf = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.34, 5), k % 2 ? MATS.bushLight() : MATS.bush());
        leaf.position.set(x + Math.cos(a) * 0.12, 0.56, z + Math.sin(a) * 0.12);
        leaf.rotation.set(Math.sin(a) * 0.7, 0, -Math.cos(a) * 0.7);
        g.add(leaf);
      }
      if ((r + c) % 2 === 0) {
        for (let b = 0; b < 2; b++) {
          const berry = new THREE.Mesh(new THREE.SphereGeometry(0.075, 6, 5), MATS.berry());
          berry.position.set(x + (b ? 0.1 : -0.09), 0.5 + b * 0.05, z + (b ? 0.08 : -0.06));
          g.add(berry);
          berries.push(berry);
        }
      }
    }
  }
  // 허수아비
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.055, 1.5, 6), MATS.barkDark());
  pole.position.set(1.02, 0.85, -0.95);
  g.add(pole);
  const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.8, 6), MATS.barkDark());
  arm.rotation.z = Math.PI / 2;
  arm.position.set(1.02, 1.32, -0.95);
  g.add(arm);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.15, 8, 6), MATS.thatch());
  head.position.set(1.02, 1.58, -0.95);
  g.add(head);
  const hat = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.2, 8), MATS.thatch());
  hat.position.set(1.02, 1.76, -0.95);
  g.add(hat);
  shadow(g);
  g.userData.update = (dt, t) => {
    g.rotation.z = Math.sin(t * 0.9) * 0.006;
  };
  g.userData.setRuined = (ruined) => {
    g.scale.set(ruined ? 0.94 : 1, 1, ruined ? 0.94 : 1);
    berries.forEach(b => { b.visible = !ruined; });
  };
  return g;
}

// V0.7 텃밭 → 풍요로운 텃밭 (Lv.2) — 넓은 두둑 4줄 · 울타리 · 물길 · 큰 허수아비
function makeBigFarm() {
  const g = new THREE.Group();
  g.userData.level = 2;
  const soilMat = mat('soil', { color: 0x6b4423, roughness: 1 });
  const soilDark = mat('soilDark', { color: 0x53331a, roughness: 1 });
  // 흙밭 4이랑 (더 넓게)
  for (let r = 0; r < 4; r++) {
    const bed = new THREE.Mesh(new THREE.BoxGeometry(3.3, 0.28, 0.58), r % 2 ? soilMat : soilDark);
    bed.position.set(0, 0.17, -1.11 + r * 0.74);
    g.add(bed);
  }
  // 나무 테두리 + 울타리
  for (const z of [-1.5, 1.5]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(3.5, 0.15, 0.13), MATS.woodDark());
    rail.position.set(0, 0.24, z);
    g.add(rail);
  }
  for (const [x, z] of [[-1.74, -1.5], [1.74, -1.5], [-1.74, 1.5], [1.74, 1.5], [-1.74, 0], [1.74, 0]]) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.09, 0.82, 6), MATS.wood());
    post.position.set(x, 0.46, z);
    g.add(post);
  }
  for (const [x, z] of [[-1.74, 0.75], [1.74, 0.75]]) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.09, 0.82, 6), MATS.wood());
    post.position.set(x, 0.46, z);
    g.add(post);
  }
  // 작물 (4줄 × 5포기) + 열매
  const berries = [];
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 5; c++) {
      const x = -1.24 + c * 0.62, z = -1.11 + r * 0.74;
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.04, 0.36, 5), mat('sproutStem', { color: 0x3f8f36, roughness: 0.9 }));
      stem.position.set(x, 0.46, z);
      g.add(stem);
      for (let k = 0; k < 3; k++) {
        const a = (k / 3) * Math.PI * 2 + r;
        const leaf = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.36, 5), k % 2 ? MATS.bushLight() : MATS.bush());
        leaf.position.set(x + Math.cos(a) * 0.12, 0.58, z + Math.sin(a) * 0.12);
        leaf.rotation.set(Math.sin(a) * 0.7, 0, -Math.cos(a) * 0.7);
        g.add(leaf);
      }
      if ((r + c) % 2 === 0) {
        for (let b = 0; b < 2; b++) {
          const berry = new THREE.Mesh(new THREE.SphereGeometry(0.08, 6, 5), MATS.berry());
          berry.position.set(x + (b ? 0.1 : -0.09), 0.52 + b * 0.05, z + (b ? 0.08 : -0.06));
          g.add(berry);
          berries.push(berry);
        }
      }
    }
  }
  // 물길 (파란 도랑)
  const canal = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.06, 0.22), new THREE.MeshStandardMaterial({ color: 0x39b8e8, roughness: 0.2, metalness: 0.1, emissive: 0x114466, emissiveIntensity: 0.3 }));
  canal.position.set(0, 0.2, 1.34);
  g.add(canal);
  // 큰 허수아비
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 1.9, 6), MATS.barkDark());
  pole.position.set(-1.55, 1.05, -1.25);
  g.add(pole);
  const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1.0, 6), MATS.barkDark());
  arm.rotation.z = Math.PI / 2;
  arm.position.set(-1.55, 1.62, -1.25);
  g.add(arm);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.17, 8, 6), MATS.thatch());
  head.position.set(-1.55, 1.92, -1.25);
  g.add(head);
  const hat = new THREE.Mesh(new THREE.ConeGeometry(0.27, 0.22, 8), MATS.thatch());
  hat.position.set(-1.55, 2.12, -1.25);
  g.add(hat);
  shadow(g);
  g.userData.update = (dt, t) => {
    g.rotation.z = Math.sin(t * 0.9) * 0.005;
  };
  g.userData.setRuined = (ruined) => {
    g.scale.set(ruined ? 0.94 : 1, 1, ruined ? 0.94 : 1);
    berries.forEach(b => { b.visible = !ruined; });
  };
  return g;
}

function makeBeacon() {
  const g = new THREE.Group();
  // 돌 받침
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2;
    const s = new THREE.Mesh(new THREE.DodecahedronGeometry(0.28, 0), i % 2 ? MATS.stone() : MATS.stoneDark());
    s.position.set(Math.cos(a) * 0.95, 0.18, Math.sin(a) * 0.95);
    s.scale.y = 0.75;
    s.rotation.set(a, a * 2, 0);
    g.add(s);
  }
  // 받침대 판
  const deck = new THREE.Mesh(new THREE.CylinderGeometry(0.82, 0.9, 0.2, 12), MATS.woodDark());
  deck.position.y = 0.42;
  g.add(deck);
  // 4개의 기둥이 흰빔을 받친다
  for (const [x, z] of [[-0.42, -0.42], [0.42, -0.42], [-0.42, 0.42], [0.42, 0.42]]) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.09, 1.9, 6), MATS.woodDark());
    post.position.set(x, 1.42, z);
    g.add(post);
  }
  const tray = new THREE.Mesh(new THREE.CylinderGeometry(0.66, 0.5, 0.22, 10), MATS.wood());
  tray.position.y = 2.42;
  g.add(tray);
  for (const y of [0.9, 1.6]) {
    for (const [x, z, ry] of [[0, -0.44, 0], [0, 0.44, 0], [-0.44, 0, Math.PI / 2], [0.44, 0, Math.PI / 2]]) {
      const cross = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.95, 5), MATS.wood());
      cross.rotation.z = Math.PI / 2; cross.rotation.y = ry;
      cross.position.set(x, y, z);
      g.add(cross);
    }
  }
  // 빈 화덕 장작 (불을 피우기 전)
  const woodPile = new THREE.Group();
  for (let i = 0; i < 4; i++) {
    const log = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 0.95, 6), i % 2 ? MATS.barkDark() : MATS.bark());
    log.rotation.z = Math.PI / 2 - 0.35;
    log.rotation.y = (i / 4) * Math.PI;
    log.position.y = 2.62;
    woodPile.add(log);
  }
  g.add(woodPile);
  // 깃발 (먼 바다에서도 보이게)
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.05, 2.0, 6), MATS.woodDark());
  pole.position.set(0.62, 3.3, 0.62);
  g.add(pole);
  const flag = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 0.42), MATS.clothRed());
  flag.position.set(0.97, 4.0, 0.62);
  flag.rotation.y = 0.6;
  g.add(flag);

  // 불꽃 (lit일 때만 보임)
  const fire = new THREE.Group();
  fire.visible = false;
  const fmats = [
    new THREE.MeshBasicMaterial({ color: 0xff5a1a, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false }),
    new THREE.MeshBasicMaterial({ color: 0xff9a2a, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false }),
    new THREE.MeshBasicMaterial({ color: 0xffe27a, transparent: true, opacity: 1.0, blending: THREE.AdditiveBlending, depthWrite: false }),
  ];
  const fdefs = [[0, 3.6, 0, 0.52, 1.5, 0], [-0.32, 3.25, 0.1, 0.32, 1.0, 1], [0.3, 3.25, -0.1, 0.3, 0.95, 2], [0.02, 3.15, 0.3, 0.27, 0.85, 1], [-0.05, 3.12, -0.3, 0.26, 0.8, 2]];
  const flames = [];
  for (const [x, y, z, r, h, mi] of fdefs) {
    const f = new THREE.Mesh(new THREE.ConeGeometry(r, h, 7), fmats[mi]);
    f.position.set(x, y, z);
    f.userData = { bx: x, by: y, bz: z, r, h, ph: Math.random() * 6 };
    fire.add(f); flames.push(f);
  }
  const glow = new THREE.Mesh(new THREE.SphereGeometry(0.36, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffb040, transparent: true, opacity: 0.75, blending: THREE.AdditiveBlending, depthWrite: false }));
  glow.position.y = 2.95;
  fire.add(glow);
  const light = new THREE.PointLight(0xff9640, 0, 34, 1.7);
  light.position.set(0, 3.9, 0);
  fire.add(light);
  // 연기 기둥
  const N = 30;
  const sp = new Float32Array(N * 3);
  const seeds = [];
  for (let i = 0; i < N; i++) seeds.push({ p: Math.random(), ox: (Math.random() - 0.5) * 0.6, oz: (Math.random() - 0.5) * 0.6, sp: 0.22 + Math.random() * 0.16 });
  const sg = new THREE.BufferGeometry();
  sg.setAttribute('position', new THREE.BufferAttribute(sp, 3));
  const smoke = new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xb8b0a4, size: 1.5, map: softDotTexture(), transparent: true, opacity: 0.55, depthWrite: false, alphaTest: 0.02 }));
  smoke.frustumCulled = false;
  fire.add(smoke);
  g.add(fire);
  shadow(g, true, true);
  fire.traverse(o => { if (o.isMesh) o.castShadow = false; });
  let lit = false;
  g.userData.setLit = (on) => {
    lit = !!on;
    fire.visible = lit;
  };
  g.userData.isLit = () => lit;
  g.userData.update = (dt, t, night) => {
    if (!lit) return;
    for (const f of flames) {
      const u = f.userData;
      const k = 0.84 + 0.26 * Math.sin(t * 8.4 + u.ph) + 0.12 * Math.sin(t * 16 + u.ph * 2);
      f.scale.set(0.92 + 0.1 * Math.sin(t * 10 + u.ph), k, 0.92 + 0.1 * Math.cos(t * 12 + u.ph));
      f.position.y = u.by + (k - 1) * u.h * 0.32;
    }
    glow.scale.setScalar(1 + 0.14 * Math.sin(t * 11));
    light.intensity = (30 + (night || 0) * 90) * (0.9 + 0.1 * Math.sin(t * 12.7) * Math.sin(t * 6.9));
    const arr = smoke.geometry.attributes.position.array;
    seeds.forEach((s, i) => {
      const u = (t * s.sp + s.p) % 1;
      arr[i * 3] = s.ox * (1 + u * 5) + Math.sin(t * 0.8 + i) * 0.2 * u * 3;
      arr[i * 3 + 1] = 3.7 + u * 9;
      arr[i * 3 + 2] = s.oz * (1 + u * 5);
    });
    smoke.geometry.attributes.position.needsUpdate = true;
  };
  return g;
}

// ─────────────────────────────────────────────────────────────
//  V0.7 탐험 랜드마크 — 동굴(암벽 아치 · 광석 · 수정) · 난파선(부서진 선체 · 돛대 · 바위)
// ─────────────────────────────────────────────────────────────
export function makeCave() {
  const g = new THREE.Group();
  const rock = mat('caveRock', { color: 0x7d776d, roughness: 0.96, flatShading: true });
  const rockDark = mat('caveRockDark', { color: 0x5d584f, roughness: 0.97, flatShading: true });
  const rockWarm = mat('caveRockWarm', { color: 0x8a7b68, roughness: 0.95, flatShading: true });
  // 좌우 거대 바위 기둥 + 윗돌(린텔) = 아치 입구
  const pillarL = new THREE.Mesh(new THREE.DodecahedronGeometry(1, 0), rock);
  pillarL.scale.set(1.35, 2.2, 1.3); pillarL.position.set(-1.55, 1.9, 0); pillarL.rotation.set(0.2, 0.4, 0.12);
  g.add(pillarL);
  const pillarR = new THREE.Mesh(new THREE.DodecahedronGeometry(1, 0), rockDark);
  pillarR.scale.set(1.3, 2.05, 1.25); pillarR.position.set(1.6, 1.8, -0.05); pillarR.rotation.set(-0.1, 1.3, -0.15);
  g.add(pillarR);
  const lintel = new THREE.Mesh(new THREE.DodecahedronGeometry(1, 0), rock);
  lintel.scale.set(2.35, 1.05, 1.5); lintel.position.set(0, 3.85, -0.25); lintel.rotation.set(0.1, 0.8, 0.04);
  g.add(lintel);
  const lintel2 = new THREE.Mesh(new THREE.DodecahedronGeometry(1, 0), rockDark);
  lintel2.scale.set(1.5, 0.9, 1.25); lintel2.position.set(0.55, 4.55, -0.5); lintel2.rotation.set(0.3, 2.1, 0.2);
  g.add(lintel2);
  // 양옆 보조 바위 + 발치 돌
  for (const [x, y, z, sx, sy, sz, ry] of [[-2.9, 0.85, -0.4, 1.1, 1.0, 1.0, 0.5], [2.9, 0.75, -0.3, 1.0, 0.9, 1.0, 1.7], [-1.9, 0.45, 1.05, 0.72, 0.5, 0.7, 0.9], [2.0, 0.4, 1.0, 0.65, 0.45, 0.65, 2.2], [0.2, 0.32, 1.2, 0.5, 0.32, 0.5, 0.3]]) {
    const s = new THREE.Mesh(new THREE.DodecahedronGeometry(1, 0), Math.random() > 0.5 ? rock : rockDark);
    s.scale.set(sx, sy, sz); s.position.set(x, y, z); s.rotation.y = ry;
    g.add(s);
  }

  // ── V0.7.1: 평면 블랙홀 대신 안쪽으로 이어지는 어두운 터널 ──
  // 입구(짙은 회청색) → 안쪽(거의 검정) 으로 어두워지고, 안쪽 암석 실루엣이 깊이감을 만든다.
  const MR = 1.28, TL = 2.7;
  const my = 1.74, mzFront = 1.56;
  const tGeo = new THREE.CylinderGeometry(MR * 0.9, MR, TL, 24, 8, true);
  {
    const pos = tGeo.attributes.position;
    const col = new Float32Array(pos.count * 3);
    const cF = new THREE.Color(0x39404e), cM = new THREE.Color(0x171a22), cB = new THREE.Color(0x030405);
    const tmp = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      const v = pos.getY(i) / TL + 0.5;   // 0 안쪽 ~ 1 입구
      if (v > 0.5) tmp.copy(cM).lerp(cF, (v - 0.5) * 2); else tmp.copy(cB).lerp(cM, v * 2);
      col[i * 3] = tmp.r; col[i * 3 + 1] = tmp.g; col[i * 3 + 2] = tmp.b;
    }
    tGeo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  }
  const tunnel = new THREE.Mesh(tGeo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide }));
  tunnel.rotation.x = Math.PI / 2;      // 원통 축을 z축(입구 → 안쪽)으로
  tunnel.position.set(0, my, mzFront - TL / 2);
  tunnel.userData.caveTunnel = true;
  g.add(tunnel);
  // 터널 끝 막음(완전한 어둠)
  const backCap = new THREE.Mesh(new THREE.CircleGeometry(MR * 1.05, 20), new THREE.MeshBasicMaterial({ color: 0x030405 }));
  backCap.position.set(0, my, mzFront - TL + 0.03);
  g.add(backCap);
  // 동굴 안 바닥 흙
  const floor = new THREE.Mesh(new THREE.CircleGeometry(MR * 0.95, 20), new THREE.MeshStandardMaterial({ color: 0x2c241b, roughness: 1 }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(0, 0.54, mzFront - TL / 2 + 0.15); floor.scale.set(0.95, 1.1, 1);
  g.add(floor);
  // 안쪽 암석 실루엣 (터널 안에서 어렴풋이 보이는 바위·기둥)
  const inRockA = new THREE.MeshBasicMaterial({ color: 0x14171e });
  const inRockB = new THREE.MeshBasicMaterial({ color: 0x1f242e });
  for (const [x, y, z, sx, sy, m] of [[-0.72, 0.76, -0.32, 0.34, 0.44, inRockB], [0.68, 0.74, -0.58, 0.32, 0.4, inRockA], [0.08, 0.92, -0.98, 0.46, 0.52, inRockA], [-0.4, 1.62, -0.92, 0.3, 0.4, inRockB], [0.54, 1.58, -1.0, 0.26, 0.36, inRockB]]) {
    const r = new THREE.Mesh(new THREE.DodecahedronGeometry(1, 0), m);
    r.scale.set(sx, sy, sx * 0.8); r.position.set(x, y, z); r.rotation.set(0.3, x * 2, 0.2);
    r.userData.caveInner = true;
    g.add(r);
  }
  // 입구 테두리 암석 (블랙홀 대신 바위로 둘러싸인 아치처럼 보이게)
  const rr = rnd(31);
  const rimN = 12;
  for (let i = 0; i < rimN; i++) {
    const a = (i / rimN) * Math.PI * 2 + 0.26;
    const rad = 1.46 + rr() * 0.2;
    const py = my + Math.sin(a) * rad * 0.98;
    if (py < 0.32) continue;
    const s = 0.3 + rr() * 0.22;
    const st = new THREE.Mesh(new THREE.DodecahedronGeometry(1, 0), i % 3 === 0 ? rockWarm : (i % 3 === 1 ? rock : rockDark));
    st.scale.set(s * (1 + rr() * 0.45), s, s * 0.95);
    st.position.set(Math.cos(a) * rad, py, 1.12 + (rr() - 0.5) * 0.26);
    st.rotation.set(rr() * 2, rr() * 3, rr() * 2);
    st.userData.caveRim = true;
    g.add(st);
  }
  // 종유석 (입구 위에서 뾰족하게)
  for (let i = 0; i < 5; i++) {
    const x = -1.0 + i * 0.5;
    const len = 0.45 + (i % 2) * 0.22;
    const st = new THREE.Mesh(new THREE.ConeGeometry(0.12, len, 5), rockDark);
    st.position.set(x, 3.02 - len * 0.35, 1.2);
    st.rotation.x = Math.PI;
    g.add(st);
  }
  // V0.7.1: 입구 안쪽 따뜻한 반사광 (작은 불씨 더미 + 주황 글로우)
  const emberMat = new THREE.MeshStandardMaterial({ color: 0xffb060, emissive: 0xff7a20, emissiveIntensity: 1.6, roughness: 0.6, flatShading: true });
  for (const [x, y, z, s] of [[-0.58, 0.66, 0.55, 0.13], [-0.42, 0.62, 0.66, 0.095], [-0.66, 0.63, 0.72, 0.08]]) {
    const e = new THREE.Mesh(new THREE.OctahedronGeometry(s, 0), emberMat);
    e.position.set(x, y, z); e.rotation.set(0.4, x * 3, 0.3);
    g.add(e);
  }
  const warmGlow = new THREE.PointLight(0xff9a4a, 3.2, 6.5, 1.8);
  warmGlow.position.set(0.08, 1.05, 1.1);
  g.add(warmGlow);
  const warmSprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: softDotTexture(), color: 0xffa64d, transparent: true, opacity: 0.32, depthWrite: false, blending: THREE.AdditiveBlending }));
  warmSprite.position.set(-0.25, 0.86, 0.6);
  warmSprite.scale.set(1.8, 1.35, 1);
  g.add(warmSprite);
  // 광석 · 수정 (반짝이는 가산 광물) + 안쪽의 은은한 수정
  const crystals = [];
  const oreMat = new THREE.MeshStandardMaterial({ color: 0x8fe6ff, emissive: 0x2fb8e8, emissiveIntensity: 0.9, roughness: 0.3, flatShading: true });
  const goldMat = new THREE.MeshStandardMaterial({ color: 0xffd24a, emissive: 0xc88a10, emissiveIntensity: 0.8, roughness: 0.35, flatShading: true });
  const innerOreMat = new THREE.MeshStandardMaterial({ color: 0x6fc6e8, emissive: 0x1f88b8, emissiveIntensity: 0.7, roughness: 0.35, flatShading: true });
  const innerGoldMat = new THREE.MeshStandardMaterial({ color: 0xe8b040, emissive: 0xa86a10, emissiveIntensity: 0.65, roughness: 0.4, flatShading: true });
  const cdefs = [[-1.25, 0.42, 1.3, 0.3, oreMat], [1.2, 0.5, 1.26, 0.34, oreMat], [0.72, 0.32, 1.36, 0.22, goldMat], [-0.62, 0.3, 1.34, 0.2, goldMat], [-1.75, 1.45, 1.0, 0.24, oreMat], [1.62, 1.2, 0.96, 0.22, goldMat], [0.06, 2.72, 1.16, 0.18, oreMat],
    [0.28, 0.86, -0.18, 0.14, innerOreMat], [-0.34, 1.38, -0.42, 0.11, innerGoldMat]];
  for (const [x, y, z, s, m] of cdefs) {
    const c = new THREE.Mesh(new THREE.OctahedronGeometry(s, 0), m);
    c.position.set(x, y, z);
    c.rotation.set(Math.random() * 0.6, Math.random() * 3, Math.random() * 0.5);
    c.scale.y = 1.5;
    g.add(c);
    crystals.push(c);
  }
  // 동굴 앞쪽 은은한 푸른 빛
  const glow = new THREE.PointLight(0x5fd4ff, 4.5, 7, 1.8);
  glow.position.set(0.4, 2.0, 1.9);
  g.add(glow);
  shadow(g, true, true);
  for (const o of [tunnel, backCap, floor, warmSprite]) o.castShadow = false;
  g.traverse(o => { if (o.userData && (o.userData.caveInner || o.userData.caveRim === undefined && o.material && o.material.isMeshBasicMaterial)) o.castShadow = false; });
  crystals.forEach(c => { c.castShadow = false; });
  g.userData.cave = { crystals, glow, mouth: tunnel, tunnel, warmGlow, warmSprite };
  g.userData.update = (dt, t, night) => {
    const k = 0.75 + 0.3 * Math.sin(t * 2.2) + (night ? 0.5 : 0);
    glow.intensity = 3.2 + 3.2 * k;
    const fk = 0.86 + 0.14 * Math.sin(t * 7.3) * Math.sin(t * 3.1 + 1.2);
    warmGlow.intensity = (night ? 5.6 : 3.2) * fk;
    warmSprite.material.opacity = (night ? 0.5 : 0.32) * fk;
    crystals.forEach((c, i) => { c.rotation.y += dt * (0.3 + i * 0.03); });
  };
  return g;
}

export function makeShipwreck() {
  const g = new THREE.Group();
  const hull = new THREE.Group();
  hull.rotation.set(0.05, 0, 0.17);    // 모래에 기운 선체
  hull.position.y = 0.14;
  g.add(hull);
  const plank = mat('wreckPlank', { color: 0x7a6242, roughness: 0.95 });
  const plankDark = mat('wreckPlankDark', { color: 0x4f3e28, roughness: 1 });
  const plankLight = mat('wreckPlankLight', { color: 0x9a7c52, roughness: 0.92 });
  const moss = mat('wreckMoss', { color: 0x4f7a44, roughness: 1 });
  const sailMat = new THREE.MeshStandardMaterial({ color: 0xe9ddc2, roughness: 0.96, side: THREE.DoubleSide });
  const sailMat2 = new THREE.MeshStandardMaterial({ color: 0xcbb994, roughness: 0.97, side: THREE.DoubleSide });
  const ropeMat = MATS.rope();
  const boxGeo = new THREE.BoxGeometry(1, 1, 1);
  const ZAXIS = new THREE.Vector3(0, 0, 1);
  // 두 점 사이를 잇는 대나무·판자 기둥 (공유 박스 지오메트리를 길이·각도만 바꿔 쓴다)
  function beam(p0, p1, th, bh, wmat) {
    const a = new THREE.Vector3(p0[0], p0[1], p0[2]);
    const b = new THREE.Vector3(p1[0], p1[1], p1[2]);
    const dir = b.clone().sub(a); const len = dir.length();
    const m = new THREE.Mesh(boxGeo, wmat);
    m.position.copy(a).add(b).multiplyScalar(0.5);
    m.scale.set(th, bh, len);
    m.quaternion.setFromUnitVectors(ZAXIS, dir.normalize());
    return m;
  }

  // ── 선체: 길이 7.4m · 폭 2.84m · 높이 2.35m (선수 -z / 선미 +z) ──
  const LEN = 7.4, HL = LEN / 2;
  const W = 1.42, H = 2.35, BASE = 0.3;
  const widthAt = z => W * Math.pow(Math.max(0, 1 - Math.pow(Math.min(1, Math.abs(z) / HL), 2.4)), 0.55);
  const hullPt = (side, z, a) => {
    const w = Math.max(0.1, widthAt(z));
    return [side * w * Math.cos(a), BASE + w * Math.sin(a) * (H / W), z];
  };
  // 용골
  const keel = new THREE.Mesh(boxGeo, plankDark);
  keel.scale.set(0.34, 0.34, LEN - 0.5); keel.position.set(0, BASE - 0.02, 0);
  hull.add(keel);
  // 늑재(갈비) — 선수·선미로 갈수록 좁아지는 반원 아치 8개
  for (let i = 0; i < 8; i++) {
    const z = -3.05 + i * (6.1 / 7);
    const w = Math.max(0.24, widthAt(z));
    const rib = new THREE.Mesh(new THREE.TorusGeometry(1, 0.05, 5, 12, Math.PI), i % 2 ? plank : plankDark);
    rib.position.set(0, BASE, z);
    rib.scale.set(w, H, 1);
    hull.add(rib);
  }
  // 현판(외판) — 우현은 온전히 4줄, 반대쪽은 선미 쪽 아래 2줄만 남고 위는 부서져 있다
  const strakeRows = [0.24, 0.58, 0.92, 1.24];
  const stations = [-3.05, -1.9, -0.75, 0.4, 1.55, 2.7];
  for (let r = 0; r < strakeRows.length; r++) {
    const a = strakeRows[r];
    for (let i = 0; i < stations.length - 1; i++) {
      const wmat = (r + i) % 3 === 0 ? plankLight : (r % 2 ? plank : plankDark);
      hull.add(beam(hullPt(1, stations[i], a), hullPt(1, stations[i + 1], a), 0.07, 0.36, wmat));
    }
  }
  for (let r = 0; r < strakeRows.length; r++) {
    const a = strakeRows[r];
    const from = r < 2 ? 1 : 2;
    for (let i = from; i < stations.length - 1; i++) {
      if (r === 3 && i === 1) continue;   // 잃어버린 판자 한 장(부서진 틈)
      hull.add(beam(hullPt(-1, stations[i], a), hullPt(-1, stations[i + 1], a), 0.07, 0.36, (r + i) % 2 ? plank : plankDark));
    }
  }
  // 부서진 판자 토막이 바깥으로 튀어나온 모습
  for (const [x, y, z, rz, ry, len] of [[-1.45, 0.95, -1.05, 0.75, 0.35, 1.5], [-1.3, 0.6, -0.25, 1.05, -0.2, 1.15], [1.5, 0.8, -2.35, 0.5, 0.4, 1.0]]) {
    const st = new THREE.Mesh(boxGeo, plank);
    st.scale.set(0.07, 0.34, len); st.position.set(x, y, z); st.rotation.set(ry, 0.2, rz);
    hull.add(st);
  }
  // 선수 뱃머리 기둥 + 뱃머리에서 뻗은 활대(보우스프릿)
  hull.add(beam([0, BASE - 0.05, -3.45], [0, 2.95, -3.92], 0.2, 0.28, plankDark));
  hull.add(beam([0, 2.65, -3.7], [0, 3.75, -5.35], 0.13, 0.13, plank));
  // 갑판 판자 (가운데는 뚫려 아래 늑재가 보인다)
  const deckY = 1.58;
  for (const z of [-2.5, -1.72, -0.92, 0.42, 1.2, 1.98, 2.72]) {
    const d = new THREE.Mesh(boxGeo, Math.abs(Math.round(z * 10)) % 2 ? plankLight : plank);
    d.scale.set(widthAt(z) * 1.9, 0.09, 0.5);
    d.position.set(0, deckY, z);
    d.rotation.y = (z % 0.3) * 0.12;
    hull.add(d);
  }
  // 뚫린 갑판 틈으로 떨어진 판자
  const holePlank = new THREE.Mesh(boxGeo, plankDark);
  holePlank.scale.set(2.0, 0.09, 0.44); holePlank.position.set(0.12, 1.34, -0.28); holePlank.rotation.set(0.55, 0.12, 0.1);
  hull.add(holePlank);
  // 선미 높은 갑판(선루) + 난간 기둥·난간대
  const stern = new THREE.Mesh(boxGeo, plank);
  stern.scale.set(1.95, 0.6, 1.15); stern.position.set(0, 1.98, 2.8);
  hull.add(stern);
  for (let i = 0; i < 5; i++) {
    const post = new THREE.Mesh(boxGeo, plankDark);
    post.scale.set(0.11, 0.62, 0.11); post.position.set(-0.86 + i * 0.43, 2.56, 3.3);
    hull.add(post);
  }
  const rail = new THREE.Mesh(boxGeo, plank);
  rail.scale.set(1.98, 0.1, 0.13); rail.position.set(0, 2.86, 3.3);
  hull.add(rail);
  // 선미 난간 옆에 기대어 놓인 조타륜(배의 핵심 상징)
  const wheel = new THREE.Group();
  const wRim = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.055, 6, 16), plankDark);
  wheel.add(wRim);
  for (let i = 0; i < 4; i++) {
    const sp = new THREE.Mesh(boxGeo, plank);
    sp.scale.set(0.06, 1.0, 0.06); sp.rotation.z = i * Math.PI / 4;
    wheel.add(sp);
  }
  const wHub = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.16, 8), plankDark);
  wHub.rotation.x = Math.PI / 2; wheel.add(wHub);
  wheel.position.set(-0.98, 2.32, 2.62); wheel.rotation.set(-0.3, 0.55, 0.15);
  hull.add(wheel);
  // 부러질 듯 기운 돛대 + 활대(야드)
  const mastH = 4.2;
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.2, mastH, 8), plankDark);
  mast.position.set(0.05, deckY + mastH / 2 - 0.2, 0.1);
  mast.rotation.z = 0.09; mast.rotation.x = -0.06;
  hull.add(mast);
  const yard = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 3.4, 7), plank);
  yard.rotation.z = Math.PI / 2 - 0.12; yard.rotation.y = 0.18;
  yard.position.set(0.22, 4.35, 0.02);
  hull.add(yard);
  // 찢어진 돛 천 — 아래 단이 너덜너덜 찢어져 있다
  const sailGeo = new THREE.PlaneGeometry(2.7, 2.0, 6, 4);
  {
    const pos = sailGeo.attributes.position; const R = rnd(17);
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i);
      if (y < -0.2) {
        const cut = Math.min(0.95, 0.18 + R() * 0.55 + (x > 0.35 ? 0.45 : 0));
        pos.setY(i, y + cut);
      }
      pos.setZ(i, Math.sin(x * 1.3) * 0.14 * ((y + 1) * 0.5) + (R() - 0.5) * 0.06);
    }
    pos.needsUpdate = true;
    sailGeo.computeVertexNormals();
  }
  const sail = new THREE.Mesh(sailGeo, sailMat);
  sail.position.set(0.5, 3.28, 0.12); sail.rotation.y = 0.16; sail.rotation.z = -0.08;
  hull.add(sail);
  // 보우스프릿에 달린 작은 찢어진 앞돛
  const sail2Geo = new THREE.PlaneGeometry(1.35, 1.0, 4, 3);
  {
    const pos = sail2Geo.attributes.position; const R = rnd(23);
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i);
      if (y < -0.1) pos.setY(i, y + Math.min(0.55, 0.1 + R() * 0.45));
      pos.setZ(i, Math.sin(pos.getX(i) * 2.0) * 0.08);
    }
    pos.needsUpdate = true; sail2Geo.computeVertexNormals();
  }
  const sail2 = new THREE.Mesh(sail2Geo, sailMat2);
  sail2.position.set(0.12, 3.15, -4.45); sail2.rotation.set(0.15, 1.42, 0.3);
  hull.add(sail2);
  // 난간에 걸쳐 늘어진 천 조각
  const drape = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 0.95, 3, 2), sailMat2);
  drape.position.set(1.12, 1.95, 2.15); drape.rotation.set(0.1, 1.35, 0.35);
  hull.add(drape);
  // 밧줄(시각적 디테일): 돛대 ↔ 뱃머리·선미 난간 · 현판
  hull.add(beam([0.28, 4.32, 0.1], [0, 2.75, -3.55], 0.035, 0.035, ropeMat));
  hull.add(beam([0.22, 4.32, 0.1], [0.2, 2.85, 3.25], 0.035, 0.035, ropeMat));
  hull.add(beam([-1.25, 2.25, 0.15], [1.25, 2.15, 0.15], 0.03, 0.03, ropeMat));
  // 이끼 낀 부분
  const mossPatch = new THREE.Mesh(boxGeo, moss);
  mossPatch.scale.set(0.1, 0.34, 1.7); mossPatch.position.set(1.3, 0.72, 1.1); mossPatch.rotation.z = -0.5; mossPatch.rotation.x = 0.06;
  hull.add(mossPatch);
  const mossPatch2 = new THREE.Mesh(boxGeo, moss);
  mossPatch2.scale.set(1.3, 0.08, 0.5); mossPatch2.position.set(-0.2, 1.66, 1.05); mossPatch2.rotation.y = 0.1;
  hull.add(mossPatch2);

  // ── 배사공 물건: 통 2개 · 상자 2개 · 밧줄 뭉치 · 천 통 · 부러진 돛대 조각 · 바닥 판자 ──
  const barrel = new THREE.Group();
  const bBody = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.34, 0.68, 10), MATS.wood());
  barrel.add(bBody);
  for (const hy of [-0.22, 0.22]) {
    const hoop = new THREE.Mesh(new THREE.TorusGeometry(0.325, 0.03, 5, 12), MATS.iron());
    hoop.rotation.x = Math.PI / 2; hoop.position.y = hy; barrel.add(hoop);
  }
  barrel.position.set(1.85, 0.4, 1.55); barrel.rotation.z = 0.32;
  g.add(barrel);
  const barrel2 = new THREE.Group();
  barrel2.add(new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.31, 0.62, 10), MATS.wood()));
  const hoop2 = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.03, 5, 12), MATS.iron());
  hoop2.rotation.x = Math.PI / 2; barrel2.add(hoop2);
  barrel2.position.set(-1.9, 0.32, 2.15); barrel2.rotation.set(Math.PI / 2 - 0.15, 0.5, 0.1);
  g.add(barrel2);
  const crate = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.54, 0.62), MATS.woodLight());
  crate.position.set(-1.72, 0.28, -1.25); crate.rotation.y = 0.5;
  g.add(crate);
  const crate2 = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.4, 0.42), MATS.wood());
  crate2.position.set(1.62, 0.2, -0.5); crate2.rotation.y = -0.3;
  g.add(crate2);
  const clothRoll = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.54, 8), MATS.cloth());
  clothRoll.rotation.z = Math.PI / 2; clothRoll.position.set(-1.12, 0.17, 0.95); clothRoll.rotation.y = 0.4;
  g.add(clothRoll);
  const ropeCoil = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.085, 6, 12), MATS.rope());
  ropeCoil.rotation.x = Math.PI / 2; ropeCoil.position.set(1.0, 0.12, 2.55);
  g.add(ropeCoil);
  const ropeCoil2 = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.07, 6, 12), MATS.rope());
  ropeCoil2.rotation.x = Math.PI / 2; ropeCoil2.position.set(1.0, 0.24, 2.55);
  g.add(ropeCoil2);
  // 모래에 떨어진 부러진 돛대 윗토막 + 판자
  const mastPiece = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.15, 1.9, 7), plankDark);
  mastPiece.position.set(2.25, 0.22, -1.85); mastPiece.rotation.set(Math.PI / 2 - 0.12, 0.9, 0.1);
  g.add(mastPiece);
  const loosePlank = new THREE.Mesh(boxGeo, plankLight);
  loosePlank.scale.set(0.34, 0.07, 1.7); loosePlank.position.set(-2.3, 0.14, 0.55); loosePlank.rotation.y = 0.85;
  g.add(loosePlank);
  // 주변 바위 (해변 암초)
  const rk = mat('wreckRock', { color: 0x6a6f72, roughness: 0.95, flatShading: true });
  for (const [x, y, z, sx, sy, sz, ry] of [[-2.6, 0.35, 2.0, 1.0, 0.6, 0.9, 0.4], [2.7, 0.3, -1.8, 0.85, 0.55, 0.8, 1.6], [2.4, 0.25, 2.5, 0.6, 0.4, 0.55, 2.4], [-2.3, 0.2, -2.2, 0.55, 0.35, 0.5, 0.9]]) {
    const r = new THREE.Mesh(new THREE.DodecahedronGeometry(1, 0), rk);
    r.scale.set(sx, sy, sz); r.position.set(x, y, z); r.rotation.y = ry;
    g.add(r);
  }
  // 모래에 반쯤 파묻힌 느낌의 모래 둔덕
  const sandMat = mat('wreckSand', { color: 0xd8bf8a, roughness: 1, flatShading: true });
  const mound = new THREE.Mesh(new THREE.DodecahedronGeometry(1, 0), sandMat);
  mound.scale.set(2.7, 0.32, 3.9); mound.position.set(0.1, 0.02, 0.2); mound.rotation.y = 0.2;
  g.add(mound);

  g.scale.setScalar(1.18);
  shadow(g, true, true);
  mound.castShadow = false;
  g.userData.wreck = { hull, sail, sail2, mast, yard, wheel };
  g.userData.update = (dt, t) => {
    hull.rotation.z = 0.17 + Math.sin(t * 0.8) * 0.012;
    sail.rotation.z = -0.08 + Math.sin(t * 2.1) * 0.035;
    sail2.rotation.z = 0.3 + Math.sin(t * 2.4 + 0.7) * 0.04;
  };
  return g;
}

export function makeBoar() {
  const g = new THREE.Group();
  const fur = mat('boarFur', { color: 0x5a3d24, roughness: 0.95, flatShading: true, emissive: 0x2a180a, emissiveIntensity: 1 });
  const furDark = mat('boarFurDark', { color: 0x3a2614, roughness: 1, flatShading: true, emissive: 0x1c0f06, emissiveIntensity: 1 });
  const snoutMat = mat('boarSnout', { color: 0xb98a72, roughness: 0.85 });
  const tuskMat = mat('boarTusk', { color: 0xfff3d8, roughness: 0.5 });
  const body = new THREE.Group();
  g.add(body);
  // 몸통
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.78, 1.28), fur);
  torso.position.y = 0.82;
  body.add(torso);
  const hump = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.26, 0.7), furDark);
  hump.position.set(0, 1.26, -0.15);
  body.add(hump);
  // 머리 (+Z 방향이 앞)
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.62, 0.62), fur);
  head.position.set(0, 0.86, 0.78);
  body.add(head);
  const snout = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.32, 0.32), snoutMat);
  snout.position.set(0, 0.72, 1.16);
  body.add(snout);
  // 엄니
  for (const x of [-0.14, 0.14]) {
    const tusk = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.26, 5), tuskMat);
    tusk.position.set(x, 0.82, 1.18);
    tusk.rotation.x = -0.9;
    tusk.rotation.z = x > 0 ? -0.3 : 0.3;
    body.add(tusk);
  }
  // 귀
  for (const x of [-0.24, 0.24]) {
    const ear = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.24, 4), furDark);
    ear.position.set(x, 1.22, 0.7);
    ear.rotation.x = -0.15;
    body.add(ear);
  }
  // 밤에도 보이는 노란 눈
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0xffe14a });
  for (const x of [-0.2, 0.2]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.055, 6, 5), eyeMat);
    eye.position.set(x, 0.96, 1.05);
    body.add(eye);
  }
  // 다리 4개
  const legs = [];
  for (const [x, z] of [[-0.3, 0.44], [0.3, 0.44], [-0.3, -0.44], [0.3, -0.44]]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.07, 0.46, 6), furDark);
    leg.position.set(x, 0.23, z);
    body.add(leg);
    legs.push(leg);
  }
  // 꼬리
  const tail = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.02, 0.34, 5), furDark);
  tail.position.set(0, 1.0, -0.72);
  tail.rotation.x = -0.7;
  body.add(tail);
  shadow(g);
  let phase = 0;
  g.userData.update = (dt, t, moving, speed = 1) => {
    if (moving) phase += dt * (6 + speed * 2.4);
    const sw = moving ? Math.sin(phase) * 0.7 : 0;
    legs[0].rotation.x = sw; legs[1].rotation.x = -sw;
    legs[2].rotation.x = -sw; legs[3].rotation.x = sw;
    body.position.y = moving ? Math.abs(Math.sin(phase)) * 0.07 : Math.sin(t * 2) * 0.02;
    body.rotation.z = moving ? Math.sin(phase) * 0.05 : 0;
  };
  return g;
}

// ─────────────────────────────────────────────────────────────
//  V0.5 파티클 풀 — 모양별(나무조각·돌조각·나뭇잎·먼지·불티·물방울) + 충격파 링 풀
//  모든 오브젝트를 미리 만들어 두고 재사용한다 (실행 중 생성·삭제 없음 → 모바일에서도 가볍다)
// ─────────────────────────────────────────────────────────────

export class ParticlePool {
  constructor(scene, count = 140) {
    this.scene = scene;
    this.items = [];
    this.geo = {
      box: new THREE.BoxGeometry(0.14, 0.14, 0.14),
      chip: new THREE.TetrahedronGeometry(0.115, 0),        // 나무·돌 조각
      leaf: new THREE.PlaneGeometry(0.2, 0.12),             // 나뭇잎(팔랑거림)
      dust: new THREE.SphereGeometry(0.16, 5, 4),           // 먼지 뭉게
      spark: new THREE.OctahedronGeometry(0.07, 0),         // 반짝임(가산)
      drop: new THREE.SphereGeometry(0.075, 5, 4),          // 물방울·열매
    };
    this.geoDefaults = {
      box: { size: 0.7, grow: 0 }, chip: { size: 0.95, grow: 0 }, leaf: { size: 1.35, grow: 0 },
      dust: { size: 1.0, grow: 2.0 }, spark: { size: 1.15, grow: 0 }, drop: { size: 1.05, grow: 0 },
    };
    this.matCache = new Map();
    for (let i = 0; i < count; i++) {
      const m = new THREE.Mesh(this.geo.box, this.getMat(0xc98a4a, false));
      m.visible = false;
      scene.add(m);
      this.items.push({ mesh: m, life: 0, max: 1, vx: 0, vy: 0, vz: 0, spin: 0, spin2: 0, grav: 9.8, drag: 0, grow: 0, baseScale: 1, flutter: 0, phase: 0, shape: 'box' });
    }
    this.cursor = 0;
    // 충격파 링 풀 (채집 완료·건설·수확 순간 퍼지는 원)
    this.rings = [];
    const rg = new THREE.RingGeometry(0.62, 0.8, 28);
    rg.rotateX(-Math.PI / 2);
    this.ringGeo = rg;
    for (let i = 0; i < 8; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide });
      const m = new THREE.Mesh(rg, mat);
      m.visible = false;
      m.frustumCulled = false;
      scene.add(m);
      this.rings.push({ mesh: m, life: 0, max: 0.55, r0: 0.5, r1: 2.2 });
    }
    this.ringCursor = 0;
  }
  getMat(color, additive = false) {
    const key = `${color}|${additive ? 1 : 0}`;
    if (!this.matCache.has(key)) {
      this.matCache.set(key, new THREE.MeshBasicMaterial({
        color,
        transparent: additive,
        opacity: additive ? 0.95 : 1,
        blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
        depthWrite: !additive,
        side: THREE.DoubleSide,
      }));
    }
    return this.matCache.get(key);
  }
  spawn(pos, color, n = 6, power = 3.5, opts = {}) {
    const shape = opts.shape && this.geo[opts.shape] ? opts.shape : 'box';
    const def = this.geoDefaults[shape];
    const geo = this.geo[shape];
    const additive = opts.additive ?? (shape === 'spark');
    const mat = this.getMat(color, additive);
    const jitter = opts.jitter ?? 0.4;
    for (let k = 0; k < n; k++) {
      const it = this.items[this.cursor];
      this.cursor = (this.cursor + 1) % this.items.length;
      it.shape = shape;
      it.mesh.geometry = geo;
      it.mesh.material = mat;
      it.mesh.position.set(
        pos.x + (Math.random() - 0.5) * jitter,
        pos.y + (opts.up ?? 0.6) + Math.random() * 0.3,
        pos.z + (Math.random() - 0.5) * jitter
      );
      const a = Math.random() * Math.PI * 2;
      const p = power * (0.4 + Math.random() * 0.8) * (opts.spread ?? 1);
      it.vx = Math.cos(a) * p;
      it.vz = Math.sin(a) * p;
      it.vy = (opts.upV ?? 3.2) * (0.5 + Math.random() * 0.8);
      it.grav = opts.grav ?? 10;
      it.drag = opts.drag ?? 0;
      it.max = it.life = opts.life ?? (0.55 + Math.random() * 0.35);
      it.spin = (Math.random() - 0.5) * (shape === 'dust' ? 2 : 12);
      it.spin2 = (Math.random() - 0.5) * (shape === 'dust' ? 2 : 8);
      it.flutter = shape === 'leaf' ? 0.8 + Math.random() * 0.9 : 0;
      it.phase = Math.random() * 6.28;
      it.baseScale = (opts.size ?? def.size) * (shape === 'leaf' || shape === 'dust' ? 0.85 + Math.random() * 0.4 : 0.75 + Math.random() * 0.5);
      it.grow = opts.grow ?? def.grow;
      it.mesh.rotation.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
      it.mesh.scale.setScalar(it.baseScale);
      it.mesh.visible = true;
    }
  }
  ring(pos, color = 0xffe9a0, opts = {}) {
    const r = this.rings[this.ringCursor];
    this.ringCursor = (this.ringCursor + 1) % this.rings.length;
    r.mesh.material.color.setHex(color);
    r.mesh.position.set(pos.x, (pos.y ?? 0) + 0.09, pos.z);
    r.r0 = opts.r0 ?? 0.45;
    r.r1 = opts.r1 ?? 2.4;
    r.max = r.life = opts.life ?? 0.55;
    r.mesh.scale.setScalar(r.r0);
    r.mesh.material.opacity = opts.opacity ?? 0.85;
    r.mesh.visible = true;
    return r;
  }
  update(dt) {
    for (const it of this.items) {
      if (it.life <= 0) continue;
      it.life -= dt;
      if (it.life <= 0) { it.mesh.visible = false; continue; }
      if (it.drag) { const f = Math.max(0, 1 - it.drag * dt); it.vx *= f; it.vz *= f; }
      it.vy -= it.grav * dt;
      it.mesh.position.x += it.vx * dt + (it.flutter ? Math.sin((it.max - it.life) * 9 + it.phase) * it.flutter * dt : 0);
      it.mesh.position.y += it.vy * dt;
      it.mesh.position.z += it.vz * dt;
      it.mesh.rotation.x += it.spin * dt;
      it.mesh.rotation.y += it.spin2 * dt;
      const k = it.life / it.max;   // 1 → 0
      let s;
      if (it.grow > 1) {
        // 먼지: 서서히 커지다가 마지막에 빠르게 사그라든다
        s = it.baseScale * (1 + (it.grow - 1) * (1 - k)) * (k < 0.3 ? k / 0.3 : 1);
      } else {
        s = it.baseScale * (0.25 + 0.75 * k);
      }
      it.mesh.scale.setScalar(Math.max(0.02, s));
      if (it.mesh.position.y < -1.5) { it.life = 0; it.mesh.visible = false; }
    }
    for (const r of this.rings) {
      if (r.life <= 0) continue;
      r.life -= dt;
      if (r.life <= 0) { r.mesh.visible = false; r.mesh.material.opacity = 0; continue; }
      const k = 1 - r.life / r.max;
      const e = 1 - Math.pow(1 - k, 2.2);
      r.mesh.scale.setScalar(r.r0 + (r.r1 - r.r0) * e);
      r.mesh.material.opacity = 0.85 * (1 - k);
    }
  }
  get stats() {
    let active = 0;
    for (const it of this.items) if (it.life > 0) active++;
    let rings = 0;
    for (const r of this.rings) if (r.life > 0) rings++;
    return {
      active, total: this.items.length, ringsActive: rings, ringsTotal: this.rings.length,
      shapes: Object.keys(this.geo).length, materials: this.matCache.size,
    };
  }
}
