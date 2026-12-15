// 無聲 FILM — 무성영화 카메라

import { FilmRenderer, STOCKS, STOCK_ORDER } from './film.js';
import { develop, OUT_W, OUT_H, pickMime } from './develop.js';
import { composeLobby, randomTitle, isGenreTitle, isScream, loadFonts } from './cards.js';
import * as store from './store.js';
import { preloadFaceDetector } from './face.js';

const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const sleep = ms => new Promise(r => setTimeout(r, ms));
const MODES = ['silent', 'photo', 'lobby'];
const FPS_STEPS = [18, 16, 12];
const MAX_SEC = 30;

const app = $('#app'), video = $('#cam'), vfWrap = $('#viewfinder'), vf = $('#vf');
const topbar = $('#topbar'), bottombar = $('#bottombar'), shutter = $('#shutter');

const saved = JSON.parse(localStorage.getItem('musung') || '{}');
const state = {
  mode: MODES.includes(saved.mode) ? saved.mode : 'silent',
  stock: STOCKS[saved.stock] ? saved.stock : 'silver',
  fps: FPS_STEPS.includes(saved.fps) ? saved.fps : 18,
  timer: saved.timer || 0,
  genre: saved.genre === 'horror' ? 'horror' : 'comedy',
  flash: saved.flash || 'off',
  facing: 'environment',
  screen: 'camera',
  recording: false,
  busy: false,
  picking: false,
};
const persist = () => localStorage.setItem('musung', JSON.stringify({
  mode: state.mode, stock: state.stock, fps: state.fps, timer: state.timer, flash: state.flash, genre: state.genre,
}));

// ───────────────────────────── 공통 UI
let toastTimer;
function toast(msg, ms = 1800) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('on'), ms);
}

function confirmSheet(label) {
  return new Promise(res => {
    const sheet = $('#sheet');
    $('#sheet-ok').textContent = label;
    sheet.hidden = false;
    const done = v => { sheet.hidden = true; sheet.onclick = null; res(v); };
    $('#sheet-ok').onclick = e => { e.stopPropagation(); done(true); };
    $('#sheet-cancel').onclick = e => { e.stopPropagation(); done(false); };
    sheet.onclick = e => { if (e.target === sheet) done(false); };
  });
}

function restart(el, cls) { el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); }

let audioCtx = null;
function getAudio() {
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  if (!audioCtx) audioCtx = new AC();
  if (audioCtx.state === 'suspended') audioCtx.resume();
  return audioCtx;
}

// ───────────────────────────── 카메라
let stream = null, camReady = false;

async function startCamera() {
  camReady = false;
  if (stream) stream.getTracks().forEach(t => t.stop());
  const nocam = $('#nocam');
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    nocam.querySelector('p').innerHTML = '이 브라우저에서는 카메라를 쓸 수 없어요.<br>HTTPS 주소의 Safari나 Chrome으로 열어주세요.';
    return;
  }
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: state.facing, width: { ideal: 1280 }, height: { ideal: 720 } },
      audio: false, // 무성영화: 소리는 남기지 않는다
    });
    video.srcObject = stream;
    await video.play();
    camReady = true;
    nocam.classList.add('hide');
  } catch (e) {
    nocam.classList.remove('hide');
    nocam.querySelector('p').innerHTML = e && e.name === 'NotAllowedError'
      ? '카메라 권한이 필요해요.<br>설정에서 카메라 접근을 허용해주세요.'
      : '카메라를 찾을 수 없어요.';
  }
}

// ───────────────────────────── 레이아웃
let renderer, pickArea = { top: 0, bottom: 0 }, previewTilt = 0;
try { renderer = new FilmRenderer(vf); } catch (e) { $('#nocam p').textContent = e.message; }

