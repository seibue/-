const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const { VALID_ATTRIBUTES, resolveCardTags, splitTags } = require("../tools/card-tags.js");
const dictionary = require("../tools/jp-tag-dictionary.json");

const resolve = (source) => resolveCardTags(source, dictionary);

test("resolveCardTags: 한국 공식 태그가 있으면 일본 값과 달라도 그대로 쓴다", () => {
  const tags = resolve({ krAttribute: "프리", krForm: "천사형,CS", jpAttribute: "ワクチン種", jpForm: "天使型" });
  assert.deepEqual(tags, { attribute: "프리", form: "천사형,CS", untranslated: [] });
});

test("resolveCardTags: 한국 공식이 비면 일본 공식의 그 카드 값을 번역한다", () => {
  // EX12-016 메탈그레이몬: 같은 이름의 다른 카드(바이러스종)에서 베끼면 틀린다.
  const tags = resolve({ jpAttribute: "ワクチン種", jpForm: "サイボーグ型/ME/VB" });
  assert.deepEqual(tags, { attribute: "백신종", form: "사이보그형,ME,VB", untranslated: [] });
});

test("resolveCardTags: 한쪽만 비면 빈 쪽만 일본 공식으로 채운다", () => {
  const tags = resolve({ krForm: "퍼펫형", jpAttribute: "データ種", jpForm: "パペット型/X抗体" });
  assert.equal(tags.attribute, "데이터종");
  assert.equal(tags.form, "퍼펫형");
});

test("resolveCardTags: 구분자는 쉼표로 통일하고 중복은 뺀다", () => {
  assert.equal(resolve({ krForm: "렛서형/리버레이터" }).form, "렛서형,리버레이터");
  assert.equal(resolve({ krForm: "용인형, X항체,용인형" }).form, "용인형,X항체");
});

test("resolveCardTags: 속성 칸에 유형이 들어온 카드는 속성을 비우고 유형을 살린다", () => {
  // BT17-003 비비몬(디지타마)은 한국 공식 속성 칸에 '렛서형/AE사'가 들어 있다.
  const tags = resolve({ krAttribute: "렛서형/AE사", jpForm: "レッサー型/AE社" });
  assert.deepEqual(tags, { attribute: "", form: "렛서형,AE사", untranslated: [] });
});

test("resolveCardTags: 속성 칸의 '종족불명'은 속성 '불명'이 아니라 유형이다", () => {
  // BT17-005 츠메몬(디지타마): 일본 공식은 속성이 없고 タイプ가 種族不明이다.
  const tags = resolve({ krAttribute: "종족불명", jpForm: "種族不明" });
  assert.deepEqual(tags, { attribute: "", form: "종족불명", untranslated: [] });
});

test("resolveCardTags: 한국 공식 유형에 남은 일본어도 번역하고 '디・리퍼'는 그대로 둔다", () => {
  assert.equal(resolve({ krForm: "四大竜" }).form, "4대용");
  assert.equal(resolve({ krForm: "디・리퍼" }).form, "디・리퍼");
});

test("resolveCardTags: 번역표에 없는 일본어 용어는 빼고 따로 알린다", () => {
  const tags = resolve({ jpAttribute: "新種", jpForm: "竜人型/未知の特徴" });
  assert.deepEqual(tags, { attribute: "", form: "용인형", untranslated: ["未知の特徴"] });
});

test("card-catalog.js: 모든 태그가 정식 속성·쉼표 구분·한국어 표기다", () => {
  const sandbox = {};
  new Function("window", fs.readFileSync("card-catalog.js", "utf8"))(sandbox);
  const catalog = sandbox.DIGIMON_CARD_CATALOG;
  assert.ok(catalog.length > 4000);
  const badAttribute = catalog.filter((card) => card.attribute && !VALID_ATTRIBUTES.has(card.attribute));
  const badForm = catalog.filter(
    (card) => card.form && (splitTags(card.form).join(",") !== card.form || /[\u3041-\u3096\u30a1-\u30fa\u4e00-\u9fff]/.test(card.form))
  );
  assert.deepEqual(badAttribute.map((card) => `${card.no} ${card.attribute}`), []);
  assert.deepEqual(badForm.map((card) => `${card.no} ${card.form}`), []);
});
