// 無聲 — 현상소
// 희극: 찍어둔 프레임(낮은 fps)을 24fps로 재생해 빨라진 동작을 만든다.
// 공포: 반대로 느리게 늘이고, 가끔 필름이 걸린 듯 되감기/멈춤을 넣는다. 화면은 기울고 녹색으로 물든다.
// 오프닝/대사/끝 카드와 아이리스, 반주를 붙여 영상 한 편으로 녹화한다.

import { FilmRenderer } from './film.js';
import { cardCanvas, loadFonts, SCREAMS } from './cards.js';
import { Piano, HorrorScore } from './piano.js';

export const OUT_W = 540, OUT_H = 960, OUT_FPS = 24;

export function pickMime() {
  if (!window.MediaRecorder) return null;
  const list = [
    'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
    'video/mp4',
    'video/webm;codecs=vp9,opus',
    'video/webm;codecs=vp8,opus',
    'video/webm',
  ];
  return list.find(m => MediaRecorder.isTypeSupported(m)) || '';
}

export const cardSeconds = text => Math.min(4.5, Math.max(2.2, 1.4 + [...text].length * 0.09));

const sleep = ms => new Promise(r => setTimeout(r, ms));
const ease = p => 1 - Math.pow(1 - Math.max(0, Math.min(1, p)), 3);

/** 다음 프레임들을 미리 디코딩해둔다 */
class FrameLoader {
  constructor(frames) { this.frames = frames; this.cache = new Map(); }
  get(i) {
    for (let j = i; j < Math.min(i + 10, this.frames.length); j++) {
      if (!this.cache.has(j)) this.cache.set(j, createImageBitmap(this.frames[j].blob).catch(() => null));
    }
    for (const k of [...this.cache.keys()]) {
      if (k < i - 1) { this.cache.get(k).then(b => b && b.close && b.close()); this.cache.delete(k); }
    }
    return this.cache.get(i);
  }
  dispose() { for (const p of this.cache.values()) p.then(b => b && b.close && b.close()); this.cache.clear(); }
}

/**
 * @param frames  [{t, blob}] 원본 프레임 (540x960 JPEG)
 * @param titles  [{t, text, scream}] 대사 자막 (t = 녹화 시작 후 초)
 * @param genre   'comedy' | 'horror'
 * @param comp    결과가 그려질 2D 캔버스 (화면에 보이는 미리보기 겸용)
 */
