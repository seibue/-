/**
 * js/views-card-filters.js — 카드 상세 검색 패널(렌더). 홈 카드 검색과 덱 빌더가 같이 쓴다.
 *
 * 항목은 두 곳이 같고, 이벤트를 나누는 data-속성만 scope("home" | "deck")를 따른다.
 * - 칩: data-action="toggle-{scope}-filter-value"
 * - 선택 상자: data-{scope}-filter-select="{필터 이름}"
 * - 유형 입력칸: data-{scope}-form-filter
 *
 * - 브라우저: window.JJM.viewsCardFilters.createCardFilterViews(deps)
 * - Node(테스트): module.exports 동일
 */
(function () {
  const LEVELS = ["2", "3", "4", "5", "6", "7"];
  const ATTRIBUTES = ["백신종", "데이터종", "바이러스종", "프리", "배리어블종", "불명"];
  const RARITIES = [
    ["C", "C"],
    ["U", "U"],
    ["R", "R"],
    ["SR", "SR"],
    ["SEC", "SEC"],
    ["UR", "UR"],
    ["P", "P (프로모션)"],
  ];
  const SORTS = [
    ["catalog", "기본 순서"],
    ["number", "카드 번호순"],
    ["latest", "최신 번호 우선"],
    ["level", "Lv 낮은 순"],
    ["name", "이름순"],
  ];

  function createCardFilterViews(deps) {
    const { escapeHTML, selectedAttr, activeFilterCount, colorMap, colorLabels, cardTypeLabels, formOptions, setGroups, costOptions, dpOptions } = deps;

    function renderOption(value, label, selected) {
      return `<option value="${escapeHTML(value)}"${selectedAttr(selected, value)}>${escapeHTML(label)}</option>`;
    }

    function renderChipSection(scope, filters, title, group, choices) {
      const chips = choices
        .map(([value, label]) => {
          const active = filters[group].includes(value);
          const dot = group === "colors" ? `<span class="color-dot" style="--dot-color: ${escapeHTML(colorMap[value])}"></span>` : "";
          return `
            <button class="deck-filter-chip${active ? " active" : ""}${dot ? " color-chip" : ""}" type="button"
              data-action="toggle-${scope}-filter-value" data-filter-group="${group}" data-filter-value="${escapeHTML(value)}"
              aria-pressed="${active}">${dot}${escapeHTML(label)}</button>
          `;
        })
        .join("");
      return `
        <div class="deck-filter-section">
          <span>${title}</span>
          <div class="deck-filter-chips ${group}">${chips}</div>
        </div>
      `;
    }

    function renderSelect(scope, filters, label, key, choices) {
      return `
        <label class="field">
          <span>${label}</span>
          <select class="select" data-${scope}-filter-select="${key}">
            ${choices.map(([value, text]) => renderOption(value, text, filters[key])).join("")}
          </select>
        </label>
      `;
    }

    function renderSetSelect(scope, filters) {
      const groups = setGroups()
        .map(({ series, name, sets }) => {
          const all = renderOption(series, name || (sets.length ? `${series} 전체` : series), filters.set);
          if (!sets.length) return all;
          const options = sets.map((set) => renderOption(set.code, `${set.code} ${set.name}`.trim(), filters.set)).join("");
          return `<optgroup label="${escapeHTML(series)}">${all}${options}</optgroup>`;
        })
        .join("");
      return `
        <label class="field wide">
          <span>수록 제품</span>
          <select class="select" data-${scope}-filter-select="set">${renderOption("all", "전체", filters.set)}${groups}</select>
        </label>
      `;
    }

    function renderRange(scope, filters, label, key, values) {
      const bound = (name, text) => `
        <select class="select" data-${scope}-filter-select="${key}${name}" aria-label="${label} ${text}">
          ${[["", text], ...values.map((value) => [value, value])].map(([value, shown]) => renderOption(value, shown, filters[`${key}${name}`])).join("")}
        </select>
      `;
      return `
        <div class="field range" role="group" aria-label="${label} 범위">
          <span>${label}</span>
          <div class="filter-range">${bound("Min", "최소")}<span aria-hidden="true">~</span>${bound("Max", "최대")}</div>
        </div>
      `;
    }

    // panelId 는 한 화면에 패널이 둘일 때(덱 빌더의 PC용, 모바일용) 추천 목록 id 가 겹치지 않게 한다.
    // 덱 빌더는 종류 선택이 검색창 옆에 따로 있어서 showType 을 끈다.
    function renderCardFilterPanel({ scope, filters, className = "", panelId = scope, resultText = "", clearAction, showType = false }) {
      const formListId = `${panelId}-form-options`;
      return `
        <div class="deck-advanced-search ${className}">
          <div class="deck-advanced-head">
            <div>
              <strong>상세 검색</strong>
              ${resultText ? `<span class="deck-advanced-result-count" data-builder-result-count>${escapeHTML(resultText)}</span>` : ""}
            </div>
            <button class="quiet-button" type="button" data-action="${clearAction}" data-filter-reset="${scope}"${activeFilterCount(filters) ? "" : " disabled"}>초기화</button>
          </div>
          ${renderChipSection(scope, filters, "색상", "colors", Object.entries(colorLabels))}
          ${renderChipSection(scope, filters, "Lv", "levels", LEVELS.map((level) => [level, `Lv.${level}`]))}
          ${renderChipSection(scope, filters, "속성", "attributes", ATTRIBUTES.map((attribute) => [attribute, attribute]))}
          <div class="deck-filter-grid">
            <label class="field wide">
              <span>유형</span>
              <input class="input" type="search" value="${escapeHTML(filters.form)}" placeholder="예: 로얄 나이츠" list="${formListId}" data-${scope}-form-filter autocomplete="off" />
              <datalist id="${formListId}">${formOptions().map((form) => `<option value="${escapeHTML(form)}"></option>`).join("")}</datalist>
            </label>
            ${renderSetSelect(scope, filters)}
            ${renderRange(scope, filters, "코스트", "cost", costOptions())}
            ${renderRange(scope, filters, "DP", "dp", dpOptions())}
            ${
              showType
                ? renderSelect(scope, filters, "종류", "type", [["all", "전체"], ...Object.entries(cardTypeLabels).filter(([type]) => type !== "other")])
                : ""
            }
            ${renderSelect(scope, filters, "레어도", "rarity", [["all", "전체"], ...RARITIES])}
            ${renderSelect(scope, filters, "정렬", "sort", SORTS)}
          </div>
        </div>
      `;
    }

    return { renderCardFilterPanel };
  }

  const api = { createCardFilterViews };

  if (typeof window !== "undefined") {
    window.JJM = window.JJM || {};
    window.JJM.viewsCardFilters = api;
  }
  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
})();
