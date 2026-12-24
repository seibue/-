// 세트 코드(BT24, ST15, LM9 …)와 제품 이름을 잇는 순수 로직.
//
// 한국 공식 카드 목록의 제품 이름이 우선이고, 한국에 아직 없는 제품은 일본 공식 이름을 쓴다.
// 이름에 일본어가 섞인 제품은 MANUAL_NAMES 의 한글 표기를 쓴다(정발되면 한국 공식 이름이 이긴다).

const MANUAL_NAMES = {
  P: "프로모션",
  BT3: "유니온 임팩트",
  ST25: "DIGIMON ALYSION 루비우스드라몬",
  ST26: "DIGIMON ALYSION 유키나몬",
  LM1: "디지몬 고스트 게임",
  LM3: "리미티드 카드 세트 2024",
  LM4: "트리드 바이스",
  LM5: "파이널 엘리시온",
  LM6: "빌리언 불릿",
};

// "부스터 팩", "ブースターパック" 처럼 제품 종류를 나타내는 앞말은 이름에서 뺀다.
const PRODUCT_KIND =
  /^(?:(?:부스터 팩|엑스트라 부스터|테마 부스터|리부트 부스터|스타트 덱|어드밴스 덱)|(?:ブースターパック|エクストラブースター|テーマブースター|リブートブースター|アドバンスブースター|スタートデッキ|スターターデッキ|アドバンスデッキ|リミテッドカードパック))\s*/;
const JAPANESE = /[\u3041-\u3096\u30a1-\u30fa\u4e00-\u9fff]/;

// 카드 목록 페이지의 제품 선택 상자를 [{ id, name }] 으로 읽는다.
function productOptions(html) {
  return [...String(html || "").matchAll(/<option[^>]*value="(\d+)"[^>]*>([\s\S]*?)<\/option>/g)].map((match) => ({
    id: match[1],
    name: match[2]
      .replace(/<[^>]+>/g, " ")
      .replace(/&amp;/g, "&")
      .replace(/&#0*39;|&apos;/g, "'")
      .replace(/\s+/g, " ")
      .trim(),
  }));
}

// "…【BT-27】" → "BT27", "…【BTK-24】" → "BT24". 묶음 제품(BTK-1.0)이나 프로모션은 "".
function setCodeOfProduct(name) {
  const match = String(name || "").match(/【([A-Z]+?)K?-0*(\d+)】/);
  return match ? `${match[1]}${match[2]}` : "";
}

function buildSetNames(koreanProducts, japaneseProducts) {
  const names = {};
  const add = (products, accept) =>
    products.forEach((product) => {
      const code = setCodeOfProduct(product.name);
      const name = product.name.replace(/\s*【[^】]*】\s*$/, "").replace(PRODUCT_KIND, "").trim();
      if (code && name && !names[code] && accept(name)) names[code] = name;
    });
  add(koreanProducts, () => true);
  add(japaneseProducts, (name) => !JAPANESE.test(name));
  Object.entries(MANUAL_NAMES).forEach(([code, name]) => {
    if (!names[code]) names[code] = name;
  });
  return names;
}

// 번호만으로 제품을 알 수 없는 카드의 수록 제품을 고른다(LM-063 → LM9, SD01-02 → ST25).
// 재수록 제품보다 번호와 같은 계열의 가장 이른 제품이 먼저다(LM-020 은 LM4 에도 실렸지만 LM1).
// 번호에서 바로 알 수 있는 카드(BT24-001)와 프로모션(P-001)은 "".
function productOfCard(no, codesOfCard, allProductCodes) {
  const own = String(no || "").split("-")[0];
  if (own === "P" || allProductCodes.includes(own)) return "";
  const codes = codesOfCard.filter(Boolean);
  const sameSeries = codes
    .filter((code) => code.startsWith(own))
    .sort((a, b) => a.localeCompare(b, "en", { numeric: true }));
  return sameSeries[0] || codes[0] || "";
}

module.exports = { buildSetNames, productOfCard, productOptions, setCodeOfProduct };