function layout() {
  const W = app.clientWidth, H = app.clientHeight;
  const topH = topbar.offsetHeight;
  let x = 0, y, w, h;
  if (state.mode === 'silent') {
    w = Math.min(W, H * 9 / 16);
    h = w * 16 / 9;
    x = (W - w) / 2;
    y = Math.max(0, (H - h) / 2);
    bottombar.style.height = '';
  } else {
    const minBottom = 128;
    w = W; h = W * 4 / 3; y = topH;
    if (H - y - h < minBottom) { h = H - y - minBottom; w = h * 3 / 4; x = (W - w) / 2; }
    bottombar.style.height = Math.max(minBottom, H - y - h) + 'px';
  }
  Object.assign(vfWrap.style, { left: x + 'px', top: y + 'px', width: w + 'px', height: h + 'px' });
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  vf.width = Math.round(w * dpr);
  vf.height = Math.round(h * dpr);

  // 필름 고르기 그리드는 상단/하단 바에 가리지 않는 영역에
  const padTop = Math.max(0, topH - y);
  const padBot = Math.max(0, bottombar.offsetHeight - (H - y - h));
  Object.assign($('#picker').style, { top: padTop + 'px', bottom: padBot + 'px' });
  pickArea = { top: Math.round(padTop * dpr), bottom: Math.round(padBot * dpr) };

  // 모드 글자 가운데 정렬
  const on = $(`#modes-track [data-mode="${state.mode}"]`);
  const box = $('#modes').clientWidth;
  $('#modes-track').style.transform = `translateX(${box / 2 - (on.offsetLeft + on.offsetWidth / 2)}px)`;
}

function applyUI() {
  app.classList.remove('mode-silent', 'mode-photo', 'mode-lobby');
  app.classList.add('mode-' + state.mode);
  $$('#modes-track button').forEach(b => b.classList.toggle('on', b.dataset.mode === state.mode));
  shutter.classList.toggle('video', state.mode === 'silent');
  $('#flash-label').textContent = { auto: '자동', on: '켬', off: '끔' }[state.flash];
  $('#btn-flash').classList.toggle('active', state.flash !== 'off');
  $$('#flash-opts button').forEach(b => b.classList.toggle('on', b.dataset.flash === state.flash));
  $('#timer-label').textContent = state.timer ? state.timer + '초' : '';
  $('#btn-timer').classList.toggle('active', !!state.timer);
  $$('#timer-opts button').forEach(b => b.classList.toggle('on', +b.dataset.timer === state.timer));
  $('#fps-label').textContent = state.fps + ' fps';
  $('#genre-label').textContent = state.genre === 'horror' ? '공포' : '희극';
  $('#btn-genre').classList.toggle('active', state.genre === 'horror');
  $('#btn-filter').classList.toggle('active', state.stock !== 'silver');
  $$('#picker button').forEach(b => b.classList.toggle('on', b.dataset.stock === state.stock));
  // 공포 로비카드는 미리보기부터 공포 화면으로
  const lobbyHorror = state.mode === 'lobby' && state.genre === 'horror';
  if (renderer) { renderer.setStock(lobbyHorror ? 'crypt' : state.stock); renderer.setIntensity(lobbyHorror ? 1.9 : 1); }
  previewTilt = lobbyHorror ? 0.05 : 0;
  layout();
}

async function setMode(mode) {
  if (mode === state.mode || state.recording || state.busy) return;
  closeOptions();
  vfWrap.classList.add('switching');
  await sleep(140);
  state.mode = mode;
  persist();
  applyUI();
  vfWrap.classList.remove('switching');
}

// ───────────────────────────── 미리보기 루프 (선택한 fps 그대로 끊어서 보여준다)
let lastFrame = 0;
function loop(now) {
  requestAnimationFrame(loop);
  if (state.screen !== 'camera' || !renderer || !camReady || !video.videoWidth) return;
  const interval = 1000 / (state.mode === 'silent' ? state.fps : 24);
  if (now - lastFrame < interval - 3) return;
  lastFrame = now;
  const vw = video.videoWidth, vh = video.videoHeight, flipX = state.facing === 'user';
  renderer.tick();
  renderer.upload(video);
  if (state.picking) {
    renderer.render(vw, vh, { flipX });
    const W = vf.width, y0 = pickArea.bottom, H = vf.height - pickArea.top - pickArea.bottom; // GL 좌표는 아래가 0
    const hw = Math.floor(W / 2), hh = Math.floor(H / 2);
    const cells = [[0, y0 + hh], [hw, y0 + hh], [0, y0], [hw, y0]];
    STOCK_ORDER.forEach((k, i) => renderer.render(vw, vh, { flipX, stock: k, viewport: [cells[i][0], cells[i][1], i % 2 ? W - hw : hw, i < 2 ? H - hh : hh] }));
  } else {
    renderer.render(vw, vh, { flipX, tilt: previewTilt });
  }
  if (state.recording) captureFrame(now);
}

