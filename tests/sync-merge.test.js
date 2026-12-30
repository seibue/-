const test = require("node:test");
const assert = require("node:assert/strict");
const { marksOf, sameMarks, mergeChanges, newRecords, hasRecords, planSync, readBase, countChanges, countText } = require("../js/sync-merge.js");

const match = (id, more = {}) => ({ id, opponent: `상대 ${id}`, date: "2026-12-30", ...more });
const data = (more = {}) => ({ settings: {}, matchTypes: ["친선전"], decks: [], tournaments: [], matches: [], personalEvents: [], ...more });
const ids = (records) => records.map((record) => record.id);

test("기준에 없는 기록은 어느 쪽에 있든 남고, 기준에 있던 기록은 한쪽에서 지웠으면 지운다", () => {
  const base = data({ matches: [match("같음"), match("여기서 지움"), match("저기서 지움")] });
  const local = data({ matches: [match("여기서 적음"), match("같음"), match("저기서 지움")] });
  const cloud = data({ matches: [match("저기서 적음"), match("같음"), match("여기서 지움")] });
  const merged = mergeChanges(marksOf(base), local, cloud).data;
  assert.deepEqual(ids(merged.matches).sort(), ["같음", "여기서 적음", "저기서 적음"].sort());
});

test("한쪽에서만 고친 기록은 고친 쪽을, 양쪽에서 고친 기록은 나중에 고친 쪽을 남긴다", () => {
  const base = data({ matches: [match("a"), match("b"), match("c"), match("d")] });
  const local = data({
    matches: [match("a", { memo: "여기" }), match("b"), match("c", { memo: "여기", updatedAt: "2026-12-30T01:00:00Z" }), match("d", { memo: "여기", updatedAt: "2026-12-30T09:00:00Z" })],
  });
  const cloud = data({
    matches: [match("a"), match("b", { memo: "저기" }), match("c", { memo: "저기", updatedAt: "2026-12-30T02:00:00Z" }), match("d", { memo: "저기", updatedAt: "2026-12-30T02:00:00Z" })],
  });
  const result = mergeChanges(marksOf(base), local, cloud);
  assert.deepEqual(result.data.matches.map((item) => item.memo), ["여기", "저기", "저기", "여기"]);
  assert.equal(result.clashes, 2);
});

test("한쪽에서 지우고 다른 쪽에서 고친 기록은 남긴다", () => {
  const base = data({ matches: [match("a"), match("b")] });
  const local = data({ matches: [match("a", { memo: "여기서 고침" })] });
  const cloud = data({ matches: [match("b", { memo: "저기서 고침" })] });
  assert.deepEqual(ids(mergeChanges(marksOf(base), local, cloud).data.matches).sort(), ["a", "b"]);
});

test("키 순서, 저장 시각, 카드 이름만 다르면 같은 내용으로 본다", () => {
  const deck = (name) => ({ id: "d", name: "덱", cards: [{ id: "1", cardNumber: "BT1-010", name, count: 4 }] });
  const left = data({ settings: { a: 1, lastLocalSavedAt: "2026-12-01" }, matches: [{ id: "m", opponent: "가", memo: "나" }], decks: [{ ...deck("치비몬"), updatedAt: "2026-12-01" }] });
  const right = data({ matches: [{ memo: "나", opponent: "가", id: "m", createdAt: "2026-12-02" }], decks: [deck("꼬마몬")], settings: { lastLocalSavedAt: "2026-12-30", a: 1 } });
  assert.ok(sameMarks(marksOf(left), marksOf(right)));
  assert.ok(!sameMarks(marksOf(left), marksOf(data())));
});

test("설정과 대전 유형도 바뀐 쪽을 따른다", () => {
  const base = data({ settings: { a: 1, b: 1, c: 1 }, matchTypes: ["친선전", "얼티미트컵"] });
  const local = data({ settings: { a: 2, b: 1, lastLocalSavedAt: "2026-12-30" }, matchTypes: ["친선전", "얼티미트컵", "동네 대회"] });
  const cloud = data({ settings: { a: 1, b: 3, c: 1, aegisToken: "t" }, matchTypes: ["친선전", "Aegis"] });
  const merged = mergeChanges(marksOf(base), local, cloud).data;
  assert.deepEqual(merged.settings, { a: 2, b: 3, aegisToken: "t", lastLocalSavedAt: "2026-12-30" });
  assert.deepEqual(merged.matchTypes, ["친선전", "동네 대회", "Aegis"]);
});

test("클라우드 전적이 더해지면 최근에 적은 것이 앞에 온다", () => {
  const at = (hour) => ({ createdAt: `2026-12-30T0${hour}:00:00Z` });
  const base = data({ matches: [match("1", at(1))] });
  const local = data({ matches: [match("3", at(3)), match("1", at(1))] });
  const cloud = data({ matches: [match("4", at(4)), match("2", at(2)), match("1", at(1))] });
  assert.deepEqual(ids(mergeChanges(marksOf(base), local, cloud).data.matches), ["4", "3", "2", "1"]);
});

test("다른 쪽에서 지운 대회에 새로 적은 전적은 대회 연결만 풀린다", () => {
  const base = data({ tournaments: [{ id: "t", name: "대회" }] });
  const local = data({ tournaments: [{ id: "t", name: "대회" }], matches: [match("a", { tournamentId: "t", roundStage: "swiss", roundLabel: "R1" })] });
  const merged = mergeChanges(marksOf(base), local, data()).data;
  assert.deepEqual(merged.tournaments, []);
  assert.deepEqual(merged.matches[0], match("a", { tournamentId: "", roundStage: "none", roundLabel: "" }));
});

