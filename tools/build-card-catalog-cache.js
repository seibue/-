const fs = require("fs");
const https = require("https");
const path = require("path");
const { resolveCardTags } = require("./card-tags.js");
const { buildSetNames, productOfCard, productOptions, setCodeOfProduct } = require("./card-sets.js");
const { writeCatalog } = require("./catalog-file.js");

// 카드 카탈로그(목록/메타데이터)는 일본 공식 사이트(digimoncard.com)에서 가져온다.
// - 이유: dgchub 의존 제거 + 공식·완전한 카드 데이터(번호/색/형태/종류/레어도/이미지).
// - 한글 이름은 한국 공식(korean-card-effects.js, KR 사이트)에서 번호로 매칭해 채우고,
//   미발매(일본 선행) 카드는 같은 디지몬의 공식 이름을 따른다(official-names.js). 없으면 일본어 이름으로 남는다.
// - 속성/유형도 한국 공식이 우선이고, 없으면 일본 공식의 그 카드 값을 번역해 쓴다(card-tags.js).
// - 코스트/DP/일본어 이름/예전 번역 이름/제품 이름은 카드 검색용이다(js/card-search.js).
// - 효과는 별도(build-korean-card-effects-cache.js)에서 한국 공식으로 받는다.
const BASE_URL = "https://digimoncard.com/cards/";
const OUTPUT_FILE = path.resolve(process.cwd(), "card-catalog.js");
const KOREAN_EFFECTS_FILE = path.resolve(process.cwd(), "korean-card-effects.js");
const KOREAN_LIST_URL = "https://digimoncard.co.kr/index.php?mid=cardlist";
const EFFECT_OVERRIDES = require("./effect-overrides.json");
const { createOfficialNames } = require("./official-names.js");
const TAG_DICTIONARY = require("./jp-tag-dictionary.json");
const DELAY_MS = 150;

// 소스 구조가 또 바뀌어 대량 누락이 생겨도 빈/반토막 카탈로그를 덮어쓰지 않도록 하한선.
const MIN_EXPECTED_CARDS = 4000;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function fetchText(url) {
  return new Promise((resolve, reject) => {
    https
      .get(
        url,
        {
          headers: {
            Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
            "Accept-Language": "ja,en-US;q=0.8,en;q=0.6",
            Referer: BASE_URL,
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) JeonjeokmonCardCatalogBuilder/2.0",
          },
        },
        (response) => {
          if (response.statusCode >= 300 && response.statusCode < 400 && response.headers.location) {
            response.resume();
            resolve(fetchText(new URL(response.headers.location, url).toString()));
            return;
          }
          let body = "";
          response.setEncoding("utf8");
          response.on("data", (chunk) => {
            body += chunk;
          });
          response.on("end", () => {
            if (response.statusCode < 200 || response.statusCode >= 300) {
              reject(new Error(`HTTP ${response.statusCode}: ${url}`));
              return;
            }
            resolve(body);
          });
        }
      )
      .on("error", reject);
  });
}

function normalizeCardNumber(value) {
  return String(value || "")
    .replace(/[^a-z0-9-]/gi, "")
    .toUpperCase();
}

