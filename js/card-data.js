/**
 * js/card-data.js — 용량이 큰 데이터 파일을 첫 화면 뒤에 불러온다.
 *
 * 카드 목록, 정발 효과, Word 양식이 전체 용량의 절반을 차지해서 index.html 에 넣지 않는다.
 * - 카드 목록과 정발 효과: app.js 가 첫 화면을 그린 직후 loadCardData() 를 부른다.
 * - Word 양식: Word 저장을 누를 때 loadDocxTemplate() 이 받는다.
 * 다른 모듈은 처음부터 여기서 만든 빈 배열과 객체를 참조한다. 파일이 오면 새로 만들지 않고
 * 그 안을 채워야 이미 넘겨준 참조가 살아 있다.
 *
 * - 브라우저: window.JJM.cardData.createCardData(deps)
 * - Node(테스트): module.exports 동일 (loadScript, globals 를 주입)
 */
(function () {
  const DOCX_TEMPLATE_SRC = "deck-recipe-template.js?v=20260516-docx";

  function appendScript(src) {
    return new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = src;
      script.onload = resolve;
      script.onerror = () => {
        script.remove();
        reject(new Error(`${src} 파일을 받지 못했습니다.`));
      };
      document.head.append(script);
    });
  }

  const letters = (name) => String(name || "").replace(/[^\p{L}\p{N}]/gu, "");

  function createCardData(deps) {
    const { APP_VERSION, normalizeCatalogCard, onChange, onError, loadScript = appendScript, globals = window } = deps;

    const CARD_CATALOG = [];
    const CARD_SETS = {};
    const KOREAN_CARD_EFFECTS = {};
    const cardByNumber = new Map();
    let status = "loading"; // loading | ready | failed
    let pending = null;

    // 같은 번호의 다른 일러스트는 덱 구성에 필요 없어서 번호마다 처음 나온 카드만 쓴다.
    function fillCatalog(cards) {
      cards.forEach((card, index) => {
        const normalized = normalizeCatalogCard(card, index);
        if (!normalized.no || !normalized.name || cardByNumber.has(normalized.no)) return;
        cardByNumber.set(normalized.no, normalized);
        CARD_CATALOG.push(normalized);
      });
      Object.assign(CARD_SETS, globals.DIGIMON_CARD_SETS);
    }

    // 덱에는 저장할 때의 카드 이름이 남는다. 그사이 한글 이름이 나오거나 공식 표기로 바뀐 카드는 지금 이름으로 읽는다.
    // 카드 목록에 적힌 예전 이름과 같을 때만 바꾸므로 사용자가 직접 적은 이름은 그대로다.
    function currentCardName(number, savedName) {
      const card = cardByNumber.get(number);
      if (!card || savedName === card.name) return savedName;
      const saved = letters(savedName);
      return [card.name, card.aka, card.jp].some((name) => name && letters(name) === saved) ? card.name : savedName;
    }

    // 이름으로 먼저 찾을 수 있게 가벼운 카드 목록부터 받는다.
    const files = [
      { src: `card-catalog.js?v=${APP_VERSION}`, name: "DIGIMON_CARD_CATALOG", fill: fillCatalog },
      { src: `korean-card-effects.js?v=${APP_VERSION}`, name: "KOREAN_CARD_EFFECTS", fill: (effects) => Object.assign(KOREAN_CARD_EFFECTS, effects) },
    ];

    async function loadGlobal(src, name) {
      if (!globals[name]) await loadScript(src);
      // 공용 와이파이의 로그인 페이지처럼 엉뚱한 내용이 와도 script 는 성공으로 끝난다.
      if (!globals[name]) throw new Error(`${src} 내용이 올바르지 않습니다.`);
      return globals[name];
    }

    function setStatus(next) {
      status = next;
      onChange();
    }

    async function loadMissingFiles() {
      if (status === "failed") setStatus("loading");
      for (const file of files.filter((item) => !item.done)) {
        let content;
        try {
          content = await loadGlobal(file.src, file.name);
        } catch (error) {
          onError(error);
          setStatus("failed");
          return;
        }
        file.fill(content);
        file.done = true;
        setStatus(files.every((item) => item.done) ? "ready" : "loading");
      }
    }

    // 끝나면(실패 포함) 풀리는 Promise 를 돌려준다. 여러 곳에서 불러도 한 번만 받고,
    // 실패한 뒤에 다시 부르면 못 받은 파일만 다시 받는다.
    function loadCardData() {
      if (status === "ready") return Promise.resolve();
      pending =
        pending ||
        loadMissingFiles().finally(() => {
          pending = null;
        });
      return pending;
    }

    return {
      CARD_CATALOG,
      CARD_SETS,
      KOREAN_CARD_EFFECTS,
      cardDataStatus: () => status,
      currentCardName,
      loadCardData,
      loadDocxTemplate: () => loadGlobal(DOCX_TEMPLATE_SRC, "DECK_RECIPE_DOCX_TEMPLATE"),
    };
  }

  const api = { createCardData };

  if (typeof window !== "undefined") {
    window.JJM = window.JJM || {};
    window.JJM.cardData = api;
  }
  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
})();
