// 無聲 — 자동 반주 피아노
// 기존 곡을 쓰지 않고, 래그타임 문법(스트라이드 베이스 + 싱코페이션 멜로디)으로 매번 새로 만든다.
// 혼키통크 피아노처럼 두 줄을 살짝 어긋나게 튜닝하고, 영사기 소리를 아주 작게 깐다.

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 영사기 돌아가는 소리: 좁은 대역 노이즈를 fps로 두드림 */
export function projector(ctx, out, fps, level = 1) {
  const len = ctx.sampleRate * 2;
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  const src = ctx.createBufferSource();
  src.buffer = buf;
  src.loop = true;
  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.value = 1900;
  bp.Q.value = 0.9;
  const g = ctx.createGain();
  g.gain.value = 0.012 * level;
  const lfo = ctx.createOscillator();
  lfo.type = 'square';
  lfo.frequency.value = fps;
  const depth = ctx.createGain();
  depth.gain.value = 0.009 * level;
  lfo.connect(depth).connect(g.gain);
  src.connect(bp).connect(g).connect(out);
  src.start();
  lfo.start();
  return [src, lfo];
}

const CH = {
  C:    { r: 36, iv: [0, 4, 7] },
  C7:   { r: 36, iv: [0, 4, 7, 10] },
  F:    { r: 41, iv: [0, 4, 7] },
  Fdim: { r: 42, iv: [0, 3, 6, 9] },
  A7:   { r: 45, iv: [0, 4, 7, 10] },
  D7:   { r: 38, iv: [0, 4, 7, 10] },
  G7:   { r: 43, iv: [0, 4, 7, 10] },
  Am:   { r: 45, iv: [0, 3, 7] },
};
// 8마디, 마디당 반마디 화음 두 개
const PROGRESSIONS = [
  [['C', 'C'], ['C', 'C7'], ['F', 'F'], ['Fdim', 'Fdim'], ['C', 'A7'], ['D7', 'D7'], ['G7', 'G7'], ['C', 'G7']],
  [['C', 'A7'], ['D7', 'G7'], ['C', 'A7'], ['D7', 'G7'], ['F', 'Fdim'], ['C', 'A7'], ['D7', 'G7'], ['C', 'C']],
  [['Am', 'Am'], ['D7', 'D7'], ['G7', 'G7'], ['C', 'C7'], ['F', 'Fdim'], ['C', 'A7'], ['D7', 'G7'], ['C', 'G7']],
];
// 16분음표 16칸 리듬 (x = 타건)
const RHYTHMS = [
  'x..x..x.x.x.x...',
  'x.x.x..x..x.x...',
  '..x.x..xx..x.x..',
  'x..x..x...x.x.x.',
  'x.xx..x.x..x..x.',
  '.x.x.x..x..x.x..',
];
const SCALE = [0, 2, 4, 5, 7, 9, 11];

export class Piano {
  constructor(ctx, out, { seed = Date.now(), fps = 18, tempo } = {}) {
    this.ctx = ctx;
    this.rand = rng(seed);
    this.prog = PROGRESSIONS[Math.floor(this.rand() * PROGRESSIONS.length)];
    this.tempo = tempo || 112 + Math.floor(this.rand() * 24);
    this.sixteenth = 60 / this.tempo / 4;
    this.fps = fps;
    this.lastMel = 72;

    this.master = ctx.createGain();
    this.master.gain.value = 0.0001;
    const tone = ctx.createBiquadFilter();
    tone.type = 'lowpass';
    tone.frequency.value = 3200;
    const comp = ctx.createDynamicsCompressor();
    this.bus = ctx.createGain();
    this.bus.gain.value = 0.22;
    this.bus.connect(tone).connect(comp).connect(this.master).connect(out);
    this.nodes = [];
  }

  start() {
    const ctx = this.ctx;
    const t = ctx.currentTime;
    this.master.gain.setValueAtTime(0.0001, t);
    this.master.gain.exponentialRampToValueAtTime(1, t + 0.4);
    this.next = t + 0.08;
    this.step = 0;
    this.timer = setInterval(() => this.schedule(), 40);
    this.schedule();
    this.nodes.push(...projector(this.ctx, this.master, this.fps));
  }

  schedule() {
    while (this.next < this.ctx.currentTime + 0.25) {
      this.playStep(this.step, this.next);
      this.next += this.sixteenth;
      this.step++;
    }
  }

  chordAt(step) {
    const bar = Math.floor(step / 16) % 8;
    const half = (step % 16) < 8 ? 0 : 1;
    return CH[this.prog[bar][half]];
  }

