// 無聲 — 얼굴 추적 (MediaPipe Face Detector, 기기 안에서만 동작)
// 찍어둔 프레임에서 얼굴과 두 눈의 위치를 찾아, 아이리스가 얼굴을 따라가도록 경로를 만든다.
// 모델과 라이브러리는 vendor/ 에 같이 들어 있어서 외부 서버로 아무것도 보내지 않는다.

const BASE = new URL('../vendor/mediapipe/', import.meta.url).href;
let detectorP = null;

const sleep = ms => new Promise(r => setTimeout(r, ms));
const timeout = (p, ms) => Promise.race([p, sleep(ms).then(() => { throw new Error('timeout'); })]);

function getDetector() {
  detectorP = detectorP || (async () => {
    const { FilesetResolver, FaceDetector } = await import(BASE + 'vision_bundle.js');
    const files = await FilesetResolver.forVisionTasks(BASE + 'wasm');
    return FaceDetector.createFromOptions(files, {
      baseOptions: { modelAssetPath: BASE + 'blaze_face_short_range.tflite', delegate: 'CPU' },
      runningMode: 'IMAGE',
      minDetectionConfidence: 0.5,
    });
  })();
  detectorP.catch(() => { detectorP = null; });
  return detectorP;
}

/** 무거운 파일을 미리 받아두기 (녹화 중에 호출) */
export function preloadFaceDetector() { getDetector().catch(() => {}); }

/**
 * @returns 프레임마다 { x, y, r, ex, ey, ed } (픽셀 좌표) 또는 얼굴을 못 찾으면 null
 *          x,y,r = 얼굴 중심과 반지름, ex,ey = 두 눈의 가운데, ed = 두 눈 사이 거리
 */
export async function trackFaces(frames, { step = 3, onProgress = () => {} } = {}) {
  if (!frames.length) return null;
  let det;
  try { det = await timeout(getDetector(), 20000); }
  catch (e) { console.warn('얼굴 인식을 쓸 수 없어요', e); return null; }

  const raw = new Array(frames.length).fill(null);
  let found = 0, last = null;
  for (let i = 0; i < frames.length; i += step) {
    let bmp;
    try {
      bmp = await createImageBitmap(frames[i].blob);
      const f = findFace(det, bmp, last);
      if (f) { raw[i] = f; last = f; found++; } else last = null;
    } catch (e) {
      console.warn(e);
    } finally {
      if (bmp && bmp.close) bmp.close();
    }
    onProgress(Math.min(1, (i + 1) / frames.length));
    await sleep(0); // 화면이 멈추지 않게
  }
  // 가끔 한두 번 잡힌 건 오검출일 수 있어서, 샘플의 20% 이상에서 잡혔을 때만 쓴다
  const samples = Math.ceil(frames.length / step);
  console.info(`[無聲] 얼굴 ${found}/${samples} 프레임에서 찾음`);
  if (found < Math.max(2, samples * 0.2)) return null;
  return smooth(fill(raw));
}

const KEYS = ['x', 'y', 'r', 'ex', 'ey', 'ed'];

// 검출기는 이미지를 작게 줄여서 보기 때문에, 멀리 있는 작은 얼굴은 잘라서 확대해 다시 찾는다.
const crop = document.createElement('canvas');
crop.width = crop.height = 256;
const cropCtx = crop.getContext('2d');

