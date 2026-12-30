/**
 * js/cloud.js 단위 테스트. 가짜 Supabase 표(행 하나)로 저장과 불러오기가 기록을 잃지 않는지 본다.
 * 합치는 규칙 자체는 tests/sync-merge.test.js, 화면까지 이어지는 흐름은 tests/e2e/cloud-sync.spec.js 에서 본다.
 */
const test = require("node:test");
const assert = require("node:assert/strict");
const { createCloud } = require("../js/cloud.js");
const syncMerge = require("../js/sync-merge.js");

const match = (id, more = {}) => ({ id, opponent: id, ...more });
const make = (matches = [], settings = {}) => ({ settings, matchTypes: [], decks: [], tournaments: [], matches, personalEvents: [] });
const mergeData = (source) => ({ ...make(), ...source, settings: { ...source.settings }, matches: [...(source.matches || [])] });
const ids = (data) => data.matches.map((item) => item.id);

function setup({ local = make(), row = null, base = null } = {}) {
  let data = local;
  const table = { row, down: false, reads: 0, writes: 0, beforeRead: null, beforeWrite: null };
  const from = () => {
    const query = { filters: {}, eq: (key, value) => ((query.filters[key] = value), query) };
    const fail = () => ({ data: null, error: { message: "Failed to fetch" } });
    query.maybeSingle = async () => {
      table.reads += 1;
      const found = table.row && structuredClone(table.row);
      await table.beforeRead?.();
      return table.down ? fail() : { data: found, error: null };
    };
    query.select = (columns) => {
      if (!query.patch) return query;
      return (async () => {
        await table.beforeWrite?.();
        if (table.down) return fail();
        if (table.row.updated_at !== query.filters.updated_at) return { data: [], error: null };
        table.row = { ...table.row, ...structuredClone(query.patch) };
        table.writes += 1;
        return { data: [{ [columns]: query.filters.user_id }], error: null };
      })();
    };
    query.update = (patch) => ((query.patch = patch), query);
    query.upsert = async (next) => {
      if (table.down) return fail();
      table.row = structuredClone(next);
      table.writes += 1;
      return { error: null };
    };
    return query;
  };
  const state = { authUser: null, syncBase: base, undoSnapshots: {}, cloudConflict: null, localSaveError: "" };
  const calls = { toasts: [], recovery: [], written: null };
  const client = { from, auth: { signOut: async () => ({ error: null }) } };
  const cloud = createCloud({
    HAS_CLOUD_CONFIG: true,
    CLOUD_TABLE: "t",
    APP_VERSION: "v",
    getCloudClient: () => client,
    setCloudClient: () => {},
    getData: () => data,
    setData: (next) => (data = next),
    state,
    mergeData,
    createDefaultData: () => make(),
    createDemoData: () => make([match("sample-1")]),
    syncMerge,
    writeLocalData: () => (calls.written = structuredClone({ ...data, syncBase: state.syncBase })),
    saveRecoveryPoint: (snapshot, reason) => (calls.recovery.push({ ids: ids(snapshot), reason }), true),
    recordDiagnostic: () => {},
    notifyToast: (title, message) => calls.toasts.push(`${title}: ${message}`),
    updateAuthControls: () => {},
    render: () => {},
    renderUnlessEditing: () => {},
    dataSummary: () => "요약",
  });
  const login = (id = "u1") => cloud.applyAuthSession({ user: { id } });
  return { cloud, table, state, calls, login, data: () => data, setData: (next) => (data = next) };
}

const at = (hour) => `2026-12-30T0${hour}:00:00.000Z`;
const rowOf = (data, hour = 1) => ({ user_id: "u1", data, updated_at: at(hour) });

test("저장에 실패한 기록은 다시 열 때 클라우드에 올라간다", async (t) => {
  t.mock.method(console, "error", () => {});
  const first = setup({ row: rowOf(make([match("예전")])) });
  await first.login();
  first.data().matches.unshift(match("오프라인"));
  first.table.down = true;
  assert.equal(await first.cloud.saveCloudData(), false);
  assert.match(first.calls.toasts.at(-1), /기록은 이 기기에 남아 있습니다/);

  const again = setup({ local: first.data(), row: first.table.row, base: first.calls.written.syncBase });
  await again.login();
  assert.deepEqual(ids(again.data()).sort(), ["예전", "오프라인"].sort());
  assert.deepEqual(ids(again.table.row.data).sort(), ["예전", "오프라인"].sort());
  assert.match(again.calls.toasts.at(-1), /이 기기에서 바뀐 기록\(전적 1건\)을 클라우드에 저장했습니다/);
});

test("다른 기기에서 저장한 기록이 있으면 덮어쓰지 않고 합친다", async () => {
  const env = setup({ row: rowOf(make([match("예전"), match("지울 것")])) });
  await env.login();
  env.table.row = rowOf(make([match("다른 기기"), match("예전"), match("지울 것")]), 2);
  env.setData(make([match("여기"), match("예전")]));
  assert.equal(await env.cloud.saveCloudData(), true);
  assert.deepEqual(ids(env.table.row.data).sort(), ["다른 기기", "여기", "예전"].sort());
  assert.deepEqual(ids(env.data()), ids(env.table.row.data));
  assert.match(env.calls.toasts.at(-1), /클라우드에서 바뀐 기록\(전적 1건\)을 이 기기에 반영했습니다/);
});

