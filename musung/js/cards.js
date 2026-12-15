// 無聲 — 자막 카드(인터타이틀)와 로비카드
// 카드는 깨끗한 흑백으로만 그리고, 질감과 색은 필름 렌더러가 입힌다.

export const SERIF = '"Nanum Myeongjo", "Noto Serif KR", "AppleMyungjo", "Batang", serif';

const TITLES = {
  comedy: [
    '도시의 오후', '모자 쓴 신사', '길 잃은 우산', '공장의 아침', '달빛 세탁소',
    '전차를 놓친 사나이', '종이 꽃다발', '시계탑 아래서', '빵집 앞의 소동', '비 오는 날의 구두',
  ],
  horror: [
    '그 집의 계단', '열세 번째 손님', '불 꺼진 복도', '거울 속의 사내', '자정의 전차',
    '지하실의 문', '돌아보지 마시오', '빈 방의 발자국', '창밖의 얼굴', '아무도 없는 극장',
  ],
};
export const randomTitle = (genre = 'comedy') => {
  const list = TITLES[genre] || TITLES.comedy;
  return list[Math.floor(Math.random() * list.length)];
};
export const isGenreTitle = (t, genre) => (TITLES[genre] || []).includes(t);

const WARNINGS = ['절대 혼자 보지 마시오', '노약자의 관람을 금함', '뒤를 돌아보지 마시오'];
export const SCREAMS = ['꺄아아악!', '으아아악!', '끄아아악!!', '아아아악!'];

/** "꺄악", "으아악!" 처럼 비명만 있는 문장인지 */
export function isScream(text) {
  const t = text.replace(/\s/g, '');
  return t.length > 0 && t.length <= 12 && /^[아악꺄꺅으끄이야히익흐윽억어엌캬캭!?~.…]+$/.test(t) && /[악꺅꺄익윽억캭]/.test(t);
}

const sleep = ms => new Promise(r => setTimeout(r, ms));

/** 카드에 들어갈 글자의 웹폰트 조각을 미리 받아둔다 (한글 폰트는 글자 범위별로 나뉘어 있음) */
export async function loadFonts(texts = []) {
  if (!document.fonts || !document.fonts.load) return;
  const sample = texts.join('') + '無聲提供끝주연당신밤자정상영월일0123456789THEEND“”…?' + WARNINGS.join('') + SCREAMS.join('');
  const jobs = ['400', '700', '800'].map(w => document.fonts.load(`${w} 40px "Nanum Myeongjo"`, sample).catch(() => {}));
  jobs.push(document.fonts.load('700 40px "Noto Serif KR"', sample).catch(() => {})); // 한자용
  await Promise.race([Promise.all(jobs), sleep(3000)]);
}

export function wrapText(ctx, text, maxW) {
  const words = text.split(/\s+/).filter(Boolean);
  const lines = [];
  let line = '';
  const push = w => {
    const test = line ? line + ' ' + w : w;
    if (ctx.measureText(test).width <= maxW) { line = test; return; }
    if (line) lines.push(line);
    line = '';
    if (ctx.measureText(w).width <= maxW) { line = w; return; }
    // 한 단어가 너무 길면 글자 단위로 자른다
    let part = '';
    for (const ch of w) {
      if (ctx.measureText(part + ch).width > maxW && part) { lines.push(part); part = ''; }
      part += ch;
    }
    line = part;
  };
  words.forEach(push);
  if (line) lines.push(line);
  return lines;
}

function diamond(ctx, x, y, r) {
  ctx.beginPath();
  ctx.moveTo(x, y - r); ctx.lineTo(x + r, y); ctx.lineTo(x, y + r); ctx.lineTo(x - r, y);
  ctx.closePath();
  ctx.fill();
}

function ornament(ctx, cx, y, w, unit) {
  ctx.fillRect(cx - w / 2, y - unit * 0.06, w / 2 - unit * 0.5, unit * 0.12);
  ctx.fillRect(cx + unit * 0.5, y - unit * 0.06, w / 2 - unit * 0.5, unit * 0.12);
  diamond(ctx, cx, y, unit * 0.28);
}

