/**
 * 뒤로 가기: 열린 창만 닫히고 앱에서는 나가지 않는다.
 */
const { test, expect } = require("@playwright/test");

// 앱에서 나갔는지 볼 수 있게 다른 화면을 거쳐 들어간다.
async function gotoApp(page) {
  await page.goto("about:blank");
  await page.goto("/");
  await expect(page.locator("#app")).not.toBeEmpty();
}

const openMatch = async (page) => {
  await page.locator('[data-tab="matches"]').first().click();
  await page.locator('[data-action="open-match"]').first().click();
  await expect(page.locator("#match-form")).toBeVisible();
};

test("적은 내용이 없으면 묻지 않고 창만 닫고, 한 번 더 누르면 앱에서 나간다", async ({ page }) => {
  let asked = 0;
  page.on("dialog", (dialog) => {
    asked += 1;
    dialog.accept();
  });
  await gotoApp(page);
  await openMatch(page);
  await page.goBack();
  await expect(page.locator("#match-form")).toHaveCount(0);
  await expect(page.locator('[data-tab="matches"].active').first()).toBeVisible();
  expect(asked).toBe(0);
  await page.goBack();
  expect(page.url()).toBe("about:blank");
});

test("적던 내용이 있으면 닫을지 묻고, 취소하면 내용이 그대로 남는다", async ({ page }) => {
  const answers = [false, true];
  const messages = [];
  page.on("dialog", (dialog) => {
    messages.push(dialog.message());
    return answers.shift() ? dialog.accept() : dialog.dismiss();
  });
  await gotoApp(page);
  await openMatch(page);
  await page.locator('#match-form [name="memo"]').fill("적던 메모");
  await page.goBack();
  await expect(page.locator('#match-form [name="memo"]')).toHaveValue("적던 메모");
  await page.goBack();
  await expect(page.locator("#match-form")).toHaveCount(0);
  expect(messages).toHaveLength(2);
  expect(messages[0]).toContain("저장하지 않고 닫을까요?");
});

test("덱 수정 위에 뜬 카드 미리보기부터 닫힌다", async ({ page }) => {
  const messages = [];
  page.on("dialog", (dialog) => {
    messages.push(dialog.message());
    dialog.accept();
  });
  await gotoApp(page);
  await page.locator('[data-tab="decks"]').first().click();
  await page.locator('[data-action="edit-deck"]').first().click();
  await page.locator("[data-deck-card-search]").fill("bt21");
  await page.locator('.catalog-grid [data-action="preview-catalog-card"][data-card-no^="BT21-"]').first().click();
  await expect(page.locator(".card-preview-panel")).toBeVisible();
  await page.goBack();
  await expect(page.locator(".card-preview-panel")).toHaveCount(0);
  await expect(page.locator("#deck-form")).toBeVisible();
  // 검색만 했을 때는 묻지 않는다.
  await page.goBack();
  await expect(page.locator("#deck-form")).toHaveCount(0);
  expect(messages).toEqual([]);
  // 카드를 더하면 묻는다.
  await page.locator('[data-action="open-deck"]').first().click();
  await page.locator('.catalog-grid [data-action="add-catalog-card"]:visible').first().click();
  await page.goBack();
  await expect(page.locator("#deck-form")).toHaveCount(0);
  expect(messages).toHaveLength(1);
});

test("저장하거나 버튼으로 닫은 뒤에는 뒤로 가기가 헛돌지 않는다", async ({ page }) => {
  page.on("dialog", (dialog) => dialog.accept());
  await gotoApp(page);
  await openMatch(page);
  await page.locator('#match-form [name="opponent"]').fill("뒤로 가기 상대");
  await page.locator('.primary-action[type="submit"][form="match-form"]').click();
  await expect(page.locator("#match-form")).toHaveCount(0);
  await page.locator('[data-action="open-match"]').first().click();
  await page.locator('.modal-panel [data-action="close-modal"]').first().click();
  await expect.poll(() => page.evaluate(() => history.state)).toBe(null);
  await page.goBack();
  expect(page.url()).toBe("about:blank");
});