export async function develop({ frames, fps, titles, filmTitle, stock, genre = 'comedy', audioCtx, comp, onProgress = () => {} }) {
  const horror = genre === 'horror';
  const mime = pickMime();
  if (mime === null) throw new Error('이 브라우저는 영상 녹화를 지원하지 않아요');

  await loadFonts([filmTitle, ...titles.map(t => t.text)]);

  // ── 타임라인
  const plan = [];
  const addCard = (canvas, sec, extra = {}) => {
    for (let i = 0, n = Math.round(sec * OUT_FPS); i < n; i++) plan.push({ card: canvas, ...extra, hit: i === 0 && extra.hit });
  };
  // 공포는 원래 속도보다 느리게 (원본 1프레임을 출력 여러 프레임에 걸쳐 보여준다)
  const perSrc = horror ? (OUT_FPS / fps) / 0.7 : 1;
  let acc = 0;
  const addFrames = (a, b) => {
    for (let i = a; i < b; i++) {
      acc += perSrc;
      while (acc >= 1) { plan.push({ frame: i }); acc -= 1; }
      if (horror && i - a > 6 && Math.random() < 0.025) {
        if (Math.random() < 0.5) for (let j = i - 4; j <= i; j++) plan.push({ frame: j }); // 필름이 튀어 되감김
        else for (let j = 0; j < 6; j++) plan.push({ frame: i }); // 멈칫
      }
    }
  };
  const card = (kind, text) => cardCanvas(OUT_W, OUT_H, { kind, text, genre });

  addCard(card('title', filmTitle), horror ? 3.4 : 2.8);
  let cursor = 0;
  for (const t of [...titles].filter(t => t.text.trim()).sort((a, b) => a.t - b.t)) {
    let idx = frames.findIndex(f => f.t >= t.t);
    if (idx < 0) idx = frames.length;
    if (idx > cursor) { addFrames(cursor, idx); cursor = idx; }
    if (horror && t.scream) {
      const text = t.text.trim().length >= 2 ? t.text.trim() : SCREAMS[Math.floor(Math.random() * SCREAMS.length)];
      addCard(card('scream', text), 1.4, { stock: 'blood', hit: true, shake: true });
    } else {
      addCard(card('dialog', t.text.trim()), cardSeconds(t.text));
    }
  }
  addFrames(cursor, frames.length);
  addCard(card('end'), horror ? 3.4 : 2.8, { hit: horror });

  const total = plan.length;
  const footage = plan.map((p, k) => (p.frame !== undefined ? k : -1)).filter(k => k >= 0);
  const firstFoot = footage.length ? footage[0] : -1;
  const lastFoot = footage.length ? footage[footage.length - 1] : -1;
  const posterAt = footage.length ? footage[Math.min(footage.length - 1, 8)] : 0;

  // ── 그리기 준비
  comp.width = OUT_W; comp.height = OUT_H;
  const ctx = comp.getContext('2d');
  const glCanvas = document.createElement('canvas');
  glCanvas.width = OUT_W; glCanvas.height = OUT_H;
  const film = new FilmRenderer(glCanvas);
  film.setStock(horror ? 'crypt' : stock);
  film.setIntensity(horror ? 1.9 : 1);
  const tilt = horror ? (Math.random() < 0.5 ? -1 : 1) * (0.045 + Math.random() * 0.03) : 0;
  let score = null;
  const loader = new FrameLoader(frames);
  const maxR = Math.hypot(OUT_W, OUT_H) / 2;
  let poster = null;

  async function draw(k) {
    const p = plan[k];
    film.tick();
    if (p.card) {
      film.draw(p.card, OUT_W, OUT_H, { stock: p.stock });
    } else {
      const bmp = await loader.get(p.frame);
      if (bmp) film.draw(bmp, bmp.width, bmp.height, { tilt });
      else film.render(OUT_W, OUT_H, { tilt }); // 디코딩 실패 시 직전 텍스처 유지
    }
    if (p.shake) {
      const a = 14;
      ctx.fillStyle = '#000';
      ctx.fillRect(0, 0, OUT_W, OUT_H);
      ctx.drawImage(glCanvas, (Math.random() - 0.5) * a, (Math.random() - 0.5) * a);
    } else {
      ctx.drawImage(glCanvas, 0, 0);
    }
    if (p.hit && score) score.hit(p.shake ? 1 : 0.6);

    // 아이리스 인/아웃
    let r = null;
    if (p.frame !== undefined) {
      const pin = (k - firstFoot) / 12, pout = (lastFoot - k) / 16;
      if (pin < 1) r = ease(pin) * maxR;
      if (pout < 1) r = Math.min(r ?? maxR, ease(pout) * maxR);
    }
    if (r !== null) {
      ctx.beginPath();
      ctx.rect(0, 0, OUT_W, OUT_H);
      ctx.arc(OUT_W / 2, OUT_H / 2, Math.max(0, r), 0, Math.PI * 2, true);
      ctx.fillStyle = '#000';
      ctx.fill('evenodd');
    }
    // 처음과 끝은 검정에서 열고 닫는다
    const fade = Math.min(1, k / 10, (total - 1 - k) / 14);
    if (fade < 1) { ctx.fillStyle = `rgba(0,0,0,${1 - Math.max(0, fade)})`; ctx.fillRect(0, 0, OUT_W, OUT_H); }

    if (k === posterAt) poster = new Promise(res => comp.toBlob(res, 'image/jpeg', 0.85));
  }

  // ── 녹화
  const vstream = comp.captureStream(OUT_FPS);
  const dest = audioCtx.createMediaStreamDestination();
  const piano = horror ? new HorrorScore(audioCtx, dest, { fps }) : new Piano(audioCtx, dest, { fps });
  score = piano;
  const stream = new MediaStream([...vstream.getVideoTracks(), ...dest.stream.getAudioTracks()]);
  const rec = new MediaRecorder(stream, mime ? { mimeType: mime, videoBitsPerSecond: 5_000_000 } : {});
  const chunks = [];
  rec.ondataavailable = e => { if (e.data && e.data.size) chunks.push(e.data); };
  const stopped = new Promise(r => { rec.onstop = r; });

  await draw(0);
  piano.start();
  rec.start(1000);

  const frameMs = 1000 / OUT_FPS;
  let t0 = performance.now();
  let fading = false;
  try {
    for (let k = 1; k < total; k++) {
      const target = t0 + k * frameMs;
      const now = performance.now();
      if (target > now) await sleep(target - now);
      else if (now - target > 120) t0 += now - target; // 늦어지면 몰아서 그리지 않고 그냥 밀린다
      await draw(k);
      if (!fading && total - k < OUT_FPS * 1.6) { piano.fadeOut(1.5); fading = true; }
      onProgress(k / (total - 1));
    }
    await sleep(frameMs * 3);
  } finally {
    rec.stop();
    await stopped;
    piano.stop();
    loader.dispose();
    vstream.getTracks().forEach(t => t.stop());
  }

  const type = (rec.mimeType || mime || 'video/webm').split(';')[0];
  return { blob: new Blob(chunks, { type }), mime: type, poster: poster ? await poster : null };
}
