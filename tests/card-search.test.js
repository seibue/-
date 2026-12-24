/**
 * js/card-search.js — 카드 검색 규칙 테스트
 * 앞부분은 작은 고정 데이터로 규칙을, 뒷부분은 실제 카탈로그로 회귀를 확인한다.
 */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const { createCatalog } = require("../js/catalog.js");
const { createCardSearch, createDefaultCardFilters, toggleFilterValue, activeFilterCount } = require("../js/card-search.js");

const cardTypeLabels = { digimon: "디지몬", option: "옵션", tamer: "테이머", digiEgg: "디지타마", other: "기타" };
const colorLabels = { red: "레드", blue: "블루", yellow: "옐로", green: "그린", black: "블랙", purple: "퍼플", white: "화이트" };
const { normalizeCatalogCard } = createCatalog({ cardTypeLabels });

function searchOver(cards, effects = {}, sets = {}) {
  const api = createCardSearch({
    CARD_CATALOG: cards.map(normalizeCatalogCard),
    CARD_SETS: sets,
    KOREAN_CARD_EFFECTS: effects,
    cardTypeLabel: (type) => cardTypeLabels[type],
    colorLabel: (color) => colorLabels[color] || "",
  });
  const find = (query, filters = {}) =>
    api.searchCards({ query, filters: { ...createDefaultCardFilters(), ...filters } }).map((card) => card.no);
  return { ...api, find };
}

const SETS = { BT1: "NEW EVOLUTION", BT13: "vs 로얄 나이츠", BT21: "WORLD CONVERGENCE", ST7: "듀크몬", LM9: "DISTANCIA CERO", P: "프로모션" };
const CARDS = [
  { no: "BT21-030", lv: "4", name: "가루몬", type: "digimon", color: "blue", rarity: "C", attribute: "데이터종", form: "짐승형", cost: "5", dp: "5000", jp: "ガルルモン" },
  { no: "BT21-084", lv: "6", name: "듀크몬", type: "digimon", color: "red", color2: "purple", rarity: "SR", attribute: "바이러스종", form: "성기사형,로얄 나이츠", cost: "12", dp: "11000", jp: "デュークモン" },
  { no: "BT2-100", lv: "", name: "피노키해머", type: "option", color: "green", rarity: "R", cost: "3" },
  { no: "BT13-020", lv: "3", name: "길몬", type: "digimon", color: "red", rarity: "C", attribute: "바이러스종", form: "파충류형", cost: "3", dp: "2000", jp: "ギルモン" },
  { no: "BT1-010", lv: "3", name: "아구몬", type: "digimon", color: "red", rarity: "C", attribute: "백신종", form: "공룡형", cost: "3", dp: "2000", jp: "アグモン" },
  { no: "BT1-084", lv: "7", name: "오메가몬", type: "digimon", color: "white", rarity: "SEC", attribute: "백신종", form: "성기사형,로얄 나이츠", cost: "15", dp: "15000", jp: "オメガモン" },
  { no: "BT17-078", lv: "7", name: "오메가몬 ACE", type: "digimon", color: "white", rarity: "SR", cost: "7", dp: "15000", jp: "オメガモンACE" },
  { no: "BT24-035", lv: "4", name: "가트몬", type: "digimon", color: "yellow", rarity: "U", cost: "4", dp: "4000", jp: "テイルモン" },
  { no: "EX12-042", lv: "4", name: "테일몬", type: "digimon", color: "yellow", rarity: "U", cost: "4", dp: "4000", jp: "テイルモン" },
  { no: "BT27-010", lv: "3", name: "アグモン", type: "digimon", color: "red", rarity: "C", cost: "3", dp: "3000" },
  { no: "BT23-016", lv: "4", name: "콰광몬", type: "digimon", color: "red", rarity: "C", cost: "4", dp: "5000", jp: "パンチモン", aka: "펀치몬" },
  { no: "ST7-01", lv: "2", name: "기기몬", type: "digiEgg", color: "red", rarity: "U", jp: "ギギモン" },
  { no: "LM-066", lv: "6", name: "제퍼가몬", type: "digimon", color: "green", rarity: "U", dualCost: "6", dp: "13000", jp: "ゼファーガモン", set: "LM9" },
  { no: "P-035", lv: "", name: "레드・메모리 부스트!!", type: "option", color: "red", rarity: "P", cost: "4" },
];
const EFFECTS = {
  "BT21-030": { mainEffect: "≪블로커≫" },
  "BT21-084": { mainEffect: "【등장 시】 DP 12000 이하인 상대 디지몬 1마리를 소멸시킨다.", sourceEffect: "" },
  "BT2-100": { mainEffect: "「오메가몬」이 있으면 코스트 3 이하인 디지몬을 레스트시킨다." },
  "BT13-020": { mainEffect: "메모리를 +2 한다. 코스트 13", sourceEffect: "【어택 시】 카드를 1장 드로우한다." },
  "BT1-010": { sourceEffect: "【자신의 턴】 이 디지몬은 ≪돌진≫을 얻는다. ≪관통≫" },
  "BT24-035": { mainEffect: "이 디지몬은 ≪돌진≫ ≪관통≫을 얻는다." },
  "P-035": { mainEffect: "자신의 덱 위에서 4장을 오픈한다." },
};
const { find, searchCards, setGroups, costOptions, dpOptions, formOptions, setLabel } = searchOver(CARDS, EFFECTS, SETS);

