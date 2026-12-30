/**
 * 상대 이름: 적는 동안 예전 이름을 제안하고, 다르게 적은 이름을 합친다.
 */
const { test, expect } = require("@playwright/test");

test.use({ serviceWorkers: "block" });

const chips = (page) => page.locator("[data-opponent-chips] button");

async function openMatch(page) {
  await page.goto("/");
  await page.locator('[data-tab="matches"]').first().click();
  await page.locator('[data-action="open-match"]').first().click();
  await expect(page.locator("#match-form")).toBeVisible();
}

test("적기 시작하면 맞는 이름만 남고, 누르면 채워진다", async ({ page }) => {
  await openMatch(page);
  await expect(chips(page)).toHaveCount(4);
  const input = page.locator('#match-form [name="opponent"]');
  await input.fill("그레");
  await expect(chips(page)).toHaveText([/워그레이몬|샤인그레이몬/, /워그레이몬|샤인그레이몬/]);
  await input.fill("ㅂㄹ");
  await expect(chips(page)).toHaveText([/블루 플레어/]);
  await chips(page).first().click();
  await expect(input).toHaveValue("블루 플레어");
  await input.fill("처음 보는 덱");
  await expect(chips(page)).toHaveCount(0);
});

test("기록을 고칠 때도 적기 시작하면 이름을 제안한다", async ({ page }) => {
  await page.goto("/");
  await page.locator('[data-tab="matches"]').first().click();
  await page.locator('[data-action="edit-match"]').first().click();
  await expect(chips(page)).toHaveCount(0);
  await page.locator('#match-form [name="opponent"]').fill("로얄");
  await expect(chips(page)).toHaveText([/로얄 나이츠/]);
});

test("이름을 합치면 통계가 한 줄로 모이고, 되돌릴 수 있다", async ({ page }) => {
  await page.goto("/");
  await page.locator('[data-tab="stats"]').first().click();
  const meta = page.locator(".settings-card", { hasText: "메타 대시보드" });
  await expect(meta.getByText("vs 워그레이몬")).toBeVisible();

  await page.locator('[data-action="open-opponent-merge"]').click();
  const form = page.locator("#opponent-merge-form");
  const target = form.locator('[name="target"]');
  await form.getByText("샤인그레이몬").click();
  await expect(target).toHaveValue("샤인그레이몬");
  await form.getByText("워그레이몬", { exact: true }).click();
  await expect(target).toHaveValue("워그레이몬"); // 더 많이 적은 이름
  await target.fill("그레이몬 덱");
  await form.getByText("블루 플레어").click();
  await expect(target).toHaveValue("그레이몬 덱"); // 직접 적은 이름은 그대로
  await form.getByText("블루 플레어").click();
  await page.locator('.primary-action[form="opponent-merge-form"]').click();

  await expect(form).toHaveCount(0);
  await expect(meta.getByText("vs 그레이몬 덱")).toBeVisible();
  await expect(meta.getByText("vs 워그레이몬")).toHaveCount(0);
  await page.getByRole("button", { name: "되돌리기" }).click();
  await expect(meta.getByText("vs 워그레이몬")).toBeVisible();
});
