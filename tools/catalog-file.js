// card-catalog.js 를 읽고 쓰는 공용 통로.
// 파일에는 전역이 두 개 있다: DIGIMON_CARD_CATALOG(카드 목록), DIGIMON_CARD_SETS(세트 코드 → 제품 이름).
// 도구마다 따로 쓰면 한쪽을 빠뜨리기 쉬워서 여기로 모은다.
const fs = require("fs");

function readCatalog(file) {
  const sandbox = { window: {} };
  // eslint-disable-next-line no-new-func
  new Function("window", fs.readFileSync(file, "utf8"))(sandbox.window);
  return { cards: sandbox.window.DIGIMON_CARD_CATALOG || [], sets: sandbox.window.DIGIMON_CARD_SETS || {} };
}

function writeCatalog(file, { cards, sets }) {
  const output =
    `window.DIGIMON_CARD_CATALOG = ${JSON.stringify(cards)};\n` + `window.DIGIMON_CARD_SETS = ${JSON.stringify(sets)};\n`;
  fs.writeFileSync(file, output, "utf8");
}

module.exports = { readCatalog, writeCatalog };