test("띄어쓰기로 나눈 단어가 모두 맞는 카드만 찾는다", () => {
  assert.deepEqual(find("레드 디지타마"), ["ST7-01"]);
  assert.deepEqual(find("bt21 블로커"), ["BT21-030"]);
  assert.deepEqual(find("듀크몬 블루"), []);
  // 두 번째 색도 찾고, 우리말 색 이름도 받는다
  assert.deepEqual(find("퍼플 듀크몬"), ["BT21-084"]);
  assert.deepEqual(find("보라 듀크몬"), ["BT21-084"]);
  assert.deepEqual(find("초록 옵션 카드"), ["BT2-100"]);
});

test("번호 검색은 세트 코드 경계를 지킨다", () => {
  assert.deepEqual(find("bt21"), ["BT21-030", "BT21-084"]); // BT2-1xx 는 제외
  assert.deepEqual(find("bt2-1"), ["BT2-100"]);
  assert.deepEqual(find("BT1-"), ["BT1-010", "BT1-084"]);
  assert.deepEqual(find("bt1").slice(0, 2), ["BT1-010", "BT1-084"]); // BT1 이 BT13, BT17 보다 먼저
  assert.deepEqual(find("bt01"), ["BT1-010", "BT1-084"]);
  for (const typed of ["bt1 084", "BT1-084", "bt1084"]) assert.deepEqual(find(typed), ["BT1-084"]);
  assert.deepEqual(find("084"), ["BT21-084", "BT1-084"]);
  assert.deepEqual(find("lm-09"), ["LM-066"]); // 번호로 알 수 없는 수록 제품
});

test("이름은 일본어, 예전 번역, 같은 디지몬의 다른 표기로도 찾는다", () => {
  assert.deepEqual(find("オメガモン"), ["BT1-084", "BT17-078"]);
  assert.deepEqual(find("펀치몬"), ["BT23-016"]);
  assert.deepEqual(find("테일몬"), ["BT24-035", "EX12-042"]);
  // 한글 이름이 아직 없는 일본 선행 카드
  assert.deepEqual(find("아구몬"), ["BT1-010", "BT27-010"]);
  // ACE 표기가 일반 카드로 번지지 않는다
  assert.deepEqual(find("오메가몬 ACE"), ["BT17-078"]);
  assert.deepEqual(find("ｏｍｅｇａ"), []);
});

