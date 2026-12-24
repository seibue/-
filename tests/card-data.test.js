/**
 * js/card-data.js — 카드 데이터를 늦게 받아 채우는 순서와 재시도 테스트
 */
const test = require("node:test");
const assert = require("node:assert/strict");
const { createCardData } = require("../js/card-data.js");

const SERVER = {
  "card-catalog.js": {
    DIGIMON_CARD_CATALOG: [{ no: "BT1-001", name: "아구몬" }, { no: "BT1-001", name: "아구몬 다른 일러" }, { no: "", name: "번호 없음" }, { no: "BT1-002", name: "가루몬" }],
    DIGIMON_CARD_SETS: { BT1: "NEW EVOLUTION" },
  },
  "korean-card-effects.js": { KOREAN_CARD_EFFECTS: { "BT1-001": { mainEffect: "효과" } } },
  "deck-recipe-template.js": { DECK_RECIPE_DOCX_TEMPLATE: { base64: "x" } },
};

// failures 에 적힌 파일은 그 횟수만큼 실패한 뒤에 성공한다.
function makeCardData(failures = {}) {
  const globals = {};
  const requests = [];
  const errors = [];
  const changes = [];
  const cardData = createCardData({
    APP_VERSION: "v1",
    globals,
    normalizeCatalogCard: (card) => card,
    onError: (error) => errors.push(error.message),
    onChange: () => changes.push([cardData.cardDataStatus(), cardData.CARD_CATALOG.length, Object.keys(cardData.KOREAN_CARD_EFFECTS).length]),
    loadScript: async (src) => {
      requests.push(src);
      const file = src.split("?")[0];
      if (failures[file]-- > 0) throw new Error(`${file} 실패`);
      Object.assign(globals, SERVER[file]);
    },
  });
  return { cardData, globals, requests, errors, changes };
}

test("카드 목록을 먼저 채우고 이어서 정발 효과를 채운다", async () => {
  const { cardData, requests, changes } = makeCardData();
  const { CARD_CATALOG, CARD_SETS, KOREAN_CARD_EFFECTS } = cardData;
  assert.equal(cardData.cardDataStatus(), "loading");
  await cardData.loadCardData();
  assert.deepEqual(requests, ["card-catalog.js?v=v1", "korean-card-effects.js?v=v1"]);
  assert.deepEqual(changes, [["loading", 2, 0], ["ready", 2, 1]]);
  // 처음에 넘겨준 배열과 객체가 그대로 채워진다. 번호가 겹치거나 없는 카드는 빠진다.
  assert.deepEqual(CARD_CATALOG.map((card) => card.name), ["아구몬", "가루몬"]);
  assert.equal(CARD_SETS.BT1, "NEW EVOLUTION");
  assert.equal(KOREAN_CARD_EFFECTS["BT1-001"].mainEffect, "효과");
});

test("currentCardName: 예전 이름은 지금 이름으로 바꾸고 직접 적은 이름은 그대로 둔다", async () => {
  const { cardData, globals } = makeCardData();
  const { currentCardName } = cardData;
  globals.DIGIMON_CARD_CATALOG = [
    { no: "EX13-002", name: "꼬마몬", aka: "치비몬", jp: "チビモン" },
    { no: "EX13-077", name: "오메가몬: 머시풀 모드", jp: "オメガモン：マーシフルモード" },
  ];
  assert.equal(currentCardName("EX13-002", "치비몬"), "치비몬"); // 카드 목록이 오기 전

  await cardData.loadCardData();
  assert.equal(currentCardName("EX13-002", "치비몬"), "꼬마몬");
  assert.equal(currentCardName("EX13-002", "チビモン"), "꼬마몬");
  assert.equal(currentCardName("EX13-077", "오메가몬:머시풀 모드"), "오메가몬: 머시풀 모드");
  assert.equal(currentCardName("EX13-002", "내 꼬마몬"), "내 꼬마몬");
  assert.equal(currentCardName("ZZ1-001", "목록에 없는 카드"), "목록에 없는 카드");
});

test("동시에 여러 번 불러도 파일은 한 번씩만 받는다", async () => {
  const { cardData, requests } = makeCardData();
  await Promise.all([cardData.loadCardData(), cardData.loadCardData()]);
  await cardData.loadCardData();
  assert.equal(requests.length, 2);
});

test("실패해도 기다리던 쪽은 풀리고, 다시 부르면 못 받은 파일만 받는다", async () => {
  const { cardData, requests, errors, changes } = makeCardData({ "korean-card-effects.js": 1 });
  await cardData.loadCardData();
  assert.equal(cardData.cardDataStatus(), "failed");
  assert.equal(cardData.CARD_CATALOG.length, 2);
  assert.deepEqual(errors, ["korean-card-effects.js 실패"]);
  await cardData.loadCardData();
  assert.equal(cardData.cardDataStatus(), "ready");
  assert.equal(cardData.CARD_CATALOG.length, 2);
  assert.deepEqual(requests.map((src) => src.split("?")[0]), ["card-catalog.js", "korean-card-effects.js", "korean-card-effects.js"]);
  assert.deepEqual(changes.map(([status]) => status), ["loading", "failed", "loading", "ready"]);
});

test("내용이 엉뚱한 파일이 와도 실패로 처리한다", async () => {
  const errors = [];
  const cardData = createCardData({ APP_VERSION: "v1", globals: {}, normalizeCatalogCard: (card) => card, onChange: () => {}, onError: (error) => errors.push(error.message), loadScript: async () => {} });
  await cardData.loadCardData();
  assert.equal(cardData.cardDataStatus(), "failed");
  assert.equal(errors.length, 1);
});

test("Word 양식은 처음 쓸 때 한 번만 받고, 실패하면 다음에 다시 받는다", async () => {
  const { cardData, requests } = makeCardData({ "deck-recipe-template.js": 1 });
  await assert.rejects(cardData.loadDocxTemplate());
  assert.deepEqual(await cardData.loadDocxTemplate(), { base64: "x" });
  await cardData.loadDocxTemplate();
  assert.equal(requests.length, 2);
});
