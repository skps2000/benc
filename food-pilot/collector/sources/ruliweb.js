// 루리웹 핫딜 게시판 (https://bbs.ruliweb.com/market/board/1020)
//
// 수집 원칙 (POLICY.md 참고)
// - 공식 RSS를 우선 사용하고, 과거 글은 robots.txt가 허용하는 목록 페이지(page=)만 읽는다.
//   robots.txt가 막은 cate=, view=, search_* 등의 주소는 쓰지 않는다.
// - 제목, 출처 카테고리, 시간, 원문 링크만 가져온다. 작성자, 본문, 이미지는 가져오지 않는다.
// - 요청 사이에 충분한 간격을 둔다.

const BOARD = 'https://bbs.ruliweb.com/market/board/1020';
export const SOURCE = { id: 'ruliweb', name: '루리웹', board: BOARD };

const decode = s => s
  .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
  .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
  .replace(/&quot;/g, '"').replace(/&#039;|&#39;/g, "'")
  .replace(/\s+/g, ' ').trim();

const tag = (xml, name) => {
  const m = xml.match(new RegExp(`<${name}>([\\s\\S]*?)</${name}>`));
  return m ? decode(m[1]) : '';
};

/** 최신 글 (공식 RSS) */
export async function fetchLatest(get) {
  const xml = await get(`${BOARD}/rss`);
  return [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].map(([, it]) => {
    const url = tag(it, 'link').replace(/\?$/, '');
    const postId = (url.match(/read\/(\d+)/) || [])[1];
    return {
      postId,
      url,
      title: tag(it, 'title'),
      sourceCategory: tag(it, 'category'),
      postedAt: new Date(tag(it, 'pubDate')).toISOString(),
    };
  }).filter(d => d.postId && d.title);
}

/** "15:57" → 오늘, "26.12.15" → 날짜 (한국 시간 기준) */
function parseListTime(s, now = new Date()) {
  s = s.trim();
  const kst = new Date(now.getTime() + 9 * 3600e3);
  let m = s.match(/^(\d{1,2}):(\d{2})$/);
  if (m) {
    const d = new Date(Date.UTC(kst.getUTCFullYear(), kst.getUTCMonth(), kst.getUTCDate(), +m[1] - 9, +m[2]));
    return d.toISOString();
  }
  m = s.match(/^(\d{2,4})\.(\d{1,2})\.(\d{1,2})$/);
  if (m) {
    const y = m[1].length === 2 ? 2000 + +m[1] : +m[1];
    return new Date(Date.UTC(y, +m[2] - 1, +m[3], 12 - 9)).toISOString(); // 시간을 모르면 정오로
  }
  return null;
}

/** 과거 글 (목록 페이지). robots.txt 허용 범위: /market/board/1020?page=N */
export async function fetchPage(get, page) {
  const html = await get(`${BOARD}?page=${page}`);
  const rows = html.split('<tr class="table_body blocktarget">').slice(1);
  return rows.map(row => {
    const id = (row.match(/<td class="id">\s*(\d+)/) || [])[1];
    const cat = (row.match(/<td class="divsn[^"]*">[\s\S]*?>([^<]+)<\/a>/) || [])[1];
    const a = row.match(/<a class="subject_link[^"]*" href="([^"]+)">([\s\S]*?)<(?:i|span|\/a)/);
    const time = (row.match(/<td class="time">\s*([^<]+?)\s*<\/td>/) || [])[1];
    if (!id || !a) return null;
    return {
      postId: id,
      url: `${BOARD}/read/${id}`,
      title: decode(a[2]),
      sourceCategory: cat ? decode(cat) : '',
      postedAt: time ? parseListTime(time) : null,
    };
  }).filter(Boolean);
}