function frame(ctx, W, H, u) {
  const a = W * 0.07, b = W * 0.085;
  ctx.strokeStyle = '#fff';
  ctx.lineWidth = u * 0.5;
  ctx.strokeRect(a, a * 1.6, W - a * 2, H - a * 3.2);
  ctx.lineWidth = u * 0.18;
  ctx.strokeRect(b, b * 1.55, W - b * 2, H - b * 3.1);
  ctx.fillStyle = '#fff';
  for (const [x, y] of [[b, b * 1.55], [W - b, b * 1.55], [b, H - b * 1.55], [W - b, H - b * 1.55]]) {
    diamond(ctx, x, y, u * 0.9);
  }
}

/** kind: 'title' | 'dialog' | 'end' */
export function cardCanvas(W, H, { kind, text = '', genre = 'comedy' }) {
  if (genre === 'horror') return horrorCard(W, H, { kind, text });
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const ctx = c.getContext('2d');
  const u = W / 100;
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, W, H);
  frame(ctx, W, H, u);
  ctx.fillStyle = '#fff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const cx = W / 2, cy = H / 2;

  if (kind === 'dialog') {
    let size = u * 7.6;
    ctx.font = `800 ${size}px ${SERIF}`;
    let lines = wrapText(ctx, `“${text}”`, W * 0.66);
    while (lines.length > 6 && size > u * 4.5) {
      size *= 0.9;
      ctx.font = `800 ${size}px ${SERIF}`;
      lines = wrapText(ctx, `“${text}”`, W * 0.66);
    }
    const lh = size * 1.5;
    const top = cy - (lines.length - 1) * lh / 2;
    lines.forEach((l, i) => ctx.fillText(l, cx, top + i * lh));
    ornament(ctx, cx, top + lines.length * lh + u * 3, W * 0.3, u * 2);
  } else if (kind === 'title') {
    ctx.font = `700 ${u * 3.6}px ${SERIF}`;
    spaced(ctx, '無聲 FILM 提供', cx, H * 0.26, u * 1.2);
    ornament(ctx, cx, H * 0.31, W * 0.36, u * 2);
    let size = u * 10;
    ctx.font = `800 ${size}px ${SERIF}`;
    let lines = wrapText(ctx, text, W * 0.66);
    while (lines.length > 3 && size > u * 6) {
      size *= 0.9;
      ctx.font = `800 ${size}px ${SERIF}`;
      lines = wrapText(ctx, text, W * 0.66);
    }
    const lh = size * 1.35;
    const top = cy - (lines.length - 1) * lh / 2;
    lines.forEach((l, i) => ctx.fillText(l, cx, top + i * lh));
    ornament(ctx, cx, H * 0.69, W * 0.36, u * 2);
    ctx.font = `400 ${u * 3.8}px ${SERIF}`;
    spaced(ctx, '주연  당신', cx, H * 0.74, u * 0.6);
  } else {
    ctx.font = `800 ${u * 18}px ${SERIF}`;
    ctx.fillText('끝', cx, cy - u * 3);
    ornament(ctx, cx, cy + u * 9, W * 0.3, u * 2);
    ctx.font = `700 ${u * 3.6}px ${SERIF}`;
    spaced(ctx, 'THE END', cx, cy + u * 15, u * 1.4);
  }
  return c;
}

function spaced(ctx, text, cx, y, gap) {
  const chars = [...text];
  const widths = chars.map(ch => ctx.measureText(ch).width);
  const total = widths.reduce((a, b) => a + b, 0) + gap * (chars.length - 1);
  let x = cx - total / 2;
  const align = ctx.textAlign;
  ctx.textAlign = 'left';
  chars.forEach((ch, i) => { ctx.fillText(ch, x, y); x += widths[i] + gap; });
  ctx.textAlign = align;
}

// ───────────────────────────── 공포 카드

