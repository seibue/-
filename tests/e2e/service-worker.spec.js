/**
 * 서비스워커: 다시 열 때 저장해 둔 파일을 쓰고, 새로 배포한 버전은 바로 보인다.
 * 미리보기 서버(8787)는 no-store 로 보내 저장되지 않으므로 배포 환경처럼 답하는 서버를 따로 띄운다.
 */
const { test, expect } = require("@playwright/test");
const fs = require("fs");
const http = require("http");
const path = require("path");

const ROOT = path.join(__dirname, "..", "..");
const BUILT = /const APP_VERSION = "([^"]+)"/.exec(fs.readFileSync(path.join(ROOT, "app.js"), "utf8"))[1];
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };

let server;
let site;

test.beforeEach(async () => {
  site = { version: BUILT, delay: 0, broken: "", requests: [] };
  server = http.createServer((request, response) => {
    const { pathname } = new URL(request.url, "http://localhost");
    site.requests.push(request.url);
    const name = pathname === "/" ? "/index.html" : pathname;
    setTimeout(() => {
      const file = path.join(ROOT, name);
      if (name === site.broken || !fs.existsSync(file)) return response.writeHead(404).end();
      const body = fs.readFileSync(file);
      const isText = /\.(html|js|webmanifest)$/.test(name) && !/card-(catalog|effects)/.test(name);
      response.writeHead(200, {
        "Content-Type": TYPES[path.extname(name)] || "application/json",
        "Cache-Control": "public, max-age=0, must-revalidate",
      });
      response.end(isText ? body.toString("utf8").replaceAll(BUILT, site.version) : body);
    }, site.delay);
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  site.url = `http://127.0.0.1:${server.address().port}/`;
});

test.afterEach(async () => {
  server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
});

const brand = (page) => page.locator(".brand-title");
const savedVersions = (page) => page.evaluate(() => caches.keys());
const shownVersion = (page) =>
  page.evaluate(() => /[?&]v=([^&]+)/.exec(document.querySelector('script[src^="app.js"]').getAttribute("src"))[1]);
const updateToast = (page) => page.getByText("새 버전 준비됨");

async function firstVisit(page) {
  await page.goto(site.url);
  await expect(brand(page)).toBeVisible();
  await page.evaluate(() => navigator.serviceWorker.ready);
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
}

test("서버가 느려도 저장해 둔 파일로 곧 열린다", async ({ page }) => {
  await firstVisit(page);
  site.delay = 5000;
  site.requests = [];
  const start = Date.now();
  await page.goto(site.url, { waitUntil: "commit" });
  await expect(brand(page)).toBeVisible();
  expect(Date.now() - start).toBeLessThan(3000);
  // 첫 문서 말고는 화면에 필요한 파일을 서버에 묻지 않는다.
  expect(site.requests.filter((url) => /\?v=/.test(url))).toEqual([]);
});

test("서버에 닿지 않아도 카드 목록까지 열린다", async ({ page }) => {
  await firstVisit(page);
  server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
  await page.goto(site.url);
  await expect(brand(page)).toBeVisible();
  await expect.poll(() => page.evaluate(() => globalThis.DIGIMON_CARD_CATALOG?.length || 0)).toBeGreaterThan(4000);
});

test("새로 배포하면 다음에 열 때 바로 새 버전이고, 새로 고치라는 안내는 뜨지 않는다", async ({ page }) => {
  await firstVisit(page);
  site.version = "20990101-next";
  await page.goto(site.url);
  await expect(brand(page)).toBeVisible();
  expect(await shownVersion(page)).toBe(site.version);
  await expect.poll(() => savedVersions(page)).toEqual([`jeonjeokmon-shell-${site.version}`]);
  await page.waitForTimeout(500);
  await expect(updateToast(page)).toHaveCount(0);
});

test("느려서 예전 버전으로 열렸으면 새 버전을 받은 뒤 알린다", async ({ page }) => {
  await firstVisit(page);
  site.version = "20990101-next";
  site.delay = 1500;
  await page.goto(site.url);
  await expect(brand(page)).toBeVisible();
  expect(await shownVersion(page)).toBe(BUILT);
  site.delay = 0;
  await expect(updateToast(page)).toBeVisible();
  await page.getByRole("button", { name: "새 버전 적용" }).click();
  await expect.poll(() => shownVersion(page).catch(() => "")).toBe(site.version);
});

test("새 버전을 다 받지 못하면 쓰던 버전을 지우지 않는다", async ({ page }) => {
  await firstVisit(page);
  site.version = "20990101-next";
  site.broken = "/js/controller.js";
  await page.goto(site.url, { waitUntil: "commit" });
  await expect.poll(() => site.requests.filter((url) => url.startsWith("/js/controller.js?v=2099")).length).toBeGreaterThan(1);
  await page.waitForTimeout(500);
  expect(await savedVersions(page)).toContain(`jeonjeokmon-shell-${BUILT}`);
});
