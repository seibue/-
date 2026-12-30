const test = require("node:test");
const assert = require("node:assert/strict");
const { createOpponents } = require("../js/opponents.js");
const { createStats } = require("../js/stats.js");
const { compactText, initialsOf } = require("../js/card-search.js");

const { normalizeOpponentDeckName, matchupOpponentKey } = createStats({ getData: () => ({}), state: {} });

// 날짜가 뒤로 갈수록 예전 기록이다.
function makeOpponents(names, settings = {}) {
  let data = {
    matches: names.map((opponent, index) => ({ id: String(index), opponent, date: `2026-12-${String(28 - index).padStart(2, "0")}` })),
    settings,
  };
  const api = createOpponents({ getData: () => data, normalizeOpponentDeckName, matchupOpponentKey, compactText, initialsOf });
  return { ...api, data };
}

test("opponentRows: 띄어쓰기와 대소문자만 다른 이름은 한 줄로 세고 최근 표기를 쓴다", () => {
  const { opponentRows } = makeOpponents(["블루플레어", "벨제브몬", "블루 플레어", "", "ABC", "abc"]);
  assert.deepEqual(
    opponentRows().map((row) => [row.name, row.total]),
    [["블루플레어", 2], ["벨제브몬", 1], ["ABC", 2]]
  );
});

test("suggestOpponents: 적은 것이 없으면 최근 상대를 보여 준다", () => {
  const { suggestOpponents } = makeOpponents(["가", "나", "다", "가"]);
  assert.deepEqual(suggestOpponents("", 2), ["가", "나"]);
});

test("suggestOpponents: 가운데 글자, 띄어쓰기, 초성, 치다 만 글자로도 찾고 앞부터 맞는 이름이 먼저다", () => {
  const { suggestOpponents } = makeOpponents(["워그레이몬", "그레이몬", "벨제브몬", "로얄 나이츠"]);
  assert.deepEqual(suggestOpponents("그레"), ["그레이몬", "워그레이몬"]);
  assert.deepEqual(suggestOpponents("로얄나"), ["로얄 나이츠"]);
  assert.deepEqual(suggestOpponents("ㅂㅈ"), ["벨제브몬"]);
  assert.deepEqual(suggestOpponents("벨제ㅂ"), ["벨제브몬"]);
  assert.deepEqual(suggestOpponents("없는 이름"), []);
});

test("mergeOpponents: 고른 이름만 바꾸고 다음 기록에 채워 둘 이름도 맞춘다", () => {
  const { mergeOpponents, data } = makeOpponents(["벨제", "벨제브 몬", "벨제브몬", "워그레이몬"], {
    quickMatchDefaults: { opponent: "벨제", deckId: "d1" },
  });
  const changed = mergeOpponents([matchupOpponentKey("벨제"), matchupOpponentKey("벨제브몬")], " 벨제브몬 ");
  assert.equal(changed, 2);
  assert.deepEqual(
    data.matches.map((match) => match.opponent),
    ["벨제브몬", "벨제브몬", "벨제브몬", "워그레이몬"]
  );
  assert.deepEqual(data.settings.quickMatchDefaults, { opponent: "벨제브몬", deckId: "d1" });
  assert.equal(data.matches[3].updatedAt, undefined);
});
