import * as THREE from 'three';
import {
  terrainHeight, terrainSlope, islandRadius, POND, DOCK, onDock,
  smoothstep, lerp, clamp, QUALITY,
} from './config.js?v=0.7.1';

// ─────────────────────────────────────────────────────────────
//  하늘 · 바다 · 지형 · 조명 (낮/노을/밤)
// ─────────────────────────────────────────────────────────────

function hash2(x, z) {
  const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
  return s - Math.floor(s);
}
function vnoise(x, z) {
  const xi = Math.floor(x), zi = Math.floor(z);
  const xf = x - xi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf), v = zf * zf * (3 - 2 * zf);
  const a = hash2(xi, zi), b = hash2(xi + 1, zi), c = hash2(xi, zi + 1), d = hash2(xi + 1, zi + 1);
  return lerp(lerp(a, b, u), lerp(c, d, u), v);
}

// 낮/노을/밤 키프레임 (시(hour) 기준)
// V0.6: 밤·그늘의 반구광(환경광) 최저치를 올려 완전 검은 실루엣을 없앤다 (hs·hg·hi 상향)
const SKY_KEYS = [
  { h: 0.0,  top: '#070d2e', hor: '#12204d', sun: '#93a9ff', sunI: 0.7,  hs: '#6074b0', hg: '#2c3854', hi: 1.15, fog: '#0d1a40', deep: '#062238', shal: '#0b5a68', night: 1.0, cloud: '#2a3a66' },
  { h: 4.8,  top: '#0b1238', hor: '#1c2a5e', sun: '#93a9ff', sunI: 0.65, hs: '#6074b0', hg: '#2c3854', hi: 1.12, fog: '#101f48', deep: '#062238', shal: '#0c5a68', night: 0.92, cloud: '#2a3a66' },
  { h: 6.2,  top: '#4a7fc6', hor: '#ffb877', sun: '#ffb35c', sunI: 1.9,  hs: '#a8b8ff', hg: '#6b5744', hi: 0.95, fog: '#f6bf8e', deep: '#0a4a66', shal: '#16a3a0', night: 0.10, cloud: '#ffd4b4' },
  { h: 8.5,  top: '#2f86e0', hor: '#a6dcff', sun: '#fff3d6', sunI: 3.0,  hs: '#bfe4ff', hg: '#8b7a58', hi: 1.12, fog: '#bfe6ff', deep: '#0b5f86', shal: '#1fc4b0', night: 0.0,  cloud: '#ffffff' },
  { h: 13.0, top: '#1f7ce0', hor: '#b2e0ff', sun: '#ffffff', sunI: 3.4,  hs: '#c8e9ff', hg: '#8f7d5a', hi: 1.2,  fog: '#c2e8ff', deep: '#0a5f8a', shal: '#22c8b4', night: 0.0,  cloud: '#ffffff' },
  { h: 16.8, top: '#2c7fd6', hor: '#ffe2b0', sun: '#ffdca6', sunI: 2.9,  hs: '#c0dcff', hg: '#8b7a58', hi: 1.05, fog: '#ffe2b8', deep: '#0b5a80', shal: '#20bfae', night: 0.0,  cloud: '#fff0dc' },
  { h: 17.85, top: '#3b3f92', hor: '#ff8a4c', sun: '#ff7a3c', sunI: 1.8,  hs: '#ffb08a', hg: '#5a3f3f', hi: 1.0,  fog: '#ff9a66', deep: '#16375e', shal: '#2b8b8f', night: 0.22, cloud: '#ffb490' },
  { h: 19.2, top: '#0e1742', hor: '#4b3a6e', sun: '#9a86d6', sunI: 0.7,  hs: '#6c78ba', hg: '#2e3957', hi: 1.08, fog: '#2a2d5a', deep: '#0a2a48', shal: '#0f6c74', night: 0.82, cloud: '#4a4270' },
  { h: 20.7, top: '#070d2e', hor: '#12204d', sun: '#93a9ff', sunI: 0.7,  hs: '#6074b0', hg: '#2c3854', hi: 1.15, fog: '#0d1a40', deep: '#062238', shal: '#0b5a68', night: 1.0,  cloud: '#2a3a66' },
  { h: 24.0, top: '#070d2e', hor: '#12204d', sun: '#93a9ff', sunI: 0.7,  hs: '#6074b0', hg: '#2c3854', hi: 1.15, fog: '#0d1a40', deep: '#062238', shal: '#0b5a68', night: 1.0,  cloud: '#2a3a66' },
];
for (const k of SKY_KEYS) {
  for (const f of ['top', 'hor', 'sun', 'hs', 'hg', 'fog', 'deep', 'shal', 'cloud']) k['_' + f] = new THREE.Color(k[f]);
}

function sampleSky(hour) {
  let a = SKY_KEYS[0], b = SKY_KEYS[SKY_KEYS.length - 1];
  for (let i = 0; i < SKY_KEYS.length - 1; i++) {
    if (hour >= SKY_KEYS[i].h && hour <= SKY_KEYS[i + 1].h) { a = SKY_KEYS[i]; b = SKY_KEYS[i + 1]; break; }
  }
  const t = b.h === a.h ? 0 : (hour - a.h) / (b.h - a.h);
  const out = { night: lerp(a.night, b.night, t), sunI: lerp(a.sunI, b.sunI, t), hi: lerp(a.hi, b.hi, t) };
  for (const f of ['top', 'hor', 'sun', 'hs', 'hg', 'fog', 'deep', 'shal', 'cloud']) {
    out[f] = new THREE.Color().copy(a['_' + f]).lerp(b['_' + f], t);
  }
  return out;
}

