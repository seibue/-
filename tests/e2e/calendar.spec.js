/**
 * 대회 일정을 달마다 나눠 받는 동작 (Playwright)
 * 실행: npm run test:e2e
 */
const { test, expect } = require("@playwright/test");

test.use({ serviceWorkers: "block" });

const now = new Date();
const eventOn = (monthOffset, day, title, location) => ({
  id: `${title}-${monthOffset}-${day}`,
  title,
  starts_at: new Date(now.getFullYear(), now.getMonth() + monthOffset, day, 14).toISOString(),
  ends_at: null,
  location,
  description: "",
});
const ROWS = [
  eventOn(-1, 15, "에볼루션컵 2026 시즌 5 1회차", "서울 · 가 매장"),
  eventOn(0, 15, "2612 테이머배틀 1회차", "서울 · 가 매장"),
  eventOn(0, 15, "2612 테이머배틀 1회차", "부산 · 나 매장"),
];

// 일정 서버를 흉내 낸다. 받은 요청의 기간 조건을 requests 에 쌓고, broken 이면 오류를 돌려준다.
async function openCalendar(page, { broken = false } = {}) {
  const server = { broken, requests: [] };
  await page.route("**/rest/v1/tournament_events*", async (route) => {
    const conditions = new URL(route.request().url()).searchParams.getAll("starts_at");
    server.requests.push(conditions);
    const headers = { "access-control-allow-origin": "*" };
    if (server.broken) return route.fulfill({ status: 500, json: { message: "점검 중" }, headers });
    const [from, before] = conditions.map((condition) => condition.replace(/^\w+\./, ""));
    const json = ROWS.filter((row) => row.starts_at >= from && (!before || row.starts_at < before));
    return route.fulfill({ json, headers });
  });
  await page.goto("/");
  await page.locator('[data-tab="events"]').first().click();
  return server;
}

test("대회 일정: 보고 있는 달부터 받고, 지난달로 넘기면 모자란 만큼만 더 받는다", async ({ page }) => {
  const { requests } = await openCalendar(page);
  const status = page.locator(".event-region-summary span");
  await expect(status).toHaveText(`${now.getMonth() + 1}월 일정 2건`);
  await expect(page.locator('[data-region="서울"] span')).toHaveText("1");
  await expect(page.locator(".cal-ev.tamer b")).toHaveText("2");

  await page.locator('[data-action="calendar-prev-month"]').click();
  await expect(status).toHaveText(/월 일정 1건$/);
  await expect(page.locator(".cal-ev.evolution")).toHaveCount(1);

  // 이미 받은 달로 돌아오면 다시 받지 않는다.
  await page.locator('[data-action="calendar-next-month"]').click();
  await expect(status).toHaveText(/월 일정 2건$/);
  expect(requests).toHaveLength(2);
  expect(requests[0]).toHaveLength(1);
  expect(requests[1][1]).toBe(requests[0][0].replace("gte.", "lt."));
});

test("대회 일정: 받지 못하면 알리고 다시 불러올 수 있다", async ({ page }) => {
  const server = await openCalendar(page, { broken: true });
  await expect(page.getByText("일정을 불러오지 못했습니다.")).toBeVisible();
  server.broken = false;
  await page.locator('[data-action="retry-events"]').click();
  await expect(page.locator(".event-region-summary span")).toHaveText(/월 일정 2건$/);
});
