/**
 * 휴대폰에서 글자와 버튼 크기, 두 손가락 확대 (Playwright)
 * 실행: npm run test:e2e
 */
const { test, expect } = require("@playwright/test");

test.beforeEach(({}, testInfo) => {
  test.skip(testInfo.project.name !== "mobile", "휴대폰 화면 전용");
});

const cssPixels = (locator, property) => locator.evaluate((element, name) => parseFloat(getComputedStyle(element)[name]), property);

test("휴대폰: 하단 메뉴 글자, 입력칸, 라운드 수정 버튼이 쓰기에 작지 않다", async ({ page }) => {
  await page.addInitScript(() => {
    const deck = { id: "d1", name: "워그레이몬", colors: ["red"], cards: [] };
    const tournament = { id: "t1", name: "매장 대표전", date: "2026-12-20", format: "swiss" };
    const match = { id: "m1", deckId: "d1", tournamentId: "t1", date: "2026-12-20", matchType: "매장 대표전", opponent: "벨제브몬", result: "win", roundStage: "swiss", roundLabel: "R1" };
    localStorage.setItem("digilog-ko-clone-v1", JSON.stringify({ settings: {}, decks: [deck], tournaments: [tournament], matches: [match] }));
  });
  await page.goto("/");
  expect(await cssPixels(page.locator(".tab-button").first(), "fontSize")).toBeGreaterThanOrEqual(11);

  await page.locator('[data-tab="tournaments"]').first().click();
  const editButton = page.locator(".tournament-card .round-item-edit").first();
  expect(await cssPixels(editButton, "width")).toBeGreaterThanOrEqual(40);
  expect(await cssPixels(editButton, "height")).toBeGreaterThanOrEqual(40);

  // 아이폰은 16px 보다 작은 입력칸을 누르면 화면을 저절로 확대한다.
  await page.locator('[data-tab="stats"]').first().click();
  expect(await cssPixels(page.locator(".share-date-field input"), "fontSize")).toBeGreaterThanOrEqual(16);
});

test("휴대폰: 카드 미리보기를 확대하면 끌기가 일러스트를 넘기지 않고 화면을 옮긴다", async ({ page }) => {
  await page.goto("/");
  await page.locator("[data-home-card-search]").fill("EX12-005");
  await page.locator(".home-card-result").first().click();
  await expect(page.locator(".card-preview-image.has-gallery")).toBeVisible();

  const browser = await page.context().newCDPSession(page);
  const dragLeft = async () => {
    const finger = (type, x) => browser.send("Input.dispatchTouchEvent", { type, touchPoints: x ? [{ x, y: 220 }] : [] });
    await finger("touchStart", 180);
    for (let x = 170; x >= 80; x -= 10) await finger("touchMove", x);
    await finger("touchEnd");
  };
  const image = page.locator(".card-preview-image img");
  await dragLeft();
  await expect(image).toHaveAttribute("src", /_P1\./);

  await browser.send("Input.synthesizePinchGesture", { x: 180, y: 300, scaleFactor: 2, relativeSpeed: 800 });
  await expect.poll(() => page.evaluate(() => visualViewport.scale)).toBeGreaterThan(1.5);
  const shown = await image.getAttribute("src");
  const left = await page.evaluate(() => visualViewport.offsetLeft);
  await dragLeft();
  await expect.poll(() => page.evaluate(() => visualViewport.offsetLeft)).toBeGreaterThan(left + 30);
  expect(await image.getAttribute("src")).toBe(shown);
});
