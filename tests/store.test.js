/**
 * js/store.js 데이터 정규화 레이어 단위 테스트 (트랙 B 안전망)
 * 로드/저장/클라우드 병합의 정합성을 좌우하는 핵심 로직.
 */
const test = require("node:test");
const assert = require("node:assert/strict");
const storeModule = require("../js/store.js");
const format = require("../js/format.js");

function makeStore() {
  let counter = 0;
  return storeModule.createStore({
    uid: (prefix) => `${prefix}-${(counter += 1)}`,
    todayISO: () => "2026-06-03",
    normalizeCardNumber: (v) => String(v || "").replace(/[^a-z0-9-]/gi, "").toUpperCase(),
    normalizeLevel: (v) => String(v || "").replace(/\D/g, "").slice(0, 1),
    currentCardName: (number, name) => (number === "EX13-002" && name === "치비몬" ? "꼬마몬" : name),
    cardTypeLabels: { digimon: "디지몬", option: "옵션", tamer: "테이머", digiEgg: "디지타마", other: "기타" },
    TOURNAMENT_FORMAT_OPTIONS: [["mixed", "x"], ["swiss", "x"], ["top", "x"]],
    ROUND_STAGE_OPTIONS: [["none", "x"], ["swiss", "x"], ["top", "x"]],
    normalizeGameStats: format.normalizeGameStats,
    singleGameStats: format.singleGameStats,
    resultFromGameStats: format.resultFromGameStats,
    createDefaultData: () => ({ settings: {}, matchTypes: ["테이머 배틀", "친선전"], decks: [], tournaments: [], matches: [] }),
  });
}

test("normalizeCards: 같은 번호 합산(상한 4) + 필수값 누락 제외", () => {
  const store = makeStore();
  const cards = store.normalizeCards([
    { cardNumber: "bt1-001", name: "아구몬", level: "3", count: 3, type: "digimon" },
    { cardNumber: "BT1-001", name: "아구몬", count: 3, type: "digimon" }, // 합산 → 4 상한
    { cardNumber: "", name: "없음", count: 1 }, // 번호 없음 → 제외
  ]);
  assert.equal(cards.length, 1);
  assert.equal(cards[0].cardNumber, "BT1-001");
  assert.equal(cards[0].count, 4);
});

test("normalizeCards: 예전 이름으로 저장된 카드는 지금 이름으로 읽는다", () => {
  const cards = makeStore().normalizeCards([
    { cardNumber: "EX13-002", name: "치비몬", count: 4, type: "digiEgg" },
    { cardNumber: "BT1-001", name: "아구몬", count: 1 },
  ]);
  assert.deepEqual(cards.map((card) => card.name), ["꼬마몬", "아구몬"]);
});

test("normalizeCards: 매수 1~4 클램프, 알 수 없는 type은 digimon", () => {
  const store = makeStore();
  const cards = store.normalizeCards([{ cardNumber: "BT1-002", name: "x", count: 99, type: "weird" }]);
  assert.equal(cards[0].count, 4);
  assert.equal(cards[0].type, "digimon");
});

test("normalizeDeck: 기본값 + versions/cards 정규화", () => {
  const store = makeStore();
  const deck = store.normalizeDeck({ name: "", cards: [{ cardNumber: "BT1-001", name: "아구몬", count: 4 }] });
  assert.equal(deck.name, "이름 없는 덱");
  assert.deepEqual(deck.colors, ["blue"]);
  assert.equal(deck.cards.length, 1);
  assert.ok(Array.isArray(deck.versions));
});

test("normalizeMatch: 단판은 result 유지, 매치전은 게임스탯으로 결과 도출", () => {
  const store = makeStore();
  const single = store.normalizeMatch({ result: "loss", matchType: "친선전" });
  assert.equal(single.matchFormat, "single");
  assert.equal(single.result, "loss");
  const match = store.normalizeMatch({ matchFormat: "match", gameWins: 2, gameLosses: 1 });
  assert.equal(match.matchFormat, "match");
  assert.equal(match.result, "win"); // 2>1
});

test("normalizeMatch: '스토어 대회' matchType은 '매장 대표전'으로 치환", () => {
  const store = makeStore();
  assert.equal(store.normalizeMatch({ matchType: "스토어 대회" }).matchType, "매장 대표전");
  assert.equal(store.normalizeMatchTypeName("스토어 대회"), "매장 대표전");
});

test("normalizeMatch: 잘못된 roundStage는 none으로", () => {
  const store = makeStore();
  assert.equal(store.normalizeMatch({ roundStage: "garbage" }).roundStage, "none");
  assert.equal(store.normalizeMatch({ roundStage: "swiss" }).roundStage, "swiss");
});

test("normalizeMatchTypes: 중복 제거 + 빈 배열이면 기본값", () => {
  const store = makeStore();
  assert.deepEqual(store.normalizeMatchTypes(["친선전", "친선전", "테이머 배틀"]), ["친선전", "테이머 배틀"]);
  assert.deepEqual(store.normalizeMatchTypes([]), ["테이머 배틀", "친선전"]);
});

