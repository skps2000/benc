// 끼니 — data/deals.json 을 읽어서 보여주기만 한다. 서버 없음.
const $ = s => document.querySelector(s);
const won = n => n == null ? '' : n.toLocaleString('ko-KR') + '원';
const BADGE = { lowest: '최근 최저', cheap: '싼 편', pricey: '비싼 편' };

const state = { mode: 'grocery', cat: 'all', sort: 'recent', q: '' };
let data = { deals: [], categories: [], sources: {} };

function ago(iso) {
  if (!iso) return '';
  const m = Math.round((Date.now() - new Date(iso)) / 60000);
  if (m < 1) return '방금';
  if (m < 60) return `${m}분 전`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h}시간 전`;
  const d = Math.round(h / 24);
  return d < 7 ? `${d}일 전` : new Date(iso).toLocaleDateString('ko-KR', { month: 'numeric', day: 'numeric' });
}

const catOf = id => data.categories.find(c => c.id === id) || { name: '기타', icon: '🍽️' };
const inMode = d => state.mode === 'out' ? d.category === 'out' : d.category !== 'out';

function filtered() {
  const q = state.q.trim().toLowerCase();
  let list = data.deals.filter(inMode);
  if (state.cat !== 'all') list = list.filter(d => d.category === state.cat);
  if (q) list = list.filter(d => (d.title + ' ' + (d.item || '')).toLowerCase().includes(q));
  if (state.sort === 'unit') {
    // 단위가격은 같은 단위끼리만 의미가 있다: 단위 → 값 순, 단위가 없는 것은 뒤로
    list = [...list].sort((a, b) => {
      if (!a.unit || !b.unit) return (a.unit ? -1 : 0) + (b.unit ? 1 : 0);
      return a.unit.label.localeCompare(b.unit.label) || a.unit.value - b.unit.value;
    });
  }
  return list;
}

function renderChips() {
  const base = data.deals.filter(inMode);
  const counts = {};
  for (const d of base) counts[d.category] = (counts[d.category] || 0) + 1;
  const cats = state.mode === 'out' ? [] : data.categories.filter(c => c.id !== 'out' && counts[c.id]);
  const chips = [{ id: 'all', name: '전체', icon: '' }, ...cats];
  $('#chips').hidden = state.mode === 'out';
  $('#chips').innerHTML = chips.map(c =>
    `<button class="chip" data-cat="${c.id}" aria-pressed="${state.cat === c.id}">${c.icon ? c.icon + ' ' : ''}${c.name}<span class="n">${c.id === 'all' ? base.length : counts[c.id]}</span></button>`
  ).join('');
}

function row(d) {
  const c = catOf(d.category);
  const title = esc(d.name || d.title);
  const meta = [d.mall, ago(d.postedAt), d.item && d.item !== d.name ? d.item : null].filter(Boolean).map(esc).join(' · ');
  const total = d.total != null
    ? `<div class="total">${won(d.total)}</div>`
    : `<div class="total none">원문 확인</div>`;
  const unit = d.unit ? `<div class="unit">${d.unit.label} ${won(d.unit.value)}</div>` : '';
  const badge = d.compare?.badge
    ? `<span class="badge ${d.compare.badge}" title="같은 품목 ${d.compare.n}건 중앙값 ${won(d.compare.median)} 대비">${BADGE[d.compare.badge]}</span>` : '';
  return `<li class="row${d.ended ? ' ended' : ''}"><a href="${esc(d.url)}" target="_blank" rel="noopener noreferrer">
    <span class="icon" aria-hidden="true">${c.icon}</span>
    <span class="main"><span class="name">${title}</span><div class="meta">${meta}</div></span>
    <span class="price">${total}${unit}${badge}</span></a></li>`;
}

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
}

function render() {
  renderChips();
  const list = filtered();
  $('#list').innerHTML = list.map(row).join('');
  $('#empty').hidden = list.length > 0;
  $('#count').textContent = `${list.length}건`;
  for (const b of document.querySelectorAll('#mode button')) b.setAttribute('aria-selected', b.dataset.mode === state.mode);
  for (const b of document.querySelectorAll('.sort button')) b.setAttribute('aria-pressed', b.dataset.sort === state.sort);
}

$('#mode').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  state.mode = b.dataset.mode; state.cat = 'all'; render();
});
$('#chips').addEventListener('click', e => {
  const b = e.target.closest('.chip'); if (!b) return;
  state.cat = b.dataset.cat; render();
});
document.querySelector('.sort').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  state.sort = b.dataset.sort; render();
});
$('#q').addEventListener('input', e => { state.q = e.target.value; render(); });

const nav = $('#nav');
const onScroll = () => nav.classList.toggle('scrolled', scrollY > 40);
addEventListener('scroll', onScroll, { passive: true }); onScroll();

async function load() {
  try {
    const res = await fetch('../data/deals.json', { cache: 'no-cache' });
    data = await res.json();
    $('#updated').textContent = data.updatedAt ? `${ago(data.updatedAt)} 업데이트` : '';
    $('#sources').innerHTML = '출처: ' + Object.values(data.sources || {})
      .map(s => `<a href="${esc(s.url)}" target="_blank" rel="noopener noreferrer">${esc(s.name)} 핫딜 게시판</a>`).join(', ');
  } catch {
    $('#updated').textContent = '데이터를 불러오지 못했어요';
  }
  render();
}
load();
