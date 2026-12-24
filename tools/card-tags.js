// 카드 속성(attribute)·유형(form) 태그를 정하는 순수 로직.
//
// 우선순위: 한국 공식 값 → 일본 공식의 "그 카드" 값(属性/タイプ)을 번역한 값.
// 예전에는 빈 태그를 같은 이름의 다른 카드에서 베껴 왔는데, 같은 디지몬이라도 속성과 특징은
// 카드마다 달라서 틀린 태그가 섞였다(예: EX12-016 메탈그레이몬은 백신종인데 바이러스종으로 표시).

// 정식 속성값(표준 6종 + 앱몬 8종). 그 외 값은 속성 칸에 유형·특징이 잘못 들어온 것으로 본다.
const VALID_ATTRIBUTES = new Set([
  "백신종", "데이터종", "바이러스종", "프리", "배리어블종", "불명",
  "소셜", "게임", "툴", "시스템", "내비", "라이프", "갓", "엔터테인먼트",
]);

// 가나·한자 포함 여부. 가운뎃점(・)은 "디・리퍼"처럼 한국 공식 표기에도 쓰여 제외한다.
const JAPANESE = /[\u3041-\u3096\u30a1-\u30fa\u30fc\u4e00-\u9fff]/;

function splitTags(value) {
  return String(value || "")
    .split(/[/,，／]/)
    .map((token) => token.trim())
    .filter(Boolean);
}

function resolveCardTags(source, dictionary) {
  const untranslated = [];

  let attribute = String(source.krAttribute || "").trim();
  if (!VALID_ATTRIBUTES.has(attribute)) {
    const jpAttribute = String(source.jpAttribute || "").trim();
    const translated = dictionary.attribute[jpAttribute] || "";
    attribute = VALID_ATTRIBUTES.has(translated) ? translated : "";
  }

  // 한국 공식 유형에도 일본어가 그대로 남은 카드가 있어(예: 四大竜) 같은 번역표를 거친다.
  const krTokens = splitTags(source.krForm);
  const formTokens = (krTokens.length ? krTokens : splitTags(source.jpForm))
    .map((token) => {
      const translated = dictionary.form[token] || dictionary.formUnofficial[token];
      if (translated) return translated;
      if (!JAPANESE.test(token)) return token; // VB, TS, Ver.3 처럼 그대로 쓰는 용어
      untranslated.push(token);
      return "";
    })
    .filter(Boolean);

  return { attribute, form: [...new Set(formTokens)].join(","), untranslated };
}

module.exports = { VALID_ATTRIBUTES, resolveCardTags, splitTags };