  playStep(step, t) {
    const s = step % 16;
    const bar = Math.floor(step / 16) % 8;
    const ch = this.chordAt(step);
    if (s === 0) this.rhythm = bar === 7 ? 'x.......x.......' : RHYTHMS[Math.floor(this.rand() * RHYTHMS.length)];

    const beatLen = this.sixteenth * 4;
    // 왼손: 쿵(베이스 옥타브) - 짝(화음)
    if (s === 0 || s === 8) {
      let b = s === 0 ? ch.r : ch.r + 7;
      if (b > 47) b -= 12;
      this.note(b, t, beatLen * 0.9, 0.5);
      this.note(b + 12, t, beatLen * 0.9, 0.35);
    }
    if (s === 4 || s === 12) {
      for (const iv of ch.iv) {
        let p = ch.r + iv;
        while (p < 55) p += 12;
        while (p >= 67) p -= 12;
        this.note(p, t, beatLen * 0.45, 0.22);
      }
    }
    // 오른손: 싱코페이션 멜로디
    if (this.rhythm[s] === 'x') {
      let len = 1;
      while (s + len < 16 && this.rhythm[s + len] !== 'x' && len < 4) len++;
      const m = this.pickMelody(ch, s);
      this.note(m, t, this.sixteenth * len, 0.42);
      if (this.rand() < 0.3) this.note(m - 12, t, this.sixteenth * len, 0.18);
    }
  }

  pickMelody(ch, s) {
    const strong = s % 4 === 0 || this.rand() < 0.6;
    const pcs = strong ? ch.iv.map(i => (ch.r + i) % 12) : SCALE;
    const cands = [];
    for (let p = 64; p <= 86; p++) if (pcs.includes(p % 12)) cands.push(p);
    cands.sort((a, b) => Math.abs(a - this.lastMel) - Math.abs(b - this.lastMel));
    const near = cands.slice(0, 4).filter(p => p !== this.lastMel);
    const pick = near[Math.floor(this.rand() * near.length)] ?? cands[0];
    this.lastMel = pick;
    return pick;
  }

  note(midi, t, dur, vel) {
    const ctx = this.ctx;
    const f = 440 * Math.pow(2, (midi - 69) / 12);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vel, t + 0.006);
    g.gain.exponentialRampToValueAtTime(vel * 0.3, t + 0.16);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.3);
    g.connect(this.bus);
    const end = t + dur + 0.35;
    for (const det of [-8, 7]) {
      const o = ctx.createOscillator();
      o.type = 'triangle';
      o.frequency.value = f;
      o.detune.value = det;
      o.connect(g);
      o.start(t);
      o.stop(end);
    }
    const h = ctx.createOscillator();
    const hg = ctx.createGain();
    h.type = 'sine';
    h.frequency.value = f * 2;
    hg.gain.value = 0.25;
    h.connect(hg).connect(g);
    h.start(t);
    h.stop(end);
  }

  hit() {} // 희극에는 효과음 없음

  fadeOut(sec = 1.2) {
    const t = this.ctx.currentTime;
    this.master.gain.cancelScheduledValues(t);
    this.master.gain.setValueAtTime(this.master.gain.value || 1, t);
    this.master.gain.exponentialRampToValueAtTime(0.0001, t + sec);
  }

  stop() {
    clearInterval(this.timer);
    for (const n of this.nodes) { try { n.stop(); } catch {} }
    try { this.master.disconnect(); } catch {}
  }
}

// ─────────────────────────────────────────────────────────────
// 공포 반주: 불협화음 오르간 드론, 심장 박동, 반음씩 내려가는 피아노,
// 갑자기 부풀었다 꺼지는 트레몰로 현, 그리고 놀래키는 "쾅".

