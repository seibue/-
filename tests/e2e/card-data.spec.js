/**
 * 카드 데이터를 늦게 받는 동안과 받지 못했을 때의 화면 (Playwright)
 * 실행: npm run test:e2e
 */
const fs = require("fs");
const { test, expect } = require("@playwright/test");

// 서비스워커를 거친 요청은 page.route 로 붙잡을 수 없다.
test.use({ serviceWorkers: "block" });

// 카드 목록 요청을 붙잡아 둔다. 돌려준 함수를 부르면 보내 준다.
// 요청이 끝나야 load 이벤트가 오므로 그 전에 넘어간다.
async function holdCatalog(page) {
  let release;
  const released = new Promise((resolve) => (release = resolve));
  await page.route("**/card-catalog.js*", async (route) => {
    await released;
    await route.continue();
  });
  await page.goto("/", { waitUntil: "domcontentloaded" });
  return release;
}

const cardDataLoaded = (page) => page.waitForFunction(() => window.DIGIMON_CARD_CATALOG && window.KOREAN_CARD_EFFECTS);
const openDeckEditor = async (page) => {
  await page.locator('[data-tab="decks"]').first().click();
  await page.locator('[data-action="edit-deck"]').first().click();
};

test("홈 검색: 카드 목록이 늦게 와도 입력하던 칸을 지키며 결과와 선택지를 채운다", async ({ page }) => {
  const release = await holdCatalog(page);
  await page.locator('[data-action="toggle-home-search-advanced"]').click();
  const search = page.locator("[data-home-card-search]");
  await search.fill("아구몬");
  await expect(page.getByText("카드 목록을 불러오는 중입니다.")).toBeVisible();
  const setOptions = page.locator('[data-home-filter-select="set"] option');
  await expect(setOptions).toHaveCount(1);

  release();
  await expect(page.locator(".home-card-result").first()).toBeVisible();
  expect(await setOptions.count()).toBeGreaterThan(50);
  await expect(search).toBeFocused();
  await expect(search).toHaveValue("아구몬");
});

test("기록 추가: 입력하던 내용이 카드 데이터가 와도 남아 있다", async ({ page }) => {
  const release = await holdCatalog(page);
  await page.locator('[data-tab="matches"]').first().click();
  await page.locator('[data-action="open-match"]').click();
  const opponent = page.locator('#match-form input[name="opponent"]');
  await opponent.fill("늦게 온 상대");
  release();
  await cardDataLoaded(page);
  await expect(opponent).toHaveValue("늦게 온 상대");
});

test("덱 빌더: 받지 못하면 안내가 나오고 다시 불러오면 카드가 나온다", async ({ page }) => {
  await page.route("**/card-catalog.js*", (route) => route.abort());
  await page.goto("/");
  await openDeckEditor(page);
  await page.locator('#deck-form input[name="name"]').fill("고치던 덱");
  await expect(page.getByText("카드 목록을 불러오지 못했습니다.")).toBeVisible();
  await expect(page.locator("[data-builder-result-count]").first()).toHaveText("카드 목록 없음");

  await page.unroute("**/card-catalog.js*");
  await page.locator('[data-action="retry-card-data"]').click();
  await expect(page.locator(".catalog-grid .catalog-card").first()).toBeVisible();
  await expect(page.locator("[data-builder-result-count]").first()).toContainText("종 검색됨");
  await expect(page.locator('#deck-form input[name="name"]')).toHaveValue("고치던 덱");
});

test("카드 미리보기: 효과가 늦게 오면 기다렸다가 보여 준다", async ({ page }) => {
  const release = await holdCatalog(page);
  await openDeckEditor(page);
  const trayTab = page.locator('[data-action="deck-builder-tab"][data-view="tray"]'); // 휴대폰에서만 보인다
  if (await trayTab.isVisible()) await trayTab.click();
  // PC 에서는 마우스를 올리면 수량 버튼이 썸네일을 덮어서 이벤트만 보낸다.
  await page.locator('.deck-tray [data-action="preview-catalog-card"]').first().dispatchEvent("click");
  await expect(page.getByText("카드 효과를 불러오는 중입니다.")).toBeVisible();
  release();
  await expect(page.locator(".card-preview-effect:not(.loading)").first()).toBeVisible();
  await expect(page.locator(".card-preview-korean")).toContainText("수록 제품");
});

test("덱 가져오기: 카드 목록을 기다렸다가 이름을 채운다", async ({ page }) => {
  const release = await holdCatalog(page);
  await page.locator('[data-tab="decks"]').first().click();
  await page.locator('[data-action="open-deck-import"]').first().click();
  await page.locator('textarea[name="deckImportText"]').fill("4 BT1-084");
  await page.locator('[form="deck-import-form"]').click();
  await expect(page.getByText("카드 정보 확인 중")).toBeVisible();
  release();
  await expect(page.locator("#deck-import-form")).toHaveCount(0);
  const cards = await page.evaluate(() => {
    const key = Object.keys(localStorage).find((name) => JSON.parse(localStorage[name] || "null")?.decks);
    return JSON.parse(localStorage[key]).decks.at(-1).cards;
  });
  expect(cards.map(({ name, level, count }) => ({ name, level, count }))).toEqual([{ name: "오메가몬", level: "7", count: 4 }]);
});

test("Word 저장: 양식을 그때 받아 docx 파일을 만든다", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name === "mobile", "휴대폰 화면에는 Word 저장 버튼이 없다");
  await page.goto("/");
  await page.locator('[data-tab="decks"]').first().click();
  expect(await page.evaluate(() => typeof window.DECK_RECIPE_DOCX_TEMPLATE)).toBe("undefined");
  const [download] = await Promise.all([page.waitForEvent("download"), page.locator('[data-action="download-deck-docx"]').first().click()]);
  expect(download.suggestedFilename()).toMatch(/덱_레시피_.*\.docx$/);
  expect(fs.readFileSync(await download.path()).subarray(0, 2).toString()).toBe("PK");
});

test("덱: 예전 이름으로 저장된 카드가 카드 목록이 오면 지금 이름으로 바뀐다", async ({ page }) => {
  await page.addInitScript(() => {
    const cards = [
      { cardNumber: "EX13-002", level: "2", name: "치비몬", type: "digiEgg", count: 4 },
      { cardNumber: "BT27-001", level: "2", name: "グリモン", type: "digiEgg", count: 1 },
      { cardNumber: "BT1-010", level: "3", name: "내가 적은 이름", type: "digimon", count: 4 },
    ];
    const deck = { id: "d1", name: "이름 확인용 덱", colors: ["blue"], cards };
    localStorage.setItem("digilog-ko-clone-v1", JSON.stringify({ settings: {}, matchTypes: ["친선전"], decks: [deck], tournaments: [], matches: [] }));
  });
  const release = await holdCatalog(page);
  await page.locator('[data-tab="decks"]').first().click();
  const deck = page.locator(".deck-card");
  await expect(deck).toContainText("치비몬");

  release();
  await expect(deck).toContainText("꼬마몬");
  await expect(deck).toContainText("구리몬");
  await expect(deck).toContainText("내가 적은 이름");
  await expect(deck).not.toContainText(/치비몬|グリモン/);
});