test("newRecords: 이미 아는 기록은 빼되, 새 전적이 쓰는 덱과 대회는 함께 가져간다", () => {
  const known = data({ decks: [{ id: "쓰는 덱" }, { id: "안 쓰는 덱" }], tournaments: [{ id: "t" }], matches: [match("견본")] });
  const local = data({ ...known, matchTypes: ["친선전", "동네 대회"], matches: [match("새 전적", { deckId: "쓰는 덱", tournamentId: "t" }), match("견본")] });
  const found = newRecords(local, marksOf(known));
  assert.deepEqual([ids(found.matches), ids(found.decks), ids(found.tournaments), found.matchTypes], [["새 전적"], ["쓰는 덱"], ["t"], ["동네 대회"]]);
  assert.equal(hasRecords(found), true);
  assert.equal(hasRecords(newRecords(known, marksOf(known))), false);
});

test("countChanges, countText: 더해지고 바뀌고 빠진 기록을 센다", () => {
  const before = marksOf(data({ matches: [match("a"), match("b")], decks: [{ id: "d", name: "가" }] }));
  const after = marksOf(data({ matches: [match("a"), match("c")], decks: [{ id: "d", name: "나" }] }));
  const counts = countChanges(before, after);
  assert.equal(counts.total, 3);
  assert.equal(counts.lost, 2);
  assert.equal(countText(counts), "전적 2건, 덱 1개");
  assert.equal(countText(data({ matches: [match("a")] })), "전적 1건");
});

const sample = data({ decks: [{ id: "sample-deck", name: "견본 덱" }], matches: [match("sample-1", { deckId: "sample-deck" })] });
const plan = (more) => planSync({ userId: "나", starter: sample, base: null, ...more });
const baseOf = (source, more = {}) => ({ userId: "나", marks: marksOf(source), ...more });

test("planSync: 처음 로그인하면 이 기기에 적은 기록을 더하고 견본은 올리지 않는다", () => {
  const local = data({ decks: sample.decks, matches: [match("새 전적", { deckId: "sample-deck" }), ...sample.matches] });
  const cloud = data({ matches: [match("클라우드")], settings: { aegisToken: "t" } });
  const result = plan({ local, cloud });
  assert.deepEqual(ids(result.data.matches).sort(), ["새 전적", "클라우드"].sort());
  assert.deepEqual(ids(result.data.decks), ["sample-deck"]);
  assert.equal(result.data.settings.aegisToken, "t");
  assert.equal(plan({ local, cloud: null }).data, local);
});

test("planSync: 예전에 맞춘 적이 있는 기기에만 있는 기록은 지운 것인지 묻는다", () => {
  const local = data({ matches: [match("여기만"), match("같음")] });
  const cloud = data({ matches: [match("같음"), match("저기만")] });
  const result = plan({ local, cloud });
  assert.deepEqual(ids(result.ask.onlyHere.matches), ["여기만"]);
  assert.equal(result.ask.otherAccount, false);
  assert.deepEqual(ids(plan({ local, cloud, confirmed: true }).data.matches).sort(), ["같음", "여기만", "저기만"].sort());
  assert.deepEqual(ids(plan({ local: data({ matches: [match("같음")] }), cloud }).data.matches), ["같음", "저기만"]);
});

test("planSync: 다른 계정에 저장된 기록은 옮기지 않고, 저장하지 못한 기록이 있으면 묻는다", () => {
  const theirs = data({ matches: [match("남의 전적")] });
  const base = baseOf(theirs, { userId: "다른 계정" });
  const cloud = data({ matches: [match("내 전적")] });
  assert.deepEqual(ids(plan({ local: theirs, cloud, base }).data.matches), ["내 전적"]);
  const unsaved = data({ matches: [match("저장 전"), ...theirs.matches] });
  assert.deepEqual(ids(plan({ local: unsaved, cloud, base }).ask.onlyHere.matches), ["저장 전"]);
  assert.equal(plan({ local: theirs, cloud: null, base }).ask.otherAccount, true);
});

test("planSync: 로그아웃한 동안 이 기기에서 지운 기록은 클라우드에서 지우지 않는다", () => {
  const synced = data({ matches: [match("a"), match("b")] });
  const local = data({ matches: [match("새 전적"), match("b")] });
  assert.deepEqual(ids(plan({ local, cloud: synced, base: baseOf(synced) }).data.matches).sort(), ["b", "새 전적"].sort());
  assert.deepEqual(ids(plan({ local, cloud: synced, base: baseOf(synced, { signedOut: true }) }).data.matches).sort(), ["a", "b", "새 전적"].sort());
  assert.deepEqual(ids(plan({ local: data(), cloud: synced, base: baseOf(synced, { signedOut: true }) }).data.matches), ["a", "b"]);
});

test("readBase: 앱이 바뀌어 기록을 다르게 정리해도 바뀐 기록으로 보지 않는다", () => {
  const saved = data({ matches: [match("그대로"), match("고침", { memo: "저장 전" })] });
  const base = { userId: "나", version: "1", marks: marksOf(data({ matches: [match("그대로"), match("고침")] })) };
  const current = data({ matches: saved.matches.map((item) => ({ ...item, teamResult: "" })) });
  const read = readBase({ ...saved, syncBase: base }, current, "2");
  const cloud = data();
  assert.deepEqual(ids(plan({ local: current, cloud, base: read }).data.matches), ["고침"]);
  assert.equal(read.version, "2");
  assert.equal(readBase({ ...saved, syncBase: base }, current, "1"), base);
  assert.equal(readBase(saved, current, "1"), null);
});
