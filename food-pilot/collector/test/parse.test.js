import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseDeal, parseQuantity, parsePrice } from '../parse.js';
import { classify } from '../food.js';

const cases = [
  // [제목, 총가격, 수량 종류, 총량, 단위가격 라벨, 단위가격]
  ['[11번가] 빙그레 아카페라 350ml 20입 (17,780원/무료)', 17780, 'volume', 7000, '100ml당', 254],
  ['[쿠팡] 곰곰 무항생제 신선한 대란 30구 (8,900원/무료)', 8900, 'count', 30, '개당', 297],
  ['[G마켓] 하림 닭가슴살 100g x 20팩 (19,900원/무료)', 19900, 'weight', 2000, '100g당', 995],
  ['[11번가] 제주 삼다수 2L x 12병 (9,990원/무료)', 9990, 'volume', 24000, '1L당', 416],
  ['[네이버] 햇반 210g 36개 (29,800원/3,000원)', 32800, 'weight', 7560, '100g당', 434],
  ['[SSG] 국내산 한돈 삼겹살 1kg (500g x 2) (21,900원/무료)', 21900, 'weight', 1000, '100g당', 2190],
  ['[옥션] 해남 꿀고구마 5kg (12,900원/무료배송)', 12900, 'weight', 5000, '100g당', 258],
  ['[쿠팡] 신라면 120g*40개 (27,600원/무료)', 27600, 'weight', 4800, '100g당', 575],
  ['[토스] 스파클 2LX18병 (6900원/무료배송)', 6900, 'volume', 36000, '1L당', 192],
  ['[지마켓] 오뚜기밥 18+18개 (25,160원/무료)', 25160, 'count', 36, '개당', 699],
  ['[지마켓] 나쵸 치폴레 10개 + 도도한나쵸 치즈 10개 (20,720원/무료)', 20720, 'count', 20, '개당', 1036],
  ['[오늘의집] 빙그레 투게더 바닐라 오리지널 900ml 5개 (21,402...', 21402, 'volume', 4500, '100ml당', 476],
  ['[지마켓] 끌레도르 바 5종 10+10+10개 (30,990원/무료)', 30990, 'count', 30, '개당', 1033],
];

for (const [title, total, kind, amount, label, unit] of cases) {
  test(title, () => {
    const d = parseDeal(title);
    assert.equal(d.total, total, 'total');
    assert.equal(d.qty?.kind, kind, 'kind');
    assert.equal(d.qty?.amount, amount, 'amount');
    assert.equal(d.unit?.label, label, 'label');
    assert.equal(d.unit?.value, unit, 'unit');
  });
}

test('가격 없는 제목', () => {
  assert.equal(parsePrice('[이벤트] 오늘만 경품 응모').total, null);
});

test('이벤트성 초저가(12원)는 가격으로 보지 않음', () => {
  assert.equal(parsePrice('[네이버페이] 제주항공 12원').total, null);
});

test('수량 없는 상품', () => {
  assert.equal(parseQuantity('곰곰 국산 콩나물'), null);
});

test('식품 판별', () => {
  assert.equal(classify('[쿠팡] 곰곰 대란 30구 (8,900원/무료)', '음식').category, 'dairy');
  assert.equal(classify('[쿠팡] 하림 닭가슴살 100g x 20팩').item, '닭가슴살');
  assert.equal(classify('[11번가] 필립스 에어프라이어 (89,000원/무료)').food, false);
  assert.equal(classify('[쿠팡] 네스프레소 커피머신').food, false);
  assert.equal(classify('[G마켓] 로얄캐닌 고양이 사료 2kg').food, false);
  assert.equal(classify('[네이버] 무료배송 이벤트 배송비 쿠폰').food, false); // '무', '배' 오인 없음
  assert.equal(classify('[쿠팡] 나주 배 5kg (19,900원/무료)').item, '배'); // 한 글자는 단어 단위로만
  assert.equal(classify('[쿠팡] 제주 무 2개 (3,900원/무료)').item, '무');
  assert.equal(classify('[쿠팡] 배송 빠른 무선 충전기').food, false);
  assert.equal(classify('[11번가] 제로 콜라 게임 쿠폰', 'PC/가전').food, false);
  assert.equal(classify('[11번가] 정체불명 세트 (9,900원)', '음식').category, 'etc');
  assert.equal(classify('[쿠팡] 오리온초코파이 정, 468g, 1개', '음식').category, 'snack');
  assert.equal(classify('[롯데온] 매일 소화가잘되는우유 오리지날 190ml 48팩', '음식').item, '우유');
  assert.equal(classify('[네이버]유황먹인오리슬라이스 2kg (1kg x 2팩)', '음식').item, '오리고기');
  assert.equal(classify('[롯데온] 스윙칩 볶음고추장 10개 + 썬 핫 10개', '음식').category, 'snack');
  assert.equal(classify('[롯데온] 아몬드브리즈 6종 190ml 24개', '음식').category, 'drink');
  assert.equal(classify('[GS샵] 센소다인 오리지날 플러스 5개', '생활용품').food, false);
  assert.equal(classify('[지마켓] 도루코 페이스 6 면도기 풀세트 (23,540원/무', '생활용품').food, false);
  assert.equal(classify('[버거킹] 와퍼 4900원 (12/14~20)', '음식').category, 'out');
  assert.equal(classify('[배달의민족] 맘스터치 8천원 할인 쿠폰', '음식').category, 'out');
});