function cleanText(value) {
  return String(value || "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, " ")
    .trim();
}

// 일본어 색 → 내부 코드
const COLOR_MAP = { 赤: "red", 青: "blue", 黄: "yellow", 緑: "green", 黒: "black", 紫: "purple", 白: "white" };

function mapColors(colorDdHtml) {
  const matched = String(colorDdHtml || "").match(/赤|青|黄|緑|黒|紫|白/g) || [];
  const codes = matched.map((c) => COLOR_MAP[c]).filter(Boolean);
  return { color: codes[0] || "", color2: codes[1] || "" };
}

// 일본어 카드 분류(cardType) → 내부 종류. "デジモン/オプション" 같은 복합은 우선순위로 판정.
function mapType(cardTypeText) {
  const text = String(cardTypeText || "");
  if (text.includes("デジタマ")) return "digiEgg";
  if (text.includes("テイマー")) return "tamer";
  if (text.includes("デジモン")) return "digimon";
  if (text.includes("オプション")) return "option";
  return "other";
}

function extractField(itemHtml, className) {
  const re = new RegExp(`class="${className}"[^>]*>([\\s\\S]*?)<\\/`, "i");
  const match = String(itemHtml || "").match(re);
  return match ? cleanText(match[1]) : "";
}

function colorDd(itemHtml) {
  const match = String(itemHtml || "").match(/cardInfoTit"[^>]*>\s*色\s*<\/dt>\s*<dd[^>]*>([\s\S]*?)<\/dd>/i);
  return match ? match[1] : "";
}

function infoField(itemHtml, label) {
  const re = new RegExp(`cardInfoTit"[^>]*>\\s*${label}\\s*<\\/dt>\\s*<dd[^>]*>([\\s\\S]*?)<\\/dd>`, "i");
  const match = String(itemHtml || "").match(re);
  return match ? cleanText(match[1]) : "";
}

function numeric(value) {
  return /^\d+$/.test(value) ? value : "";
}

// 예전 비공식 번역 이름이 정발 이름과 다르면 검색용 별칭으로 남긴다(예: 펀치몬 → 정발 콰광몬).
function formerName(no, name) {
  const letters = (value) => String(value || "").replace(/[^\p{L}\p{N}]/gu, "");
  const former = String((EFFECT_OVERRIDES[no] || {}).name || "").trim();
  return former && letters(former) !== letters(name) ? former : "";
}

function parseCards(html) {
  return String(html || "")
    .split(/<li class="image_lists_item/)
    .slice(1)
    .map((item) => {
      const no = normalizeCardNumber(extractField(item, "cardNo"));
      if (!no) return null;
      const rarity = extractField(item, "cardRarity");
      const cardTypeText = extractField(item, "cardType");
      const lvText = extractField(item, "cardLv");
      const lv = (lvText.match(/(\d)/) || [, ""])[1];
      const jpName = extractField(item, "cardTitle");
      const { color, color2 } = mapColors(colorDd(item));
      const jpAttribute = infoField(item, "属性");
      const jpForm = infoField(item, "タイプ");
      // 듀얼 카드는 등장 코스트가 "D"(등장 불가)이고 옵션으로 쓸 때의 코스트가 따로 있다.
      const cost = numeric(infoField(item, "コスト"));
      const dualCost = numeric(infoField(item, "デュアル使用コスト"));
      const dp = numeric(infoField(item, "DP"));
      return { no, rarity, type: mapType(cardTypeText), lv, jpName, color, color2, jpAttribute, jpForm, cost, dualCost, dp };
    })
    .filter(Boolean);
}

function categoryIds(html) {
  return [
    ...new Set(
      [...String(html || "").matchAll(/<option value="(\d{4,})">/g)].map((match) => match[1])
    ),
  ];
}

// 한글 이름 + 한국 공식 속성/유형을 번호별로 반환.
function loadKoreanMeta() {
  if (!fs.existsSync(KOREAN_EFFECTS_FILE)) return {};
  try {
    const sandbox = { window: {} };
    const code = fs.readFileSync(KOREAN_EFFECTS_FILE, "utf8");
    // eslint-disable-next-line no-new-func
    new Function("window", code)(sandbox.window);
    const effects = sandbox.window.KOREAN_CARD_EFFECTS || {};
    const meta = {};
    Object.keys(effects).forEach((no) => {
      const entry = effects[no] || {};
      meta[normalizeCardNumber(no)] = {
        name: String(entry.name || "").trim(),
        released: Boolean(entry.sourceUrl), // 한국 공식에서 받은 카드. 없으면 이름도 비공식 번역이다.
        attribute: String(entry.attribute || "").trim(),
        form: String(entry.form || "").trim(),
      };
    });
    return meta;
  } catch (error) {
    console.warn("한글 메타 로드 실패(일본어 이름으로 대체):", error.message);
    return {};
  }
}

async function main() {
  const koreanMeta = loadKoreanMeta();
  console.log(`한글 메타 소스: ${Object.keys(koreanMeta).length}장`);

  const firstHtml = await fetchText(`${BASE_URL}?search=true`);
  const categories = categoryIds(firstHtml);
  if (!categories.length) throw new Error("카드 카테고리를 찾지 못했습니다(소스 구조 변경 가능).");
  console.log(`카테고리 ${categories.length}개`);
  const japaneseProducts = productOptions(firstHtml);
  const setCodeByCategory = new Map(japaneseProducts.map((product) => [product.id, setCodeOfProduct(product.name)]));
  const productCodes = [...setCodeByCategory.values()].filter(Boolean);
  const sets = buildSetNames(productOptions(await fetchText(KOREAN_LIST_URL)), japaneseProducts);
  console.log(`제품 이름 ${Object.keys(sets).length}개`);

  const byNumber = new Map();
  let koMatched = 0;

  for (const [index, category] of categories.entries()) {
    const url = `${BASE_URL}?search=true&category=${category}`;
    const html = await fetchText(url);
    const cards = parseCards(html);
    const productCode = setCodeByCategory.get(category) || "";
    cards.forEach((card) => {
      const known = byNumber.get(card.no);
      if (known) {
        // 병렬/중복은 첫 항목만 쓰되, 첫 항목에 빠진 속성/유형은 다른 판본에서 채운다.
        known.jpAttribute = known.jpAttribute || card.jpAttribute;
        known.jpForm = known.jpForm || card.jpForm;
        known.products.push(productCode);
        return;
      }
      byNumber.set(card.no, { ...card, products: [productCode] });
    });
    console.log(`[${index + 1}/${categories.length}] category ${category}, cards ${byNumber.size}`);
    await sleep(DELAY_MS);
  }

  const officialName = createOfficialNames(
    [...byNumber.values()].map(({ no, jpName }) => ({ jpName, officialName: koreanMeta[no]?.released ? koreanMeta[no].name : "" }))
  );
  const untranslated = new Map();
  let fromJapan = 0;
  const list = [...byNumber.values()].map((card) => {
    const meta = koreanMeta[card.no] || {};
    const tags = resolveCardTags(
      { krAttribute: meta.attribute, krForm: meta.form, jpAttribute: card.jpAttribute, jpForm: card.jpForm },
      TAG_DICTIONARY
    );
    if ((tags.attribute && !meta.attribute) || (tags.form && !meta.form)) fromJapan += 1;
    tags.untranslated.forEach((token) => untranslated.set(token, [...(untranslated.get(token) || []), card.no]));
    const name = (meta.released && meta.name) || officialName(card.jpName, meta.name) || meta.name || card.jpName;
    if (name !== card.jpName) koMatched += 1;
    const aka = formerName(card.no, name);
    const set = productOfCard(card.no, card.products, productCodes);
    return {
      no: card.no,
      lv: card.lv,
      name,
      type: card.type,
      color: card.color,
      color2: card.color2,
      rarity: card.rarity,
      img: "", // 앱은 런타임에 일본 공식 이미지를 받는다. 카탈로그엔 싣지 않음.
      // 아래 값은 있을 때만 실어 파일을 가볍게 유지한다.
      ...(tags.attribute ? { attribute: tags.attribute } : {}),
      ...(tags.form ? { form: tags.form } : {}),
      ...(card.cost ? { cost: card.cost } : {}),
      ...(card.dualCost ? { dualCost: card.dualCost } : {}),
      ...(card.dp ? { dp: card.dp } : {}),
      ...(name !== card.jpName ? { jp: card.jpName } : {}),
      ...(aka ? { aka } : {}),
      ...(set ? { set } : {}),
    };
  });
  console.log(`일본 공식 값으로 채운 태그: ${fromJapan}장`);
  untranslated.forEach((numbers, token) => {
    console.warn(`번역표(tools/jp-tag-dictionary.json)에 없는 용어: ${token} (${numbers.join(", ")})`);
  });

  const unnamed = [...new Set(list.map((card) => card.set || card.no.split("-")[0]))].filter((code) => !sets[code] && code !== "TOKEN");
  if (unnamed.length) console.warn(`제품 이름이 없는 세트: ${unnamed.join(", ")} (tools/card-sets.js 의 MANUAL_NAMES 에 추가)`);

  if (list.length < MIN_EXPECTED_CARDS) {
    throw new Error(
      `카탈로그 카드 수가 비정상적으로 적습니다(${list.length}). ` +
        `소스 구조가 바뀌었을 수 있어 기존 card-catalog.js를 보호하기 위해 중단합니다.`
    );
  }

  writeCatalog(OUTPUT_FILE, { cards: list, sets });

  const jpNameCount = list.length - koMatched;
  console.log(`Wrote ${list.length} cards to ${OUTPUT_FILE}`);
  console.log(`한글 이름: ${koMatched}장 / 일본어 이름(미발매 등): ${jpNameCount}장`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
