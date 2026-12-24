/**
 * 앱 아이콘 PNG 와 링크 미리보기 그림을 만든다.
 *
 *   npm run images      (Playwright 필요: npm install 후 npm run test:e2e:install)
 *
 * - 아이콘: icon.svg 를 크기별로 찍는다.
 * - og-image.jpg(1200x630): 카카오톡, X, 디스코드에 주소를 붙였을 때 나오는 그림이다. 예시 기록을 넣은
 *   실제 앱 화면을 찍어 소개 문구 옆에 붙이므로 화면이 크게 바뀌면 다시 실행한다.
 *
 * 그림을 새로 만들면 주소 뒤 ?v= 값도 바꾼다(index.html, manifest.webmanifest). 기기와 메신저가 예전 그림을 오래 기억한다.
 */
const fs = require("fs");
const path = require("path");
const { spawn } = require("child_process");
const { chromium } = require("playwright");

const ROOT = path.resolve(__dirname, "..");
const BASE = "http://127.0.0.1:8787/";
const STORAGE_KEY = "digilog-ko-clone-v1"; // app.js 와 같은 값
const PHONE = { width: 375, height: 720 };

// maskable 은 기기가 원이나 둥근 사각형으로 잘라 쓰므로, 가운데 80% 안에 들어오게 그림을 줄인다.
const ICONS = [
  { file: "icon-192.png", size: 192 },
  { file: "icon-d-cardback.png", size: 512 },
  { file: "icon-maskable.png", size: 512, artScale: 0.76 },
];

async function ensureServer() {
  const alive = () => fetch(BASE).then((response) => response.ok, () => false);
  if (await alive()) return null;
  const server = spawn(process.execPath, ["preview-server.cjs"], { cwd: ROOT, stdio: "ignore" });
  for (let tries = 0; tries < 30; tries += 1) {
    await new Promise((resolve) => setTimeout(resolve, 200));
    if (await alive()) return server;
  }
  server.kill();
  throw new Error("preview-server.cjs 를 켜지 못했습니다.");
}

function exampleData() {
  const decks = [
    ["war", "워그레이몬", ["red"]],
    ["royal", "로얄 나이츠", ["yellow", "white"]],
    ["flare", "블루 플레어", ["blue"]],
  ].map(([id, name, colors]) => ({ id, name, colors, note: "", cards: [] }));
  const matches = [
    ["war", "2026-12-20", "얼티미트컵", "메탈가루몬", "win", "first", "선공 4턴 승리"],
    ["war", "2026-12-20", "얼티미트컵", "벨제브몬", "win", "second", ""],
    ["war", "2026-12-20", "얼티미트컵", "듀크몬", "loss", "second", "시큐리티 관리 실수"],
    ["royal", "2026-12-19", "매장 대표전", "샤인그레이몬", "win", "first", ""],
    ["royal", "2026-12-19", "매장 대표전", "블루 플레어", "win", "second", "메모리 1 남기고 턴 넘기기"],
    ["flare", "2026-12-13", "친선전", "워그레이몬", "win", "first", ""],
    ["flare", "2026-12-13", "친선전", "로얄 나이츠", "loss", "second", ""],
    ["war", "2026-12-12", "테스트 플레이", "벨제브몬", "win", "first", ""],
  ].map(([deckId, date, matchType, opponent, result, playOrder, memo], index) => ({ id: `example-${index}`, deckId, date, matchType, opponent, result, playOrder, memo }));
  return { settings: {}, decks, tournaments: [], matches, personalEvents: [] };
}

// 화면에서 소개에 맞지 않는 부분(로그인 버튼, 공유 양식)은 가리고 찍는다.
async function captureTab(browser, tab) {
  const page = await browser.newPage({ viewport: PHONE, deviceScaleFactor: 2, isMobile: true, hasTouch: true, serviceWorkers: "block" });
  await page.addInitScript(([key, value]) => localStorage.setItem(key, value), [STORAGE_KEY, JSON.stringify(exampleData())]);
  await page.goto(BASE, { waitUntil: "networkidle" });
  await page.addStyleTag({ content: ".auth-controls, .daily-share-card { display: none !important; }" });
  await page.locator(`[data-tab="${tab}"]`).first().click();
  await page.evaluate(() => document.fonts.ready);
  const shot = await page.screenshot({ type: "png" });
  await page.close();
  return `data:image/png;base64,${shot.toString("base64")}`;
}

