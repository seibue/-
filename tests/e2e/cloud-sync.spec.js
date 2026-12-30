/**
 * 클라우드 동기화: 오프라인에서 적은 기록, 로그인 전에 적은 기록, 다른 기기에서 적은 기록을 잃지 않는다.
 * Supabase 라이브러리 자리에 가짜를 내려보내, 테스트가 들고 있는 행 하나를 여러 기기(브라우저 컨텍스트)가 같이 쓴다.
 */
const { test, expect } = require("@playwright/test");

const KEY = "digilog-ko-clone-v1";
const deck = { id: "deck-1", name: "내 덱", colors: ["red"], cards: [] };
const match = (id, more = {}) => ({ id, deckId: "deck-1", date: "2026-12-29", matchType: "친선전", opponent: id, result: "win", createdAt: "2026-12-29T00:00:00.000Z", updatedAt: "2026-12-29T00:00:00.000Z", ...more });
const data = (matches) => ({ settings: {}, matchTypes: ["친선전"], decks: [deck], tournaments: [], matches, personalEvents: [] });

function createCloud(matches) {
  const cloud = { row: { data: data(matches), updated_at: "2026-12-29T00:00:00.000Z" }, libraryDown: false };
  cloud.opponents = () => cloud.row.data.matches.map((item) => item.opponent).sort();
  cloud.handle = (request) => {
    if (request.read) return cloud.row;
    if (request.match && cloud.row.updated_at !== request.match) return [];
    cloud.row = { data: request.data, updated_at: request.updated_at };
    return [{}];
  };
  return cloud;
}

function fakeSupabase(user) {
  if (user && !localStorage.getItem("fake-user")) localStorage.setItem("fake-user", user);
  const session = () => {
    const id = localStorage.getItem("fake-user");
    return id && id !== "none" ? { user: { id, email: `${id}@example.test` } } : null;
  };
  const send = async (request) => {
    if (window.fakeOffline) return { data: null, error: { message: "Failed to fetch" } };
    return { data: await window.fakeCloud(request), error: null };
  };
  const from = () => {
    let patch = null;
    let updatedAt = "";
    const query = {
      eq: (key, value) => ((updatedAt = key === "updated_at" ? value : updatedAt), query),
      gte: () => query,
      lt: () => query,
      order: () => query,
      range: async () => ({ data: [], error: null }),
      update: (next) => ((patch = next), query),
      upsert: (next) => send(next),
      maybeSingle: () => send({ read: true }),
      select: () => (patch ? send({ ...patch, match: updatedAt }) : query),
    };
    return query;
  };
  window.supabase = {
    createClient: () => ({
      from,
      auth: {
        getSession: async () => ({ data: { session: session() }, error: null }),
        onAuthStateChange: () => {},
        signOut: async () => (localStorage.setItem("fake-user", "none"), { error: null }),
      },
    }),
  };
}

/** 기기 하나를 연다. saved 는 이 기기에 저장돼 있던 데이터 */
async function openDevice(browser, project, cloud, { user = "user-1", saved } = {}) {
  const { viewport, isMobile, hasTouch, userAgent, deviceScaleFactor } = project.use;
  const context = await browser.newContext({ viewport, isMobile, hasTouch, userAgent, deviceScaleFactor, baseURL: "http://127.0.0.1:8787", serviceWorkers: "block" });
  await context.exposeFunction("fakeCloud", cloud.handle);
  await context.route("**/supabase-js@2", (route) =>
    cloud.libraryDown ? route.abort() : route.fulfill({ contentType: "text/javascript", body: `(${fakeSupabase})(${JSON.stringify(user)})` })
  );
  if (saved) {
    await context.addInitScript(([key, value]) => localStorage.getItem(key) || localStorage.setItem(key, value), [KEY, JSON.stringify(saved)]);
  }
  const page = await context.newPage();
  await page.goto("/");
  await expect(page.locator("#app")).not.toBeEmpty();
  return page;
}

const toast = (page, text) => expect(page.locator("[data-toast-stack]")).toContainText(text);
const opponents = (page) => page.evaluate((key) => JSON.parse(localStorage.getItem(key)).matches.map((item) => item.opponent).sort(), KEY);

async function writeMatch(page, opponent) {
  await page.locator('[data-tab="matches"]').first().click();
  await page.locator('[data-action="open-match"]').first().click();
  await page.selectOption('#match-form [name="deckId"]', { index: 1 });
  await page.fill('#match-form [name="opponent"]', opponent);
  await page.locator('.primary-action[form="match-form"]').click();
  await expect(page.locator("#match-form")).toHaveCount(0);
}

test.beforeEach(({}, testInfo) => testInfo.setTimeout(20000));

test("통신이 끊긴 채 적은 전적이 앱을 다시 열어도 남고 클라우드에 올라간다", async ({ browser }, { project }) => {
  const cloud = createCloud([match("예전 상대")]);
  const page = await openDevice(browser, project, cloud);
  await toast(page, "클라우드 데이터 불러옴");
  await page.evaluate(() => (window.fakeOffline = true));
  page.on("dialog", (dialog) => dialog.accept());
  await writeMatch(page, "대회장 상대");
  await toast(page, "기록은 이 기기에 남아 있습니다.");
  expect(cloud.opponents()).toEqual(["예전 상대"]);

  await page.reload();
  await toast(page, "이 기기에서 바뀐 기록(전적 1건)을 클라우드에 저장했습니다.");
  expect(await opponents(page)).toEqual(["대회장 상대", "예전 상대"]);
  expect(cloud.opponents()).toEqual(["대회장 상대", "예전 상대"]);
});

