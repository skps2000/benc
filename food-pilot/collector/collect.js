// 수집기: 출처에서 글 목록을 받아 → 식품만 고르고 → 가격/용량/단위가격을 계산해 → data/deals.json 에 합친다.
//
//   npm run collect              최신 글 (RSS)
//   npm run backfill             과거 글 10페이지까지 (초기 데이터)
//   node collector/collect.js --pages 3
//
// 네트워크: Node 내장 fetch가 프록시를 쓰도록 NODE_USE_ENV_PROXY=1 로 실행한다 (package.json 스크립트에 포함).

import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { classify, CATEGORIES } from './food.js';
import { parseDeal } from './parse.js';
import * as ruliweb from './sources/ruliweb.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DATA = join(ROOT, 'data', 'deals.json');
const DELAY_MS = 5000; // 요청 간격
const UA = 'food-deal-pilot/0.1 (personal non-commercial pilot; title+link only)';

const sleep = ms => new Promise(r => setTimeout(r, ms));
const args = process.argv.slice(2);
const pages = Number(args[args.indexOf('--pages') + 1]) || 0;

let lastRequest = 0;
async function get(url) {
  const wait = lastRequest + DELAY_MS - Date.now();
  if (wait > 0) await sleep(wait);
  lastRequest = Date.now();
  const res = await fetch(url, { headers: { 'User-Agent': UA, 'Accept-Language': 'ko' } });
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  return res.text();
}

async function load() {
  try { return JSON.parse(await readFile(DATA, 'utf8')); }
  catch { return { updatedAt: null, sources: {}, deals: [] }; }
}

const titleScore = t => (t || '').length - (/(\.\.\.|…)\s*$/.test(t || '') ? 1000 : 0);

const ENDED = /품절|종료|마감|끝났|sold\s*out/i;

const decode = t => (t || '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'");

function toDeal(src, raw, now) {
  raw = { ...raw, title: decode(raw.title) };
  const c = classify(raw.title, raw.sourceCategory);
  if (!c.food) return null;
  const p = parseDeal(raw.title);
  return {
    id: `${src.id}:${raw.postId}`,
    source: src.id,
    sourceName: src.name,
    url: raw.url,
    title: raw.title,
    sourceCategory: raw.sourceCategory,
    postedAt: raw.postedAt,
    collectedAt: now,
    category: c.category,
    item: c.item,
    reason: c.reason,
    mall: p.mall,
    name: p.name,
    price: p.price,
    ship: p.ship,
    total: p.total,
    qty: p.qty,
    unit: p.unit,
    ended: ENDED.test(raw.title),
  };
}

/** 같은 품목·같은 단위끼리 비교해서 판단 배지를 붙인다 */
function addBadges(deals) {
  const groups = new Map();
  for (const d of deals) {
    if (!d.item || !d.unit) continue;
    const k = `${d.item}|${d.unit.label}`;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(d);
  }
  for (const d of deals) d.compare = null;
  for (const list of groups.values()) {
    if (list.length < 3) continue; // 비교 대상이 너무 적으면 판단하지 않는다
    const vals = list.map(d => d.unit.value).sort((a, b) => a - b);
    const median = vals[Math.floor(vals.length / 2)];
    for (const d of list) {
      const rank = vals.filter(v => v < d.unit.value).length; // 나보다 싼 딜 수
      const pct = Math.round((1 - d.unit.value / median) * 100);
      let badge = null;
      if (rank === 0) badge = 'lowest';
      else if (rank / vals.length <= 0.25) badge = 'cheap';
      else if (pct <= -20) badge = 'pricey';
      d.compare = { n: list.length, median, pct, badge };
    }
  }
}

async function main() {
  const now = new Date().toISOString();
  const db = await load();
  const byId = new Map(db.deals.map(d => [d.id, d]));
  let seen = 0, food = 0, added = 0;

  const raws = [];
  try {
    raws.push(...await ruliweb.fetchLatest(get));
  } catch (e) { console.error('RSS 실패:', e.message); }
  for (let p = 1; p <= pages; p++) {
    try {
      const rows = await ruliweb.fetchPage(get, p);
      raws.push(...rows);
      console.log(`목록 ${p}페이지: ${rows.length}건`);
    } catch (e) { console.error(`목록 ${p}페이지 실패:`, e.message); break; }
  }

  // 목록 제목은 "..."로 잘리고 RSS 제목은 온전하다. 같은 글이면 더 온전한 제목을 쓴다.
  const best = new Map();
  for (const raw of raws) {
    const k = raw.postId, cur = best.get(k);
    if (!cur || titleScore(raw.title) > titleScore(cur.title)) best.set(k, { ...cur, ...raw, sourceCategory: raw.sourceCategory || cur?.sourceCategory });
  }
  for (const raw of best.values()) {
    const prev = byId.get(`${ruliweb.SOURCE.id}:${raw.postId}`);
    if (prev && titleScore(prev.title) > titleScore(raw.title)) raw.title = prev.title;
  }

  // 분류·파싱 규칙이 바뀌었을 수 있으니 저장된 딜도 다시 판단한다 (식품이 아니게 된 것은 뺀다)
  for (const [id, d] of byId) {
    const again = toDeal(ruliweb.SOURCE, { ...d, postId: id.split(':')[1] }, d.collectedAt);
    if (!again) { byId.delete(id); continue; }
    byId.set(id, { ...again, collectedAt: d.collectedAt, ended: d.ended || again.ended });
  }

  for (const raw of best.values()) {
    seen++;
    const d = toDeal(ruliweb.SOURCE, raw, now);
    if (!d) continue;
    food++;
    const prev = byId.get(d.id);
    if (prev) {
      // 제목이 바뀌었을 수 있다 (예: [종료] 추가). 처음 본 시각은 유지.
      Object.assign(prev, { ...d, collectedAt: prev.collectedAt, postedAt: prev.postedAt || d.postedAt, ended: prev.ended || d.ended });
    } else {
      byId.set(d.id, d);
      added++;
    }
  }

  const deals = [...byId.values()].sort((a, b) => (b.postedAt || '').localeCompare(a.postedAt || ''));
  addBadges(deals);
  const out = {
    updatedAt: now,
    categories: CATEGORIES,
    sources: { ruliweb: { name: ruliweb.SOURCE.name, url: ruliweb.SOURCE.board } },
    deals,
  };
  await mkdir(dirname(DATA), { recursive: true });
  await writeFile(DATA, JSON.stringify(out, null, 1));
  const withUnit = deals.filter(d => d.unit).length;
  console.log(`글 ${seen}건 중 식품 ${food}건, 새로 추가 ${added}건 → 총 ${deals.length}건 (단위가격 계산 ${withUnit}건)`);
}

main().catch(e => { console.error(e); process.exit(1); });
