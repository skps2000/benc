// 無聲 — 현상소
// 희극: 찍어둔 프레임(낮은 fps)을 24fps로 재생해 빨라진 동작을 만든다.
// 공포: 반대로 느리게 늘이고, 가끔 필름이 걸린 듯 되감기/멈춤을 넣는다. 화면은 기울고 녹색으로 물든다.
// 오프닝/대사/끝 카드와 아이리스, 반주를 붙여 영상 한 편으로 녹화한다.

import { FilmRenderer } from './film.js';
import { cardCanvas, loadFonts, SCREAMS } from './cards.js';
import { Piano, HorrorScore } from './piano.js';
import { trackFaces } from './face.js';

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

  // ── 얼굴 찾기 (못 찾으면 화면 가운데로 아이리스)
  const track = await trackFaces(frames, { onProgress: p => onProgress(p, 'face') });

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
  for (const t of [...titles].filter(t => t.text.trim() || t.scream).sort((a, b) => a.t - b.t)) {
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

  let footage = plan.map((p, k) => (p.frame !== undefined ? k : -1)).filter(k => k >= 0);
  const firstFoot = footage.length ? footage[0] : -1;
  const lastMove = footage.length ? footage[footage.length - 1] : -1;
  // 얼굴을 찾았으면: 마지막 장면에서 얼굴(공포는 두 눈) 위로 원이 조여든 채 잠시 멈췄다가 닫힌다
  if (track && lastMove >= 0) {
    const f = plan[lastMove].frame, extra = [];
    for (let i = 0; i < (horror ? 22 : 16); i++) extra.push({ frame: f, irisHold: true });
    for (let i = 0; i <= 6; i++) extra.push({ frame: f, irisClose: i / 6 });
    plan.splice(lastMove + 1, 0, ...extra);
    footage = plan.map((p, k) => (p.frame !== undefined ? k : -1)).filter(k => k >= 0);
  }
  const total = plan.length;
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
  let poster = null;

  // 원본 프레임의 좌표 → 기울어진(공포) 화면 위 좌표. 셰이더의 회전/확대를 거꾸로 따라간다.
  const zoom = 1 + Math.abs(tilt) * 1.8, aspect = OUT_W / OUT_H;
  const toScreen = (x, y) => {
    if (!tilt) return [x, y];
    const ux = (x / OUT_W - 0.5) * aspect * zoom, uy = (0.5 - y / OUT_H) * zoom;
    const c = Math.cos(tilt), sn = Math.sin(tilt);
    const vx = c * ux + sn * uy, vy = -sn * ux + c * uy;
    return [(vx / aspect + 0.5) * OUT_W, (0.5 - vy) * OUT_H];
  };
  /** 아이리스가 조여들 목표: 희극은 얼굴, 공포는 두 눈만 */
  const irisTarget = frame => {
    if (!track) return { x: OUT_W / 2, y: OUT_H / 2, rx: 0, ry: 0 };
    const f = track[frame];
    if (horror) {
      const [x, y] = toScreen(f.ex, f.ey);
      return { x, y, rx: f.ed * 1.3 * zoom, ry: f.ed * 0.55 * zoom };
    }
    return { x: f.x, y: f.y, rx: f.r * 1.15, ry: f.r * 1.15 };
  };
  const farthest = (x, y) => Math.max(Math.hypot(x, y), Math.hypot(OUT_W - x, y), Math.hypot(x, OUT_H - y), Math.hypot(OUT_W - x, OUT_H - y));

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

    // 아이리스 인/아웃 (얼굴을 따라 움직인다)
    let iris = null;
    if (p.frame !== undefined) {
      const tg = irisTarget(p.frame), R = farthest(tg.x, tg.y);
      if (p.irisHold) iris = tg;
      else if (p.irisClose !== undefined) {
        const q = 1 - ease(p.irisClose);
        iris = { ...tg, rx: tg.rx * q, ry: tg.ry * q };
      } else {
        const pin = (k - firstFoot) / 12, pout = (lastMove - k) / 16;
        if (pout < 1 && pout <= pin) { // 닫히는 중: 화면 전체 → 얼굴 크기
          const t = ease(pout);
          iris = { x: tg.x, y: tg.y, rx: tg.rx + (R - tg.rx) * t, ry: tg.ry + (R - tg.ry) * t };
        } else if (pin < 1) { // 열리는 중: 얼굴에서부터 퍼진다
          iris = { x: tg.x, y: tg.y, rx: R * ease(pin), ry: R * ease(pin) };
        }
      }
    }
    if (iris) {
      ctx.beginPath();
      ctx.rect(0, 0, OUT_W, OUT_H);
      ctx.ellipse(iris.x, iris.y, Math.max(0.01, iris.rx), Math.max(0.01, iris.ry), 0, 0, Math.PI * 2);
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