test("읽고 쓰는 사이에 다른 곳에서 저장하면 다시 읽어 합친다", async () => {
  const env = setup({ row: rowOf(make([match("예전")])) });
  await env.login();
  env.setData(make([match("여기"), match("예전")]));
  env.table.beforeWrite = () => {
    env.table.beforeWrite = null;
    env.table.row = rowOf(make([match("aegis_1"), match("예전")]), 3);
  };
  assert.equal(await env.cloud.saveCloudData(), true);
  assert.deepEqual(ids(env.table.row.data).sort(), ["aegis_1", "여기", "예전"].sort());
});

test("통신하는 동안 적은 기록과 되돌리기 데이터를 지킨다", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const env = setup({ row: rowOf(make([match("예전")])) });
  await env.login();
  env.table.row = rowOf(make([match("다른 기기"), match("예전")]), 2);
  env.setData(make([]));
  env.state.undoSnapshots.undo = make([match("예전")]);
  env.table.beforeRead = () => {
    env.table.beforeRead = null;
    env.table.beforeWrite = () => {
      env.table.beforeWrite = null;
      env.data().matches.unshift(match("방금 적음"));
    };
  };
  await env.cloud.saveCloudData();
  assert.deepEqual(ids(env.data()).sort(), ["다른 기기", "방금 적음"].sort());
  assert.deepEqual(ids(env.state.undoSnapshots.undo).sort(), ["다른 기기", "예전"].sort());
  t.mock.timers.tick(700);
  await env.cloud.saveCloudData();
  assert.deepEqual(ids(env.table.row.data).sort(), ["다른 기기", "방금 적음"].sort());
});

test("클라우드가 그대로면 내려받지 않고 바로 저장한다", async () => {
  const env = setup({ row: rowOf(make([match("예전")])) });
  await env.login();
  for (const id of ["하나", "둘"]) {
    env.data().matches.unshift(match(id));
    await env.cloud.saveCloudData();
  }
  assert.deepEqual([env.table.reads, env.table.writes], [1, 2]);
  assert.deepEqual(ids(env.table.row.data), ["둘", "하나", "예전"]);
});

test("바뀐 것이 없으면 클라우드에 다시 쓰지 않는다", async () => {
  const env = setup({ row: rowOf(make([match("예전")], { b: 1, a: 2 })) });
  await env.login();
  env.data().settings.lastLocalSavedAt = at(5);
  await env.cloud.saveCloudData();
  assert.equal(env.table.writes, 0);
  assert.equal(env.calls.recovery.length, 0);
});

test("지운 것인지 알 수 없으면 고를 때까지 어느 쪽도 바꾸지 않는다", async () => {
  const local = make([match("여기만"), match("같음")]);
  const cloudData = make([match("같음"), match("저기만")]);
  for (const [choose, expected, recovery] of [
    ["mergeCloudConflictVersion", ["같음", "여기만", "저기만"], 0],
    ["applyCloudConflictVersion", ["같음", "저기만"], 1],
  ]) {
    const env = setup({ local: structuredClone(local), row: rowOf(cloudData) });
    await env.login();
    assert.equal(env.state.cloudConflict.onlyHere.matches.length, 1);
    assert.deepEqual([ids(env.data()), env.table.writes, env.state.syncBase], [["여기만", "같음"], 0, null]);
    await env.cloud[choose]();
    assert.deepEqual(ids(env.data()).sort(), expected.sort());
    assert.deepEqual(ids(env.table.row.data).sort(), expected.sort());
    assert.equal(env.state.cloudConflict, null);
    assert.equal(env.calls.recovery.length, recovery);
  }
});

test("로그아웃한 뒤 이 기기를 비우고 다시 로그인해도 클라우드 기록이 남는다", async () => {
  const env = setup({ row: rowOf(make([match("a"), match("b")])) });
  await env.login();
  await env.cloud.logoutGoogle();
  assert.equal(env.calls.written.syncBase.signedOut, true);
  env.setData(make());
  await env.login();
  assert.deepEqual(ids(env.data()), ["a", "b"]);
  assert.deepEqual(ids(env.table.row.data), ["a", "b"]);
});

test("다른 기기에서 많이 지웠으면 반영하기 전에 복구 지점을 남긴다", async () => {
  const many = Array.from({ length: 6 }, (_, index) => match(`m${index}`));
  const env = setup({ row: rowOf(make(many)) });
  await env.login();
  env.table.row = rowOf(make(), 2);
  await env.cloud.saveCloudData();
  assert.deepEqual(ids(env.data()), []);
  assert.deepEqual(env.calls.recovery.at(-1).ids, ids({ matches: many }));
});