async function makeIcon(browser, { file, size, artScale }) {
  const page = await browser.newPage({ viewport: { width: size, height: size } });
  const svg = fs.readFileSync(path.join(ROOT, "icon.svg"), "utf8");
  await page.setContent(`<style>body { margin: 0; background: #04070f; } svg { display: block; width: 100vw; }</style>${svg}`);
  if (artScale) {
    await page.evaluate((scale) => {
      const svgElement = document.querySelector("svg");
      svgElement.querySelector("rect").setAttribute("rx", "0"); // 배경은 끝까지 채운다
      const art = document.createElementNS("http://www.w3.org/2000/svg", "g");
      art.setAttribute("transform", `translate(256 256) scale(${scale}) translate(-256 -256)`);
      art.append(...svgElement.querySelectorAll(":scope > g"));
      svgElement.append(art);
    }, artScale);
  }
  await page.screenshot({ path: path.join(ROOT, file), type: "png" });
  await page.close();
}

async function makeLinkPreview(browser) {
  const [matches, stats] = await Promise.all([captureTab(browser, "matches"), captureTab(browser, "stats")]);
  const icon = `data:image/svg+xml;base64,${fs.readFileSync(path.join(ROOT, "icon.svg")).toString("base64")}`;
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
  await page.setContent(
    `<!DOCTYPE html>
    <html lang="ko">
      <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Noto+Sans+KR:wght@400..900&display=block" />
      <style>
        body {
          margin: 0; width: 1200px; height: 630px; overflow: hidden; position: relative;
          font-family: "Noto Sans KR"; word-break: keep-all; color: #e6f1ff;
          background:
            linear-gradient(rgba(25, 231, 255, 0.05) 1px, transparent 1px) 0 0 / 100% 12px,
            linear-gradient(90deg, rgba(25, 231, 255, 0.05) 1px, transparent 1px) 0 0 / 48px 100%,
            linear-gradient(120deg, #0d2b3a, #0a0e1a 55%, #14182b);
        }
        .intro { position: absolute; left: 72px; top: 0; bottom: 0; width: 470px; display: flex; flex-direction: column; justify-content: center; }
        .intro img { width: 132px; height: 132px; border-radius: 28px; }
        h1 { margin: 22px 0 0; font-size: 112px; line-height: 1.1; font-weight: 900; color: #19e7ff; }
        p { margin: 14px 0 0; font-size: 38px; line-height: 1.35; font-weight: 800; color: #ffffff; }
        small { margin-top: 22px; font-size: 25px; font-weight: 700; color: #ffd21f; }
        .phone { position: absolute; width: 292px; border: 7px solid #1d3b66; border-radius: 30px; overflow: hidden; box-shadow: 0 24px 60px rgba(0, 0, 0, 0.6); }
        .phone img { display: block; width: 100%; }
      </style>
      <div class="intro">
        <img src="${icon}" alt="" />
        <h1>전적몬</h1>
        <p>디지몬 카드게임<br />전적 기록</p>
        <small>덱별 승률 · 대회 일정 · 카드 검색</small>
      </div>
      <div class="phone" style="left: 548px; top: 92px"><img src="${matches}" alt="" /></div>
      <div class="phone" style="left: 870px; top: 44px"><img src="${stats}" alt="" /></div>
    </html>`,
    { waitUntil: "networkidle" }
  );
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: path.join(ROOT, "og-image.jpg"), type: "jpeg", quality: 88 });
  await page.close();
}

(async () => {
  const server = await ensureServer();
  const browser = await chromium.launch();
  try {
    await Promise.all([...ICONS.map((icon) => makeIcon(browser, icon)), makeLinkPreview(browser)]);
    [...ICONS.map((icon) => icon.file), "og-image.jpg"].forEach((file) => {
      console.log(`${file} ${Math.round(fs.statSync(path.join(ROOT, file)).size / 1024)}KB`);
    });
  } finally {
    await browser.close();
    server?.kill();
  }
})();