/** (sx, sy)부터 한 변 size인 정사각형 안에서 가장 큰 얼굴 → 원본 픽셀 좌표 */
function detectIn(det, img, sx, sy, size) {
  const W = img.width, H = img.height;
  sx = Math.max(0, Math.min(W - Math.min(size, W), sx));
  sy = Math.max(0, Math.min(H - Math.min(size, H), sy));
  const sw = Math.min(size, W), sh = Math.min(size, H);
  cropCtx.fillStyle = '#000';
  cropCtx.fillRect(0, 0, 256, 256);
  const k = 256 / Math.max(sw, sh);
  cropCtx.drawImage(img, sx, sy, sw, sh, 0, 0, sw * k, sh * k);
  const res = det.detect(crop);
  const best = (res.detections || [])
    .filter(d => d.boundingBox)
    .sort((a, b) => b.boundingBox.width * b.boundingBox.height - a.boundingBox.width * a.boundingBox.height)[0];
  if (!best) return null;
  const b = best.boundingBox, kp = best.keypoints || [];
  const f = {
    x: sx + (b.originX + b.width / 2) / k,
    y: sy + (b.originY + b.height / 2) / k,
    r: Math.max(b.width, b.height) / k * 0.72,
  };
  if (kp.length >= 2) { // 키포인트 0, 1 = 두 눈 (잘라낸 이미지 기준 0~1)
    const e = kp.slice(0, 2).map(p => [sx + p.x * 256 / k, sy + p.y * 256 / k]);
    f.ex = (e[0][0] + e[1][0]) / 2;
    f.ey = (e[0][1] + e[1][1]) / 2;
    f.ed = Math.hypot(e[0][0] - e[1][0], e[0][1] - e[1][1]);
  } else {
    f.ex = f.x; f.ey = f.y - f.r * 0.2; f.ed = f.r * 0.55;
  }
  return f;
}

function findFace(det, img, last) {
  const W = img.width, H = img.height;
  // 1) 직전 위치 주변만
  if (last) {
    const size = Math.max(160, last.r * 5);
    const f = detectIn(det, img, last.x - size / 2, last.y - size / 2, size);
    if (f) return f;
  }
  // 2) 화면 전체 → 3) 정사각형 3칸 → 4) 더 잘게
  const tiles = [[0, 0, Math.max(W, H)]];
  const sq = Math.min(W, H);
  for (let y = 0; y <= H - sq + 1; y += Math.max(1, (H - sq) / 2)) tiles.push([0, y, sq]);
  const small = Math.round(sq * 0.55);
  for (let y = 0; y <= H - small + 1; y += small * 0.6) for (let x = 0; x <= W - small + 1; x += Math.max(1, (W - small))) tiles.push([x, y, small]);
  let best = null;
  for (const [x, y, size] of tiles) {
    const f = detectIn(det, img, x, y, size);
    if (f && (!best || f.r > best.r)) best = f;
    if (best && size === sq) break; // 큰 칸에서 찾았으면 충분
  }
  return best;
}

/** 빈 프레임은 앞뒤 검출 사이를 직선으로 잇고, 양 끝은 가장 가까운 값으로 */
function fill(raw) {
  const idx = raw.map((f, i) => (f ? i : -1)).filter(i => i >= 0);
  const out = new Array(raw.length);
  for (let i = 0; i < raw.length; i++) {
    const nextI = idx.find(j => j >= i);
    const prevI = [...idx].reverse().find(j => j <= i);
    if (prevI === undefined) out[i] = { ...raw[nextI] };
    else if (nextI === undefined) out[i] = { ...raw[prevI] };
    else if (prevI === nextI) out[i] = { ...raw[i] };
    else {
      const t = (i - prevI) / (nextI - prevI), a = raw[prevI], b = raw[nextI], f = {};
      for (const k of KEYS) f[k] = a[k] + (b[k] - a[k]) * t;
      out[i] = f;
    }
  }
  return out;
}

/** 앞뒤로 한 번씩 부드럽게 (아이리스가 덜덜 떨지 않도록) */
function smooth(track, a = 0.22) {
  const out = track.map(f => ({ ...f }));
  for (const dir of [1, -1]) {
    const start = dir > 0 ? 1 : out.length - 2;
    for (let i = start; i >= 0 && i < out.length; i += dir) {
      for (const k of KEYS) out[i][k] = out[i - dir][k] + (out[i][k] - out[i - dir][k]) * a;
    }
  }
  return out;
}