/** 글자마다 조금씩 비틀고 들쑥날쑥하게 (칼리가리풍) */
function jagged(ctx, text, cx, y, size, weight = 800, amt = 1) {
  ctx.font = `${weight} ${size}px ${SERIF}`;
  const chars = [...text];
  const widths = chars.map(ch => ctx.measureText(ch).width);
  const total = widths.reduce((a, b) => a + b, 0);
  let x = cx - total / 2;
  const align = ctx.textAlign;
  ctx.textAlign = 'center';
  chars.forEach((ch, i) => {
    const r = Math.random;
    ctx.save();
    ctx.translate(x + widths[i] / 2, y + (r() - 0.5) * size * 0.14 * amt);
    ctx.rotate((r() - 0.5) * 0.22 * amt);
    ctx.scale(1, 0.92 + r() * 0.26 * amt);
    ctx.fillText(ch, 0, 0);
    ctx.restore();
    x += widths[i];
  });
  ctx.textAlign = align;
}

/** 손으로 그은 듯 삐뚤고 군데군데 끊어진 테두리 */
function roughRect(ctx, x, y, w, h, jit) {
  const pts = [];
  const side = (x1, y1, x2, y2) => {
    const n = Math.max(2, Math.round(Math.hypot(x2 - x1, y2 - y1) / 24));
    for (let i = 0; i < n; i++) pts.push([x1 + (x2 - x1) * i / n + (Math.random() - 0.5) * jit, y1 + (y2 - y1) * i / n + (Math.random() - 0.5) * jit]);
  };
  side(x, y, x + w, y); side(x + w, y, x + w, y + h); side(x + w, y + h, x, y + h); side(x, y + h, x, y);
  pts.push(pts[0]);
  for (let i = 0; i < pts.length - 1; i++) {
    if (Math.random() < 0.06) continue; // 끊김
    ctx.beginPath();
    ctx.moveTo(pts[i][0], pts[i][1]);
    ctx.lineTo(pts[i + 1][0], pts[i + 1][1]);
    ctx.stroke();
  }
}

/** 윗선에서 흘러내리는 자국 */
function drips(ctx, x1, x2, y, maxLen, width) {
  const n = 5 + Math.floor(Math.random() * 5);
  ctx.lineCap = 'round';
  for (let i = 0; i < n; i++) {
    const x = x1 + Math.random() * (x2 - x1);
    const len = maxLen * (0.15 + Math.random() * 0.85);
    const w = width * (0.6 + Math.random() * 0.8);
    ctx.lineWidth = w;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + (Math.random() - 0.5) * 2, y + len);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x, y + len, w * 0.85, 0, Math.PI * 2);
    ctx.fill();
  }
}

function cracks(ctx, cx, cy, r0, r1, n) {
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + (Math.random() - 0.5) * 0.5;
    let r = r0 * (0.9 + Math.random() * 0.3);
    ctx.lineWidth = 1 + Math.random() * 2;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
    let aa = a;
    while (r < r1) {
      r += 14 + Math.random() * 26;
      aa += (Math.random() - 0.5) * 0.35;
      ctx.lineTo(cx + Math.cos(aa) * r, cy + Math.sin(aa) * r);
    }
    ctx.stroke();
  }
}

function fitSize(ctx, text, maxW, start, min, weight = 800) {
  let size = start;
  ctx.font = `${weight} ${size}px ${SERIF}`;
  while (ctx.measureText(text).width > maxW && size > min) {
    size *= 0.93;
    ctx.font = `${weight} ${size}px ${SERIF}`;
  }
  return size;
}

