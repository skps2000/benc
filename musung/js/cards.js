// 無聲 — 자막 카드(인터타이틀)와 로비카드
// 카드는 깨끗한 흑백으로만 그리고, 질감과 색은 필름 렌더러가 입힌다.

export const SERIF = '"Nanum Myeongjo", "Noto Serif KR", "AppleMyungjo", "Batang", serif';

const TITLES = [
  '도시의 오후', '모자 쓴 신사', '길 잃은 우산', '공장의 아침', '달빛 세탁소',
  '전차를 놓친 사나이', '종이 꽃다발', '시계탑 아래서', '빵집 앞의 소동', '비 오는 날의 구두',
];
export const randomTitle = () => TITLES[Math.floor(Math.random() * TITLES.length)];

const sleep = ms => new Promise(r => setTimeout(r, ms));

/** 카드에 들어갈 글자의 웹폰트 조각을 미리 받아둔다 (한글 폰트는 글자 범위별로 나뉘어 있음) */
export async function loadFonts(texts = []) {
  if (!document.fonts || !document.fonts.load) return;
  const sample = texts.join('') + '無聲提供끝주연당신밤상영월일0123456789THEEND“”';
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
export function cardCanvas(W, H, { kind, text = '' }) {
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

/** 극장 로비에 걸리던 스틸 카드 */
export function composeLobby(photo, { title, date = new Date() }) {
  const W = 1080, H = 1620, u = W / 100;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const ctx = c.getContext('2d');
  const ink = '#2b1d12';

  // 종이
  ctx.fillStyle = '#e8dbbd';
  ctx.fillRect(0, 0, W, H);
  for (let i = 0; i < 9000; i++) {
    const v = Math.random();
    ctx.fillStyle = v > 0.5 ? `rgba(255,250,235,${Math.random() * 0.25})` : `rgba(90,60,30,${Math.random() * 0.12})`;
    ctx.fillRect(Math.random() * W, Math.random() * H, 1 + Math.random() * 2, 1 + Math.random() * 2);
  }
  for (let i = 0; i < 7; i++) {
    const x = Math.random() * W, y = Math.random() * H, r = 60 + Math.random() * 220;
    const g = ctx.createRadialGradient(x, y, r * 0.2, x, y, r);
    g.addColorStop(0, 'rgba(120,80,30,0.07)');
    g.addColorStop(1, 'rgba(120,80,30,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  }
  const edge = ctx.createRadialGradient(W / 2, H / 2, W * 0.45, W / 2, H / 2, W * 1.0);
  edge.addColorStop(0, 'rgba(80,50,20,0)');
  edge.addColorStop(1, 'rgba(80,50,20,0.45)');
  ctx.fillStyle = edge;
  ctx.fillRect(0, 0, W, H);

  // 테두리
  ctx.strokeStyle = ink;
  ctx.fillStyle = ink;
  ctx.lineWidth = 7;
  ctx.strokeRect(40, 40, W - 80, H - 80);
  ctx.lineWidth = 2;
  ctx.strokeRect(58, 58, W - 116, H - 116);
  for (const [x, y] of [[58, 58], [W - 58, 58], [58, H - 58], [W - 58, H - 58]]) diamond(ctx, x, y, 14);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `700 ${u * 2.8}px ${SERIF}`;
  spaced(ctx, '無聲 FILM 提供', W / 2, 120, u * 1.1);

  // 사진
  const px = 150, py = 170, pw = W - 300, ph = pw * 4 / 3;
  const sa = photo.width / photo.height, ta = pw / ph;
  let sw = photo.width, sh = photo.height;
  if (sa > ta) sw = sh * ta; else sh = sw / ta;
  ctx.drawImage(photo, (photo.width - sw) / 2, (photo.height - sh) / 2, sw, sh, px, py, pw, ph);
  ctx.lineWidth = 10;
  ctx.strokeRect(px - 5, py - 5, pw + 10, ph + 10);
  ctx.lineWidth = 2;
  ctx.strokeRect(px - 22, py - 22, pw + 44, ph + 44);

  // 글자
  const ty = py + ph + 110;
  let size = u * 8;
  ctx.font = `800 ${size}px ${SERIF}`;
  while (ctx.measureText(title).width > W * 0.78 && size > u * 4) {
    size *= 0.92;
    ctx.font = `800 ${size}px ${SERIF}`;
  }
  ctx.fillText(title, W / 2, ty);
  ornament(ctx, W / 2, ty + 72, W * 0.34, u * 1.8);
  ctx.font = `400 ${u * 3.2}px ${SERIF}`;
  spaced(ctx, '주연  당신', W / 2, ty + 128, u * 0.5);
  ctx.font = `700 ${u * 2.6}px ${SERIF}`;
  spaced(ctx, `${date.getMonth() + 1}월 ${date.getDate()}일 밤 상영`, W / 2, H - 112, u * 0.5);
  return c;
}
