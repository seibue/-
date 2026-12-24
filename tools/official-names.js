/**
 * 정발 전 카드의 이름을 한국 공식 표기로 맞춘다.
 *
 * 같은 디지몬이나 테이머가 이미 정발된 카드에 있으면 한글 이름이 정해져 있다(チビモン = 꼬마몬).
 * 일본어 이름이 같은 정발 카드의 이름을 따르면 새 카드가 일본어나 비공식 번역("치비몬")으로 남지 않는다.
 */
const SUFFIXES = { X抗体: " X항체", ACE: " ACE" };

// cards: [{ jpName, officialName }] → (일본어 이름, 비공식 번역 이름) => 공식 한글 이름, 모르면 ""
function createOfficialNames(cards) {
  const counts = new Map();
  cards.forEach(({ jpName, officialName }) => {
    if (!jpName || !officialName) return;
    const names = counts.get(jpName) || new Map();
    names.set(officialName, (names.get(officialName) || 0) + 1);
    counts.set(jpName, names);
  });
  // 공식 표기가 갈리면(헉몬 7장, 핵몬 1장) 많이 쓰인 쪽을 따른다. 장수가 같으면 카드 순서와 상관없이 가나다순이다.
  const known = (jpName) =>
    [...(counts.get(jpName) || [])].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "ko"))[0]?.[0] || "";
  return (jpName, translated = "") => {
    // 일본어 표기만 같은 다른 디지몬이 있다(カリスモン: 칼리스몬과 어플몬 카리스몬). 번역이 그중 하나로 옮겼으면 따른다.
    if (counts.get(jpName)?.has(translated)) return translated;
    if (known(jpName)) return known(jpName);
    const [, base, suffix] = String(jpName).match(/^(.+?)(X抗体|ACE)$/) || [];
    return base && known(base) ? `${known(base)}${SUFFIXES[suffix]}` : "";
  };
}

module.exports = { createOfficialNames };
