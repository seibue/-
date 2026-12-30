/**
 * 전적몬 e2e 기능 시나리오 (Playwright)
 * 3대3 팀전 · 개인 일정 · 덱 빌더 저장 · 삭제→undo · 접근성(Escape/포커스 트랩/라이브 리전)
 * 실행: npm run test:e2e
 */
const { test, expect } = require("@playwright/test");

async function gotoApp(page) {
  await page.goto("/");
  await expect(page.locator("#app")).not.toBeEmpty();
}

test("3대3 팀전: 유형 선택 시 전용 필드 → 저장 후 팀 뱃지", async ({ page }) => {
  await gotoApp(page);
  await page.locator('[data-tab="matches"]').first().click();
  await page.locator('[data-action="open-match"]').click();

  const form = page.locator("#match-form");
  await expect(form).toBeVisible();
  // 기본 유형에서는 3대3 필드가 숨겨져 있다
  await expect(form.locator(".team3-fields")).toBeHidden();

  await form.locator('select[name="matchType"]').selectOption("3대3 팀전");
  await expect(form.locator(".team3-fields")).toBeVisible();

  await form.locator('input[name="opponent"]').fill("e2e 팀전 상대");
  // 세그먼트 컨트롤이라 input 이 시각적으로 숨겨져 있음 → force
  await form.locator('input[name="teamPosition"][value="B"]').check({ force: true });
  await form.locator('input[name="teamResult"][value="win"]').check({ force: true });
  // 제출 버튼이 2개("추가 후 계속"/"추가") — 모달을 닫는 기본 제출(.primary-action)을 클릭
  await page.locator('.primary-action[type="submit"][form="match-form"]').click();

  // 전적 카드에 '팀 승 · B자리' 뱃지
  const badge = page.locator(".team3-badge").first();
  await expect(badge).toBeVisible();
  await expect(badge).toContainText("팀 승");
  await expect(badge).toContainText("B자리");
});

test("개인 일정: 추가하면 캘린더에 금색 칩으로 표시된다", async ({ page }) => {
  await gotoApp(page);
  await page.locator('[data-tab="events"]').first().click();
  await page.locator('[data-action="add-personal-event"]').click();

  const form = page.locator("#event-form");
  await expect(form).toBeVisible();
  await expect(page.getByText("나만 볼 수 있는 개인 일정")).toBeVisible();
  await form.locator('input[name="title"]').fill("e2e 개인 연습");
  // 날짜=오늘, 시간=10:00 기본값 사용
  await page.locator('button[type="submit"][form="event-form"], #event-form button[type="submit"]').first().click();

  // 캘린더 격자에 개인 일정 칩(.cal-ev.personal)
  const chip = page.locator(".cal-ev.personal", { hasText: "e2e 개인 연습" }).first();
  await expect(chip).toBeVisible();
});

test("덱 빌더: 새 덱에 카드 추가 후 저장하면 목록에 나타난다", async ({ page }) => {
  await gotoApp(page);
  await page.locator('[data-tab="decks"]').first().click();
  await page.locator('[data-action="open-deck"]').click();

  const form = page.locator("#deck-form");
  await expect(form).toBeVisible();
  await form.locator('input[name="name"]').fill("e2e 신규 덱");

  // 카탈로그 검색 → 첫 카드 추가(.catalog-info 는 상시 노출 영역)
  await page.locator("[data-deck-card-search]").fill("BT1-010");
  await page.waitForTimeout(450); // 검색 디바운스
  await page.locator('.catalog-grid .catalog-info[data-action="add-catalog-card"]').first().click();

  await page.locator('button[type="submit"][form="deck-form"]').click();
  // 모달 닫히고 목록에 새 덱
  await expect(page.locator("#deck-form")).toBeHidden({ timeout: 5000 });
  await expect(page.getByText("e2e 신규 덱").first()).toBeVisible();
});