export class HorrorScore {
  constructor(ctx, out, { seed = Date.now(), fps = 18 } = {}) {
    this.ctx = ctx;
    this.rand = rng(seed);
    this.fps = fps;
    this.nodes = [];
    this.master = ctx.createGain();
    this.master.gain.value = 0.0001;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 6;

    // 직접 만든 잔향 (긴 꼬리의 노이즈 임펄스)
    const len = Math.floor(ctx.sampleRate * 3.2);
    const ir = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = ir.getChannelData(c);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.6);
    }
    const verb = ctx.createConvolver();
    verb.buffer = ir;
    const wet = ctx.createGain();
    wet.gain.value = 0.55;
    this.bus = ctx.createGain();
    this.bus.gain.value = 0.5;
    this.bus.connect(comp);
    this.bus.connect(verb).connect(wet).connect(comp);
    comp.connect(this.master).connect(out);
    this.motif = 62 + Math.floor(this.rand() * 5);
  }

  start() {
    const ctx = this.ctx, t = ctx.currentTime;
    this.master.gain.setValueAtTime(0.0001, t);
    this.master.gain.exponentialRampToValueAtTime(1, t + 2.5);
    this.drone(t);
    this.nodes.push(...projector(ctx, this.master, this.fps, 0.8));
    this.next = t + 0.6;
    this.beat = 0;
    this.nextPiano = 3 + Math.floor(this.rand() * 3);
    this.nextStrings = 6 + Math.floor(this.rand() * 4);
    this.timer = setInterval(() => this.schedule(), 50);
    this.schedule();
  }

  /** 반음 차이 두 음이 맞부딪히는 낮은 오르간 */
  drone(t) {
    const ctx = this.ctx;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 380;
    lp.Q.value = 4;
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.09;
    const lfoAmt = ctx.createGain();
    lfoAmt.gain.value = 220;
    lfo.connect(lfoAmt).connect(lp.frequency);
    const g = ctx.createGain();
    g.gain.value = 0.11;
    lp.connect(g).connect(this.bus);
    for (const m of [38, 39, 45.03]) {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = 440 * Math.pow(2, (m - 69) / 12);
      o.connect(lp);
      o.start(t);
      this.nodes.push(o);
    }
    lfo.start(t);
    this.nodes.push(lfo);
  }

  schedule() {
    const beatLen = 60 / 62;
    while (this.next < this.ctx.currentTime + 0.3) {
      const t = this.next;
      this.heartbeat(t);
      if (--this.nextPiano <= 0) {
        this.pianoNote(t + beatLen * 0.5);
        this.nextPiano = 2 + Math.floor(this.rand() * 4);
      }
      if (--this.nextStrings <= 0) {
        this.strings(t, 2.5 + this.rand() * 2.5);
        this.nextStrings = 8 + Math.floor(this.rand() * 6);
      }
      this.next += beatLen;
      this.beat++;
    }
  }

  thump(t, f, vel) {
    const ctx = this.ctx;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(f * 1.6, t);
    o.frequency.exponentialRampToValueAtTime(f, t + 0.08);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vel, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.35);
    o.connect(g).connect(this.master); // 심장 소리는 잔향 없이 가깝게
    o.start(t);
    o.stop(t + 0.4);
  }

  heartbeat(t) {
    this.thump(t, 52, 0.55);
    this.thump(t + 0.26, 48, 0.38);
  }

  /** 반음씩 미끄러져 내려가는 피아노 한 음 */
  pianoNote(t) {
    const ctx = this.ctx;
    const step = this.rand() < 0.75 ? -1 : (this.rand() < 0.5 ? 6 : -6); // 반음 하강, 가끔 트라이톤 도약
    this.motif += step;
    if (this.motif < 52) this.motif += 12;
    if (this.motif > 74) this.motif -= 12;
    for (const m of [this.motif, this.motif - 11]) { // 장7도로 비틀어 겹친다
      const f = 440 * Math.pow(2, (m - 69) / 12);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.32, t + 0.005);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 3);
      g.connect(this.bus);
      for (const det of [-5, 5]) {
        const o = ctx.createOscillator();
        o.type = 'triangle';
        o.frequency.value = f;
        o.detune.value = det;
        o.connect(g);
        o.start(t);
        o.stop(t + 3.1);
      }
    }
  }

  /** 높은 음역 클러스터가 떨리며 부풀었다 사라진다 */
  strings(t, dur) {
    const ctx = this.ctx;
    const base = 76 + Math.floor(this.rand() * 6);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.09, t + dur * 0.6);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    const trem = ctx.createGain();
    trem.gain.value = 0.6;
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 11;
    const amt = ctx.createGain();
    amt.gain.value = 0.4;
    lfo.connect(amt).connect(trem.gain);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 2600;
    trem.connect(lp).connect(g).connect(this.bus);
    for (const m of [base, base + 1, base + 6]) {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = 440 * Math.pow(2, (m - 69) / 12);
      o.detune.value = (this.rand() - 0.5) * 14;
      o.connect(trem);
      o.start(t);
      o.stop(t + dur + 0.1);
    }
    lfo.start(t);
    lfo.stop(t + dur + 0.1);
  }

  /** 놀래키는 순간: 날카로운 불협화음 + 낮은 쿵 */
  hit(strength = 1) {
    const ctx = this.ctx, t = ctx.currentTime + 0.01;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.5 * strength, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 1.4);
    g.connect(this.bus);
    for (const m of [73, 74, 79, 80, 86]) {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = 440 * Math.pow(2, (m - 69) / 12);
      o.connect(g);
      o.start(t);
      o.stop(t + 1.5);
    }
    const boom = ctx.createOscillator();
    const bg = ctx.createGain();
    boom.type = 'sine';
    boom.frequency.setValueAtTime(110, t);
    boom.frequency.exponentialRampToValueAtTime(32, t + 0.6);
    bg.gain.setValueAtTime(0.0001, t);
    bg.gain.exponentialRampToValueAtTime(0.9 * strength, t + 0.01);
    bg.gain.exponentialRampToValueAtTime(0.0001, t + 1.2);
    boom.connect(bg).connect(this.master);
    boom.start(t);
    boom.stop(t + 1.3);
  }

  fadeOut(sec = 1.5) {
    const t = this.ctx.currentTime;
    this.master.gain.cancelScheduledValues(t);
    this.master.gain.setValueAtTime(this.master.gain.value || 1, t);
    this.master.gain.exponentialRampToValueAtTime(0.0001, t + sec);
  }

  stop() {
    clearInterval(this.timer);
    for (const n of this.nodes) { try { n.stop(); } catch {} }
    try { this.master.disconnect(); } catch {}
  }
}