// ───────────────────────────── 녹화
const cap = document.createElement('canvas');
cap.width = OUT_W; cap.height = OUT_H;
const capCtx = cap.getContext('2d');
let rec = null;

function drawCover(ctx, src, sw, sh, W, H, mirror) {
  const ta = W / H, sa = sw / sh;
  let cw = sw, ch = sh;
  if (sa > ta) cw = sh * ta; else ch = sw / ta;
  ctx.save();
  if (mirror) { ctx.translate(W, 0); ctx.scale(-1, 1); }
  ctx.drawImage(src, (sw - cw) / 2, (sh - ch) / 2, cw, ch, 0, 0, W, H);
  ctx.restore();
}

function captureFrame(now) {
  if (rec.pending > 3) return; // 기기가 못 따라오면 프레임을 건너뛴다
  const t = (now - rec.t0) / 1000;
  const idx = rec.frames.length;
  rec.frames.push(null);
  rec.pending++;
  drawCover(capCtx, video, video.videoWidth, video.videoHeight, OUT_W, OUT_H, rec.mirror);
  cap.toBlob(b => { rec.frames[idx] = b ? { t, blob: b } : null; rec.pending--; }, 'image/jpeg', 0.82);
}

const fmt = s => {
  s = Math.floor(s);
  return `00:${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
};

function startRecording() {
  if (!camReady) return toast('카메라를 사용할 수 없어요');
  if (pickMime() === null) return toast('이 브라우저는 영상 녹화를 지원하지 않아요');
  rec = { frames: [], titles: [], fps: state.fps, stock: state.stock, mirror: state.facing === 'user', t0: performance.now(), pending: 0 };
  state.recording = true;
  app.classList.add('is-recording');
  shutter.classList.add('recording');
  $('#rec-time').textContent = fmt(0);
  rec.clock = setInterval(() => {
    const s = (performance.now() - rec.t0) / 1000;
    $('#rec-time').textContent = fmt(s);
    if (s >= MAX_SEC) stopRecording();
  }, 250);
  speech.start(() => (performance.now() - rec.t0) / 1000);
}

async function stopRecording() {
  if (!state.recording) return;
  state.recording = false;
  clearInterval(rec.clock);
  rec.duration = (performance.now() - rec.t0) / 1000;
  app.classList.remove('is-recording');
  shutter.classList.remove('recording');
  state.busy = true;
  rec.titles = await speech.stop();
  for (let i = 0; i < 100 && rec.pending > 0; i++) await sleep(30);
  rec.frames = rec.frames.filter(Boolean);
  state.busy = false;
  if (rec.frames.length < 4) { toast('너무 짧아요'); rec = null; return; }
  openEditor();
}

// ───────────────────────────── 음성 → 자막
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
const speech = {
  r: null, active: false, lines: [], starts: {}, session: 0, ended: null,
  start(clock) {
    this.lines = []; this.starts = {}; this.session = 0;
    if (!SR) return;
    this.clock = clock;
    this.active = true;
    this.listen();
  },
  listen() {
    const r = new SR();
    this.r = r;
    r.lang = 'ko-KR';
    r.continuous = true;
    r.interimResults = true;
    const ses = ++this.session;
    const caption = $('#caption');
    r.onresult = e => {
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const key = ses + ':' + i;
        const res = e.results[i];
        if (!(key in this.starts)) this.starts[key] = Math.max(0, this.clock() - 0.6);
        const text = res[0].transcript.trim();
        if (res.isFinal) {
          if (text && !this.starts[key + 'done']) {
            this.lines.push({ t: this.starts[key], text });
            this.starts[key + 'done'] = true;
          }
          caption.classList.remove('on');
        } else if (text && this.active) {
          caption.firstElementChild.textContent = text;
          caption.classList.add('on');
        }
      }
    };
    r.onerror = e => {
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed') {
        this.active = false;
        toast('마이크 권한이 없어서 대사를 받아 적지 못해요');
      }
    };
    r.onend = () => {
      if (this.active && this.r === r) { try { this.listen(); } catch {} } // iOS는 중간에 끊긴다
      else if (this.ended) this.ended();
    };
    try { r.start(); } catch {}
  },
  async stop() {
    $('#caption').classList.remove('on');
    if (!SR || !this.r) return this.lines.slice();
    this.active = false;
    const done = new Promise(res => { this.ended = res; });
    try { this.r.stop(); } catch {}
    await Promise.race([done, sleep(1500)]);
    this.ended = null;
    this.r = null;
    return this.lines.slice();
  },
};

// ───────────────────────────── 자막 편집
const mmss = t => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;

function openEditor() {
  state.screen = 'editor';
  preloadFaceDetector(); // 자막을 고치는 동안 얼굴 인식 모델을 미리 받아둔다
  $('#editor').hidden = false;
  $('#ed-title').value = randomTitle(state.genre);
  const list = $('#ed-lines');
  list.innerHTML = '';
  rec.titles.sort((a, b) => a.t - b.t).forEach(l => addLine({ ...l, scream: isScream(l.text) }));
  setGenre(state.genre);
}

function setGenre(g) {
  const title = $('#ed-title');
  if (g !== state.genre && isGenreTitle(title.value, state.genre)) title.value = randomTitle(g); // 자동 제목이면 장르에 맞게 바꿔준다
  state.genre = g;
  persist();
  $('#editor').classList.toggle('genre-horror', g === 'horror');
  $$('#ed-genre button').forEach(b => b.classList.toggle('on', b.dataset.genre === g));
  const base = SR
    ? '찍는 동안 말한 내용이 대사 카드가 돼요. 소리는 남지 않아요.<br>시간 막대로 카드가 들어갈 위치를 옮길 수 있어요.'
    : '이 브라우저는 음성인식을 지원하지 않아요. 대사 카드는 직접 추가해주세요.';
  $('#ed-note').innerHTML = g === 'horror'
    ? base + '<br><b>공포</b>: 느리게 재생되고, <span class="scream-chip">비명</span>을 켠 줄은 화면을 흔드는 비명 카드가 돼요.'
    : base + '<br><b>희극</b>: 빨리 감기 + 래그타임 피아노.';
  applyUI();
}
$$('#ed-genre button').forEach(b => b.onclick = () => setGenre(b.dataset.genre));

function addLine({ t, text, scream = false }) {
  const max = Math.max(0.1, rec.duration - 0.2);
  const cell = document.createElement('div');
  cell.className = 'cell line';
  cell.innerHTML = `<div class="row"><button class="del" aria-label="삭제"></button><span class="time"></span><input type="text" maxlength="60" placeholder="대사"><button class="scream">비명</button></div><input type="range" min="0" step="0.1">`;
  const [del, time, input, range] = [cell.querySelector('.del'), cell.querySelector('.time'), cell.querySelector('input[type=text]'), cell.querySelector('input[type=range]')];
  input.value = text;
  range.max = max;
  range.value = Math.min(t, max);
  time.textContent = mmss(+range.value);
  range.oninput = () => { time.textContent = mmss(+range.value); };
  del.onclick = () => cell.remove();
  const sc = cell.querySelector('.scream');
  sc.classList.toggle('on', scream);
  sc.onclick = () => sc.classList.toggle('on');
  input.addEventListener('change', () => { if (isScream(input.value)) sc.classList.add('on'); });
  $('#ed-lines').appendChild(cell);
  return input;
}

$('#ed-add').onclick = () => {
  const ranges = $$('#ed-lines input[type=range]').map(r => +r.value);
  const t = ranges.length ? Math.min(rec.duration - 0.2, Math.max(...ranges) + 2) : rec.duration / 2;
  addLine({ t: Math.max(0, t), text: '' }).focus();
};

$('#ed-discard').onclick = async () => {
  if (!(await confirmSheet('영상 버리기'))) return;
  rec = null;
  $('#editor').hidden = true;
  state.screen = 'camera';
};

$('#ed-develop').onclick = async () => {
  const ac = getAudio(); // 터치 안에서 오디오를 깨워야 한다 (iOS)
  if (!ac) return toast('이 브라우저는 오디오를 지원하지 않아요');
  const titles = $$('#ed-lines .line').map(c => ({
    t: +c.querySelector('input[type=range]').value,
    text: c.querySelector('input[type=text]').value.trim(),
    scream: c.querySelector('.scream').classList.contains('on'),
  })).filter(l => l.text || l.scream);
  const filmTitle = $('#ed-title').value.trim() || randomTitle(state.genre);
  document.activeElement && document.activeElement.blur();

  $('#editor').hidden = true;
  $('#developing').hidden = false;
  state.screen = 'developing';
  const bar = $('#dev-bar'), label = $('#dev-label');
  bar.style.width = '0';
  label.textContent = '현상 중…';
  try {
    const out = await develop({
      frames: rec.frames, fps: rec.fps, titles, filmTitle, stock: rec.stock, genre: state.genre, audioCtx: ac,
      comp: $('#dev-canvas'),
      onProgress: (p, phase) => {
        bar.style.width = (p * 100).toFixed(1) + '%';
        label.textContent = `${phase === 'face' ? '얼굴 찾는 중' : '현상 중'}… ${Math.round(p * 100)}%`;
      },
    });
    const id = await store.add({ type: 'video', genre: state.genre, blob: out.blob, mime: out.mime, poster: out.poster, title: filmTitle, created: Date.now() });
    rec = null;
    $('#developing').hidden = true;
    await refreshThumb(true);
    openViewer(id);
  } catch (e) {
    console.error(e);
    $('#developing').hidden = true;
    $('#editor').hidden = false;
    state.screen = 'editor';
    toast('현상에 실패했어요: ' + (e.message || e), 3000);
  }
};

// ───────────────────────────── 사진 / 로비카드
let still = null;
function renderStill(horror = false) {
  const vw = video.videoWidth, vh = video.videoHeight;
  const W = 1080, H = 1440;
  if (!still) {
    const c = document.createElement('canvas');
    c.width = W; c.height = H;
    still = new FilmRenderer(c);
  }
  still.setStock(horror ? 'crypt' : state.stock);
  still.setIntensity(horror ? 1.9 : 1);
  still.tick();
  still.draw(video, vw, vh, { flipX: state.facing === 'user', tilt: horror ? 0.05 : 0 });
  return still.canvas;
}

async function takePhoto() {
  if (!camReady || !video.videoWidth) return toast('카메라를 사용할 수 없어요');
  if (state.flash !== 'off') { restart($('#flashfx'), 'on'); await sleep(90); }
  const lobby = state.mode === 'lobby';
  const shot = renderStill(lobby && state.genre === 'horror');
  restart($('#blink'), 'on');
  let out = shot;
  if (lobby) {
    const title = randomTitle(state.genre);
    const copy = document.createElement('canvas');
    copy.width = shot.width; copy.height = shot.height;
    copy.getContext('2d').drawImage(shot, 0, 0);
    await loadFonts([title]);
    out = composeLobby(copy, { title, genre: state.genre });
  }
  const blob = await new Promise(r => out.toBlob(r, 'image/jpeg', 0.9));
  await store.add({ type: lobby ? 'lobby' : 'photo', blob, mime: 'image/jpeg', created: Date.now() });
  await refreshThumb(true);
}

// ───────────────────────────── 셔터 / 타이머
async function countdown() {
  if (!state.timer) return;
  const el = $('#countdown');
  el.classList.add('on');
  for (let n = state.timer; n > 0; n--) { el.textContent = n; await sleep(1000); }
  el.classList.remove('on');
}

shutter.onclick = async () => {
  closeOptions();
  if (state.picking) togglePicker(false);
  if (state.mode === 'silent') {
    if (state.recording) return stopRecording();
    if (state.busy) return;
    state.busy = true;
    await countdown();
    state.busy = false;
    startRecording();
  } else {
    if (state.busy) return;
    state.busy = true;
    try { await countdown(); await takePhoto(); } finally { state.busy = false; }
  }
};

// ───────────────────────────── 상단 버튼
function closeOptions() { app.classList.remove('opt-flash', 'opt-timer'); }

$('#btn-flash').onclick = () => app.classList.toggle('opt-flash');
$('#btn-timer').onclick = () => app.classList.toggle('opt-timer');
$$('#flash-opts button').forEach(b => b.onclick = () => { state.flash = b.dataset.flash; persist(); closeOptions(); applyUI(); });
$$('#timer-opts button').forEach(b => b.onclick = () => { state.timer = +b.dataset.timer; persist(); closeOptions(); applyUI(); });
$('#btn-fps').onclick = () => {
  state.fps = FPS_STEPS[(FPS_STEPS.indexOf(state.fps) + 1) % FPS_STEPS.length];
  persist(); applyUI();
  toast(`${state.fps} fps · 재생하면 ${(24 / state.fps).toFixed(1).replace('.0', '')}배 빠르게`);
};
$('#btn-genre').onclick = () => {
  state.genre = state.genre === 'horror' ? 'comedy' : 'horror';
  persist(); applyUI();
  toast(state.genre === 'horror' ? '공포 로비카드' : '희극 로비카드');
};
$('#btn-flip').onclick = async () => {
  vfWrap.classList.add('switching');
  state.facing = state.facing === 'user' ? 'environment' : 'user';
  await startCamera();
  await sleep(120);
  vfWrap.classList.remove('switching');
};

// ───────────────────────────── 필름 고르기 (iOS 필터 그리드처럼)
function togglePicker(on = !state.picking) {
  if (state.recording) return;
  state.picking = on;
  app.classList.toggle('picking', on);
}
$('#btn-filter').onclick = () => togglePicker();
$$('#picker button').forEach(b => b.onclick = e => {
  e.stopPropagation();
  state.stock = b.dataset.stock;
  persist(); applyUI();
  togglePicker(false);
});

// ───────────────────────────── 모드 전환: 탭 / 스와이프
$$('#modes-track button').forEach(b => b.onclick = () => setMode(b.dataset.mode));

let down = null;
vfWrap.addEventListener('pointerdown', e => { down = { x: e.clientX, y: e.clientY }; });
vfWrap.addEventListener('pointerup', e => {
  if (!down || state.picking) return;
  const dx = e.clientX - down.x, dy = e.clientY - down.y;
  down = null;
  if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy)) {
    const i = MODES.indexOf(state.mode) + (dx < 0 ? 1 : -1);
    if (i >= 0 && i < MODES.length) setMode(MODES[i]);
  } else if (Math.abs(dx) < 8 && Math.abs(dy) < 8) {
    closeOptions();
    const r = vfWrap.getBoundingClientRect(), f = $('#focus');
    f.style.left = e.clientX - r.left + 'px';
    f.style.top = e.clientY - r.top + 'px';
    restart(f, 'on');
  }
});
$('#modes').addEventListener('pointerdown', e => { down = { x: e.clientX, y: e.clientY }; });
$('#modes').addEventListener('pointerup', e => {
  if (!down) return;
  const dx = e.clientX - down.x;
  down = null;
  if (Math.abs(dx) > 30) {
    const i = MODES.indexOf(state.mode) + (dx < 0 ? 1 : -1);
    if (i >= 0 && i < MODES.length) setMode(MODES[i]);
  }
});

// ───────────────────────────── 필름통 (보기)
const urls = [];
const url = blob => { const u = URL.createObjectURL(blob); urls.push(u); return u; };
let items = [], current = 0, thumbUrl = null;

async function refreshThumb(pop) {
  const all = await store.all();
  const last = all[all.length - 1];
  const t = $('#thumb');
  if (thumbUrl) URL.revokeObjectURL(thumbUrl);
  thumbUrl = null;
  if (last) {
    thumbUrl = URL.createObjectURL(last.type === 'video' ? (last.poster || last.blob) : last.blob);
    t.style.backgroundImage = `url(${thumbUrl})`;
  } else t.style.backgroundImage = '';
  if (pop) restart(t, 'pop');
}

const KIND = { video: '무성영화', photo: '사진', lobby: '로비카드' };
function fmtDate(ts) {
  const d = new Date(ts), now = new Date();
  const same = d.toDateString() === now.toDateString();
  const h = d.getHours(), ap = h < 12 ? '오전' : '오후';
  const time = `${ap} ${h % 12 || 12}:${String(d.getMinutes()).padStart(2, '0')}`;
  return [same ? '오늘' : `${d.getMonth() + 1}월 ${d.getDate()}일`, time];
}

function updateViewerBar() {
  const it = items[current];
  $('#vw-empty').classList.toggle('on', !it);
  $('#vw-share').style.visibility = $('#vw-trash').style.visibility = it ? 'visible' : 'hidden';
  if (!it) { $('#vw-title b').textContent = ''; $('#vw-title small').textContent = ''; $('#vw-kind').textContent = ''; return; }
  const [d, t] = fmtDate(it.created);
  $('#vw-title b').textContent = d;
  $('#vw-title small').textContent = t;
  $('#vw-kind').textContent = it.title ? `${KIND[it.type]} · ${it.title}` : KIND[it.type];
}

async function openViewer(focusId) {
  items = await store.all();
  const slides = $('#slides');
  slides.innerHTML = '';
  for (const it of items) {
    const s = document.createElement('div');
    s.className = 'slide';
    if (it.type === 'video') {
      const v = document.createElement('video');
      v.src = url(it.blob);
      if (it.poster) v.poster = url(it.poster);
      v.controls = true;
      v.playsInline = true;
      v.preload = 'metadata';
      s.appendChild(v);
    } else {
      const img = document.createElement('img');
      img.src = url(it.blob);
      img.alt = KIND[it.type];
      s.appendChild(img);
    }
    slides.appendChild(s);
  }
  current = Math.max(0, focusId != null ? items.findIndex(i => i.id === focusId) : items.length - 1);
  state.screen = 'viewer';
  $('#viewer').hidden = false;
  slides.scrollLeft = current * slides.clientWidth;
  updateViewerBar();
  if (focusId != null && items[current] && items[current].type === 'video') {
    const v = slides.children[current].querySelector('video');
    v.play().catch(() => {});
  }
}

$('#slides').addEventListener('scroll', () => {
  const s = $('#slides');
  const i = Math.round(s.scrollLeft / Math.max(1, s.clientWidth));
  if (i !== current) {
    const prev = s.children[current] && s.children[current].querySelector('video');
    if (prev) prev.pause();
    current = i;
    updateViewerBar();
  }
}, { passive: true });

$('#thumb').onclick = () => { if (!state.recording) openViewer(); };
$('#vw-done').onclick = () => {
  $$('#slides video').forEach(v => v.pause());
  $('#viewer').hidden = true;
  $('#slides').innerHTML = '';
  urls.splice(0).forEach(u => URL.revokeObjectURL(u));
  state.screen = 'camera';
};

$('#vw-share').onclick = async () => {
  const it = items[current];
  if (!it) return;
  const ext = it.mime.includes('mp4') ? 'mp4' : it.mime.includes('webm') ? 'webm' : 'jpg';
  const file = new File([it.blob], `musung-${it.id}.${ext}`, { type: it.mime });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file] }); } catch {}
  } else {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(file);
    a.download = file.name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }
};

$('#vw-trash').onclick = async () => {
  const it = items[current];
  if (!it) return;
  if (!(await confirmSheet(it.type === 'video' ? '영상 삭제' : '사진 삭제'))) return;
  await store.remove(it.id);
  await refreshThumb();
  const keep = Math.max(0, current - 1);
  await openViewer(items[keep === current ? current + 1 : keep]?.id);
};

// ───────────────────────────── 시작
window.addEventListener('resize', layout);
document.addEventListener('visibilitychange', () => {
  if (document.hidden && state.recording) stopRecording();
});
document.addEventListener('pointerdown', () => getAudio(), { once: true });

applyUI();
refreshThumb();
startCamera();
requestAnimationFrame(loop);