test("mergeData: 띄어쓰기를 고치기 전 대회 종류로 저장된 기록을 지금 이름으로 읽는다", () => {
  const merged = makeStore().mergeData({
    matchTypes: ["테이머 배틀", "발매기념", "테이머배틀"],
    tournaments: [{ id: "t1", name: "테이머배틀" }, { id: "t2", name: "발매기념" }, { id: "t3", name: "12월 테이머배틀 결산" }],
    matches: [{ matchType: "테이머배틀" }, { matchType: "발매기념" }, { matchType: "스토어 대회" }],
  });
  assert.deepEqual(merged.matchTypes, ["테이머 배틀", "발매 기념"]);
  // 직접 지은 이름은 그대로 둔다.
  assert.deepEqual(merged.tournaments.map((tournament) => tournament.name), ["테이머 배틀", "발매 기념", "12월 테이머배틀 결산"]);
  assert.deepEqual(merged.matches.map((match) => match.matchType), ["테이머 배틀", "발매 기념", "매장 대표전"]);
});

test("mergeData: 배열 아닌 필드는 빈 배열/기본 + 각 항목 정규화", () => {
  const store = makeStore();
  const merged = store.mergeData({
    settings: { theme: "dark" },
    decks: [{ name: "내 덱", cards: [{ cardNumber: "bt1-001", name: "아구몬", count: 4 }] }],
    matches: "not-array",
  });
  assert.equal(merged.settings.theme, "dark");
  assert.equal(merged.decks.length, 1);
  assert.equal(merged.decks[0].cards[0].cardNumber, "BT1-001");
  assert.deepEqual(merged.matches, []);
  assert.ok(merged.matchTypes.length > 0);
});

test("normalizeTournament: 잘못된 format은 mixed, 이름 없으면 기본", () => {
  const store = makeStore();
  const t = store.normalizeTournament({ format: "garbage" });
  assert.equal(t.format, "mixed");
  assert.equal(t.name, "이름 없는 대회");
});

test("normalizeMatch: 3대3 팀 결과/자리 보존, 잘못된 값은 빈 문자열", () => {
  const store = makeStore();
  const team = store.normalizeMatch({ teamResult: "loss", teamPosition: "B", result: "win" });
  assert.equal(team.teamResult, "loss");
  assert.equal(team.teamPosition, "B");
  assert.equal(team.result, "win"); // 내 결과는 팀 결과와 별개
  const bad = store.normalizeMatch({ teamResult: "MVP", teamPosition: "D" });
  assert.equal(bad.teamResult, "");
  assert.equal(bad.teamPosition, "");
  const none = store.normalizeMatch({ matchType: "친선전" });
  assert.equal(none.teamResult, "");
  assert.equal(none.teamPosition, "");
});

test("normalizeTournament: topCut 유효값 유지, 그 외/미설정은 4", () => {
  const store = makeStore();
  assert.equal(store.normalizeTournament({ topCut: 128 }).topCut, 128);
  assert.equal(store.normalizeTournament({ topCut: "8" }).topCut, 8);
  assert.equal(store.normalizeTournament({ topCut: 3 }).topCut, 4); // 목록에 없음 → 기본
  assert.equal(store.normalizeTournament({}).topCut, 4); // 미설정 → 기존 동작
});

test("normalizeCards: 선택 일러(art) 보존/검증, 합산 시 지정 art 승계", () => {
  const store = makeStore();
  const [card] = store.normalizeCards([{ cardNumber: "BT1-010", name: "가루몬", count: 1, art: "_P2" }]);
  assert.equal(card.art, "_P2");
  const [bad] = store.normalizeCards([{ cardNumber: "BT1-011", name: "x", count: 1, art: "P2" }]);
  assert.equal(bad.art, ""); // 형식 불일치 → 기본
  const [merged] = store.normalizeCards([
    { cardNumber: "BT1-012", name: "y", count: 1 },
    { cardNumber: "BT1-012", name: "y", count: 1, art: "_P1" },
  ]);
  assert.equal(merged.art, "_P1"); // 합산 시 지정된 일러 승계
});

test("normalizePersonalEvents: 필수값 검증 + startsAt/endsAt 정규화 + id 자동", () => {
  const store = makeStore();
  const events = store.normalizePersonalEvents([
    { title: "개인 연습", startsAt: "2026-07-20T18:00:00+09:00", endsAt: "bad-date", location: " 우리집 " },
    { title: "", startsAt: "2026-07-20T18:00:00+09:00" }, // 제목 없음 → 제외
    { title: "제목만", startsAt: "" }, // 시작 없음 → 제외
    { title: "잘못된 날짜", startsAt: "not-a-date" }, // 파싱 불가 → 제외
    "garbage", // 객체 아님 → 제외
  ]);
  assert.equal(events.length, 1);
  assert.equal(events[0].title, "개인 연습");
  assert.equal(events[0].location, "우리집"); // trim
  assert.equal(events[0].endsAt, ""); // 잘못된 endsAt → 빈 값
  assert.ok(events[0].id, "id 자동 생성");
});

test("normalizePersonalEvents: 배열 아니면 빈 배열, mergeData가 personalEvents 채움", () => {
  const store = makeStore();
  assert.deepEqual(store.normalizePersonalEvents(null), []);
  const merged = store.mergeData({ personalEvents: [{ title: "t", startsAt: "2026-07-20T10:00:00Z" }] });
  assert.equal(merged.personalEvents.length, 1);
  assert.deepEqual(store.mergeData({}).personalEvents, []);
});

test("normalizeDeckVersions: createdAt 오름차순 정렬", () => {
  const store = makeStore();
  const versions = store.normalizeDeckVersions([
    { label: "v2", cards: [], createdAt: "2026-06-10T00:00:00.000Z" },
    { label: "v1", cards: [], createdAt: "2026-06-01T00:00:00.000Z" },
  ]);
  assert.equal(versions[0].label, "v1");
  assert.equal(versions[1].label, "v2");
});