test("초성으로 찾고, 치다 만 낱자는 무시한다", () => {
  assert.deepEqual(find("ㅇㅁㄱㅁ"), ["BT1-084", "BT17-078"]);
  assert.deepEqual(find("ㅇㄱㅁ 레드"), ["BT1-010", "BT27-010"]);
  assert.deepEqual(find("오메가ㅁ"), find("오메가"));
  assert.deepEqual(find("ㅇ"), []);
});

test("레벨, 코스트, 레어도, 속성, 유형을 검색어로 쓸 수 있다", () => {
  for (const typed of ["lv7", "Lv.7", "lv 7", "레벨 7", "7렙"]) assert.deepEqual(find(typed), ["BT1-084", "BT17-078"], typed);
  assert.deepEqual(find("lv6 로얄 나이츠"), ["BT21-084"]);
  assert.deepEqual(find("6코"), ["LM-066"]); // 듀얼 카드는 옵션으로 쓸 때의 코스트
  assert.deepEqual(find("SEC 백신종"), ["BT1-084"]);
});

test("숫자는 앞 단어 가까이에 나올 때만 맞다고 본다", () => {
  assert.deepEqual(find("코스트 3"), ["BT2-100"]); // "코스트 13" 은 아니다
  assert.deepEqual(find("메모리 2"), ["BT13-020"]); // "메모리를 +2"
  assert.deepEqual(find("dp 12000"), ["BT21-084"]);
  assert.deepEqual(find("1장 드로우"), ["BT13-020"]);
});

test("제품 이름은 통째로 쳤을 때 그 제품의 카드만 고른다", () => {
  assert.deepEqual(find("WORLD CONVERGENCE 블로커"), ["BT21-030"]);
  assert.deepEqual(find("vs 로얄 나이츠"), ["BT13-020"]);
  // 일부만 치면 유형으로 본다. 제품 "vs 로얄 나이츠"의 길몬은 나오지 않는다
  assert.deepEqual(find("로얄 나이츠"), ["BT21-084", "BT1-084"]);
  // 카드 이름과 같은 제품(스타트 덱 "듀크몬")은 이름으로만 찾는다
  assert.deepEqual(find("듀크몬"), ["BT21-084"]);
  // 맞는 카드가 없으면 치다 만 제품 이름으로 본다
  assert.deepEqual(find("distan"), ["LM-066"]);
  assert.deepEqual(find("프로모션 레드"), ["P-035"]);
});

test("기본 순서에서는 이름, 카드 정보, 효과 순으로 정확한 카드가 먼저다", () => {
  // 카탈로그 순서로는 BT2-100(효과에서 언급)이 먼저지만 이름이 맞는 카드가 앞선다
  assert.deepEqual(find("오메가몬"), ["BT1-084", "BT17-078", "BT2-100"]);
  // 효과에 문구가 그대로 이어진 카드가 따로 흩어진 카드보다 먼저다
  assert.deepEqual(find("돌진 관통"), ["BT24-035", "BT1-010"]);
  // 정렬을 직접 고르면 그 순서를 그대로 따른다
  assert.deepEqual(find("오메가몬", { sort: "number" }), ["BT1-084", "BT2-100", "BT17-078"]);
  assert.deepEqual(find("오메가몬", { sort: "latest" }), ["BT17-078", "BT2-100", "BT1-084"]);
});

