// 핫딜 제목에서 쇼핑몰, 가격, 배송비, 용량/수량을 뽑아 단위가격을 계산한다.
// 예) "[11번가] 빙그레 아카페라 350ml 20입 (17,780원/무료)"
//   → mall 11번가, price 17780, ship 0, total 7000ml → 100ml당 254원

const NUM = '(\\d+(?:[.,]\\d+)?)';
const WEIGHT = { kg: 1000, g: 1, mg: 0.001, 키로: 1000, 그램: 1, 근: 600 };
const VOLUME = { l: 1000, ml: 1, 리터: 1000, cc: 1 };
const COUNT_UNITS = ['개입', '구', '개', '입', '팩', '봉', '봉지', '병', '캔', '포', '매', '알', '마리', '미', '장', '줄', '통', '박스', 'box', 'ea', '세트', '판', '컵', '인분', '롤', '캡슐', '스틱', '티백', '송이', '망', '단', '포기', '개씩'];

const toNum = s => Number(String(s).replace(/,/g, ''));

/** "(17,780원/무료)" 같은 가격 괄호와 쇼핑몰 꼬리표를 뺀 상품 이름 */
export function cleanName(title) {
  return title
    .replace(/^\s*\[[^\]]*\]\s*/, '')
    .replace(/\(([^()]*\d[\d,]*\s*원[^()]*)\)\s*$/, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function parseMall(title) {
  const m = title.match(/^\s*\[([^\]]+)\]/);
  return m ? m[1].trim() : null;
}

/** 가격과 배송비. 제목 끝 "(가격/배송)" 형식을 우선, 없으면 "...원" 중 마지막 값 */
export function parsePrice(title) {
  const paren = [...title.matchAll(/\(([^()]*)\)/g)].map(m => m[1]).reverse()
    .find(s => /\d[\d,]*\s*원/.test(s) || /^\s*[\d,]{3,}\s*\//.test(s));
  let price = null, ship = null;
  if (paren) {
    const [p, s = ''] = paren.split('/');
    const pm = p.match(/(\d[\d,]*)\s*원?/);
    if (pm) price = toNum(pm[1]);
    if (/무료|무배|free|^\s*0\s*원?\s*$/i.test(s)) ship = 0;
    else {
      const sm = s.match(/(\d[\d,]*)\s*원?/);
      if (sm) ship = toNum(sm[1]);
    }
  }
  if (price === null) {
    const all = [...title.matchAll(/(\d{1,3}(?:,\d{3})+|\d{3,})\s*원/g)];
    if (all.length) price = toNum(all[all.length - 1][1]);
  }
  if (price === null && /(\.\.\.|…)\s*$/.test(title)) {
    // 목록에서 잘린 제목: "(21,402..." "20개17,900..." → 쉼표가 있는 마지막 금액
    const all = [...title.matchAll(/(\d{1,3}(?:,\d{3})+)(?=\s*(?:원|\.\.\.|…|\/|\)))/g)];
    if (all.length) price = toNum(all[all.length - 1][1]);
  }
  if (ship === null && /무료\s*배송|무배|무료\)/.test(title)) ship = 0;
  if (price !== null && (price < 100 || price > 5_000_000)) price = null; // "12원" 같은 이벤트성/오인식 제외
  return { price, ship, total: price === null ? null : price + (ship || 0) };
}

/**
 * 용량과 수량.
 *  "350ml 20입", "2kg x 3", "100g*20팩", "30구", "2L 12병", "1.5kg"
 * @returns { kind: 'weight'|'volume'|'count', amount, perUnit, count } | null
 *   amount: 전체 g / ml / 개수
 */
export function parseQuantity(text) {
  // "18+18개", "10+10+10개", "3+2" → 합친 개수.  "A 10개 + B 10개" → 부분마다 따로 세서 더한다.
  let norm = text.replace(/\(([^()]*\d[\d,]*\s*원[^()]*)\)\s*$/, ' ');
  for (let i = 0; i < 5; i++) norm = norm.replace(/(\d+)\s*\+\s*(\d+)(?!\s*(?:kg|g|ml|l)\b)/i, (_, a, b) => String(+a + +b));
  const parts = norm.split(/\s+\+\s+|\s*\+\s*(?=[가-힣a-z])/i).filter(p => p.trim());
  if (parts.length > 1) {
    const qs = parts.map(parseOne);
    if (qs.every(q => q) && qs.every(q => q.kind === qs[0].kind)) {
      const amount = qs.reduce((a, q) => a + q.amount, 0);
      return { kind: qs[0].kind, amount, perUnit: qs[0].perUnit, count: qs.reduce((a, q) => a + q.count, 0) };
    }
  }
  return parseOne(norm);
}