test("오프라인에서 앱을 열어 적은 전적은 연결되면 다시 열지 않아도 올라간다", async ({ browser }, { project }) => {
  const cloud = createCloud([match("예전 상대")]);
  cloud.libraryDown = true;
  const page = await openDevice(browser, project, cloud);
  await expect(page.locator("#app")).toContainText("DB 연결 필요");
  page.on("dialog", (dialog) => dialog.accept());
  await writeMatch(page, "대회장 상대");
  cloud.libraryDown = false;
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await expect.poll(cloud.opponents).toEqual(["대회장 상대", "예전 상대"]);
});

test("로그인 전에 적은 전적은 계정 기록과 합쳐지고 샘플은 올라가지 않는다", async ({ browser }, { project }) => {
  const cloud = createCloud([match("계정 상대")]);
  const page = await openDevice(browser, project, cloud, { user: "none" });
  page.on("dialog", (dialog) => dialog.accept());
  await writeMatch(page, "로그인 전 상대");
  await page.evaluate(() => localStorage.setItem("fake-user", "user-1"));
  await page.reload();
  await toast(page, "클라우드와 합침");
  expect(cloud.opponents()).toEqual(["계정 상대", "로그인 전 상대"]);
  expect(await opponents(page)).toEqual(["계정 상대", "로그인 전 상대"]);
});

test("두 기기에서 번갈아 적고 지워도 서로의 기록을 덮어쓰지 않는다", async ({ browser }, { project }) => {
  const cloud = createCloud([match("지울 상대"), match("남길 상대")]);
  const phone = await openDevice(browser, project, cloud);
  const laptop = await openDevice(browser, project, cloud);
  for (const page of [phone, laptop]) {
    page.on("dialog", (dialog) => dialog.accept());
    await toast(page, "클라우드 데이터 불러옴");
  }
  await writeMatch(phone, "휴대폰 상대");
  await expect.poll(cloud.opponents).toContain("휴대폰 상대");
  await writeMatch(laptop, "노트북 상대");
  await toast(laptop, "클라우드에서 바뀐 기록(전적 1건)을 이 기기에 반영했습니다.");
  await expect(laptop.locator("#app")).toContainText("휴대폰 상대");
  expect(cloud.opponents()).toEqual(["남길 상대", "노트북 상대", "지울 상대", "휴대폰 상대"]);

  await phone.locator(".match-card", { hasText: "지울 상대" }).locator('[data-action="delete-match"]').click();
  await expect.poll(cloud.opponents).toEqual(["남길 상대", "노트북 상대", "휴대폰 상대"]);
  // 되돌려도 그사이 다른 기기에서 온 기록이 남는다.
  await phone.locator('[data-action="restore-undo"]').click();
  await expect.poll(cloud.opponents).toEqual(["남길 상대", "노트북 상대", "지울 상대", "휴대폰 상대"]);
});

for (const [button, expected] of [
  ["합치기", ["같은 상대", "계정에만", "여기만"]],
  ["클라우드만 쓰기", ["같은 상대", "계정에만"]],
]) {
  test(`이 기기에만 남은 기록이 있으면 묻는다: ${button}`, async ({ browser }, { project }) => {
    const cloud = createCloud([match("같은 상대"), match("계정에만")]);
    const page = await openDevice(browser, project, cloud, { saved: data([match("여기만"), match("같은 상대")]) });
    const banner = page.locator(".cloud-conflict-banner");
    await expect(banner).toContainText("이 기기에만 있는 기록이 있습니다. (전적 1건)");
    expect(cloud.opponents()).toEqual(["같은 상대", "계정에만"]);
    await banner.getByRole("button", { name: button }).click();
    await expect(banner).toHaveCount(0);
    await expect.poll(() => opponents(page)).toEqual(expected);
    expect(cloud.opponents()).toEqual(expected);
    if (button === "합치기") return;
    await toast(page, "바꾸기 전 데이터는 설정의 복구 지점에 남겼습니다.");
    expect(await page.evaluate(() => localStorage.getItem("jeonjeokmon-recovery-point-v1"))).toContain("여기만");
  });
}

test("전적을 적는 동안 다른 기기의 기록이 들어와도 적던 내용이 남는다", async ({ browser }, { project }) => {
  const cloud = createCloud([match("예전 상대")]);
  const page = await openDevice(browser, project, cloud);
  await toast(page, "클라우드 데이터 불러옴");
  await page.locator('[data-tab="matches"]').first().click();
  await page.locator('[data-action="open-match"]').first().click();
  await page.fill('#match-form [name="opponent"]', "적는 중");
  cloud.row = { data: data([match("다른 기기 상대"), match("예전 상대")]), updated_at: "2026-12-30T00:00:00.000Z" };
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await toast(page, "클라우드 변경 반영");
  await expect(page.locator('#match-form [name="opponent"]')).toHaveValue("적는 중");
  expect(await opponents(page)).toEqual(["다른 기기 상대", "예전 상대"]);
});
