const fs = require("fs");
const https = require("https");
const path = require("path");

// 카드 카탈로그(목록/메타데이터)는 일본 공식 사이트(digimoncard.com)에서 가져온다.
// - 이유: dgchub 의존 제거 + 공식·완전한 카드 데이터(번호/색/형태/종류/레어도/이미지).
// - 한글 이름은 한국 공식(korean-card-effects.js, KR 사이트)에서 번호로 매칭해 채우고,
//   미발매(일본 선행) 카드는 일본어 이름으로 남긴다.
// - 효과는 별도(build-korean-card-effects-cache.js)에서 한국 공식으로 받는다.
const BASE_URL = "https://digimoncard.com/cards/";
const OUTPUT_FILE = path.resolve(process.cwd(), "card-catalog.js");
const KOREAN_EFFECTS_FILE = path.resolve(process.cwd(), "korean-card-effects.js");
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
      return { no, rarity, type: mapType(cardTypeText), lv, jpName, color, color2 };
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

// 한글 이름 + 속성/유형을 번호별로 반환. 속성·유형은 한국 공식에서만 오는 정보라 카탈로그에 합류시킨다.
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

// 정식 속성값(표준 6종 + 앱몬 8종). 그 외 값은 속성 칸에 잘못 들어온 것으로 본다.
const VALID_ATTRIBUTES = new Set([
  "백신종", "데이터종", "바이러스종", "프리", "배리어블종", "불명",
  "소셜", "게임", "툴", "시스템", "내비", "라이프", "갓", "엔터테인먼트",
]);

// 한국 공식 '속성' 칸에 유형(렛서형 등)·특징(로얄 나이츠 등)이 섞여 들어오는 경우를 정리한다.
// - 정식 속성이면 그대로(앱몬 속성 포함). 동의어는 정규화.
// - 비정상 속성값은 '형'으로 끝나는 토큰만 유형(form)으로 옮기고 속성은 비운다.
// - 유형(form) 칸은 공식 '유형,특징' 표기를 보존(건드리지 않음).
function sanitizeAttrForm(attribute, form) {
  let attr = String(attribute || "").trim();
  let frm = String(form || "").trim();
  if (attr === "종족불명") attr = "불명";
  if (attr === "엔터테인") attr = "엔터테인먼트";
  if (attr && !VALID_ATTRIBUTES.has(attr)) {
    const tokens = attr.split(/[/,]/).map((t) => t.trim()).filter(Boolean);
    const formTokens = tokens.filter((t) => t.endsWith("형"));
    if (formTokens.length) {
      const have = new Set(frm.split(/[/,]/).map((t) => t.trim()).filter(Boolean));
      const add = formTokens.filter((t) => !have.has(t));
      frm = [...(frm ? [frm] : []), ...add].join(",");
    }
    attr = "";
  }
  return { attribute: attr, form: frm };
}

// 속성/유형은 디지몬 종족 고유값(가트몬=항상 성수형 백신종)이라, 미발매(비공식 번역) 세트처럼
// 한국 공식 데이터가 없는 카드는 같은 이름의 다른 카드에서 값을 채워 넣는다.
// 이름이 유일한 신규 디지몬은 여전히 비게 되나, 그건 공식 데이터 공개 전까지 불가피.
function backfillMetaByName(list) {
  const known = new Map();
  list.forEach((card) => {
    if (!card.name) return;
    const entry = known.get(card.name) || {};
    if (card.attribute && !entry.attribute) entry.attribute = card.attribute;
    if (card.form && !entry.form) entry.form = card.form;
    known.set(card.name, entry);
  });
  let filledAttr = 0;
  let filledForm = 0;
  list.forEach((card) => {
    const entry = known.get(card.name);
    if (!entry) return;
    if (!card.attribute && entry.attribute) {
      card.attribute = entry.attribute;
      filledAttr += 1;
    }
    if (!card.form && entry.form) {
      card.form = entry.form;
      filledForm += 1;
    }
  });
  console.log(`이름 기반 백필: 속성 ${filledAttr}장 · 유형 ${filledForm}장`);
}

async function main() {
  const koreanMeta = loadKoreanMeta();
  console.log(`한글 메타 소스: ${Object.keys(koreanMeta).length}장`);

  const firstHtml = await fetchText(`${BASE_URL}?search=true`);
  const categories = categoryIds(firstHtml);
  if (!categories.length) throw new Error("카드 카테고리를 찾지 못했습니다(소스 구조 변경 가능).");
  console.log(`카테고리 ${categories.length}개`);

  const byNumber = new Map();
  let koMatched = 0;

  for (const [index, category] of categories.entries()) {
    const url = `${BASE_URL}?search=true&category=${category}`;
    const html = await fetchText(url);
    const cards = parseCards(html);
    cards.forEach((card) => {
      if (byNumber.has(card.no)) return; // 병렬/중복은 첫 항목만
      const meta = koreanMeta[card.no] || {};
      if (meta.name) koMatched += 1;
      byNumber.set(card.no, {
        no: card.no,
        lv: card.lv,
        name: meta.name || card.jpName,
        type: card.type,
        color: card.color,
        color2: card.color2,
        rarity: card.rarity,
        // 속성/유형은 한국 공식에서만 오므로 있을 때만 실어 파일을 가볍게 유지한다.
        ...(meta.attribute ? { attribute: meta.attribute } : {}),
        ...(meta.form ? { form: meta.form } : {}),
        img: "", // 앱은 런타임에 일본 공식 이미지를 받는다. 카탈로그엔 싣지 않음.
      });
    });
    console.log(`[${index + 1}/${categories.length}] category ${category}, cards ${byNumber.size}`);
    await sleep(DELAY_MS);
  }

  const list = [...byNumber.values()];
  backfillMetaByName(list);

  // 속성 칸에 유형/특징이 섞여 들어온 카드를 정리(백필로 번진 것까지 최종 정리).
  let sanitizedAttr = 0;
  list.forEach((card) => {
    const { attribute, form } = sanitizeAttrForm(card.attribute, card.form);
    if (card.attribute && !attribute) sanitizedAttr += 1;
    if (attribute) card.attribute = attribute;
    else delete card.attribute;
    if (form) card.form = form;
    else delete card.form;
  });
  console.log(`속성 칸 정리: ${sanitizedAttr}장(유형/특징 혼입 제거)`);

  if (list.length < MIN_EXPECTED_CARDS) {
    throw new Error(
      `카탈로그 카드 수가 비정상적으로 적습니다(${list.length}). ` +
        `소스 구조가 바뀌었을 수 있어 기존 card-catalog.js를 보호하기 위해 중단합니다.`
    );
  }

  const output = `window.DIGIMON_CARD_CATALOG = ${JSON.stringify(list)};\n`;
  fs.writeFileSync(OUTPUT_FILE, output, "utf8");

  const jpNameCount = list.length - koMatched;
  console.log(`Wrote ${list.length} cards to ${OUTPUT_FILE}`);
  console.log(`한글 이름: ${koMatched}장 / 일본어 이름(미발매 등): ${jpNameCount}장`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