function parseOne(text) {
  const t = text.replace(/\(([^()]*\d[\d,]*\s*원[^()]*)\)\s*$/, ' ').toLowerCase();
  const unitRe = new RegExp(`${NUM}\\s*(kg|mg|g|ml|l|cc|키로|그램|리터|근)(?![a-wyz가-힣])`, 'g'); // 'x'는 "2LX18"처럼 바로 붙을 수 있다
  const sizes = [...t.matchAll(unitRe)].map(m => {
    const v = toNum(m[1].replace(',', '.')), u = m[2];
    if (u in WEIGHT) return { kind: 'weight', size: v * WEIGHT[u], idx: m.index, end: m.index + m[0].length };
    return { kind: 'volume', size: v * VOLUME[u], idx: m.index, end: m.index + m[0].length };
  });

  // 곱하기 표기 "x 20", "*20", "× 20" 와 개수 표기 "20입", "30구", "12병".
  // "x 20팩"처럼 둘이 같은 숫자를 가리키면 한 번만 센다 (숫자 위치로 구분).
  const byPos = new Map();
  for (const m of t.matchAll(/[x×*]\s*(\d+)(?!\s*(?:kg|mg|g|ml|l|cc)(?![a-z]))/g)) {
    byPos.set(m.index + m[0].length - m[1].length, +m[1]);
  }
  const cntRe = new RegExp(`(\\d+)\\s*(${COUNT_UNITS.join('|')})(?![a-z])`, 'g');
  for (const m of t.matchAll(cntRe)) byPos.set(m.index, +m[1]);
  const first = sizes[0];
  // 크기 표기보다 앞에 있는 숫자(예: "2+1")는 개수로 보지 않는다
  const nums = [...byPos.entries()].filter(([pos]) => !first || pos > first.idx).map(([, n]) => n);
  let count = 1;
  for (const n of nums) if (n > 0 && n <= 1000) count *= n;
  if (count > 2000) count = 1; // 비정상 값

  if (first) {
    // 크기마다 "그 뒤에 붙은 개수"만 곱해서 총량 후보를 만들고 가장 큰 값을 쓴다.
    // "1kg (500g x 2)" → 1kg 와 500g×2 가 모두 1000g, "100g x 20팩" → 2000g
    const same = sizes.filter(s => s.kind === first.kind);
    const amount = Math.max(...same.map((sz, i) => {
      const next = same[i + 1] ? same[i + 1].idx : Infinity;
      const mul = [...byPos.entries()].filter(([pos]) => pos > sz.idx && pos < next).map(([, n]) => n)
        .filter(n => n > 0 && n <= 1000).reduce((a, b) => a * b, 1);
      return sz.size * (mul > 2000 ? 1 : mul);
    }));
    return { kind: first.kind, amount, perUnit: first.size, count: Math.round(amount / first.size) };
  }
  if (nums.length && count > 1) return { kind: 'count', amount: count, perUnit: 1, count };
  return null;
}

/** 단위가격: 무게는 100g당, 부피는 100ml당 (생수/음료 1L 이상이면 1L당), 개수는 개당 */
export function unitPrice(total, q) {
  if (!total || !q || !q.amount) return null;
  if (q.kind === 'weight') return { value: Math.round(total / q.amount * 100), label: '100g당' };
  if (q.kind === 'volume') {
    if (q.perUnit >= 1000) return { value: Math.round(total / q.amount * 1000), label: '1L당' };
    return { value: Math.round(total / q.amount * 100), label: '100ml당' };
  }
  return { value: Math.round(total / q.amount), label: '개당' };
}

export function parseDeal(title) {
  const mall = parseMall(title);
  const name = cleanName(title);
  const price = parsePrice(title);
  const qty = parseQuantity(name);
  return { mall, name, ...price, qty, unit: unitPrice(price.total, qty) };
}
