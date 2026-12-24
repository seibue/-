/**
 * js/views-card-filters.js — 상세 검색 패널 렌더 테스트
 */
const test = require("node:test");
const assert = require("node:assert/strict");
const { createCardFilterViews } = require("../js/views-card-filters.js");
const { createDefaultCardFilters, activeFilterCount } = require("../js/card-search.js");
const { escapeHTML } = require("../js/format.js");

const { renderCardFilterPanel } = createCardFilterViews({
  escapeHTML,
  selectedAttr: (value, expected) => (value === expected ? " selected" : ""),
  activeFilterCount,
  colorMap: { red: "#f00", blue: "#00f" },
  colorLabels: { red: "레드", blue: "블루" },
  cardTypeLabels: { digimon: "디지몬", option: "옵션", other: "기타" },
  formOptions: () => ["공룡형"],
  setGroups: () => [
    { series: "BT", name: "", sets: [{ code: "BT23", name: "HACKERS' SLUMBER" }] },
    { series: "P", name: "프로모션", sets: [] },
  ],
  costOptions: () => ["0", "3"],
  dpOptions: () => ["1000"],
});
const render = (options) => renderCardFilterPanel({ scope: "home", clearAction: "clear-home-filters", filters: createDefaultCardFilters(), ...options });

test("scope 에 따라 이벤트 속성 이름이 갈린다", () => {
  assert.match(render(), /data-action="toggle-home-filter-value"/);
  assert.match(render(), /data-home-form-filter/);
  const deck = render({ scope: "deck", panelId: "deck-mobile", clearAction: "clear-deck-advanced-search" });
  assert.match(deck, /data-action="toggle-deck-filter-value"/);
  assert.match(deck, /data-deck-filter-select="costMin"/);
  assert.match(deck, /list="deck-mobile-form-options"/);
  assert.doesNotMatch(deck, /data-home-/);
});

test("고른 값이 표시되고, 조건이 없으면 초기화 버튼이 꺼진다", () => {
  assert.match(render(), /data-filter-reset="home" disabled/);
  const html = render({ filters: { ...createDefaultCardFilters(), colors: ["red"], set: "BT23", dpMax: "1000" } });
  assert.doesNotMatch(html, /data-filter-reset="home" disabled/);
  assert.match(html, /data-filter-value="red"\s+aria-pressed="true"/);
  assert.match(html, /data-filter-value="blue"\s+aria-pressed="false"/);
  assert.match(html, /<option value="BT23" selected>BT23 HACKERS&#39; SLUMBER<\/option>/);
  assert.match(html, /<option value="1000" selected>1000<\/option>/);
});

test("종류 선택은 홈에서만 나오고, 제품이 하나뿐인 계열은 이름만 보인다", () => {
  assert.doesNotMatch(render(), /data-home-filter-select="type"/);
  const html = render({ showType: true });
  assert.match(html, /data-home-filter-select="type"/);
  assert.doesNotMatch(html, /기타/);
  assert.match(html, /<option value="BT">BT 전체<\/option>/);
  assert.match(html, /<option value="P">프로모션<\/option>/);
});
