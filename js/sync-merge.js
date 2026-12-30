/**
 * js/sync-merge.js — 이 기기와 클라우드에서 따로 바뀐 데이터를 기록 단위로 합치는 규칙
 *
 * 마지막으로 맞춘 상태의 표시(marks: 기록 id 마다 내용을 줄인 값)를 기준으로 삼는다.
 * 한쪽에만 있는 기록이 기준에 없으면 새로 적은 것이고, 기준에 있으면 다른 쪽에서 지운 것이다.
 * 표시는 기기 데이터와 한 덩어리로 저장한다. 따로 저장하면 둘 중 하나만 남았을 때
 * 멀쩡한 기록을 지운 것으로 잘못 읽는다.
 *
 * 넘겨받는 데이터는 모두 store 의 mergeData 를 거친 것이어야 한다. 화면과 네트워크 의존 없음.
 *
 * - 브라우저: window.JJM.syncMerge
 * - Node(테스트): module.exports 동일
 */
(function () {
  const RECORD_KINDS = ["matches", "decks", "tournaments", "personalEvents"];
  const KIND_LABELS = { matches: ["전적", "건"], decks: ["덱", "개"], tournaments: ["대회", "개"], personalEvents: ["개인 일정", "개"] };
  // 저장한 시각은 기기마다 다르므로 비교하지 않는다.
  const UNSYNCED_SETTINGS = new Set(["lastLocalSavedAt"]);

  // 클라우드(jsonb)는 키 순서를 바꿔 돌려주므로 순서를 맞춰 비교한다.
  function stableText(value) {
    if (Array.isArray(value)) return `[${value.map(stableText).join()}]`;
    if (!value || typeof value !== "object") return JSON.stringify(value) || "null";
    const keys = Object.keys(value).filter((key) => value[key] !== undefined);
    return `{${keys.sort().map((key) => `"${key}":${stableText(value[key])}`).join()}}`;
  }

  // cyrb53. 내용이 같은지만 보면 되므로 짧은 값으로 줄인다.
  function shortHash(text) {
    let a = 0xdeadbeef;
    let b = 0x41c6ce57;
    for (let i = 0; i < text.length; i += 1) {
      const code = text.charCodeAt(i);
      a = Math.imul(a ^ code, 2654435761);
      b = Math.imul(b ^ code, 1597334677);
    }
    a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
    b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
    return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
  }

  // 카드 이름은 카드 목록이 도착했는지에 따라 달라지므로 덱을 비교할 때 뺀다.
  const plainCards = (cards) => (cards || []).map(({ cardNumber, level, type, count, art }) => ({ cardNumber, level, type, count, art }));

  function markOf(record) {
    const { createdAt, updatedAt, ...content } = record;
    if (content.cards) content.cards = plainCards(content.cards);
    if (content.versions) content.versions = content.versions.map((version) => ({ ...version, cards: plainCards(version.cards) }));
    return shortHash(stableText(content));
  }

  const idOf = (record) => String(record.id || markOf(record));
  const settingRecords = (settings) =>
    Object.entries(settings || {})
      .filter(([key]) => !UNSYNCED_SETTINGS.has(key))
      .map(([key, value]) => ({ id: key, value, updatedAt: value?.updatedAt }));
  const typeRecords = (types) => (types || []).map((type) => ({ id: type }));

  function marksOf(data) {
    const marksFor = (records) => Object.fromEntries(records.map((record) => [idOf(record), markOf(record)]));
    const marks = { settings: marksFor(settingRecords(data.settings)), matchTypes: marksFor(typeRecords(data.matchTypes)) };
    RECORD_KINDS.forEach((kind) => {
      marks[kind] = marksFor(data[kind] || []);
    });
    return marks;
  }

  const sameMarks = (left, right) => stableText(left) === stableText(right);
  const timeOf = (value) => new Date(value || 0).getTime() || 0;

  function mergeRecords(base = {}, local, cloud) {
    const theirs = new Map(cloud.map((record) => [idOf(record), record]));
    const seen = new Set();
    const records = [];
    let clashes = 0;
    let fromCloud = 0;
    local.forEach((record) => {
      const id = idOf(record);
      seen.add(id);
      const mark = markOf(record);
      const other = theirs.get(id);
      const changedHere = mark !== base[id];
      if (!other) {
        if (changedHere) records.push(record);
        return;
      }
      const otherMark = markOf(other);
      const changedThere = otherMark !== base[id];
      if (mark === otherMark || !changedThere) records.push(record);
      else if (!changedHere) records.push(other);
      else {
        // 양쪽에서 고쳤으면 나중에 고친 것을 남긴다.
        clashes += 1;
        records.push(timeOf(other.updatedAt) > timeOf(record.updatedAt) ? other : record);
      }
    });
    cloud.forEach((record) => {
      const id = idOf(record);
      if (seen.has(id) || base[id] === markOf(record)) return;
      fromCloud += 1;
      records.push(record);
    });
    return { records, clashes, fromCloud };
  }

  /** 기준(base) 이후 이 기기와 클라우드에서 각각 바뀐 것을 합친다. clashes 는 양쪽에서 고친 기록 수 */
  function mergeChanges(base, local, cloud) {
    const merged = {};
    let clashes = 0;
    RECORD_KINDS.forEach((kind) => {
      const result = mergeRecords(base[kind], local[kind] || [], cloud[kind] || []);
      clashes += result.clashes;
      merged[kind] = result.records;
      // 전적 배열은 최근에 적은 것이 앞이다.
      if (kind === "matches" && result.fromCloud) merged[kind].sort((a, b) => timeOf(b.createdAt || b.date) - timeOf(a.createdAt || a.date));
    });
    // 다른 쪽에서 지운 대회에 연결된 전적은 앱에서 대회를 지울 때처럼 연결만 푼다.
    const tournaments = new Set(merged.tournaments.map(idOf));
    merged.matches = merged.matches.map((match) =>
      match.tournamentId && !tournaments.has(match.tournamentId) && base.tournaments?.[match.tournamentId]
        ? { ...match, tournamentId: "", roundStage: "none", roundLabel: "" }
        : match
    );
    const settings = mergeRecords(base.settings, settingRecords(local.settings), settingRecords(cloud.settings)).records;
    merged.settings = Object.fromEntries(settings.map((record) => [record.id, record.value]));
    const savedAt = local.settings?.lastLocalSavedAt || cloud.settings?.lastLocalSavedAt;
    if (savedAt) merged.settings.lastLocalSavedAt = savedAt;
    merged.matchTypes = mergeRecords(base.matchTypes, typeRecords(local.matchTypes), typeRecords(cloud.matchTypes)).records.map((record) => record.id);
    return { data: merged, clashes };
  }

  /** known 에 없거나 달라진 기록만 고른다. 고른 전적이 쓰는 덱과 대회는 함께 가져간다. */
  function newRecords(data, known) {
    const isNew = (kind) => (record) => markOf(record) !== known[kind]?.[idOf(record)];
    const matches = (data.matches || []).filter(isNew("matches"));
    const decksInUse = new Set(matches.map((match) => match.deckId));
    const tournamentsInUse = new Set(matches.map((match) => match.tournamentId));
    return {
      settings: {},
      matchTypes: (data.matchTypes || []).filter((type) => !known.matchTypes?.[type]),
      decks: (data.decks || []).filter((deck) => decksInUse.has(deck.id) || isNew("decks")(deck)),
      tournaments: (data.tournaments || []).filter((item) => tournamentsInUse.has(item.id) || isNew("tournaments")(item)),
      matches,
      personalEvents: (data.personalEvents || []).filter(isNew("personalEvents")),
    };
  }

  const hasRecords = (data) => RECORD_KINDS.some((kind) => data[kind]?.length);

  /** data 에는 있고 marks 에는 없는 기록 */
  const recordsMissingFrom = (marks, data) =>
    Object.fromEntries(RECORD_KINDS.map((kind) => [kind, (data[kind] || []).filter((record) => !marks[kind]?.[idOf(record)])]));

  // 로그아웃한 동안 이 기기에서 지운 것은 클라우드에서 지우지 않는다. 기준에서 빼면 새 기록처럼 돌아온다.
  function marksStillHere(marks, data) {
    const here = marksOf(data);
    return Object.fromEntries(
      Object.entries(marks).map(([kind, items]) => [kind, Object.fromEntries(Object.entries(items).filter(([id]) => here[kind]?.[id]))])
    );
  }

  /**
   * 이 기기(local)와 클라우드(cloud, 저장된 적이 없으면 null)를 맞춘 결과를 정한다.
   * base 는 마지막으로 맞춘 상태 { userId, marks, signedOut }, starter 는 처음 여는 사람에게 보여 주는 샘플 데이터.
   * 어느 쪽에서 지운 것인지 알 수 없는 기록이 있으면 { ask } 를, 아니면 { data, clashes } 를 돌려준다.
   */
  function planSync({ local, cloud, base, userId, starter, confirmed = false }) {
    const otherAccount = Boolean(base) && base.userId !== userId;
    if (!cloud && !otherAccount) return { data: local, clashes: 0 };
    if (base && !otherAccount) return mergeChanges(base.signedOut ? marksStillHere(base.marks, local) : base.marks, local, cloud);

    // 다른 계정에 이미 저장된 기록은 그 계정에 남아 있으므로 옮기지 않는다. 새 계정이 비어 있으면 옮길지 묻는다.
    const starterMarks = marksOf(starter);
    const mine = newRecords(local, otherAccount && cloud ? base.marks : starterMarks);
    const theirs = cloud || {};
    const cloudMarks = marksOf(theirs);
    const onlyHere = recordsMissingFrom(cloudMarks, mine);
    // 같은 기록이 있으면 예전에 맞춘 적이 있는 기기다. 여기에만 있는 기록은 다른 기기에서 지운 것일 수 있다.
    const syncedBefore = RECORD_KINDS.some((kind) =>
      (local[kind] || []).some((record) => !starterMarks[kind][idOf(record)] && cloudMarks[kind][idOf(record)])
    );
    if (!confirmed && hasRecords(onlyHere) && (otherAccount || syncedBefore)) return { ask: { onlyHere, otherAccount } };
    return mergeChanges({}, mine, theirs);
  }

  /** 저장해 둔 기준을 읽는다. 앱이 바뀌어 같은 기록을 다르게 정리하게 되면 표시도 새 모양에 맞춘다. */
  function readBase(saved, current, version) {
    const base = saved.syncBase;
    if (!base?.userId || !base.marks) return null;
    if (base.version === version) return base;
    const marks = { ...base.marks };
    RECORD_KINDS.forEach((kind) => {
      const now = new Map((current[kind] || []).map((record) => [idOf(record), record]));
      marks[kind] = { ...marks[kind] };
      (saved[kind] || []).forEach((record) => {
        const id = idOf(record);
        if (now.has(id) && marks[kind][id] === markOf(record)) marks[kind][id] = markOf(now.get(id));
      });
    });
    return { ...base, version, marks };
  }

  /** from 에서 to 로 가며 달라진 기록 수. lost 는 from 에 있던 내용이 사라지거나 바뀐 수 */
  function countChanges(from, to) {
    const counts = { total: 0, lost: 0 };
    RECORD_KINDS.forEach((kind) => {
      const before = from[kind] || {};
      const after = to[kind] || {};
      const lost = Object.keys(before).filter((id) => before[id] !== after[id]).length;
      const added = Object.keys(after).filter((id) => !before[id]).length;
      counts[kind] = lost + added;
      counts.total += lost + added;
      counts.lost += lost;
    });
    return counts;
  }

  /** "전적 2건, 덱 1개" */
  function countText(counts) {
    return RECORD_KINDS.map((kind) => [kind, Array.isArray(counts[kind]) ? counts[kind].length : counts[kind]])
      .filter(([, count]) => count)
      .map(([kind, count]) => `${KIND_LABELS[kind][0]} ${count}${KIND_LABELS[kind][1]}`)
      .join(", ");
  }

  const api = { marksOf, sameMarks, mergeChanges, newRecords, hasRecords, recordsMissingFrom, planSync, readBase, countChanges, countText };

  if (typeof window !== "undefined") {
    window.JJM = window.JJM || {};
    window.JJM.syncMerge = api;
  }
  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
})();