test("삭제 → undo 토스트 → 되돌리기 복원", async ({ page }) => {
  await gotoApp(page);
  page.on("dialog", (d) => d.accept()); // confirm 자동 수락
  await page.locator('[data-tab="tournaments"]').first().click();

  // 대회 생성 (대회 종류는 준비된 목록에서 선택 — 데모 데이터에 없는 종류로 골라 중복 방지)
  await page.locator('[data-action="open-tournament"]').click();
  await page.locator('#tournament-form select[name="name"]').selectOption("에볼루션컵");
  await page.locator('button[type="submit"][form="tournament-form"]').click();
  const cardWithName = page.locator(".tournament-card", { hasText: "에볼루션컵" });
  await expect(cardWithName).toHaveCount(1);

  // 삭제 → undo 토스트 (토스트 메시지에도 대회명이 들어가므로 카드 기준으로 검증)
  await cardWithName.locator('[data-action="delete-tournament"]').click();
  await expect(cardWithName).toHaveCount(0);
  const undoBtn = page.locator('.toast-action[data-action="restore-undo"]').first();
  await expect(undoBtn).toBeVisible();

  // 되돌리기 → 복원
  await undoBtn.click();
  await expect(cardWithName).toHaveCount(1);
});

test("온보딩: '샘플 지우기'로 샘플만 정리되고 undo로 복원된다", async ({ page }) => {
  await gotoApp(page);
  page.on("dialog", (d) => d.accept());
  // 홈 스타터 카드의 샘플 지우기
  const clearBtn = page.locator('[data-action="clear-sample-data"]').first();
  await expect(clearBtn).toBeVisible();
  await clearBtn.click();

  // 샘플 덱이 사라지고, 버튼도 숨겨짐(샘플 없음)
  await page.locator('[data-tab="decks"]').first().click();
  await expect(page.getByText("샘플: 레드 오메가")).toHaveCount(0);
  await expect(page.locator('[data-action="clear-sample-data"]')).toHaveCount(0);

  // undo 복원
  await page.locator('.toast-action[data-action="restore-undo"]').first().click();
  await expect(page.getByText("샘플: 레드 오메가").first()).toBeVisible();
});

test("홈 카드 검색: 상세 필터(색·레벨)만으로 텍스트 없이 검색된다", async ({ page }) => {
  await gotoApp(page);
  await page.locator('[data-tab="home"]').first().click();
  // 상세 패널 열기
  await page.locator('[data-action="toggle-home-search-advanced"]').click();
  await expect(page.locator(".home-advanced-search")).toBeVisible();
  await expect(page.locator('.home-advanced-search [data-filter-group="colors"]')).toHaveCount(7);

  // 텍스트 입력 없이 레드 + Lv.7 필터만으로 검색
  await page.locator('.home-advanced-search [data-filter-group="colors"][data-filter-value="red"]').click();
  await page.locator('.home-advanced-search [data-filter-group="levels"][data-filter-value="7"]').click();
  const results = page.locator("[data-home-card-search-results] .home-card-result");
  await expect(results.first()).toBeVisible();
  expect(await results.count()).toBeGreaterThan(0);
  // 배지에 활성 필터 수 표시
  await expect(page.locator('[data-action="toggle-home-search-advanced"]')).toContainText("상세 2");

  // 초기화 → 필터 해제
  await page.locator('[data-action="clear-home-filters"]').click();
  await expect(page.locator('[data-action="toggle-home-search-advanced"]')).not.toContainText("2");
  await expect(page.locator(".home-card-search-hint")).toBeVisible();
});

test("홈 카드 검색: 속성 칩 + 유형 텍스트로 좁혀 검색된다", async ({ page }) => {
  await gotoApp(page);
  await page.locator('[data-tab="home"]').first().click();
  await page.locator('[data-action="toggle-home-search-advanced"]').click();

  // 속성 칩 6종 노출 + 바이러스종 선택
  await expect(page.locator('.home-advanced-search [data-filter-group="attributes"]')).toHaveCount(6);
  await page.locator('.home-advanced-search [data-filter-group="attributes"][data-filter-value="바이러스종"]').click();
  const results = page.locator("[data-home-card-search-results] .home-card-result");
  await expect(results.first()).toBeVisible();

  // 유형 텍스트로 좁히기 → 결과가 줄어든다
  const before = await results.count();
  await page.locator("[data-home-form-filter]").fill("성기사");
  await page.waitForTimeout(400);
  const after = await results.count();
  expect(after).toBeLessThan(before);
  expect(after).toBeGreaterThan(0);
});

