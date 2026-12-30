/**
 * js/card-search.js — 카드 검색(검색어 해석, 매칭, 정확도 순서, 상세 필터)
 *
 * 홈 카드 검색과 덱 빌더가 같은 규칙을 쓴다.
 * - 검색어를 띄어쓰기로 나눠 모든 단어가 맞는 카드를 찾는다("레드 아구몬", "bt21 블로커").
 * - 단어마다 이름(예전 번역, 같은 디지몬의 다른 표기, 일본어 포함), 번호,
 *   카드 정보(종류, 색, 레벨, 코스트, 속성, 유형, 레어도), 효과 문구를 본다.
 * - 제품 이름을 통째로 치면 그 제품의 카드만 고른다("TIME STRANGER 블로커").
 * - 초성만 치면 이름의 초성과 비교한다("ㅇㄱㅁ").
 * - 기본 순서일 때는 이름이 맞는 카드가 효과에서 언급만 된 카드보다 먼저 나온다.
 *
 * DI: 카드 목록, 제품 이름, 효과 데이터, 라벨 함수만 주입. 화면(DOM) 의존 없음.
 *
 * - 브라우저: window.JJM.cardSearch.createCardSearch(deps)
 * - Node(테스트): module.exports 동일
 */
(function () {
  const INITIAL_CONSONANTS = "ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ";
  // 화면에는 레드/블루로 쓰지만 검색창에는 우리말 색 이름도 많이 친다.
  const COLOR_WORDS = {
    red: ["빨강색", "빨간색"],
    blue: ["파랑색", "파란색"],
    yellow: ["노랑색", "노란색", "옐로우"],
    green: ["초록색", "녹색"],
    black: ["검정색", "검은색"],
    purple: ["보라색"],
    white: ["흰색", "하양색", "하얀색"],
  };
  // 검색어가 맞은 자리. 작을수록 앞에 나온다.
  const RANK = { number: 0, name: 1, facts: 2, effect: 3 };

  // 공백과 기호를 빼고 비교한다. 전각 문자(Ｘ)는 반각으로 맞추고, 치다 만 낱자(오메가ㅁ)는 무시한다.
  function compact(value) {
    return String(value || "")
      .replace(/[ㄱ-ㅎㅏ-ㅣ]/g, "")
      .normalize("NFKC")
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]/gu, "");
  }

  function initialsOf(value) {
    return Array.from(value, (char) => {
      const offset = char.charCodeAt(0) - 0xac00;
      return offset >= 0 && offset < 11172 ? INITIAL_CONSONANTS[Math.floor(offset / 588)] : "";
    }).join("");
  }

  function createDefaultCardFilters() {
    return {
      colors: [],
      levels: [],
      attributes: [],
      form: "",
      type: "all",
      set: "all", // "BT" 는 그 계열 전체, "BT21" 은 그 세트만
      rarity: "all",
      costMin: "",
      costMax: "",
      dpMin: "",
      dpMax: "",
      sort: "catalog",
    };
  }

  function toggleFilterValue(filters, group, value) {
    const values = filters[group];
    return { ...filters, [group]: values.includes(value) ? values.filter((item) => item !== value) : [...values, value] };
  }

  function activeFilterCount(filters) {
    const chips = filters.colors.length + filters.levels.length + filters.attributes.length;
    const choices = ["type", "set", "rarity"].filter((key) => filters[key] !== "all").length;
    const typed = [filters.form.trim(), filters.costMin || filters.costMax, filters.dpMin || filters.dpMax].filter(Boolean).length;
    return chips + choices + typed + (filters.sort === "catalog" ? 0 : 1);
  }

  function setCodeOf(card) {
    return card.set || card.no.split("-")[0];
  }

  function seriesOf(card) {
    return setCodeOf(card).replace(/\d+$/, "");
  }

  function costOf(card) {
    return card.cost || card.dualCost;
  }

  // 값이 없는 카드(디지타마의 코스트 등)는 범위를 정하면 빠진다. 최소와 최대를 거꾸로 골라도 된다.
  function inRange(value, min, max) {
    if (!min && !max) return true;
    if (!value) return false;
    const bounds = [Number(min || 0), Number(max || Infinity)];
    return Number(value) >= Math.min(...bounds) && Number(value) <= Math.max(...bounds);
  }

  function matchesFilters(card, filters, formQuery) {
    if (filters.type !== "all" && card.type !== filters.type) return false;
    if (filters.colors.length && !filters.colors.includes(card.color) && !filters.colors.includes(card.color2)) return false;
    if (filters.levels.length && !filters.levels.includes(card.level)) return false;
    if (filters.attributes.length && !filters.attributes.includes(card.attribute)) return false;
    if (formQuery && !compact(card.form).includes(formQuery)) return false;
    if (filters.rarity !== "all" && card.rarity !== filters.rarity) return false;
    if (filters.set !== "all" && filters.set !== setCodeOf(card) && filters.set !== seriesOf(card)) return false;
    return inRange(costOf(card), filters.costMin, filters.costMax) && inRange(card.dp, filters.dpMin, filters.dpMax);
  }

  function parseQuery(raw) {
    const text = String(raw || "")
      .trim()
      .toLowerCase()
      // "Lv 6", "레벨 6" 은 한 단어로 본다.
      .replace(/(^|\s)(lv\.?|레벨)\s+(\d)(?=\s|$)/g, "$1$2$3");
    const words = text.split(/\s+/);
    const tokens = words.map((word, index) => {
      const token = { word, compact: compact(word), initials: /^[ㄱ-ㅎ]{2,}$/.test(word) ? word : "", near: null };
      // 짧은 숫자는 어느 효과에나 있어서, 앞 단어 가까이에 나올 때만 맞다고 본다("메모리 2" → "메모리를 +2").
      const previous = compact(words[index - 1]);
      if (previous && /^\d{1,3}$/.test(token.compact)) token.near = new RegExp(`${previous}[^\\d|]{0,4}${token.compact}(?!\\d)`);
      return token;
    });
    return {
      number: text.replace(/[\s-]+/g, ""),
      phrase: compact(text),
      tokens: tokens.filter((token) => token.compact || token.initials),
    };
  }

  function createCardSearch(deps) {
    const { CARD_CATALOG, CARD_SETS, KOREAN_CARD_EFFECTS, cardTypeLabel, colorLabel } = deps;

    // 카드 데이터에서 뽑은 값은 한 번만 계산한다. 데이터가 새로 도착하면 resetSearchCache 로 비운다.
    const computed = new Map();
    const once = (build) => () => {
      if (!computed.has(build)) computed.set(build, build());
      return computed.get(build);
    };
    const recent = new Map();
    function resetSearchCache() {
      computed.clear();
      recent.clear();
    }

    // String.localeCompare 는 호출마다 collator 를 새로 만들어 느리다. 하나를 만들어 재사용한다.
    const numericCollator = new Intl.Collator("ko", { numeric: true });
    const nameCollator = new Intl.Collator("ko");

    const withoutAce = (name) => compact(name).replace(/ace$/, "");
    const nameKey = (card) => withoutAce(card.jp || card.name);

    // 일본어 이름이 같은 카드들의 한글 표기를 모은다(テイルモン → 가트몬, 테일몬).
    // 한글 이름이 아직 없는 일본 선행 카드도 이 표기로 찾을 수 있다.
    function namesByJapaneseName() {
      const groups = new Map();
      CARD_CATALOG.forEach((card) => {
        const names = groups.get(nameKey(card)) || new Set();
        [card.name, card.aka].filter(Boolean).forEach((name) => names.add(withoutAce(name)));
        groups.set(nameKey(card), names);
      });
      return groups;
    }

    function buildEntry(card, groups) {
      const number = card.no.toLowerCase();
      const [numberSet, numberTail = ""] = number.split("-");
      const setCode = setCodeOf(card).toLowerCase();
      const names = [...new Set([...[card.name, card.aka, card.jp].map(compact), ...groups.get(nameKey(card))])].filter(Boolean);
      const colors = [card.color, card.color2].filter(Boolean);
      const effect = KOREAN_CARD_EFFECTS[card.no] || {};
      return {
        card,
        number,
        numberSet,
        numberTail,
        // "bt5" 와 "bt05" 를 모두 받는다. LM-063 은 번호(lm)와 수록 제품(lm9)이 다르다.
        codes: [numberSet, setCode, setCode.replace(/^(\D+)(\d)$/, (_match, series, digit) => `${series}0${digit}`)],
        names,
        initials: names.map(initialsOf).filter(Boolean),
        // 조각마다 따로 비교해야 이름 끝과 종류 앞이 이어져 엉뚱하게 맞는 일이 없다.
        facts: [
          "카드", // "레드 옵션 카드"처럼 붙여 쓰는 말
          cardTypeLabel(card.type),
          ...colors.flatMap((color) => [colorLabel(color), ...(COLOR_WORDS[color] || [])]),
          card.attribute,
          ...card.form.split(/[,，]/),
        ]
          .map(compact)
          .filter(Boolean),
        // 숫자가 든 값은 통째로 같을 때만 맞는다("3코"가 13코스트에 걸리지 않게).
        exact: [
          card.rarity,
          ...(card.level ? [`lv${card.level}`, `레벨${card.level}`, `${card.level}레벨`, `${card.level}렙`] : []),
          ...(costOf(card) ? [`${costOf(card)}코`, `${costOf(card)}코스트`] : []),
        ].map(compact),
        effect: [effect.mainEffect, effect.sourceEffect, effect.securityEffect, effect.altEffect].map(compact).filter(Boolean).join("|"),
      };
    }

    const searchEntries = once(() => {
      const groups = namesByJapaneseName();
      return CARD_CATALOG.map((card) => buildEntry(card, groups));
    });

    // 제품 이름 → 세트 코드. 카드 이름과 같은 제품(스타트 덱 "듀크몬")은 이름 검색과 섞이므로 뺀다.
    const setCodeByName = once(() => {
      const cardNames = new Set(CARD_CATALOG.map((card) => compact(card.name)));
      const products = Object.entries(CARD_SETS).map(([code, name]) => [compact(name), code]);
      return new Map(products.filter(([name]) => !cardNames.has(name)));
    });

    // 제품 이름을 이루는 단어들을 "그 제품에 실린 카드"라는 조건 하나로 바꾼다.
    // 일부만 친 말은 바꾸지 않는다. "로얄 나이츠"는 유형이지 제품 "vs 로얄 나이츠"가 아니다.
    function mergeProductNames(tokens) {
      for (let start = 0; start < tokens.length; start += 1) {
        for (let end = tokens.length; end > start; end -= 1) {
          const words = tokens.slice(start, end).map((token) => token.compact);
          const setCode = setCodeByName().get(words.join(""));
          if (setCode) return [...tokens.slice(0, start), { setCode }, ...mergeProductNames(tokens.slice(end))];
        }
      }
      return tokens;
    }

    // 세트 코드 경계를 지킨다. "bt21" 은 BT21-xxx 만 찾고 BT2-1xx 는 찾지 않는다.
    function numberMatches(entry, token) {
      if (token.word.includes("-") && entry.number.includes(token.word)) return true;
      if (/^\d+$/.test(token.word)) return entry.numberTail.startsWith(token.word);
      if (/^[a-z]+\d+-/.test(token.word)) return false;
      return entry.codes.some((code) => code.startsWith(token.compact)) || token.compact === entry.numberSet + entry.numberTail;
    }

    function tokenRank(entry, token) {
      if (token.setCode) return setCodeOf(entry.card) === token.setCode ? RANK.facts : null;
      if (token.initials) return entry.initials.some((initials) => initials.includes(token.initials)) ? RANK.name : null;
      if (entry.names.some((name) => name.includes(token.compact))) return RANK.name;
      if (numberMatches(entry, token) || entry.exact.includes(token.compact)) return RANK.facts;
      if (entry.facts.some((fact) => fact.includes(token.compact))) return RANK.facts;
      const inEffect = token.near ? token.near.test(entry.effect) : entry.effect.includes(token.compact);
      return inEffect ? RANK.effect : null;
    }

    // 이름, 초성, 세트 코드가 통째로 같은가("bt1" 은 BT1 이 BT10~19 보다 먼저).
    function isExact(entry, token) {
      return entry.names.includes(token.compact) || entry.initials.includes(token.initials) || entry.codes.includes(token.compact);
    }

    // 가장 약하게 맞은 단어가 순위를 정한다. 하나라도 안 맞으면 null.
    // 같은 순위에서는 통째로 같은 카드와 효과에 문구가 그대로 이어진 카드가 앞선다.
    function rankOf(entry, tokens, phrase) {
      const ranks = tokens.map((token) => tokenRank(entry, token));
      if (ranks.includes(null)) return null;
      const weakest = Math.max(...ranks);
      const exact = entry.names.includes(phrase) || tokens.some((token) => isExact(entry, token));
      const samePhrase = weakest === RANK.effect && entry.effect.includes(phrase);
      return weakest - (exact || samePhrase ? 0.5 : 0);
    }

    function findMatches(rawQuery) {
      const query = parseQuery(rawQuery);
      if (!query.tokens.length) return [];
      const entries = searchEntries();
      // 번호를 끝까지 친 경우("bt1 084")는 그 카드만 보여 준다.
      const numbered = entries.filter((entry) => entry.numberSet + entry.numberTail === query.number);
      if (numbered.length) return numbered.map((entry) => ({ card: entry.card, rank: RANK.number }));
      const tokens = mergeProductNames(query.tokens);
      const matches = entries
        .map((entry) => ({ card: entry.card, rank: rankOf(entry, tokens, query.phrase) }))
        .filter((match) => match.rank !== null);
      if (matches.length || !query.phrase) return matches;
      // 맞는 카드가 없으면 치다 만 제품 이름인지 본다("time str" → TIME STRANGER).
      return CARD_CATALOG.filter((card) => compact(CARD_SETS[setCodeOf(card)]).includes(query.phrase)).map((card) => ({
        card,
        rank: RANK.facts,
      }));
    }

    function comparerFor(sort) {
      const byNumber = (a, b) => numericCollator.compare(a.no, b.no);
      if (sort === "number") return byNumber;
      if (sort === "level") return (a, b) => (Number(a.level) || 99) - (Number(b.level) || 99) || byNumber(a, b);
      if (sort === "name") return (a, b) => nameCollator.compare(a.name, b.name) || byNumber(a, b);
      if (sort === "latest") {
        const prefix = (card) => card.no.match(/^[A-Z]+/)?.[0] || "";
        const setNumber = (card) => Number(card.no.match(/\d+/)?.[0] || 0);
        return (a, b) => numericCollator.compare(prefix(b), prefix(a)) || setNumber(b) - setNumber(a) || b.index - a.index;
      }
      return (a, b) => a.index - b.index;
    }

    // 조건이 그대로면(카드 수량만 바뀐 재렌더 등) 다시 계산하지 않는다.
    function searchCards({ query, filters }) {
      const key = JSON.stringify([query, filters]);
      if (recent.has(key)) return recent.get(key);
      const matches = query.trim() ? findMatches(query) : CARD_CATALOG.map((card) => ({ card, rank: 0 }));
      const formQuery = compact(filters.form);
      const compare = comparerFor(filters.sort);
      // 정렬을 직접 고르면 그 순서를 그대로 따르고, 기본 순서일 때만 정확도를 앞세운다.
      const byRank = filters.sort === "catalog" ? (a, b) => a.rank - b.rank : () => 0;
      const cards = matches
        .filter((match) => matchesFilters(match.card, filters, formQuery))
        .sort((a, b) => byRank(a, b) || compare(a.card, b.card))
        .map((match) => match.card);
      if (recent.size >= 8) recent.delete(recent.keys().next().value);
      recent.set(key, cards);
      return cards;
    }

    // 유형 입력칸의 추천 목록(파충류형, 로얄 나이츠 …). 카드가 많은 유형부터.
    const formOptions = once(() => {
      const counts = new Map();
      CARD_CATALOG.flatMap((card) => card.form.split(/[,，]/))
        .map((form) => form.trim())
        .filter(Boolean)
        .forEach((form) => counts.set(form, (counts.get(form) || 0) + 1));
      return [...counts].sort((a, b) => b[1] - a[1]).map(([form]) => form);
    });

    // 세트 선택지: 계열(BT, EX …)별로 묶고, 계열 안에서는 최신 세트가 위.
    const setGroups = once(() => {
      const groups = new Map();
      CARD_CATALOG.forEach((card) => {
        const series = seriesOf(card);
        groups.set(series, (groups.get(series) || new Set()).add(setCodeOf(card)));
      });
      return [...groups]
        .sort((a, b) => numericCollator.compare(a[0], b[0]))
        .map(([series, codes]) => ({
          series,
          name: CARD_SETS[series] || "",
          sets: [...codes]
            .filter((code) => code !== series)
            .sort((a, b) => numericCollator.compare(b, a))
            .map((code) => ({ code, name: CARD_SETS[code] || "" })),
        }));
    });

    const valuesOf = (read) => [...new Set(CARD_CATALOG.map(read).filter(Boolean))].sort((a, b) => a - b);
    const costOptions = once(() => valuesOf(costOf));
    const dpOptions = once(() => valuesOf((card) => card.dp));

    function setLabel(card) {
      const code = setCodeOf(card);
      return [code, CARD_SETS[code]].filter(Boolean).join(" ");
    }

    return { searchCards, formOptions, setGroups, costOptions, dpOptions, setLabel, resetSearchCache };
  }

  const api = { createCardSearch, createDefaultCardFilters, toggleFilterValue, activeFilterCount, compactText: compact, initialsOf };

  if (typeof window !== "undefined") {
    window.JJM = window.JJM || {};
    window.JJM.cardSearch = api;
  }
  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
})();
