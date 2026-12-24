/**
 * tools/official-names.js 와, 그 규칙으로 만든 카드 데이터의 이름 테스트
 */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { createOfficialNames } = require("../tools/official-names.js");
const { readCatalog } = require("../tools/catalog-file.js");
const overrides = require("../tools/effect-overrides.json");

const root = path.join(__dirname, "..");
const { cards } = readCatalog(path.join(root, "card-catalog.js"));
const window = {};
new Function("window", fs.readFileSync(path.join(root, "korean-card-effects.js"), "utf8"))(window);
const effects = window.KOREAN_CARD_EFFECTS;

const released = (card) => (effects[card.no]?.sourceUrl ? effects[card.no].name : "");
const officialName = createOfficialNames(cards.map((card) => ({ jpName: card.jp || card.name, officialName: released(card) })));

test("createOfficialNames: 일본어 이름이 같은 정발 카드의 이름을 따른다", () => {
  const nameOf = createOfficialNames([
    { jpName: "ハックモン", officialName: "핵몬" },
    { jpName: "ハックモン", officialName: "헉몬" },
    { jpName: "ハックモン", officialName: "헉몬" },
    { jpName: "オーガモン", officialName: "우가몬" },
    { jpName: "テンコモン", officialName: "" },
  ]);
  assert.equal(nameOf("ハックモン"), "헉몬");
  assert.equal(nameOf("オーガモンX抗体"), "우가몬 X항체");
  assert.equal(nameOf("オーガモンACE"), "우가몬 ACE");
  assert.equal(nameOf("テンコモン"), "");

  const tied = [{ jpName: "カリスモン", officialName: "칼리스몬" }, { jpName: "カリスモン", officialName: "카리스몬" }];
  assert.equal(createOfficialNames(tied)("カリスモン"), "카리스몬");
  assert.equal(createOfficialNames([...tied].reverse())("カリスモン"), "카리스몬");
  // 일본어 표기만 같은 다른 디지몬: 번역이 고른 공식 이름을 따른다.
  assert.equal(createOfficialNames(tied)("カリスモン", "칼리스몬"), "칼리스몬");
  assert.equal(nameOf("ハックモン", "하크몬"), "헉몬");
});

test("카드 이름: 공식 한글 이름이 있는데 일본어나 비공식 번역으로 남은 카드가 없다", () => {
  const wrong = cards
    .filter((card) => !released(card))
    .map((card) => [card, officialName(card.jp || card.name, overrides[card.no]?.name)])
    .filter(([card, official]) => official && card.name !== official)
    .map(([card, official]) => `${card.no} ${card.name} → ${official}`);
  assert.deepEqual(wrong, [], "node tools/refresh-card-data.js 로 다시 만든다");
});

test("효과 문구: 비공식 번역이 인용한 이름도 공식 이름이다", () => {
  const officialSet = new Set(cards.map(released).filter(Boolean));
  const renamed = new Map();
  cards.forEach((card) => {
    const translated = overrides[card.no]?.name;
    if (translated && translated !== card.name && !officialSet.has(translated)) renamed.set(translated, card.name);
  });
  const wrong = [];
  Object.entries(effects).forEach(([no, effect]) => {
    if (!effect.unofficial) return;
    [effect.mainEffect, effect.sourceEffect, effect.securityEffect, effect.altEffect].forEach((text) => {
      for (const [, name] of String(text).matchAll(/「([^」]+)」/g)) {
        if (renamed.has(name)) wrong.push(`${no} 「${name}」 → 「${renamed.get(name)}」`);
      }
    });
  });
  assert.deepEqual(wrong, [], "tools/effect-overrides.json 의 문구를 고치고 다시 만든다");
});