test("홈 카드 검색: 띄어쓴 단어를 모두 만족하는 카드만, 초성으로도 찾는다", async ({ page }) => {
  await gotoApp(page);
  const search = page.locator("[data-home-card-search]");
  const results = page.locator("[data-home-card-search-results] .home-card-result");

  await search.fill("bt21 블로커");
  await expect(page.locator(".home-card-search-count")).toBeVisible();
  const titles = await results.evaluateAll((cards) => cards.map((card) => card.title));
  expect(titles.length).toBeGreaterThan(0);
  expect(titles.every((title) => title.startsWith("BT21-"))).toBe(true);

  await search.fill("ㅇㄱㅁ");
  await expect(results.first()).toContainText("아구몬");

  await search.fill("없는카드이름");
  await expect(page.locator(".home-card-search-hint")).toContainText("검색 결과가 없습니다");
});

test("홈 카드 검색: 수록 제품으로 고르고 '더 보기'로 이어서 본다", async ({ page }) => {
  await gotoApp(page);
  await page.locator('[data-action="toggle-home-search-advanced"]').click();
  const setSelect = page.locator('[data-home-filter-select="set"]');
  const results = page.locator("[data-home-card-search-results] .home-card-result");
  const more = page.locator('[data-action="show-more-cards"]');

  await setSelect.selectOption("BT");
  await expect(results).toHaveCount(300);
  await more.click();
  await expect(results).toHaveCount(600);

  // 조건을 바꾸면 처음 개수로 돌아가고, 다 보이면 버튼이 없다
  await setSelect.selectOption("EX");
  await expect(results).toHaveCount(300);
  await setSelect.selectOption("BT24");
  await expect(results.first()).toHaveAttribute("title", /^BT24-/);
  await expect(more).toHaveCount(0);

  // 카드 미리보기에 코스트, DP, 수록 제품이 나온다
  await results.first().click();
  await expect(page.locator(".card-preview-korean dl")).toContainText("수록 제품");
  await expect(page.locator(".card-preview-korean dl")).toContainText("BT24 TIME STRANGER");
});

test("덱 빌더 상세 검색: 유형 칸에서 Enter 를 눌러도 덱이 저장되지 않는다", async ({ page }) => {
  await gotoApp(page);
  await page.locator('[data-tab="decks"]').first().click();
  await page.locator('[data-action="open-deck"]').click();
  await page.locator('#deck-form input[name="name"]').fill("e2e 유형 검색");
  // PC 는 "상세" 버튼, 모바일은 "상세" 탭
  await page.locator('[data-action="toggle-deck-advanced-search"]:visible, [data-action="deck-builder-tab"][data-view="advanced"]:visible').click();

  const form = page.locator("[data-deck-form-filter]:visible");
  await form.fill("로얄 나이츠");
  // 입력하는 동안 초점을 잃지 않고 결과 수와 배지만 바뀐다
  await expect(page.locator('[data-filter-count="deck"]:visible')).toHaveText("상세 1");
  await expect(form).toBeFocused();
  await form.press("Enter");
  await expect(page.locator("#deck-form")).toBeVisible();
  await expect(page.locator('#deck-form input[name="name"]')).toHaveValue("e2e 유형 검색");

  await page.locator('[data-action="clear-deck-advanced-search"]:visible').click();
  await expect(page.locator('[data-filter-count="deck"]:visible')).toHaveText("상세");
});

