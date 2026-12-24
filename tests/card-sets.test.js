/**
 * tools/card-sets.js — 제품 이름과 세트 코드 규칙 테스트
 */
const test = require("node:test");
const assert = require("node:assert/strict");
const { buildSetNames, productOfCard, productOptions, setCodeOfProduct } = require("../tools/card-sets.js");

test("제품 선택 상자에서 이름을 읽고 세트 코드를 뽑는다", () => {
  const html = `<select><option value="">전체</option><option value="503024">부스터 팩 HACKERS&#039; SLUMBER【BTK-23】</option></select>`;
  assert.deepEqual(productOptions(html), [{ id: "503024", name: "부스터 팩 HACKERS' SLUMBER【BTK-23】" }]);
  assert.equal(setCodeOfProduct("부스터 팩 HACKERS' SLUMBER【BTK-23】"), "BT23");
  assert.equal(setCodeOfProduct("ブースターパック NEW EVOLUTION【BT-01】"), "BT1");
  assert.equal(setCodeOfProduct("리미티드 카드 팩【LM-09】"), "LM9");
  assert.equal(setCodeOfProduct("부스터 팩 스페셜【BTK-1.0】"), "");
  assert.equal(setCodeOfProduct("프로모션 카드"), "");
});

test("제품 이름은 한국 공식이 먼저고, 일본어가 섞인 이름은 한글 표기를 쓴다", () => {
  const names = buildSetNames(
    [{ name: "부스터 팩 타임 스트레인저【BTK-24】" }],
    [
      { name: "ブースターパック TIME STRANGER【BT-24】" },
      { name: "ブースターパック DUAL REVOLUTION【BT-25】" },
      { name: "リミテッドカードパック ビリオン・バレット【LM-06】" },
    ]
  );
  assert.equal(names.BT24, "타임 스트레인저");
  assert.equal(names.BT25, "DUAL REVOLUTION");
  assert.equal(names.LM6, "빌리언 불릿");
  assert.equal(names.P, "프로모션");
});

test("번호로 제품을 알 수 없는 카드는 같은 계열의 가장 이른 제품에 넣는다", () => {
  const products = ["AD1", "ST20", "ST25", "LM1", "LM3", "LM4", "BT24"];
  assert.equal(productOfCard("LM-021", ["AD1", "LM3"], products), "LM3"); // 재수록 제품이 먼저 나와도
  assert.equal(productOfCard("LM-020", ["LM4", "LM1"], products), "LM1");
  assert.equal(productOfCard("SD01-02", ["ST25", ""], products), "ST25");
  assert.equal(productOfCard("BT24-001", ["AD1", "BT24"], products), "");
  assert.equal(productOfCard("P-150", ["LM4"], products), "");
});