/** kind: 'title' | 'dialog' | 'scream' | 'end' */
function horrorCard(W, H, { kind, text }) {
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const ctx = c.getContext('2d');
  const u = W / 100, cx = W / 2, cy = H / 2;
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = '#fff';
  ctx.fillStyle = '#fff';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'center';

  if (kind !== 'scream') {
    const x = W * 0.07, y = W * 0.12;
    ctx.lineWidth = u * 0.45;
    roughRect(ctx, x, y, W - x * 2, H - y * 2, u * 0.7);
    ctx.lineWidth = u * 0.15;
    roughRect(ctx, x + u * 1.6, y + u * 1.6, W - (x + u * 1.6) * 2, H - (y + u * 1.6) * 2, u * 0.9);
    drips(ctx, x + u * 3, W - x - u * 3, y, H * 0.12, u * 0.7);
  }

  if (kind === 'dialog') {
    let size = u * 7.8;
    ctx.font = `800 ${size}px ${SERIF}`;
    let lines = wrapText(ctx, `“${text}”`, W * 0.6);
    while (lines.length > 6 && size > u * 4.5) {
      size *= 0.9;
      ctx.font = `800 ${size}px ${SERIF}`;
      lines = wrapText(ctx, `“${text}”`, W * 0.6);
    }
    const lh = size * 1.55;
    const top = cy - (lines.length - 1) * lh / 2;
    lines.forEach((l, i) => jagged(ctx, l, cx, top + i * lh, size));
  } else if (kind === 'scream') {
    const t = text || SCREAMS[0];
    let size = fitSize(ctx, t, W * 0.82, u * 24, u * 10);
    let lines = [t];
    if (size < u * 15 && [...t].length > 3) { // 너무 작아지면 두 줄로
      const ch = [...t], h = Math.ceil(ch.length / 2);
      lines = [ch.slice(0, h).join(''), ch.slice(h).join('')];
      size = Math.min(...lines.map(l => fitSize(ctx, l, W * 0.82, u * 26, u * 10)));
    }
    const lh = size * 1.1;
    const top = cy - (lines.length - 1) * lh / 2;
    cracks(ctx, cx, cy, size * 0.9 * Math.max(1, lines.length * 0.8), Math.hypot(W, H) / 2, 14);
    ctx.fillStyle = '#000';
    ctx.beginPath();
    ctx.ellipse(cx, cy, W * 0.46, lh * lines.length * 0.62, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fff';
    lines.forEach((l, i) => jagged(ctx, l, cx, top + i * lh, size, 800, 2));
  } else if (kind === 'title') {
    ctx.font = `700 ${u * 3.6}px ${SERIF}`;
    spaced(ctx, '無聲 FILM 提供', cx, H * 0.27, u * 1.2);
    let size = fitSize(ctx, text, W * 0.68, u * 11, u * 6);
    jagged(ctx, text, cx, cy - u * 2, size, 800, 1.4);
    ctx.font = `700 ${u * 3.8}px ${SERIF}`;
    spaced(ctx, `— ${WARNINGS[Math.floor(Math.random() * WARNINGS.length)]} —`, cx, H * 0.7, u * 0.4);
  } else {
    jagged(ctx, '끝', cx, cy - u * 4, u * 20, 800, 1.2);
    jagged(ctx, '…?', cx + u * 14, cy + u * 2, u * 9, 800, 1.5);
    ctx.font = `700 ${u * 3.6}px ${SERIF}`;
    spaced(ctx, 'THE END ?', cx, cy + u * 16, u * 1.4);
  }
  return c;
}

// ───────────────────────────── 로비카드

const LOBBY_THEME = {
  comedy: {
    paper: '#e8dbbd', light: 'rgba(255,250,235,A)', dark: 'rgba(90,60,30,A)', stain: '120,80,30',
    edge: 'rgba(80,50,20,0.45)', ink: '#2b1d12', text: '#2b1d12', when: '밤',
  },
  horror: {
    paper: '#100d0c', light: 'rgba(220,210,190,A)', dark: 'rgba(0,0,0,A)', stain: '110,10,5',
    edge: 'rgba(0,0,0,0.75)', ink: '#8e1a13', text: '#ddd2bf', when: '자정',
  },
};

/** 극장 로비에 걸리던 스틸 카드 */
export function composeLobby(photo, { title, date = new Date(), genre = 'comedy' }) {
  const W = 1080, H = 1620, u = W / 100;
  const th = LOBBY_THEME[genre] || LOBBY_THEME.comedy;
  const horror = genre === 'horror';
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const ctx = c.getContext('2d');

  // 종이
  ctx.fillStyle = th.paper;
  ctx.fillRect(0, 0, W, H);
  for (let i = 0; i < 9000; i++) {
    const light = Math.random() > 0.5;
    ctx.fillStyle = (light ? th.light : th.dark).replace('A', (Math.random() * (light ? (horror ? 0.08 : 0.25) : 0.12)).toFixed(3));
    ctx.fillRect(Math.random() * W, Math.random() * H, 1 + Math.random() * 2, 1 + Math.random() * 2);
  }
  for (let i = 0; i < 7; i++) {
    const x = Math.random() * W, y = Math.random() * H, r = 60 + Math.random() * 220;
    const g = ctx.createRadialGradient(x, y, r * 0.2, x, y, r);
    g.addColorStop(0, `rgba(${th.stain},${horror ? 0.12 : 0.07})`);
    g.addColorStop(1, `rgba(${th.stain},0)`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  }
  const edge = ctx.createRadialGradient(W / 2, H / 2, W * 0.45, W / 2, H / 2, W * 1.0);
  edge.addColorStop(0, 'rgba(0,0,0,0)');
  edge.addColorStop(1, th.edge);
  ctx.fillStyle = edge;
  ctx.fillRect(0, 0, W, H);

  // 테두리
  ctx.strokeStyle = th.ink;
  ctx.fillStyle = th.ink;
  if (horror) {
    ctx.lineWidth = 7;
    roughRect(ctx, 40, 40, W - 80, H - 80, 8);
    ctx.lineWidth = 2;
    roughRect(ctx, 58, 58, W - 116, H - 116, 8);
    drips(ctx, 70, W - 70, 40, 60, 6);
  } else {
    ctx.lineWidth = 7;
    ctx.strokeRect(40, 40, W - 80, H - 80);
    ctx.lineWidth = 2;
    ctx.strokeRect(58, 58, W - 116, H - 116);
    for (const [x, y] of [[58, 58], [W - 58, 58], [58, H - 58], [W - 58, H - 58]]) diamond(ctx, x, y, 14);
  }

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = th.text;
  ctx.font = `700 ${u * 2.8}px ${SERIF}`;
  spaced(ctx, '無聲 FILM 提供', W / 2, 120, u * 1.1);

  // 사진
  const px = 150, py = 170, pw = W - 300, ph = pw * 4 / 3;
  const sa = photo.width / photo.height, ta = pw / ph;
  let sw = photo.width, sh = photo.height;
  if (sa > ta) sw = sh * ta; else sh = sw / ta;
  ctx.drawImage(photo, (photo.width - sw) / 2, (photo.height - sh) / 2, sw, sh, px, py, pw, ph);
  ctx.strokeStyle = horror ? '#000' : th.ink;
  ctx.lineWidth = 10;
  ctx.strokeRect(px - 5, py - 5, pw + 10, ph + 10);
  ctx.strokeStyle = th.ink;
  ctx.lineWidth = 2;
  ctx.strokeRect(px - 22, py - 22, pw + 44, ph + 44);

  // 글자
  const ty = py + ph + 110;
  if (horror) {
    ctx.fillStyle = th.ink;
    jagged(ctx, title, W / 2, ty, fitSize(ctx, title, W * 0.78, u * 9, u * 4), 800, 1.3);
    ctx.fillStyle = th.text;
    ctx.font = `700 ${u * 3.4}px ${SERIF}`;
    spaced(ctx, WARNINGS[Math.floor(Math.random() * WARNINGS.length)], W / 2, ty + 80, u * 0.5);
  } else {
    fitSize(ctx, title, W * 0.78, u * 8, u * 4); // 글꼴 크기를 맞춰 둔다
    ctx.fillText(title, W / 2, ty);
    ornament(ctx, W / 2, ty + 72, W * 0.34, u * 1.8);
  }
  ctx.fillStyle = th.text;
  ctx.font = `400 ${u * 3.2}px ${SERIF}`;
  spaced(ctx, '주연  당신', W / 2, ty + (horror ? 134 : 128), u * 0.5);
  ctx.font = `700 ${u * 2.6}px ${SERIF}`;
  spaced(ctx, `${date.getMonth() + 1}월 ${date.getDate()}일 ${th.when} 상영`, W / 2, horror ? H - 96 : H - 112, u * 0.5);
  return c;
}
