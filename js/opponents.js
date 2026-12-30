/**
 * js/opponents.js — 전적에 적은 상대 이름을 모아 제안하고, 다르게 적은 이름을 하나로 합친다.
 *
 * 같은 상대인지는 stats 의 matchupOpponentKey 로 본다(띄어쓰기와 대소문자는 따지지 않음).
 *
 * DI: data 는 재할당되므로 getData 로 받는다. 화면(DOM) 의존 없음.
 *
 * - 브라우저: window.JJM.opponents.createOpponents(deps)
 * - Node(테스트): module.exports 동일
 */
(function () {
  function createOpponents({ getData, normalizeOpponentDeckName, matchupOpponentKey, compactText, initialsOf }) {
    // 상대마다 한 줄. 최근에 만난 순서이고, 이름은 가장 최근에 적은 표기를 쓴다.
    function opponentRows() {
      const rows = new Map();
      const playedAt = (match) => `${match.date || ""}${match.createdAt || ""}`;
      [...getData().matches]
        .sort((a, b) => playedAt(b).localeCompare(playedAt(a)))
        .forEach((match) => {
          const name = normalizeOpponentDeckName(match.opponent);
          if (!name) return;
          const key = matchupOpponentKey(name);
          if (!rows.has(key)) rows.set(key, { key, name, total: 0 });
          rows.get(key).total += 1;
        });
      return [...rows.values()];
    }

    // 적던 글자가 들어간 이름. 앞부터 맞는 이름이 먼저 나오고, 초성만 적어도 찾는다.
    function suggestOpponents(query = "", limit = 6) {
      const names = opponentRows().map((row) => row.name);
      const typed = String(query).replace(/\s/g, "");
      const onlyInitials = /^[ㄱ-ㅎ]+$/.test(typed);
      const word = onlyInitials ? typed : compactText(typed);
      if (!word) return names.slice(0, limit);
      const place = (name) => (onlyInitials ? initialsOf(name.replace(/\s/g, "")) : compactText(name)).indexOf(word);
      const found = names.filter((name) => place(name) >= 0);
      return [...found.filter((name) => place(name) === 0), ...found.filter((name) => place(name) > 0)].slice(0, limit);
    }

    // 고른 이름으로 적힌 전적을 모두 target 으로 바꾼다. 바뀐 전적 수를 돌려준다.
    function mergeOpponents(keys, target) {
      const data = getData();
      const chosen = new Set(keys);
      const name = normalizeOpponentDeckName(target);
      const renamed = (opponent) => chosen.has(matchupOpponentKey(opponent)) && opponent !== name;
      const updatedAt = new Date().toISOString();
      let changed = 0;
      data.matches = data.matches.map((match) => {
        if (!renamed(match.opponent)) return match;
        changed += 1;
        return { ...match, opponent: name, updatedAt };
      });
      // 다음 기록에 미리 채워 두는 이름도 함께 바꾼다.
      const defaults = data.settings?.quickMatchDefaults;
      if (defaults && renamed(defaults.opponent)) {
        data.settings = { ...data.settings, quickMatchDefaults: { ...defaults, opponent: name } };
      }
      return changed;
    }

    return { opponentRows, suggestOpponents, mergeOpponents };
  }

  const api = { createOpponents };

  if (typeof window !== "undefined") {
    window.JJM = window.JJM || {};
    window.JJM.opponents = api;
  }
  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
})();