test("상세 조건: 여러 값은 하나라도, 여러 조건은 모두 맞아야 한다", () => {
  assert.deepEqual(find("", { colors: ["blue", "purple"] }), ["BT21-030", "BT21-084"]);
  assert.deepEqual(find("", { levels: ["7"], rarity: "SEC" }), ["BT1-084"]);
  assert.deepEqual(find("", { form: "로얄", attributes: ["바이러스종"] }), ["BT21-084"]);
  assert.deepEqual(find("", { set: "BT21" }), ["BT21-030", "BT21-084"]);
  assert.deepEqual(find("", { set: "LM" }), ["LM-066"]);
  assert.deepEqual(find("", { set: "LM9" }), ["LM-066"]);
  assert.equal(find("", { set: "BT" }).length, CARDS.filter((card) => card.no.startsWith("BT")).length);
  assert.deepEqual(find("", { type: "option", costMax: "3" }), ["BT2-100"]);
  assert.deepEqual(find("", { costMin: "12" }), ["BT21-084", "BT1-084"]);
  assert.deepEqual(find("", { dpMin: "13000", dpMax: "11000" }), ["BT21-084", "LM-066"]); // 거꾸로 골라도 된다
  assert.ok(!find("", { costMin: "0" }).includes("ST7-01")); // 코스트가 없는 카드는 빠진다
});

test("같은 조건이면 결과를 다시 계산하지 않는다", () => {
  const request = () => ({ query: "아구몬", filters: createDefaultCardFilters() });
  assert.equal(searchCards(request()), searchCards(request()));
});

test("선택지: 세트는 계열별 최신순, 코스트와 DP는 숫자순, 유형은 많은 순", () => {
  assert.deepEqual(setGroups().map((group) => group.series), ["BT", "EX", "LM", "P", "ST"]);
  assert.deepEqual(setGroups()[0].sets.slice(0, 2), [{ code: "BT27", name: "" }, { code: "BT24", name: "" }]);
  assert.deepEqual(setGroups()[3], { series: "P", name: "프로모션", sets: [] });
  assert.deepEqual(costOptions(), ["3", "4", "5", "6", "7", "12", "15"]);
  assert.deepEqual(dpOptions().slice(0, 3), ["2000", "3000", "4000"]);
  assert.deepEqual(formOptions().slice(0, 2), ["성기사형", "로얄 나이츠"]);
  assert.equal(setLabel(normalizeCatalogCard(CARDS[1])), "BT21 WORLD CONVERGENCE");
  assert.equal(setLabel(normalizeCatalogCard(CARDS[9])), "BT27");
});

test("필터 기본값, 켜고 끄기, 개수", () => {
  const filters = createDefaultCardFilters();
  assert.equal(activeFilterCount(filters), 0);
  const red = toggleFilterValue(filters, "colors", "red");
  assert.deepEqual(red.colors, ["red"]);
  assert.deepEqual(filters.colors, []); // 원본은 그대로
  assert.deepEqual(toggleFilterValue(red, "colors", "red").colors, []);
  // 범위는 최소와 최대를 합쳐 하나로 센다
  assert.equal(activeFilterCount({ ...red, set: "BT21", costMin: "3", costMax: "5", form: " ", sort: "name" }), 4);
});

test("실제 카탈로그: 제품 이름과 검색용 값이 채워져 있다", () => {
  const data = {};
  new Function("window", fs.readFileSync("card-catalog.js", "utf8"))(data);
  new Function("window", fs.readFileSync("korean-card-effects.js", "utf8"))(data);
  const cards = data.DIGIMON_CARD_CATALOG;
  const sets = data.DIGIMON_CARD_SETS;
  const unnamed = new Set(cards.map((card) => card.set || card.no.split("-")[0]).filter((code) => !sets[code]));
  assert.deepEqual([...unnamed], ["TOKEN"]);
  const needsCost = cards.filter((card) => ["tamer", "option"].includes(card.type) && !card.cost && !card.dualCost);
  assert.deepEqual(needsCost, []);

  const real = searchOver(cards, data.KOREAN_CARD_EFFECTS, sets);
  assert.ok(real.find("레드 아구몬").length > 20);
  assert.equal(new Set(real.find("오메가몬")).size, real.find("오메가몬").length);
  assert.ok(real.find("bt21").every((no) => no.startsWith("BT21-")));
  assert.ok(real.find("TIME STRANGER").every((no) => no.startsWith("BT24-")));
  assert.deepEqual(real.find("bt1 084"), ["BT1-084"]);
});