// 부드러운 원형 파티클 텍스처 (반딧불이·빗방울용)
let _softTex = null;
function softTex() {
  if (_softTex) return _softTex;
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(32, 32, 2, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.45, 'rgba(255,255,255,.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  _softTex = new THREE.CanvasTexture(c);
  return _softTex;
}

const GLSL_ISLAND_R = `
float islandR(float th){
  return 19.0 + 2.6*sin(3.0*th+0.6) + 1.6*sin(5.0*th+2.1) + 1.0*sin(7.0*th+0.3);
}`;

const GLSL_WAVE = `
float waveH(vec2 p, float t){
  return 0.20*sin(p.x*0.22 + t*1.15) + 0.15*sin(p.y*0.28 - t*0.95) + 0.08*sin((p.x+p.y)*0.45 + t*1.6);
}`;

export function createWorld(renderer, scene) {
  const W = {};

  // ── 안개 ──
  scene.fog = new THREE.Fog(0xbfe6ff, 75, 240);
  scene.background = new THREE.Color(0x87c8ff);

  // ── 하늘 돔 ──
  const skyUniforms = {
    uTop: { value: new THREE.Color(0x2f86e0) },
    uHorizon: { value: new THREE.Color(0xa6dcff) },
    uBottom: { value: new THREE.Color(0x0a3a5a) },
    uSunColor: { value: new THREE.Color(0xfff3d6) },
    uSunDir: { value: new THREE.Vector3(0, 1, 0.3).normalize() },
    uMoonColor: { value: new THREE.Color(0xbfd0ff) },
    uMoonDir: { value: new THREE.Vector3(0, 1, -0.3).normalize() },
    uNight: { value: 0 },
    uSunGlow: { value: 1 },
  };
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: skyUniforms,
    vertexShader: `
      varying vec3 vDir;
      void main(){
        vDir = position;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }`,
    fragmentShader: `
      uniform vec3 uTop, uHorizon, uBottom, uSunColor, uSunDir, uMoonColor, uMoonDir;
      uniform float uNight, uSunGlow;
      varying vec3 vDir;
      void main(){
        vec3 d = normalize(vDir);
        float h = d.y;
        vec3 col = mix(uHorizon, uTop, pow(clamp(h, 0.0, 1.0), 0.55));
        if (h < 0.0) col = mix(uHorizon, uBottom, clamp(-h*4.0, 0.0, 1.0));
        float sd = max(dot(d, normalize(uSunDir)), 0.0);
        col += uSunColor * pow(sd, 60.0) * 0.55 * uSunGlow;
        col += uSunColor * smoothstep(0.99955, 0.9998, sd) * 1.8 * uSunGlow;
        float md = max(dot(d, normalize(uMoonDir)), 0.0);
        col += uMoonColor * smoothstep(0.9993, 0.99965, md) * uNight * 1.6;
        col += uMoonColor * pow(md, 180.0) * 0.28 * uNight;
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }`,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(320, 32, 20), skyMat);
  sky.frustumCulled = false;
  sky.renderOrder = -10;
  scene.add(sky);

  // ── 별 ──
  {
    const N = 700;
    const pos = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) {
      const a = Math.random() * Math.PI * 2;
      const y = Math.pow(Math.random(), 0.7) * 0.95 + 0.05;
      const rr = Math.sqrt(Math.max(0, 1 - y * y));
      pos[i * 3] = Math.cos(a) * rr * 300;
      pos[i * 3 + 1] = y * 300;
      pos[i * 3 + 2] = Math.sin(a) * rr * 300;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    W.starMat = new THREE.PointsMaterial({ color: 0xffffff, size: 2.4, sizeAttenuation: false, transparent: true, opacity: 0, fog: false, depthWrite: false });
    const stars = new THREE.Points(g, W.starMat);
    stars.frustumCulled = false;
    scene.add(stars);
  }

  // ── 바다 (실시간 파도 + 해안 포말 셰이더) ──
  const oceanUniforms = {
    uTime: { value: 0 },
    uNight: { value: 0 },
    uSunDir: { value: new THREE.Vector3(0.3, 0.9, 0.3).normalize() },
    uSunColor: { value: new THREE.Color(0xffffff) },
    uDeep: { value: new THREE.Color(0x0b5f86) },
    uShallow: { value: new THREE.Color(0x1fc4b0) },
    uFoam: { value: new THREE.Color(0xf4fffb) },
    uSky: { value: new THREE.Color(0xa6dcff) },
    uFog: { value: new THREE.Color(0xbfe6ff) },
  };
  const oceanGeo = new THREE.PlaneGeometry(520, 520, 110, 110);
  oceanGeo.rotateX(-Math.PI / 2);
  const oceanMat = new THREE.ShaderMaterial({
    uniforms: oceanUniforms,
    vertexShader: `
      uniform float uTime;
      varying vec3 vWorld;
      varying float vShore;
      ${GLSL_ISLAND_R}
      ${GLSL_WAVE}
      void main(){
        vec4 wp = modelMatrix * vec4(position, 1.0);
        float r = length(wp.xz);
        float R = islandR(atan(wp.z, wp.x));
        float sh = r - R;
        float att = smoothstep(0.0, 7.0, sh);
        wp.y += waveH(wp.xz, uTime) * (0.25 + 0.75 * att) + 0.05;
        vWorld = wp.xyz;
        vShore = sh;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }`,
    fragmentShader: `
      uniform float uTime, uNight;
      uniform vec3 uSunDir, uSunColor, uDeep, uShallow, uFoam, uSky, uFog;
      varying vec3 vWorld;
      varying float vShore;
      ${GLSL_WAVE}
      void main(){
        vec3 viewDir = normalize(cameraPosition - vWorld);
        float e = 0.45;
        float h0 = waveH(vWorld.xz, uTime);
        float hx = waveH(vWorld.xz + vec2(e, 0.0), uTime);
        float hz = waveH(vWorld.xz + vec2(0.0, e), uTime);
        vec3 n = normalize(vec3(-(hx - h0) / e * 1.6, 1.0, -(hz - h0) / e * 1.6));
        float sh = vShore;
        // 깊은 바다 → 에메랄드 → 얕은 청록
        float shallowMix = 1.0 - smoothstep(-2.0, 16.0, sh);
        vec3 col = mix(uDeep, uShallow, smoothstep(0.0, 0.45, shallowMix));
        col = mix(col, vec3(0.34, 0.88, 0.82) * mix(1.0, 0.3, uNight), smoothstep(0.55, 1.0, shallowMix) * 0.8);
        vec3 sd = normalize(uSunDir);
        float diff = max(dot(n, sd), 0.0);
        col *= (0.58 + 0.55 * diff);
        vec3 hv = normalize(sd + viewDir);
        float spec = pow(max(dot(n, hv), 0.0), 80.0);
        float fres = pow(1.0 - max(dot(n, viewDir), 0.0), 3.0);
        col = mix(col, uSky, fres * 0.42);
        col += uSunColor * spec * 1.3;
        // 해안 포말 띠 (밀려왔다 빠지는 물결)
        float foam = 0.0;
        float waveLine = sin(sh * 2.6 + uTime * 1.7 + sin(vWorld.x * 0.35 + vWorld.z * 0.3) * 1.4) * 0.5 + 0.5;
        float band = smoothstep(4.2, 0.3, sh) * waveLine;
        foam += smoothstep(0.55, 0.95, band) * smoothstep(5.5, 0.2, sh) * 1.1;
        float edge = smoothstep(1.1, 0.0, abs(sh - 0.12)) * (0.7 + 0.3 * sin(uTime * 2.4 + vWorld.x * 0.7 + vWorld.z * 0.5));
        foam += edge * 0.95;
        float lace = sin(vWorld.x * 0.85 + uTime * 1.0 + sin(vWorld.z * 0.6 + uTime * 0.4)) * 0.5 + 0.5;
        foam += smoothstep(0.9, 1.0, lace) * smoothstep(8.0, 1.5, sh) * 0.28;
        foam = clamp(foam, 0.0, 1.0) * (1.0 - uNight * 0.55);
        col = mix(col, uFoam, foam);
        float dist = length(cameraPosition - vWorld);
        col = mix(col, uFog, smoothstep(70.0, 220.0, dist));
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }`,
  });
  const ocean = new THREE.Mesh(oceanGeo, oceanMat);
  ocean.frustumCulled = false;
  ocean.renderOrder = -1;
  scene.add(ocean);
  W.ocean = ocean;

  // ── 지형 메시 (정점 색상: 모래 · 초원 · 바위 절벽 · 연못) ──
  {
    const SIZE = 96, SEG = 128;
    const geo = new THREE.PlaneGeometry(SIZE, SIZE, SEG, SEG);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    const cWet = new THREE.Color(0xbfa06a);
    const cSand = new THREE.Color(0xf3d99c);
    const cSand2 = new THREE.Color(0xe9cc8c);
    const cGrassL = new THREE.Color(0x74bd4e);
    const cGrassD = new THREE.Color(0x3f8a3c);
    const cRock = new THREE.Color(0x938b7e);
    const cRockD = new THREE.Color(0x6b6459);
    const cPond = new THREE.Color(0x6f8f78);
    const tmp = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = pos.getZ(i);
      const h = terrainHeight(x, z);
      pos.setY(i, h);
      const n = vnoise(x * 0.45 + 10, z * 0.45 + 10);
      const n2 = vnoise(x * 1.7, z * 1.7);
      const slope = terrainSlope(x, z);
      const pd = Math.hypot(x - POND.x, z - POND.z);
      const pondMask = 1 - smoothstep(POND.r - 0.9, POND.r + 0.5, pd);

      if (h < 0.16) tmp.copy(cWet);
      else if (h < 1.0) {
        tmp.copy(cSand).lerp(cSand2, n);                    // 모래
        if (h < 0.42) tmp.lerp(cWet, (0.42 - h) / 0.26 * 0.7); // 젖은 모래
      } else if (h < 1.24) {
        tmp.copy(cSand).lerp(cGrassL, (h - 1.0) / 0.24);
      } else if (h < 4.6) {
        tmp.copy(cGrassL).lerp(cGrassD, clamp(n * 0.9 + n2 * 0.3 - 0.1, 0, 1));
        if (h > 3.6) tmp.lerp(cRock, (h - 3.6) / 1.0 * 0.5);
      } else {
        tmp.copy(cRock).lerp(cRockD, n2 * 0.8 + n * 0.2);
      }
      const rockMix = smoothstep(0.85, 1.5, slope);
      if (rockMix > 0) tmp.lerp(n2 > 0.5 ? cRock : cRockD, rockMix * 0.85);
      if (pondMask > 0) tmp.lerp(cPond, pondMask * 0.8);
      colors[i * 3] = tmp.r; colors[i * 3 + 1] = tmp.g; colors[i * 3 + 2] = tmp.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.96, metalness: 0.0 });
    const terrain = new THREE.Mesh(geo, mat);
    terrain.receiveShadow = true;
    terrain.castShadow = true;
    scene.add(terrain);
    W.terrain = terrain;
  }

  // ── 연못 물면 ──
  {
    const g = new THREE.CircleGeometry(POND.r - 0.05, 44);
    g.rotateX(-Math.PI / 2);
    const m = new THREE.MeshStandardMaterial({ color: 0x2cc4bc, roughness: 0.12, metalness: 0.25, transparent: true, opacity: 0.85 });
    const pond = new THREE.Mesh(g, m);
    pond.position.set(POND.x, POND.waterY, POND.z);
    pond.receiveShadow = true;
    scene.add(pond);
    W.pond = pond;
    // 잔물결 링
    const ringGeo = new THREE.RingGeometry(0.55, 0.85, 20);
    ringGeo.rotateX(-Math.PI / 2);
    W.pondRings = [];
    for (let i = 0; i < 3; i++) {
      const rm = new THREE.MeshBasicMaterial({ color: 0xd9fffa, transparent: true, opacity: 0.3, depthWrite: false });
      const ring = new THREE.Mesh(ringGeo, rm);
      ring.position.set(POND.x + Math.cos(i * 2.1) * 1.1, POND.waterY + 0.02, POND.z + Math.sin(i * 2.1) * 0.8);
      ring.userData.phase = i * 1.7;
      scene.add(ring);
      W.pondRings.push(ring);
    }
  }

  // ── 폭포 + 절벽 바위 + 물보라 ──
  // V0.7.1: 폭포가 공중에 뜬 띠처럼 보이지 않도록 상단은 절벽 꼭대기(z=-12.0, y=8.0)에 걸치고
  // 하단은 경사져 연못 수면 아래(z=-10.25, y=1.15)까지 닿게 연장한다. 물보라·물안개도 낙하지점에 맞춘다.
  {
    const bottomY = POND.waterY - 0.35, topY = 8.0;
    const bottomZ = POND.z - POND.r + 1.35, topZ = POND.z - POND.r - 0.6;
    const dy = topY - bottomY, dz = topZ - bottomZ;
    const len = Math.hypot(dy, dz);
    // 상단이 -z(절벽 안쪽)로 기울도록 X축 회전
    const rotX = Math.atan2(dz, dy);
    const g = new THREE.PlaneGeometry(2.9, len, 2, 8);
    {
      // V0.7.1: 아래로 내려올수록 물줄기가 퍼지도록 하단을 약간 넓힌다
      const pos = g.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const v = pos.getY(i) / len + 0.5;   // 0 하단 ~ 1 상단
        pos.setX(i, pos.getX(i) * (1 + (1 - v) * 0.2));
      }
      pos.needsUpdate = true;
    }
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
      uniforms: { uTime: { value: 0 }, uC1: { value: new THREE.Color(0x9fe9ff) }, uC2: { value: new THREE.Color(0xffffff) } },
      vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
      fragmentShader: `
        uniform float uTime; uniform vec3 uC1, uC2; varying vec2 vUv;
        void main(){
          float y = vUv.y * 7.0 - uTime * 2.8;
          float s1 = sin(vUv.x * 17.0 + sin(y * 1.6) * 1.3) * 0.5 + 0.5;
          float s2 = sin(vUv.x * 43.0 - y * 2.1) * 0.5 + 0.5;
          float streak = smoothstep(0.22, 0.85, s1 * 0.62 + s2 * 0.38);
          vec3 col = mix(uC1, uC2, streak);
          float edge = smoothstep(0.0, 0.14, vUv.x) * smoothstep(1.0, 0.86, vUv.x);
          float fadeBot = smoothstep(0.0, 0.08, vUv.y);
          float fadeTop = smoothstep(1.0, 0.97, vUv.y) * 0.25 + 0.75;
          gl_FragColor = vec4(col, (0.68 + 0.32 * streak) * edge * fadeBot * fadeTop);
          #include <colorspace_fragment>
        }`,
    });
    const fall = new THREE.Mesh(g, m);
    fall.position.set(POND.x, (bottomY + topY) / 2, (bottomZ + topZ) / 2);
    fall.rotation.x = rotX;
    fall.userData = { halfH: len / 2, topY, bottomY, topZ, bottomZ, rotX, width: 2.9 };
    scene.add(fall);
    W.waterfallMat = m;
    W.waterfall = fall;

    // 절벽 바위 (폭포 좌우)
    const rockMat = new THREE.MeshStandardMaterial({ color: 0x8a8276, roughness: 0.95, flatShading: true });
    const rockMat2 = new THREE.MeshStandardMaterial({ color: 0x6f695e, roughness: 0.95, flatShading: true });
    const spots = [
      [-3.4, -12.6, 3.2, 5.2, 2.6, 0.4], [-5.6, -11.6, 2.4, 3.4, 2.2, 1.2], [3.6, -12.4, 3.0, 5.6, 2.8, 2.0],
      [5.8, -11.8, 2.2, 3.8, 2.0, 0.7], [0.2, -13.6, 2.6, 6.6, 2.6, 1.5], [-1.7, -12.2, 1.4, 2.8, 1.6, 0.2],
      [2.4, -11.9, 1.2, 2.4, 1.4, 0.9], [7.2, -12.8, 2.6, 4.6, 2.2, 0.3], [-7.2, -12.4, 2.4, 3.6, 2.2, 1.9],
    ];
    W.cliffGroup = new THREE.Group();
    for (const [ox, oz, sx, sy, sz, ry] of spots) {
      const geo2 = new THREE.DodecahedronGeometry(1, 0);
      const mesh = new THREE.Mesh(geo2, Math.random() > 0.5 ? rockMat : rockMat2);
      const px = POND.x + ox, pz = oz;
      const base = terrainHeight(px, pz);
      mesh.scale.set(sx, sy, sz);
      mesh.position.set(px, base + sy * 0.72, pz);
      mesh.rotation.set(0.06 * Math.sin(ry), ry, 0.05 * Math.cos(ry * 2));
      mesh.castShadow = true; mesh.receiveShadow = true;
      W.cliffGroup.add(mesh);
    }
    scene.add(W.cliffGroup);

    // 폭포 아래 물보라 (하얀 타원 + 물거품 링 + 미스트 파티클) — V0.7.1: 낙하지점(연못 수면)에 맞춤
    const fz = bottomZ + 0.35;
    const splashMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.8, depthWrite: false });
    const splash = new THREE.Mesh(new THREE.SphereGeometry(1.3, 16, 8), splashMat);
    splash.scale.set(1.35, 0.24, 0.78);
    splash.position.set(POND.x, POND.waterY + 0.07, fz);
    scene.add(splash);
    W.splash = splash;

    // 수면에 퍼지는 물거품 링 2겹
    W.foamRings = [];
    const foamGeo = new THREE.RingGeometry(0.62, 1.0, 26);
    foamGeo.rotateX(-Math.PI / 2);
    for (let i = 0; i < 2; i++) {
      const fm = new THREE.MeshBasicMaterial({ color: 0xf2fdff, transparent: true, opacity: 0.5, depthWrite: false, side: THREE.DoubleSide });
      const ring = new THREE.Mesh(foamGeo, fm);
      ring.position.set(POND.x, POND.waterY + 0.045, fz + 0.15);
      ring.userData.phase = i * 0.5;
      scene.add(ring);
      W.foamRings.push(ring);
    }

    const mistN = 72;
    const mp = new Float32Array(mistN * 3);
    const seeds = [];
    for (let i = 0; i < mistN; i++) {
      seeds.push({ x: (Math.random() - 0.5) * 2.8, z: Math.random() * 1.5, p: Math.random() });
      mp[i * 3] = POND.x; mp[i * 3 + 1] = POND.waterY + 0.3; mp[i * 3 + 2] = fz + 0.15;
    }
    // 부드러운 원형 파티클 텍스처
    const mc = document.createElement('canvas'); mc.width = mc.height = 64;
    const mctx = mc.getContext('2d');
    const mgrad = mctx.createRadialGradient(32, 32, 2, 32, 32, 32);
    mgrad.addColorStop(0, 'rgba(255,255,255,1)'); mgrad.addColorStop(0.45, 'rgba(255,255,255,.55)'); mgrad.addColorStop(1, 'rgba(255,255,255,0)');
    mctx.fillStyle = mgrad; mctx.fillRect(0, 0, 64, 64);
    const mtex = new THREE.CanvasTexture(mc);
    const mg = new THREE.BufferGeometry();
    mg.setAttribute('position', new THREE.BufferAttribute(mp, 3));
    const mm = new THREE.PointsMaterial({ color: 0xe8fbff, size: 1.0, map: mtex, transparent: true, opacity: 0.5, depthWrite: false, alphaTest: 0.02 });
    const mist = new THREE.Points(mg, mm);
    scene.add(mist);
    W.mist = { mesh: mist, seeds, fz };
  }

  // ── 풀숲 (인스턴스) + 들꽃 ──
  {
    const COUNT = 1100;
    const g = new THREE.ConeGeometry(0.06, 0.34, 4);
    g.translate(0, 0.16, 0);
    const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, flatShading: true });
    const inst = new THREE.InstancedMesh(g, m, COUNT);
    const dummy = new THREE.Object3D();
    const col = new THREE.Color();
    const palette = [0x63b04a, 0x4f9e3e, 0x7cc257, 0x3d8a38, 0x8ccf5e];
    let k = 0, guard = 0;
    while (k < COUNT && guard++ < COUNT * 30) {
      const a = Math.random() * Math.PI * 2, rr = Math.sqrt(Math.random()) * 21;
      const x = Math.cos(a) * rr, z = Math.sin(a) * rr;
      const h = terrainHeight(x, z);
      if (h < 1.22 || h > 4.4) continue;
      if (terrainSlope(x, z) > 0.75) continue;
      if (Math.hypot(x - POND.x, z - POND.z) < POND.r + 0.5) continue;
      if (Math.hypot(x - 1.5, z - 6.5) < 5.2) continue; // 캠프 평탄지
      dummy.position.set(x, h, z);
      dummy.rotation.set(0.1 * (Math.random() - 0.5), Math.random() * 6.28, 0.12 * (Math.random() - 0.5));
      const s = 0.65 + Math.random() * 0.55;
      dummy.scale.set(s, s * (0.8 + Math.random() * 0.5), s);
      dummy.updateMatrix();
      inst.setMatrixAt(k, dummy.matrix);
      col.setHex(palette[Math.floor(Math.random() * palette.length)]);
      inst.setColorAt(k, col);
      k++;
    }
    inst.count = k;
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    scene.add(inst);
    W.grassInst = inst; W.grassFull = k;

    // 들꽃 (작은 구슬)
    const fg = new THREE.SphereGeometry(0.09, 6, 5);
    const fm = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.7 });
    const flowers = new THREE.InstancedMesh(fg, fm, 70);
    const fp = [0xff6b8a, 0xffd54a, 0xff8f3a, 0xf46bff];
    let f = 0; guard = 0;
    while (f < 70 && guard++ < 3000) {
      const a = Math.random() * Math.PI * 2, rr = Math.sqrt(Math.random()) * 19;
      const x = Math.cos(a) * rr, z = Math.sin(a) * rr;
      const h = terrainHeight(x, z);
      if (h < 1.3 || h > 3.8) continue;
      if (terrainSlope(x, z) > 0.6) continue;
      if (Math.hypot(x - POND.x, z - POND.z) < POND.r + 0.5) continue;
      if (Math.hypot(x - 1.5, z - 6.5) < 5) continue;
      dummy.position.set(x, h + 0.22, z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.setScalar(0.8 + Math.random() * 0.7);
      dummy.updateMatrix();
      flowers.setMatrixAt(f, dummy.matrix);
      col.setHex(fp[Math.floor(Math.random() * fp.length)]);
      flowers.setColorAt(f, col);
      f++;
    }
    flowers.count = f;
    flowers.instanceMatrix.needsUpdate = true;
    if (flowers.instanceColor) flowers.instanceColor.needsUpdate = true;
    scene.add(flowers);
    W.flowerInst = flowers; W.flowerFull = f;
  }

  // ── 부두 (나무 잔교) ──
  {
    const dock = new THREE.Group();
    const woodMat = new THREE.MeshStandardMaterial({ color: 0xa5773f, roughness: 0.85 });
    const woodDark = new THREE.MeshStandardMaterial({ color: 0x7c5629, roughness: 0.9 });
    const dir = DOCK.dir;
    const ang = Math.atan2(dir.x, dir.z); // 로컬 +Z를 dir 방향으로
    dock.position.set(DOCK.shore.x, 0.62, DOCK.shore.z);
    dock.rotation.y = ang;
    const N = 14;
    for (let i = 0; i < N; i++) {
      const plank = new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.14, 0.58), Math.random() > 0.4 ? woodMat : woodDark);
      plank.position.set(0, 0, i * 0.68 + 0.2);
      plank.rotation.y = 0.03 * (Math.random() - 0.5);
      plank.castShadow = true; plank.receiveShadow = true;
      dock.add(plank);
    }
    for (const sx of [-1.05, 1.05]) {
      const beam = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.22, N * 0.68 + 0.3), woodDark);
      beam.position.set(sx, -0.16, N * 0.34);
      beam.castShadow = true;
      dock.add(beam);
    }
    for (let i = 0; i < 5; i++) {
      for (const sx of [-1.18, 1.18]) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.17, 3.6, 8), woodDark);
        post.position.set(sx, -0.85, i * 1.95 + 0.3);
        post.castShadow = true;
        dock.add(post);
        const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.19, 0.12, 8), woodMat);
        cap.position.set(sx, 1.0, i * 1.95 + 0.3);
        dock.add(cap);
        const rope = new THREE.Mesh(new THREE.TorusGeometry(0.19, 0.05, 6, 10), new THREE.MeshStandardMaterial({ color: 0xd8c08a, roughness: 1 }));
        rope.rotation.x = Math.PI / 2;
        rope.position.set(sx, 0.82, i * 1.95 + 0.3);
        dock.add(rope);
      }
    }
    // 끝 등대 기둥 + 랜턴
    const lampPost = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 2.4, 8), woodDark);
    lampPost.position.set(1.18, 1.75, N * 0.68 - 0.1);
    lampPost.castShadow = true;
    dock.add(lampPost);
    const lampMat = new THREE.MeshStandardMaterial({ color: 0xffe6a8, emissive: 0xffb040, emissiveIntensity: 1.5 });
    const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.4, 0.32), lampMat);
    lamp.position.set(1.18, 3.0, N * 0.68 - 0.1);
    dock.add(lamp);
    W.dockLampMat = lampMat;
    scene.add(dock);
    W.dock = dock;
  }

  // ── 구름 ──
  W.clouds = [];
  {
    const cm = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.92, fog: false });
    W.cloudMat = cm;
    const cg = new THREE.SphereGeometry(1, 10, 8);
    for (let i = 0; i < 9; i++) {
      const grp = new THREE.Group();
      const parts = 4 + Math.floor(Math.random() * 3);
      for (let j = 0; j < parts; j++) {
        const m = new THREE.Mesh(cg, cm);
        m.position.set((j - parts / 2) * 3.2 + Math.random(), Math.random() * 1.2, Math.random() * 2.4);
        const s = 2.6 + Math.random() * 2.4;
        m.scale.set(s * 1.35, s * 0.72, s);
        grp.add(m);
      }
      const a = Math.random() * Math.PI * 2, rr = 35 + Math.random() * 60;
      grp.position.set(Math.cos(a) * rr, 34 + Math.random() * 16, Math.sin(a) * rr);
      grp.scale.setScalar(1.6 + Math.random() * 1.4);
      grp.userData.speed = 0.6 + Math.random() * 0.8;
      scene.add(grp);
      W.clouds.push(grp);
    }
  }

  // ── 갈매기 ──
  W.birds = [];
  {
    const bg = new THREE.BufferGeometry();
    bg.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, -0.9, 0.15, -0.35, -0.25, 0, 0.42, 0, 0, 0, 0.25, 0, 0.42, 0.9, 0.15, -0.35], 3));
    bg.computeVertexNormals();
    const bm = new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide });
    for (let i = 0; i < 4; i++) {
      const b = new THREE.Group();
      const wingL = new THREE.Mesh(bg, bm);
      const wingR = new THREE.Mesh(bg, bm);
      wingR.scale.x = -1;
      b.add(wingL, wingR);
      b.userData = { a: Math.random() * 6.28, r: 10 + Math.random() * 10, h: 13 + Math.random() * 6, sp: 0.18 + Math.random() * 0.12, ph: Math.random() * 6 };
      b.scale.setScalar(1.4);
      scene.add(b);
      W.birds.push(b);
    }
  }

  // ── 비 (스콜) ──
  W.rain = null;
  {
    const DROPS = 700;
    const pos = new Float32Array(DROPS * 6);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const m = new THREE.LineBasicMaterial({ color: 0xcfe4ff, transparent: true, opacity: 0.55 });
    const rain = new THREE.LineSegments(g, m);
    rain.frustumCulled = false;
    rain.visible = false;
    scene.add(rain);
    W.rain = { mesh: rain, drops: [], DROPS };
    for (let i = 0; i < DROPS; i++) W.rain.drops.push({ x: 0, y: 0, z: 0, v: 0 });
  }

  // ── V0.5 빗줄기 물보라 풀 (비 올 때 바닥에 톡톡 튀는 작은 원 — 미리 만든 풀 재사용) ──
  W.rainSplash = null;
  {
    const N = 16;
    const rg = new THREE.RingGeometry(0.5, 0.86, 10);
    rg.rotateX(-Math.PI / 2);
    const items = [];
    for (let i = 0; i < N; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: 0xd8eeff, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide });
      const mesh = new THREE.Mesh(rg, mat);
      mesh.visible = false;
      mesh.frustumCulled = false;
      scene.add(mesh);
      items.push({ mesh, life: 0, max: 0.32 });
    }
    W.rainSplash = { items, cursor: 0, geo: rg, next: 0 };
  }

  // ── V0.5 밤 반딧불이 (가산 점 2겹 — 위상이 다른 반짝임) ──
  W.fireflies = [];
  {
    const mk = (n, seed) => {
      const pos = new Float32Array(n * 3);
      const seeds = [];
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + seed;
        const rr = 3.2 + ((i * 37 + Math.floor(seed * 10)) % 9);
        seeds.push({
          ox: Math.cos(a) * rr, oz: Math.sin(a) * rr,
          w1: 0.6 + ((i * 7) % 5) * 0.12, w2: 0.5 + ((i * 5) % 4) * 0.14,
          ph: i * 1.7 + seed, h: 0.5 + ((i * 3) % 5) * 0.16,
        });
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      const mat = new THREE.PointsMaterial({ color: 0xd2ff62, size: 0.52, map: softTex(), transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true });
      const pts = new THREE.Points(g, mat);
      pts.frustumCulled = false;
      pts.visible = false;
      scene.add(pts);
      return { pts, mat, seeds, n };
    };
    W.fireflies.push(mk(14, 0.5), mk(14, 2.1));
  }

  // ── 조명 ──
  const hemi = new THREE.HemisphereLight(0xbfe4ff, 0x8b7a58, 1.1);
  scene.add(hemi);
  // V0.6: 밤·그늘 밝기 바닥선 — 반구광·달빛이 부족해도 캐릭터가 검은 실루엣이 되지 않는다
  const fill = new THREE.HemisphereLight(0xa9c1ff, 0x56617c, 0.18);
  scene.add(fill);
  const sun = new THREE.DirectionalLight(0xffffff, 3.2);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.camera.left = -30; sun.shadow.camera.right = 30;
  sun.shadow.camera.top = 30; sun.shadow.camera.bottom = -30;
  sun.shadow.camera.near = 5; sun.shadow.camera.far = 170;
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.04;
  scene.add(sun);
  scene.add(sun.target);
  W.hemi = hemi;
  W.fill = fill;
  W.sun = sun;

  // V0.6: 그래픽 품질(저/중/고) — 식생 밀도·그림자 해상도
  W.setQuality = function (q) {
    const cfg = QUALITY[q] || QUALITY.medium;
    if (W.grassInst) W.grassInst.count = Math.max(1, Math.round(W.grassFull * cfg.grassPct));
    if (W.flowerInst) W.flowerInst.count = Math.max(1, Math.round(W.flowerFull * cfg.grassPct));
    if (W.sun) {
      W.sun.castShadow = !!cfg.shadows;
      if (W.sun.shadow.mapSize.x !== cfg.shadowSize) {
        W.sun.shadow.mapSize.set(cfg.shadowSize, cfg.shadowSize);
        if (W.sun.shadow.map) { W.sun.shadow.map.dispose(); W.sun.shadow.map = null; }
      }
    }
  };

  // ── 시간대별 상태 적용 ──
  const sunDir = new THREE.Vector3();
  const moonDir = new THREE.Vector3();
  const tmpCol = new THREE.Color();
  W.sky = { night: 0, sunDir: sunDir.clone(), moonDir: moonDir.clone(), sunI: 3, hemiI: 1.1, fillI: 0.18 };

  W.updateAtmosphere = function (hour, weather, timeSec) {
    const k = sampleSky(hour);
    const rainF = weather === 'rain' ? 1 : 0;
    const cloudF = weather === 'cloudy' ? 1 : 0;

    const a = (hour - 6) / 12 * Math.PI;
    sunDir.set(Math.cos(a), Math.sin(a), 0.35).normalize();
    moonDir.set(-Math.cos(a) * 0.7, -Math.sin(a) * 0.9 + 0.15, -0.4).normalize();

    // 날씨 보정
    const dim = 1 - rainF * 0.45 - cloudF * 0.18;
    const top = tmpCol.copy(k.top).lerp(new THREE.Color(0x6d7f94), rainF * 0.55 + cloudF * 0.25);
    skyUniforms.uTop.value.copy(top);
    skyUniforms.uHorizon.value.copy(k.hor).lerp(new THREE.Color(0xb8c4d0), rainF * 0.5 + cloudF * 0.3);
    skyUniforms.uBottom.value.copy(k.fog);
    skyUniforms.uSunColor.value.copy(k.sun);
    skyUniforms.uSunDir.value.copy(sunDir);
    skyUniforms.uMoonDir.value.copy(moonDir);
    skyUniforms.uNight.value = k.night;
    skyUniforms.uSunGlow.value = Math.max(0, Math.sin(a) * 2.5) * dim;

    scene.background.copy(skyUniforms.uHorizon.value);
    scene.fog.color.copy(k.fog).lerp(new THREE.Color(0x8fa0b2), rainF * 0.5);
    scene.fog.near = lerp(70, 28, rainF);
    scene.fog.far = lerp(235, 140, rainF);

    W.starMat.opacity = clamp(k.night * 1.2 - 0.15, 0, 1) * (1 - rainF * 0.7);

    // 태양/달 방향광
    const isDay = sunDir.y > 0.02 || k.night < 0.5;
    if (sunDir.y > 0.02) {
      sun.color.copy(k.sun);
      sun.intensity = k.sunI * dim;
      sun.position.copy(sunDir).multiplyScalar(75);
    } else {
      sun.color.set(0x9db4ff);
      sun.intensity = 1.0 * (1 - rainF * 0.35);
      sun.position.copy(moonDir).multiplyScalar(75);
    }
    sun.target.position.set(0, 0, 0);

    hemi.color.copy(k.hs).lerp(new THREE.Color(0x9aa8b8), rainF * 0.4);
    hemi.groundColor.copy(k.hg);
    // V0.6: 밤에는 반구광 하한선(0.95)을 보장해 완전 암전을 막는다
    hemi.intensity = k.night > 0.5 ? Math.max(0.95, k.hi * dim) : k.hi * dim;
    // V0.6: 밤 그늘 바닥선 — 밤일수록 은은한 푸른 환경광을 더한다
    fill.intensity = lerp(0.18, 0.62, k.night);
    fill.color.set(0xa9c1ff); fill.groundColor.set(0x56617c);

    // 바다 유니폼
    oceanUniforms.uTime.value = timeSec;
    oceanUniforms.uNight.value = k.night;
    oceanUniforms.uSunDir.value.copy(sunDir.y > 0.02 ? sunDir : moonDir);
    oceanUniforms.uSunColor.value.copy(sunDir.y > 0.02 ? k.sun : new THREE.Color(0xa8bcff));
    oceanUniforms.uDeep.value.copy(k.deep).lerp(new THREE.Color(0x2a4258), rainF * 0.35);
    oceanUniforms.uShallow.value.copy(k.shal).lerp(new THREE.Color(0x4a7a86), rainF * 0.35);
    oceanUniforms.uSky.value.copy(skyUniforms.uHorizon.value);
    oceanUniforms.uFog.value.copy(scene.fog.color);

    // 구름 색
    W.cloudMat.color.copy(k.cloud).lerp(new THREE.Color(0x9aa4b0), rainF * 0.8);
    W.cloudMat.opacity = 0.92;

    W.sky.night = k.night;
    W.sky.sunDir.copy(sunDir);
    W.sky.moonDir.copy(moonDir);
    W.sky.sunI = sun.intensity;
    W.sky.hemiI = hemi.intensity;
    W.sky.fillI = fill.intensity;
    W.sky.hour = hour;
    W.sky.weather = weather;

    // 등대 랜턴 밝기
    W.dockLampMat.emissiveIntensity = 0.4 + k.night * 2.4;

    // 폭포 밤에는 어둡게
    if (W.waterfallMat) {
      const dimW = 1 - k.night * 0.66;
      W.waterfallMat.uniforms.uC1.value.setRGB(0.62 * dimW, 0.91 * dimW, 1.0 * dimW);
      W.waterfallMat.uniforms.uC2.value.setRGB(dimW, dimW, dimW);
    }

    // 비 표시
    W.rain.mesh.visible = weather === 'rain';
  };

  // ── 프레임 업데이트 (파도·구름·새·폭포·비) ──
  W.update = function (dt, timeSec, heroPos, hour) {
    oceanUniforms.uTime.value = timeSec;
    W.waterfallMat.uniforms.uTime.value = timeSec;

    // 연못 잔물결
    for (const ring of W.pondRings) {
      const t = (timeSec * 0.32 + ring.userData.phase) % 1;
      ring.scale.setScalar(0.6 + t * 2.4);
      ring.material.opacity = (1 - t) * 0.34;
    }
    // 물보라 · 물거품 링
    W.splash.scale.set(1.35 + Math.sin(timeSec * 5.2) * 0.1, 0.24 + Math.sin(timeSec * 7.1) * 0.05, 0.78);
    for (const ring of W.foamRings) {
      const t = (timeSec * 0.55 + ring.userData.phase) % 1;
      ring.scale.setScalar(0.75 + t * 1.25);
      ring.material.opacity = (1 - t) * 0.55;
    }
    {
      const arr = W.mist.mesh.geometry.attributes.position.array;
      W.mist.seeds.forEach((s, i) => {
        const t = (timeSec * (0.28 + (i % 5) * 0.03) + s.p) % 1;
        arr[i * 3] = POND.x + s.x * (1 + t * 0.8);
        arr[i * 3 + 1] = POND.waterY + 0.1 + t * 2.4;
        arr[i * 3 + 2] = W.mist.fz + 0.15 + s.z + t * 0.9;
      });
      W.mist.mesh.geometry.attributes.position.needsUpdate = true;
    }

    // 구름 이동
    for (const c of W.clouds) {
      c.position.x += c.userData.speed * dt;
      if (c.position.x > 110) c.position.x = -110;
    }
    // 갈매기
    for (const b of W.birds) {
      const u = b.userData;
      u.a += u.sp * dt;
      b.position.set(Math.cos(u.a) * u.r, u.h + Math.sin(timeSec * 0.7 + u.ph) * 1.2, Math.sin(u.a) * u.r);
      b.rotation.y = -u.a;
      const flap = Math.sin(timeSec * 5 + u.ph) * 0.45;
      b.children[0].rotation.z = flap;
      b.children[1].rotation.z = -flap;
    }
    // 비
    if (W.rain.mesh.visible) {
      const R = W.rain;
      const arr = R.mesh.geometry.attributes.position.array;
      for (let i = 0; i < R.DROPS; i++) {
        const d = R.drops[i];
        if (d.v === 0 || d.y < -0.5) {
          d.x = heroPos.x + (Math.random() - 0.5) * 36;
          d.z = heroPos.z + (Math.random() - 0.5) * 36;
          d.y = 16 + Math.random() * 8;
          d.v = 20 + Math.random() * 8;
        }
        d.y -= d.v * dt;
        arr[i * 6] = d.x; arr[i * 6 + 1] = d.y; arr[i * 6 + 2] = d.z;
        // V0.5: 바람에 살짝 기운 빗줄기
        arr[i * 6 + 3] = d.x + 0.34; arr[i * 6 + 4] = d.y - 1.1; arr[i * 6 + 5] = d.z + 0.1;
      }
      R.mesh.geometry.attributes.position.needsUpdate = true;
    }

    // V0.5: 빗줄기 물보라 (비 올 때만 — 풀 16개를 돌려 쓴다)
    {
      const S = W.rainSplash;
      const rainOn = W.rain.mesh.visible;
      if (rainOn) {
        S.next -= dt;
        if (S.next <= 0) {
          S.next = 0.035;
          const it = S.items[S.cursor];
          S.cursor = (S.cursor + 1) % S.items.length;
          const a = Math.random() * Math.PI * 2, rr = 1.5 + Math.random() * 9;
          const x = heroPos.x + Math.cos(a) * rr, z = heroPos.z + Math.sin(a) * rr;
          const y = terrainHeight(x, z);
          if (y > 0.2) {
            it.mesh.position.set(x, y + 0.04, z);
            it.life = it.max = 0.3 + Math.random() * 0.12;
            it.mesh.visible = true;
          }
        }
      }
      for (const it of S.items) {
        if (it.life <= 0) continue;
        it.life -= dt;
        if (it.life <= 0) { it.mesh.visible = false; it.mesh.material.opacity = 0; continue; }
        const k = 1 - it.life / it.max;
        it.mesh.scale.setScalar(0.15 + k * 0.9);
        it.mesh.material.opacity = 0.55 * (1 - k);
      }
      if (!rainOn) for (const it of S.items) { if (it.life > 0) { it.life = 0; it.mesh.visible = false; it.mesh.material.opacity = 0; } }
    }

    // V0.5: 밤 반딧불이 — 해가 지면 풀숲 위로 형형색색(노랑초록) 점이 천천히 떠다닌다
    {
      const nf = W.sky.night;
      const rainF = W.sky.weather === 'rain' ? 0.25 : 1;
      const base = clamp((nf - 0.45) * 2.2, 0, 1) * rainF;
      W.fireflies.forEach((f, fi) => {
        const on = base > 0.02;
        if (f.pts.visible !== on) f.pts.visible = on;
        if (!on) { f.mat.opacity = 0; return; }
        const arr = f.pts.geometry.attributes.position.array;
        for (let i = 0; i < f.n; i++) {
          const sd = f.seeds[i];
          const x = heroPos.x + sd.ox + Math.sin(timeSec * sd.w1 + sd.ph) * 1.4;
          const z = heroPos.z + sd.oz + Math.cos(timeSec * sd.w2 + sd.ph) * 1.4;
          const y = terrainHeight(x, z) + sd.h + 0.25 + Math.sin(timeSec * 1.6 + sd.ph) * 0.3;
          arr[i * 3] = x; arr[i * 3 + 1] = y; arr[i * 3 + 2] = z;
        }
        f.pts.geometry.attributes.position.needsUpdate = true;
        f.mat.opacity = base * (0.5 + 0.45 * Math.sin(timeSec * (1.7 + fi * 0.6) + fi * 1.9));
      });
    }
  };

  // V0.5: 환경 파티클 상태 (테스트·검증용)
  W.envFx = () => ({
    rain: {
      visible: W.rain.mesh.visible,
      drops: W.rain.DROPS,
      splashes: W.rainSplash.items.filter(it => it.life > 0).length,
      splashPool: W.rainSplash.items.length,
    },
    fireflies: {
      visible: W.fireflies[0].pts.visible,
      count: W.fireflies.reduce((a, f) => a + f.n, 0),
      opacity: +Math.max(W.fireflies[0].mat.opacity, W.fireflies[1].mat.opacity).toFixed(3),
      groups: W.fireflies.length,
    },
  });

  W.isNight = () => W.sky.night > 0.5;
  W.night = () => W.sky.night;

  return W;
}