test("덱 빌더: '더 보기'로 늘린 목록이 카드를 추가해도 그대로다", async ({ page }) => {
  await gotoApp(page);
  await page.locator('[data-tab="decks"]').first().click();
  await page.locator('[data-action="open-deck"]').click();
  const cards = page.locator(".catalog-grid .catalog-card");
  await expect(cards).toHaveCount(72);
  await page.locator('.catalog-grid [data-action="show-more-cards"]').click();
  await expect(cards).toHaveCount(144);

  await cards.nth(100).locator('.catalog-info[data-action="add-catalog-card"]').click();
  await expect(cards.nth(100)).toHaveClass(/in-deck/);
  await expect(cards).toHaveCount(144);

  // 새로 검색하면 처음 개수부터 보여 준다
  await page.locator("[data-deck-card-search]").fill("레드 디지몬");
  await expect(cards).toHaveCount(72);
});

test("접근성: Escape 닫기 + Tab 포커스 트랩 + 토스트 라이브 리전 상시", async ({ page }) => {
  await gotoApp(page);
  // 라이브 리전은 토스트가 없어도 DOM에 존재
  await expect(page.locator('[data-toast-stack][aria-live="polite"]')).toHaveCount(1);

  // 매치 모달: Escape로 닫힘
  await page.locator('[data-tab="matches"]').first().click();
  await page.locator('[data-action="open-match"]').click();
  const dialog = page.locator('.modal-panel[role="dialog"]');
  await expect(dialog).toBeVisible();

  // 포커스 트랩: 마지막 포커스 가능 요소에서 Tab → 다이얼로그 안 첫 요소로 순환
  const wrapped = await page.evaluate(() => {
    const panel = document.querySelector(".modal-panel");
    const focusables = [...panel.querySelectorAll('button, input, select, textarea, a[href], [tabindex]:not([tabindex="-1"])')].filter(
      (el) => !el.disabled && el.offsetParent !== null
    );
    focusables[focusables.length - 1].focus();
    return focusables.length > 1;
  });
  expect(wrapped).toBe(true);
  await page.keyboard.press("Tab");
  const stayedInDialog = await page.evaluate(() => document.querySelector(".modal-panel").contains(document.activeElement));
  expect(stayedInDialog).toBe(true);

  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
});

test("대회 종류: 띄어쓰기를 고치기 전에 저장한 기록도 새 이름으로 통계와 필터에 나온다", async ({ page }) => {
  await page.addInitScript(() => {
    const match = (id, matchType) => ({ id, matchType, tournamentId: "t1", deckId: "d1", date: "2026-12-20", opponent: "벨제브몬", result: "win" });
    const saved = {
      settings: {},
      matchTypes: ["테이머 배틀", "친선전"],
      decks: [{ id: "d1", name: "워그레이몬", colors: ["red"], cards: [] }],
      tournaments: [{ id: "t1", name: "테이머배틀", date: "2026-12-20", format: "swiss" }],
      matches: [match("m1", "테이머배틀"), match("m2", "테이머 배틀"), match("m3", "발매기념")],
    };
    localStorage.setItem("digilog-ko-clone-v1", JSON.stringify(saved));
  });
  await gotoApp(page);

  await page.locator('[data-tab="stats"]').first().click();
  const typeCard = page.locator(".stats-card, .settings-card, .card", { hasText: "대전 유형" }).last();
  await expect(typeCard).toContainText(/테이머 배틀\s*2회/);
  await expect(typeCard).toContainText(/발매 기념\s*1회/);

  await page.locator('[data-tab="matches"]').first().click();
  await page.locator('[data-action="toggle-filters"]').first().click();
  await page.locator('[data-filter="type"]').selectOption("발매 기념");
  await expect(page.locator(".match-card")).toHaveCount(1);

  await page.locator('[data-tab="tournaments"]').first().click();
  await expect(page.locator(".tournament-card .match-title").first()).toContainText("테이머 배틀");
});

test("덱 색상 칸은 색 이름으로 읽힌다", async ({ page }) => {
  await gotoApp(page);
  await page.locator('[data-tab="decks"]').first().click();
  await page.locator('[data-action="edit-deck"]').first().click();
  for (const name of ["레드", "블루", "옐로", "그린", "블랙", "퍼플", "화이트"]) {
    await expect(page.locator(".swatch-row").getByRole("checkbox", { name })).toHaveCount(1);
  }
});
