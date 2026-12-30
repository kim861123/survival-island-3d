// ─────────────────────────────────────────────────────────────
//  Web Audio API 효과음 엔진 (외부 오디오 파일 없이 합성)
// ─────────────────────────────────────────────────────────────

// V0.7.1: iOS 구형 WebKit 대비 무음 WAV — 외부 파일 없이 data URI(0.03초 무음)로 <audio playsinline> 재생 언락을 시도한다
export const SILENT_WAV_URI = 'data:audio/wav;base64,UklGRgQCAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YeABAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=';

export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.muted = false;
    this.noiseBuf = null;
    this.loops = {};
    this._unlocked = false;
    this.analyser = null;
    this._pcmBuf = null;
    this.rmsHold = 0;
    this.peakHold = 0;
    // V0.7.1: iOS 17+ audioSession('playback') · 구형 WebKit 무음 <audio> 언락 상태
    this.sessionType = null;
    this.sessionSetCount = 0;
    this._silentEl = null;
    this.silentHtmlUnlocked = false;
    this.resumeCalls = 0;
  }

  // V0.7.1: iOS 17+ WebKit 은 기본 'ambient' 오디오 세션이면 무음 스위치(벨소리 끔) 상태에서
  // AudioContext 소리가 아예 나지 않는다. 'playback' 으로 두면 무음 스위치를 무시하고 재생된다.
  // (지원 브라우저에만 navigator.audioSession 이 존재한다)
  applyAudioSession() {
    try {
      if (typeof navigator !== 'undefined' && navigator.audioSession) {
        if (navigator.audioSession.type !== 'playback') navigator.audioSession.type = 'playback';
        this.sessionType = navigator.audioSession.type || 'playback';
        this.sessionSetCount++;
      }
    } catch (e) { /* noop */ }
  }

  isIOS() {
    if (typeof navigator === 'undefined') return false;
    const ua = navigator.userAgent || '';
    return /iP(hone|ad|od)/.test(ua) || (navigator.platform === 'MacIntel' && (navigator.maxTouchPoints || 0) > 1);
  }

  // V0.7.1: 구형 iOS WebKit 폴백 — 사용자 제스처 안에서 <audio playsinline> 무음 WAV 를 한 번 재생해
  // 미디어 오디오 세션을 열어 둔다. (외부 파일 없이 data URI)
  unlockHtmlAudio() {
    if (typeof document === 'undefined') return;
    try {
      if (!this._silentEl) {
        const a = document.createElement('audio');
        a.setAttribute('playsinline', '');
        a.playsInline = true;
        a.preload = 'auto';
        a.muted = false;
        a.volume = 0.01;
        a.src = SILENT_WAV_URI;
        a.setAttribute('aria-hidden', 'true');
        a.style.cssText = 'position:absolute;width:1px;height:1px;opacity:0;pointer-events:none;left:-10px;top:-10px';
        (document.body || document.documentElement).appendChild(a);
        this._silentEl = a;
        a.addEventListener('canplaythrough', () => this._playSilentEl(), { once: true });
      }
      this._playSilentEl();
    } catch (e) { /* noop */ }
  }

  _playSilentEl() {
    const a = this._silentEl;
    if (!a) return;
    try {
      a.currentTime = 0;
      const p = a.play();
      if (p && p.then) p.then(() => { this.silentHtmlUnlocked = true; }).catch(() => {});
      else if (p && p.catch) p.catch(() => {});
      else this.silentHtmlUnlocked = true;
    } catch (e) { /* noop */ }
  }

  // iOS Safari WebKit: 사용자 제스처 안에서 1-sample 무음 버퍼를 한 번 재생해야
  // AudioContext가 'interrupted'/'suspended'에서 잠금 해제된다 (V0.4.1)
  _playSilent() {
    if (!this.ctx) return;
    try {
      const buf = this.ctx.createBuffer(1, 1, this.ctx.sampleRate || 22050);
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      src.connect(this.ctx.destination);
      src.start(0);
    } catch (e) { /* noop */ }
  }

  // V0.5: Chrome/Safari 잠금 해제 수정 — 실제 running 상태가 된 뒤에만 _unlocked = true 로 표시한다.
  // (예전에는 init() 직후 suspended 상태에서도 _unlocked=true 가 되어, 이후 클릭에서 무음 샘플을 다시 재생하지 않았다)
  _unlockIfNeeded() {
    if (!this.ctx) return;
    if (this.ctx.state === 'running') {
      if (!this._unlocked) { this._unlocked = true; this._playSilent(); }
      return;
    }
    this._playSilent();
  }

  // V0.5: 실제 출력 PCM 레벨 측정 (검증용) — AnalyserNode에서 RMS·피크를 읽는다
  getOutputLevel() {
    if (!this.ctx || !this.analyser) return { rms: 0, peak: 0, state: this.ctx ? this.ctx.state : null };
    if (this.ctx.state !== 'running') return { rms: 0, peak: 0, state: this.ctx.state };
    const n = this.analyser.fftSize;
    const buf = this._pcmBuf || (this._pcmBuf = new Float32Array(n));
    this.analyser.getFloatTimeDomainData(buf);
    let sum = 0, peak = 0;
    for (let i = 0; i < n; i++) { const v = buf[i]; sum += v * v; const a = v < 0 ? -v : v; if (a > peak) peak = a; }
    return { rms: Math.sqrt(sum / n), peak, state: this.ctx.state };
  }

  // 매 프레임 호출: 짧은 효과음도 놓치지 않도록 순간 최댓값을 유지한다
  sampleLevel() {
    if (!this.ctx || !this.analyser || this.ctx.state !== 'running') return;
    const n = this.analyser.fftSize;
    const buf = this._pcmBuf || (this._pcmBuf = new Float32Array(n));
    this.analyser.getFloatTimeDomainData(buf);
    let sum = 0, peak = 0;
    for (let i = 0; i < n; i++) { const v = buf[i]; sum += v * v; const a = v < 0 ? -v : v; if (a > peak) peak = a; }
    const rms = Math.sqrt(sum / n);
    if (rms > this.rmsHold) this.rmsHold = rms;
    if (peak > this.peakHold) this.peakHold = peak;
  }

  resetLevelHold() { this.rmsHold = 0; this.peakHold = 0; }

  init() {
    if (this.ctx) return;
    // V0.7.1: AudioContext 를 만들기 전에 재생 세션으로 지정 (무음 스위치 무시)
    this.applyAudioSession();
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) { if (this.isIOS()) this.unlockHtmlAudio(); return; }
    try {
      this.ctx = new AC();
    } catch (e) { this.ctx = null; return; }
    if (this.isIOS()) this.unlockHtmlAudio();
    const ctx = this.ctx;
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.85;   // V0.5: 0.7 → 0.85 (가청 음량 확보)
    // V0.5: AnalyserNode를 master → destination 사이에 두어 실제 출력 PCM을 잴 수 있게 한다
    this.analyser = ctx.createAnalyser();
    this.analyser.fftSize = 2048;
    this.analyser.smoothingTimeConstant = 0.2;
    this.master.connect(this.analyser);
    this.analyser.connect(ctx.destination);

    // 노이즈 버퍼 (2초 화이트 노이즈)
    const len = ctx.sampleRate * 2;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.noiseBuf = buf;

    // ── 바다 잔물결 (노이즈 → 저역 통과 + 느린 LFO) ──
    const ocean = ctx.createBufferSource();
    ocean.buffer = buf; ocean.loop = true;
    // V0.5: 파도가 PC·모바일 스피커에서 들리도록 저역 420→700Hz, 음량 0.08→0.13
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 700; lp.Q.value = 0.5;
    const og = ctx.createGain(); og.gain.value = 0.13;
    ocean.connect(lp).connect(og).connect(this.master);
    ocean.start();
    this.loops.oceanFilter = lp;
    const lfo = ctx.createOscillator(); lfo.frequency.value = 0.13;
    const lfoG = ctx.createGain(); lfoG.gain.value = 0.055;
    lfo.connect(lfoG).connect(og.gain);
    lfo.start();
    this.loops.ocean = og;

    // ── 모닥불 지글지글 (밴드패스 노이즈) ──
    const fire = ctx.createBufferSource();
    fire.buffer = buf; fire.loop = true;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 650; bp.Q.value = 0.8;
    const fg = ctx.createGain(); fg.gain.value = 0;
    fire.connect(bp).connect(fg).connect(this.master);
    fire.start();
    this.loops.fire = fg;

    // ── 빗소리 ──
    const rain = ctx.createBufferSource();
    rain.buffer = buf; rain.loop = true;
    const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 1400;
    const rg = ctx.createGain(); rg.gain.value = 0;
    rain.connect(hp).connect(rg).connect(this.master);
    rain.start();
    this.loops.rain = rg;

    this._unlockIfNeeded();
  }

  resume() {
    this.resumeCalls++;
    this.applyAudioSession();   // V0.7.1: 세션이 'auto'/'ambient' 로 되돌아간 경우에도 다시 playback 유지
    if (this.isIOS() && !this._silentEl) this.unlockHtmlAudio();
    if (!this.ctx) return;
    const st = this.ctx.state;
    if (st !== 'running') {   // suspended · interrupted (iOS Safari) 모두
      try {
        const p = this.ctx.resume();
        if (p && p.then) p.then(() => { if (this.ctx && this.ctx.state === 'running') this._unlocked = true; }).catch(() => {});
        else if (p && p.catch) p.catch(() => {});
      } catch (e) { /* noop */ }
    } else {
      this._unlocked = true;
    }
    this._unlockIfNeeded();
  }

  setMuted(m) {
    this.muted = !!m;
    if (this.ctx && this.master) this.master.gain.setTargetAtTime(this.muted ? 0 : 0.85, this.ctx.currentTime, 0.05);
  }

  setFire(level) {
    if (!this.ctx) return;
    this.loops.fire.gain.setTargetAtTime(level * 0.09, this.ctx.currentTime, 0.25);
  }
  setRain(level) {
    if (!this.ctx) return;
    this.loops.rain.gain.setTargetAtTime(level * 0.1, this.ctx.currentTime, 0.5);
  }

  // ── 합성 헬퍼 ──
  tone(freq, type, dur, vol, slideTo = null, delay = 0) {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx;
    const t0 = ctx.currentTime + delay;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t0);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g).connect(this.master);
    o.start(t0); o.stop(t0 + dur + 0.02);
  }

  noise(dur, filterType, freq, vol, freqEnd = null, delay = 0, q = 1) {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx;
    const t0 = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = filterType; f.frequency.setValueAtTime(freq, t0); f.Q.value = q;
    if (freqEnd) f.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), t0 + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol, t0 + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(f).connect(g).connect(this.master);
    src.start(t0, Math.random() * 1.5); src.stop(t0 + dur + 0.02);
  }

  play(name) {
    if (!this.ctx) return;
    // V0.5: Chrome은 pointerdown을 user activation으로 보지 않을 때가 있어, 효과음 재생 직전에도 resume을 확인한다
    if (this.ctx.state !== 'running') this.resume();
    // V0.7: 효과음 호출 기록 (테스트·검증용)
    this.lastPlay = name;
    if (!this.playLog) this.playLog = {};
    this.playLog[name] = (this.playLog[name] || 0) + 1;
    switch (name) {
      case 'chop':
        this.noise(0.12, 'bandpass', 1050, 0.62, 520, 0, 1.2);
        this.tone(150, 'sine', 0.13, 0.62, 62);
        break;
      case 'chop2':
        this.noise(0.16, 'lowpass', 1250, 0.7, 220, 0, 1);
        this.tone(110, 'sine', 0.18, 0.72, 45);
        this.tone(240, 'triangle', 0.08, 0.32, 120);
        break;
      case 'mine':
        this.noise(0.07, 'highpass', 2600, 0.46, 1400, 0, 2);
        this.tone(460, 'square', 0.045, 0.16, 230);
        this.tone(170, 'sine', 0.11, 0.58, 80);
        break;
      case 'gather':
        this.noise(0.09, 'highpass', 3200, 0.22, 2200);
        this.tone(560, 'sine', 0.08, 0.24, 820);
        break;
      case 'pickup':
        this.tone(660, 'triangle', 0.07, 0.28, 880);
        this.tone(990, 'triangle', 0.09, 0.24, 1180, 0.06);
        break;
      case 'click':
        this.tone(720, 'triangle', 0.05, 0.22, 560);
        break;
      case 'error':
        this.tone(210, 'square', 0.1, 0.18, 160);
        this.tone(150, 'square', 0.13, 0.15, 110, 0.09);
        break;
      case 'build':
        for (let i = 0; i < 3; i++) {
          this.tone(210, 'sine', 0.09, 0.62, 80, i * 0.13);
          this.noise(0.05, 'bandpass', 1400, 0.38, 700, i * 0.13, 1.5);
        }
        this.tone(523, 'triangle', 0.12, 0.26, 660, 0.42);
        this.tone(784, 'triangle', 0.16, 0.26, 990, 0.52);
        break;
      case 'goal':
        [523, 659, 784, 1046].forEach((f, i) => this.tone(f, 'triangle', 0.18, 0.28, null, i * 0.09));
        break;
      case 'eat':
        for (let i = 0; i < 3; i++) this.noise(0.07, 'lowpass', 900, 0.42, 300, i * 0.1);
        this.tone(320, 'sine', 0.1, 0.18, 240, 0.32);
        break;
      case 'drink':
        for (let i = 0; i < 3; i++) this.tone(280 + i * 60, 'sine', 0.11, 0.3, 420 + i * 60, i * 0.13);
        break;
      case 'splash':
        this.noise(0.32, 'lowpass', 1500, 0.5, 300, 0, 0.8);
        break;
      case 'sleep':
        [440, 370, 311, 262].forEach((f, i) => this.tone(f, 'sine', 0.35, 0.16, null, i * 0.22));
        break;
      case 'day':
        [392, 523, 659].forEach((f, i) => this.tone(f, 'triangle', 0.25, 0.2, null, i * 0.11));
        break;
      case 'hammer':
        this.tone(220, 'sine', 0.07, 0.35, 90);
        this.noise(0.04, 'bandpass', 1600, 0.25, 800, 0, 2);
        break;
      case 'crackle':
        this.noise(0.03, 'bandpass', 1800, 0.18, 600, 0, 3);
        break;
      case 'growl':
        // 멧돼지 낮은 으르렁
        this.tone(72, 'sawtooth', 0.55, 0.28, 46);
        this.tone(54, 'sawtooth', 0.6, 0.2, 38, 0.18);
        this.noise(0.5, 'lowpass', 320, 0.3, 140, 0, 2);
        break;
      case 'snort':
        this.noise(0.12, 'bandpass', 420, 0.35, 260, 0, 1.5);
        this.tone(140, 'sawtooth', 0.12, 0.14, 90, 0.02);
        break;
      case 'ship':
        // 구조선 기적
        this.tone(110, 'sine', 0.9, 0.3, null, 0);
        this.tone(165, 'sine', 0.9, 0.22, null, 0);
        this.tone(110, 'sine', 0.7, 0.24, null, 0.55);
        break;
      // ── V0.4 일일 이벤트 효과음 ──
      case 'event':
        // 오늘의 사건 등장 — 호기심을 끄는 짧은 종소리
        [523, 659, 880].forEach((f, i) => this.tone(f, 'triangle', 0.22, 0.2, null, i * 0.1));
        this.tone(1318, 'sine', 0.3, 0.1, null, 0.3);
        break;
      case 'eventGood':
        [659, 880, 1174].forEach((f, i) => this.tone(f, 'triangle', 0.16, 0.18, null, i * 0.07));
        break;
      case 'eventBad':
        this.tone(330, 'square', 0.16, 0.12, 240);
        this.tone(247, 'square', 0.22, 0.12, 165, 0.14);
        break;
      case 'rumble':
        // 먼 천둥
        this.noise(0.9, 'lowpass', 180, 0.45, 70, 0, 1.2);
        this.tone(48, 'sine', 0.8, 0.3, 32, 0.05);
        break;
      case 'plane':
        // 비행기 엔진 소리 — 가까워졌다 멀어짐
        this.noise(1.4, 'bandpass', 240, 0.22, 420, 0, 2);
        this.tone(92, 'sawtooth', 1.2, 0.1, 120, 0.1);
        this.tone(120, 'sawtooth', 1.1, 0.08, 70, 0.9);
        break;
      case 'chirp':
        // 돌고래 소리 — 높은 꺾임
        this.tone(1250, 'sine', 0.16, 0.1, 2200);
        this.tone(1800, 'sine', 0.14, 0.08, 1300, 0.16);
        break;
      // ── V0.5 도구·채집·환경 효과음 ──
      case 'cast':
        // 낚싯대 캐스팅 — 휘두르는 바람 소리
        this.noise(0.22, 'bandpass', 900, 0.3, 2400, 0, 1.1);
        this.tone(520, 'sine', 0.12, 0.12, 900);
        break;
      case 'sparkle':
        // 건설 완공 반짝임
        [880, 1174, 1568].forEach((f, i) => this.tone(f, 'triangle', 0.14, 0.13, null, i * 0.05));
        break;
      case 'rustle':
        // 나뭇잎·덤불 바스락
        this.noise(0.14, 'highpass', 2400, 0.18, 1200, 0, 0.8);
        break;
      // ── V0.7 건물 회전·철거·업그레이드 · 탐험(동굴·난파선) · PC 조작 효과음 ──
      case 'rotate':
        // 90도 톡 — 짧은 톱니 래칫 두 번
        this.tone(540, 'square', 0.045, 0.12, 470);
        this.noise(0.04, 'bandpass', 1900, 0.16, 900, 0, 2);
        this.tone(620, 'square', 0.04, 0.09, 560, 0.055);
        break;
      case 'demolish':
        // 철거 — 나무가 부서지고 돌이 쏟아지는 소리
        this.noise(0.5, 'lowpass', 900, 0.55, 160, 0, 0.9);
        this.tone(110, 'sine', 0.45, 0.42, 42);
        this.noise(0.14, 'bandpass', 1200, 0.3, 500, 0.08, 1.2);
        this.noise(0.16, 'bandpass', 800, 0.26, 300, 0.22, 1.1);
        break;
      case 'upgrade':
        // 업그레이드 — 망치질 두 번 후 반짝이는 상승 아르페지오
        this.tone(220, 'sine', 0.08, 0.45, 90);
        this.noise(0.05, 'bandpass', 1500, 0.3, 700, 0, 1.8);
        this.tone(240, 'sine', 0.08, 0.45, 100, 0.16);
        this.noise(0.05, 'bandpass', 1600, 0.3, 800, 0.16, 1.8);
        [523, 659, 784, 1046].forEach((f, i) => this.tone(f, 'triangle', 0.2, 0.26, null, 0.34 + i * 0.08));
        break;
      case 'cave':
        // 동굴 탐색 — 낮은 울림 + 동굴 메아리 물방울
        this.noise(0.8, 'lowpass', 260, 0.42, 90, 0, 1.1);
        this.tone(72, 'sine', 0.7, 0.3, 42);
        this.tone(1300, 'sine', 0.09, 0.16, 900, 0.12);
        this.tone(1300, 'sine', 0.07, 0.07, 900, 0.26);
        this.tone(980, 'sine', 0.09, 0.14, 700, 0.46);
        this.tone(980, 'sine', 0.06, 0.06, 700, 0.6);
        break;
      case 'bat':
        // 박쥐 떼 — 빠르게 펄럭이는 날갯짓 + 높은 울음
        for (let i = 0; i < 5; i++) this.noise(0.06, 'bandpass', 3200, 0.2, 2200, i * 0.07, 2.5);
        this.tone(1900, 'sine', 0.07, 0.12, 2600);
        this.tone(2400, 'sine', 0.06, 0.1, 1700, 0.11);
        break;
      case 'wreck':
        // 난파선 탐색 — 삐걱이는 목재 + 파도 물결
        this.tone(170, 'sawtooth', 0.5, 0.16, 85, 0, 0.6);
        this.noise(0.4, 'bandpass', 520, 0.28, 260, 0, 1.6);
        this.noise(0.35, 'lowpass', 1200, 0.26, 300, 0.3, 0.8);
        break;
      case 'treasure':
        // 지도 단서 보물 발견 — 밝은 팡파르
        [659, 880, 1046, 1318].forEach((f, i) => this.tone(f, 'triangle', 0.22, 0.26, null, i * 0.09));
        this.noise(0.3, 'highpass', 4200, 0.14, 2400, 0.36, 0.7);
        break;
      default: break;
    }
  }
}
