# 전적몬 — CLAUDE.md

프로젝트를 이어받는 Claude(또는 다른 AI)가 매번 코드 전체를 다시 읽지 않도록 작성한 인수인계 문서입니다.

---

## 프로젝트 개요

**전적몬**은 디지몬 카드게임 전적·덱·대회를 기록하는 한국어 PWA 웹앱입니다.

- 라이브 URL: <https://jeonjeokmon.vercel.app/>
- 호스팅: Vercel (GitHub `main` push 시 자동 배포)
- 저장소: <https://github.com/seibue/DegiLog>

---

## 파일 구조

```
DegiLog/
├── index.html               # 진입점. <div id="app"> + js/* 와 app.js 를 defer 로드
├── app.js                   # 앱 코어 (~5,400줄, IIFE 단일 파일) — 상태/렌더/이벤트/데이터레이어
├── styles.css               # 전체 스타일 (다크 테마, CSS 변수 기반)
├── sw.js                    # 서비스워커 (PWA 캐시, 저장된 파일 먼저) — CORE_ASSETS 에 js/* 전부 포함
├── manifest.webmanifest     # PWA 메타
├── icon.svg                 # 앱 아이콘 원본. PNG 3종(icon-192, icon-d-cardback, icon-maskable)은 npm run images 로 생성
├── og-image.jpg             # 링크 미리보기 그림 (npm run images 로 생성)
├── card-catalog.js          # 카드 목록과 제품 이름 데이터 (빌드 생성, tools/catalog-file.js 로만 읽고 쓴다)
├── korean-card-effects.js   # 한글 카드 효과 데이터 (빌드 생성)
├── deck-recipe-template.js  # 덱 레시피 Word 출력 라이브러리 (Word 저장을 누를 때 불러옴)
├── preview-server.cjs       # 로컬 개발용 프리뷰 서버 (포트 8787)
├── package.json             # node:test 기반 테스트 스크립트 (의존성 0)
├── js/                      # app.js 에서 분리한 도메인 모듈 (빌드 없음, window.JJM.* 노출)
│   ├── format.js            # 순수 포매팅/결과 헬퍼 (uid, escapeHTML, 승률, topCutLabels 등)
│   ├── lookups.js           # 덱/대회 조회·라운드 라벨 헬퍼 (createLookups) — 순수 조회, stats보다 먼저 생성
│   ├── catalog.js           # 카드번호/카탈로그 정규화 순수 헬퍼 (createCatalog) — card-data보다 먼저 생성
│   ├── card-data.js         # 카드 목록·정발 효과·Word 양식을 첫 화면 뒤에 불러옴 (createCardData)
│   ├── card-search.js       # 카드 검색 규칙 (createCardSearch) — 홈·덱 빌더 공용, 카탈로그 정규화 직후 생성
│   ├── status.js            # 데이터/동기화 상태 요약 헬퍼 (createStatus) — 읽기 전용, diagnostics보다 먼저 생성
│   ├── persistence.js       # 저장/복구/undo 데이터 레이어 (createPersistence) — setData 콜백·scheduleCloudSave 지연 주입
│   ├── data-io.js           # 파일/클립보드/설치 IO 액션 (createDataIO) — 덱 내보내기/가져오기·백업·PWA, 전부 런타임 전용
│   ├── docx-export.js       # 덱 레시피 인쇄/DOCX 생성 (createDeckRecipeExport)
│   ├── share-image.js       # 공유 이미지 캔버스 렌더/PNG 저장 (createShareImage)
│   ├── card-effects.js      # 카드 효과 번역/조회/캐시 (createCardEffects)
│   ├── diagnostics.js       # 진단 기록/표시/저장 (createDiagnostics) — 가장 먼저 생성
│   ├── deck-import.js        # 덱 텍스트/JSON 가져오기 파서 (createDeckImport)
│   ├── stats.js             # 통계/매치업 계산 (createStats)
│   ├── opponents.js         # 상대 이름 제안과 합치기 (createOpponents) — stats 직후 생성
│   ├── dialog-history.js    # 뒤로 가기로 열린 창만 닫기 (createDialogHistory)
│   ├── deck.js              # 덱 편집(draft) 로직 (createDeck)
│   ├── sync-merge.js        # 이 기기와 클라우드에서 따로 바뀐 기록을 합치는 규칙 (순수 함수), cloud·persistence에 주입
│   ├── cloud.js             # Supabase 클라우드 동기화 (createCloud)
│   ├── calendar.js          # 대회일정 캘린더 (월간격자·구글캘린더·.ics)
│   ├── views-stats.js       # 통계 탭 뷰(렌더) 함수군 (createStatsViews) — views 분리 1호
│   ├── views-settings.js    # 설정 탭 뷰(렌더) 함수군 (createSettingsViews) — views 분리 2호
│   ├── views-tournaments.js # 대회 탭 뷰(렌더) 함수군 (createTournamentViews) — views 분리 3호
│   ├── views-matches.js     # 전적 탭 뷰(렌더) 함수군 (createMatchesViews) — views 분리 4호
│   ├── views-home.js        # 홈 대시보드 뷰(렌더) 함수군 (createHomeViews) — views 분리 5호 (카드 검색 결과 렌더는 app.js 잔류)
│   ├── views-card-filters.js # 카드 상세 검색 패널(렌더) (createCardFilterViews) — 홈·덱 빌더 공용
│   ├── views-decks.js       # 덱 탭 목록 뷰(렌더) 함수군 (createDeckViews) — views 분리 6호
│   ├── views-modals.js      # 모달/카드 미리보기/덱 빌더 뷰 22종 (createModalViews) — views 분리 7호, deck·stats·card-effects 팩토리보다 뒤에 생성
│   └── controller.js        # 액션 컨트롤러 (createController) — handleAction+폼 제출 5종, 모든 팩토리보다 마지막(리스너 직전)에 생성
├── tests/                   # node --test 단위 테스트 (모듈별, npm test 로 실행)
│   └── *.test.js
├── api/
│   ├── korean-card.js       # Vercel 서버리스: 한국 공식 카드 크롤링
│   └── card-image.js        # Vercel 서버리스: 카드 이미지 프록시
└── tools/
    ├── make-promo-video.js       # 홍보 영상 녹화 (Playwright로 실제 앱 조작 + 자막 오버레이 주입)
    ├── encode-promo-video.js     # 홍보 영상 인코딩 (ffmpeg — mp4/16:9/GIF/썸네일)
    ├── make-images.js            # 앱 아이콘 PNG와 링크 미리보기 그림 생성 (Playwright로 icon.svg와 실제 앱 화면을 찍음)
    ├── refresh-card-data.js      # update + bump을 한 번에 실행
    ├── update-card-data.js       # card-catalog.js, korean-card-effects.js 재생성
    ├── build-card-catalog-cache.js
    ├── catalog-file.js           # card-catalog.js 읽기/쓰기 (카드 배열 + 제품 이름 두 전역)
    ├── card-sets.js              # 세트 코드별 제품 이름, 번호로 제품을 알 수 없는 카드의 수록 제품
    ├── official-names.js         # 정발 전 카드 이름을 한국 공식 표기로 맞추는 규칙 (일본어 이름이 같은 정발 카드를 따름)
    ├── card-tags.js              # 속성/유형 태그 결정 규칙 (한국 공식 → 일본 공식 번역)
    ├── jp-tag-dictionary.json    # 일본 공식 속성/유형 용어 → 한국 공식 용어 번역표
    ├── build-korean-card-effects-cache.js
    └── bump-cache-version.js     # 캐시 버전 문자열 일괄 갱신 (js/* 포함)
```

---

## 핵심 규칙

### 1. UI 문구는 한국어만
모든 버튼 레이블, 플레이스홀더, 토스트, 에러 메시지는 **한국어**로 작성합니다.
말투는 합쇼체(~습니다, ~해 주세요)로 맞추고, 용어는 `카드 번호`·`메인 덱`·`공유 문구`·`선후공`·`대회 일정`으로 통일합니다.
줄바꿈은 `body`의 `word-break: keep-all`이 맡아 띄어 쓴 자리에서만 일어나므로, 띄어쓰기가 틀리면 화면에서도 어색하게 끊깁니다.

### 2. 캐시 버전 관리 (가장 중요)
`app.js`, `styles.css`, `index.html`, `sw.js`를 수정하면 **반드시** 캐시 버전을 함께 올려야 합니다.  
버전 문자열 형식: `YYYYMMDD-short-note` (예: `20260526-tournament-ux-1`)

버전이 연동된 위치:
- `index.html` — `?v=` 쿼리스트링 (styles.css, **js/*.js**, app.js, manifest)
- `app.js` — `const APP_VERSION = "..."` (card-catalog.js, korean-card-effects.js 는 `js/card-data.js`가 이 값을 붙여 불러온다)
- `sw.js` — `const CACHE_NAME = "jeonjeokmon-shell-..."`

서비스워커는 `?v=`가 붙은 파일을 서버에 묻지 않고 저장된 것으로 씁니다. **버전을 올리지 않고 배포하면 고친 파일이 사용자에게 가지 않습니다.**
첫 문서(`/`)는 서버 것을 먼저 쓰고 1초 안에 오지 않으면 저장된 것으로 엽니다(`PAGE_WAIT_MS`). `CORE_ASSETS`를 하나라도 받지 못하면 새 버전을 설치하지 않습니다.
미리보기 서버(8787)는 `no-store`로 보내 저장되지 않으므로 로컬에서는 고친 파일이 바로 보입니다. 배포 환경과 같은 동작은 `tests/e2e/service-worker.spec.js`가 확인합니다.

**자동 갱신 명령:**
```powershell
node tools/bump-cache-version.js 20260527-my-feature
```
> `js/` 에 **새 모듈 파일을 추가하면** ① `index.html`에 `<script defer>` 태그(app.js 앞), ② `sw.js`의 `CORE_ASSETS`, ③ `tools/bump-cache-version.js`의 치환 규칙 세 곳에 직접 등록해야 합니다.

### 3. 수정 후 문법 체크 + 테스트 필수
```powershell
node --check app.js
node --check sw.js
npm test          # node:test 기반(의존성 0) — 순수 로직/모듈 회귀 검증
npm run test:e2e  # Playwright(devDependency) — 실제 브라우저 스모크(앱로드·탭·검색·스테퍼·통계·버전)
```
> e2e 최초 1회: `npm install` 후 `npm run test:e2e:install`(chromium 다운로드).
> `tests/e2e/*.spec.js`는 `@playwright/test` 기반이라 `node --test`에는 안 잡힙니다.
> e2e는 `preview-server.cjs`(8787)를 자동 기동하며, desktop·mobile 2개 프로젝트로 돕니다.
> 모바일 전용 검증(썸네일 +/-)은 desktop 프로젝트에서 자동 skip.

### 4. 기존 기능 삭제·구조 변경 전 설명 먼저
큰 변경은 작업 전에 무엇을 바꾸는지 설명하고 확인을 받습니다.

---

## 모듈 구조 (js/ + app.js)

원래 `app.js` 단일 파일(~7,500줄)이었으나, **빌드 단계 없이** 도메인별 모듈로 분리했습니다.
- 각 모듈은 IIFE로 `window.JJM.<name>` 에 노출되고, **`app.js`보다 먼저 `<script defer>`로 로드**됩니다.
- Node에서는 `module.exports`로도 노출되어 `tests/`에서 `require`로 단위 테스트합니다 (브라우저/Node 겸용 UMD 패턴).

### 의존성 주입(DI) 패턴 — 가장 중요
`data`/`state`/DOM 에 의존하는 모듈은 **순수 함수가 아니므로** `createXxx(deps)` 팩토리로 만들고, `app.js`가 의존성을 주입합니다.
```js
const { addDraftCard, deckReadiness } = window.JJM.deck.createDeck({ state, getData: () => data, ... });
```
- **`data`는 재할당되는 변수**(`loadData`, `setDataFromCloud` 등) → 반드시 `getData: () => data` 게터로 주입. 절대 `data`를 직접 넘기지 말 것(스냅샷이 됨).
- **`state`는 재할당되지 않음**(프로퍼티만 변경) → 참조로 직접 주입 OK.
- 순수 함수(예: `format.js`, `normalizeEffectText`)는 모듈 레벨에 두고 직접 노출 → 그대로 테스트 가능.

### 팩토리 생성 순서 (app.js 상단)
`status → diagnostics → persistence → share-image → card-effects → deck-import → stats → deck → cloud` 순으로 `state` 정의 직후 생성합니다.
(`catalog` → `card-data` → `card-search`가 맨 앞, `store`는 loadData보다 앞, `lookups`는 stats보다 앞 — 각각 첫 사용처 직전에 생성)
- `recordDiagnostic`(diagnostics)이 다른 모듈에 주입되므로 **diagnostics를 가장 먼저** 생성.
- `cloud`는 `cloudClient`(let)를 app.js에 남겨 **diagnostics와의 순환 의존을 차단**하고, `getCloudClient/setCloudClient`·`setData`로 연결. `cloudStatusText`/`syncTone`은 `status` 모듈로 이동(getCloudClient 게터 주입, 순환 없음).
- 공용 유틸(`deckCards`/`deckCountSummary`/`deckLimitViolation`/`sortDeckCards` 등)은 여러 모듈에 주입되므로 **app.js에 잔류**.

### 모듈별 노출 API
| 모듈 | 노출 | app.js가 쓰는 주요 함수 |
|------|------|------|
| `format` | 함수 직접 | uid, escapeHTML, formatDate, resultLabel, normalizeGameStats, finalizeRecordStats, topCutLabels … |
| `lookups` | `createLookups` | getDeck, deckName, getTournament, tournamentMatches, roundText, suggestedRoundLabel, suggestedTeamPosition … (16종), usedMatchTypes(대전 유형 목록 + 기록에만 있는 유형, 통계와 필터가 씀) |
| `catalog` | `createCatalog` | normalizeCardNumber, normalizeLevel, normalizeCatalogCard |
| `card-data` | `createCardData` | CARD_CATALOG·CARD_SETS·KOREAN_CARD_EFFECTS(처음엔 비어 있고 도착하면 **그 안을 채움**), cardDataStatus()("loading"/"ready"/"failed"), currentCardName(번호, 저장된 이름)(예전 이름이면 지금 이름), loadCardData()(기다리기·재시도 겸용), loadDocxTemplate() |
| `card-search` | `createCardSearch` + 순수 3종(createDefaultCardFilters, toggleFilterValue, activeFilterCount) | searchCards({ query, filters }), setLabel, 선택지 4종(formOptions, setGroups, costOptions, dpOptions), resetSearchCache(데이터 도착 시) |
| `views-card-filters` | `createCardFilterViews` | renderCardFilterPanel({ scope: "home" \| "deck", … }) — 이벤트용 data-속성 이름이 scope 를 따른다 |
| `status` | `createStatus` | dataSummary, cardDataSummary, syncTone, cloudStatusText, backupStatusInfo, isAdminUser, deckColorText … (18종, 읽기 전용) |
| `persistence` | `createPersistence` | saveData, cloneDataSnapshot, saveRecoveryPoint, restoreRecoveryPoint, notifyUndo, restoreUndo … (8종) — loadData/loadCardEffectCache 는 init 순서 제약으로 app.js 잔류 |
| `data-io` | `createDataIO` | deckExportText, copyDeckExportCode, handleDeckImportSubmit, downloadBackup, restoreBackup, clearAllData, installPwa, copyDailyShareText … (15종) — copyDailyShareText 는 share-image deps에 지연 화살표로 연결, catalogCardByNumber 는 app.js 잔류 |
| `views-modals` | `createModalViews` | renderModal, renderMatchModal, renderTournamentModal, renderDeckModal, renderDeckBuilder, renderCardPreview, renderEventModal, modalFrame … (22종, 순수 렌더) — updateDeckCatalogResults/commitDeckCardSearch 는 deckSearchTimer(재할당 let) 때문에 app.js 잔류 |
| `controller` | `createController` | handleAction(중앙 액션 분기), handleMatchSubmit, handleTournamentSubmit, handleDeckSubmit, handleTypeSubmit, handleEventSubmit (deps ~80종) — 이벤트 리스너 등록은 app.js 잔류 |
| `docx-export` | `createDeckRecipeExport` | printDeckRecipe, downloadDeckRecipeDocx |
| `share-image` | `createShareImage` | downloadDeckImage, downloadDailyShareImage, openDailyShareX |
| `card-effects` | `createCardEffects` + 순수 2종 | staticKoreanOfficialEffect, fetchAndCacheCardEffect |
| `diagnostics` | `createDiagnostics` + safeDiagnosticDetail | recordDiagnostic, diagnosticStatusInfo, downloadDiagnostics, clearDiagnostics |
| `deck-import` | `createDeckImport` + apiCardType | parseDeckImportSource, enrichImportedDecks, normalizeImportedDeck |
| `stats` | `createStats` | statsFromMatches, statsForDeck, deckMatchupRows, tournamentStageSummary … (13종) |
| `opponents` | `createOpponents` | opponentRows(상대마다 한 줄), suggestOpponents(적던 글자, 개수), mergeOpponents(고른 이름, 새 이름) |
| `dialog-history` | `createDialogHistory` | sync(render 끝에서 호출), handlePopState — 새 창을 만들면 `openCount`/`closeTopDialog`(app.js)가 그 창을 세는지 볼 것 |
| `deck` | `createDeck` | addDraftCard, changeDraftCardCount, deckReadiness, cloneDeck … (9종) |
| `sync-merge` | 함수 직접 | planSync(맞춘 결과 또는 물어볼 기록), mergeChanges(기준, 이 기기, 클라우드), marksOf, readBase, countChanges, countText |
| `cloud` | `createCloud` | initializeCloudAuth, saveCloudData, scheduleCloudSave, reconnectCloud, loginWithGoogle … |

> ⚠️ 분리는 "함수 이동 + 동작 보존"이 원칙입니다. 로직 변경은 별도 커밋으로. 모듈 옮길 때 `node --check` + `npm test`로 회귀 확인 필수.

---

## 앱 구조 (app.js)

단일 IIFE(`(function() { ... })()`) 안에 코어 로직(상태, 렌더, 이벤트, 데이터 레이어, 공용 유틸)이 있고, 도메인 로직은 `js/` 모듈에서 주입받습니다.

### 상태 관리
- `data` — localStorage에서 불러온 영구 데이터 (decks, matches, tournaments, settings)
- `state` — 화면 상태 (현재 탭, 열린 모달, 필터 값 등)

### 주요 상수
| 상수 | 설명 |
|------|------|
| `STORAGE_KEY` | localStorage 키 |
| `APP_VERSION` | 캐시 버전 문자열 |
| `DECK_LIMITS` | 덱 구성 제한 (총 55장: 메인 50 + 디지타마 5) |
| `SUPABASE_URL` / `SUPABASE_PUBLISHABLE_KEY` | 클라우드 동기화 설정 |
| `ADMIN_EMAILS` | 관리자 이메일 (`seibue63@gmail.com`) |

### 탭 구성
```
home        홈          최근 전적 요약, 덱별 승률 카드, 덱 이미지 공유
matches     전적 기록   매치 CRUD, 필터, 일괄 삭제, undo
tournaments 대회 기록   토너먼트 CRUD, 스위스+토너먼트 라운드 관리
decks       덱 관리     덱 CRUD, 카드 브라우저(72종씩 더 보기), 상세 검색, 레시피 Word 출력
stats       통계        덱별/상대덱별 매치업 승률, 카드별 활약도
settings    설정        Supabase 동기화, PWA 설치, 백업/복원, 카드 데이터 갱신
```

### 렌더링 패턴
이벤트 위임 기반 단방향 흐름입니다.
1. 상태(`state`, `data`) 변경
2. `render()` 호출 → `root.innerHTML = ...` 전체 재렌더링
3. 이벤트는 `document.addEventListener`로 위임 (`data-action`, `data-tab` 속성 기반)

주요 render 함수:
- `render()` — 최상위 진입점
- `renderCurrentTab()` — 현재 탭에 맞는 뷰 호출
- `renderMatchCard()`, `renderTournamentCard()`, `renderDeckCard()` — 카드 단위
- `renderModal()` — 모달 분기

주요 handle 함수:
- `handleAction(action, target)` — 모든 버튼 액션 중앙 처리
- `handleMatchSubmit()`, `handleTournamentSubmit()`, `handleDeckSubmit()`

---

## 데이터 구조

### match 객체
```js
{
  id, deckId, date, matchType, opponent, result,      // 필수
  playOrder,                                           // "first" | "second" | "unknown"
  tournamentId, roundStage, roundLabel,               // 대회 소속일 때
  memo, cardIds, cardNames, cardNumbers,              // 활약 카드
  createdAt, updatedAt
}
```

### tournament 객체
```js
{
  id, name, date, format, location, memo,
  // format: "mixed" | "swiss" | "top"
  createdAt, updatedAt
}
```

### deck 객체
```js
{
  id, name, colors, note,
  cards: [{ id, cardNumber, level, name, type, count }],
  createdAt, updatedAt
}
```

---

### 클라우드 동기화 (기록을 잃지 않는 규칙)
저장과 불러오기는 모두 `js/cloud.js`의 `syncWithCloud()`를 지나며, **어느 쪽도 통째로 덮어쓰지 않습니다.**
- 마지막으로 맞춘 상태를 `state.syncBase`(`{ userId, version, updatedAt, marks, signedOut }`)에 둡니다. `marks`는 기록 id마다 내용을 줄인 값입니다. localStorage에는 `writeLocalData()`가 데이터와 **한 덩어리로** 씁니다(따로 쓰면 한쪽만 남았을 때 기록을 지운 것으로 잘못 읽음). 백업 파일과 클라우드에는 넣지 않습니다.
- 기준 이후 한쪽에서만 바뀐 것은 그대로 반영하고, 양쪽에서 고친 기록은 `updatedAt`이 늦은 쪽을 남깁니다. 기록을 고치는 코드를 새로 만들면 `updatedAt`도 갱신할 것.
- 기준이 없을 때(처음 로그인) 이 기기에 적은 기록은 더하고, 손대지 않은 샘플은 올리지 않습니다. 어느 쪽에서 지운 것인지 알 수 없거나 다른 계정에서 쓰던 기록이면 배너로 묻습니다(`state.cloudConflict`).
- 로그아웃한 동안 지운 기록은 클라우드에서 지우지 않습니다(`signedOut`).
- 저장은 `updated_at`이 읽은 때와 같을 때만 쓰고(`writeCloudRow`), 다르면 다시 읽어 합칩니다. `api/aegis-ingest.js`도 같은 행에 씁니다.
- 앱 버전이 바뀌며 `store.js`의 정리 결과가 달라져도 `readBase`가 표시를 옮겨 적습니다.
- 흐름은 `tests/cloud.test.js`와 `tests/e2e/cloud-sync.spec.js`(기기 두 대가 가짜 클라우드 하나를 같이 씀)가 확인합니다.

---

## 카드 데이터 갱신

신규 카드·정발 효과 추가 시:
```powershell
node tools/refresh-card-data.js
# 또는 버전 지정:
node tools/refresh-card-data.js --version=20260527-card-data
```

GitHub에 올릴 파일: `index.html`, `app.js`, `js/`, `styles.css`, `card-catalog.js`, `korean-card-effects.js`, `sw.js`, `tools/`, `tests/`, `package.json`

### 데이터 소스 (중요)
- **카탈로그**(`card-catalog.js`) ← **일본 공식 `digimoncard.com/cards`**(HTML 크롤). 번호·색·형태(레벨)·종류·레어도 추출. **dgchub 의존 제거됨.** 속성(백신종 등)·유형(파충류형 등)은 **한국 공식 값이 우선**(빌드 시 korean-card-effects.js의 `attribute`/`form`을 읽음)이고, 없으면 **일본 공식의 그 카드 값**(`属性`/`タイプ`)을 번역해 채움(`tools/card-tags.js` + `tools/jp-tag-dictionary.json`). 같은 이름의 다른 카드에서 베끼지 말 것(속성·특징은 카드마다 다름).
  - 새 세트에 번역표에 없는 용어가 있으면 빌드 로그에 `번역표(...)에 없는 용어`로 찍힘 → `jp-tag-dictionary.json`의 `formUnofficial`에 넣고 다시 빌드.
  - 검색용 값도 함께 넣음: `cost`/`dualCost`(듀얼 카드를 옵션으로 쓸 때)/`dp`(재판에 값이 달라진 카드는 한국 공식과 같은 첫 인쇄 값), `jp`(일본어 이름), `aka`(예전 번역 이름), `set`(번호로 수록 제품을 알 수 없는 LM·SD 계열만). 값이 없으면 필드를 생략.
  - 제품 이름(`DIGIMON_CARD_SETS`)은 한국 공식 → 일본 공식 순으로 읽음. 빌드 로그에 `이름이 없는 세트`가 찍히면 `tools/card-sets.js`의 `MANUAL_NAMES`에 추가하고 다시 빌드.
  - 한글 이름은 `korean-card-effects.js`에서 번호로 매칭해 채우고, **미발매(일본 선행) 카드는 아래 이름 규칙**을 따름. 짝이 없으면 일본어 이름으로 남고 한국 정발 후 효과를 재크롤하면 한글이 됨.
  - 이름 규칙(`tools/official-names.js`): 한국 공식에서 받은 이름(`sourceUrl` 있음) → **일본어 이름이 같은 정발 카드의 이름**(チビモン = 꼬마몬, `X抗体`/`ACE`가 붙은 이름 포함) → 비공식 번역(`tools/effect-overrides.json`) → 일본어. 번역은 `aka`로 남아 검색된다. 일본어 표기만 같은 다른 디지몬(カリスモン: 칼리스몬, 어플몬 카리스몬)은 번역에 적은 공식 이름을 따른다. 비공식 번역 문구의 「」 안 이름도 공식 이름으로 적을 것(`tests/official-names.test.js`가 잡음).
  - 덱에는 저장할 때의 이름이 남으므로 `normalizeCards`(store.js)가 `currentCardName`으로 지금 이름을 읽는다. 카드 목록의 `jp`/`aka`와 같을 때만 바꾸고 사용자가 적은 이름은 그대로 둔다.
  - `img`는 빈 값으로 두어 런타임에 **일본 공식 `digimoncard.com/images/cardlist/card/{번호}.png`** 를 쓰게 함(`remoteCardImageUrls`). 패럴렐(다른 일러)은 `_P1.._Pn`. 카드 이미지 소스는 일본 공식으로 통일됨(images.digimoncard.io 의존 제거).
  - 빌드 순서 의존: **효과 → 카탈로그**(카탈로그가 한글 이름을 효과 파일에서 읽음). `update-card-data.js`가 이 순서로 실행.
  - 안전장치: 파싱 카드 수가 4000 미만이면 빌더가 **중단**(빈/반토막 카탈로그 덮어쓰기 방지).
- **정발 효과**(`korean-card-effects.js`) ← **한국 공식 `digimoncard.co.kr/cardlist`**(HTML 크롤). 효과 없는 정발 카드도 이름 보존 위해 포함.

---

## 배포 흐름

GitHub `main` 브랜치에 push 하면 Vercel이 자동으로 배포합니다. 로컬 브랜치는 `master`이므로 `git push origin master:main`을 씁니다.  
개발할 때만 쓰는 파일(`tests/`, `tools/`, `extension/`, `CLAUDE.md` 등)은 `.vercelignore`로 배포에서 뺍니다.

**api/ 폴더는 반드시 GitHub에 포함해야 합니다.**  
`api/card-image.js`(카드 이미지 프록시)와 `api/korean-card.js`(한글 효과 크롤링)가 Vercel 서버리스 함수로 동작합니다.

### 서버리스 운영 하드닝 (`api/_ops.js`)
- `_` 접두 파일이라 Vercel이 라우트로 만들지 않는 **공유 헬퍼**입니다(외부 의존성 0).
- **레이트리밋**(인스턴스 메모리, 베스트에포트): card-image 300/분·korean-card 60/분(IP당). 초과 시 429 + `Retry-After`. 서버리스라 인스턴스 간 카운터 공유는 안 되지만 단일 클라이언트 폭주/무한루프는 차단.
- **에러 리포팅**(`reportError`): 항상 구조화 JSON을 `console.error`로 남겨 Vercel 로그에 잡히고, **환경변수 `ALERT_WEBHOOK_URL`(Discord/Slack 호환)이 설정돼 있으면** 크롤/프록시 실패 시 웹훅 알림(같은 지점 5분 스로틀). 미설정 시 로그만 남기고 조용히 no-op.

---

## 작업 우선순위 (2026-06-06 기준)

> ⚠️ 새 작업 제안 전, **반드시 실제 코드로 구현 여부를 확인**할 것. 아래 목록만 믿지 말 것.

- [x] GitHub 저장소 초기화 및 연결
- [x] CLAUDE.md 작성
- [x] 전적 기록 — 대회 라운드 뱃지 — `roundText()`로 구현됨
- [x] 홈 — 최근 N게임 트렌드 — `homeTrendRows()` ("최근 N전 N승")
- [x] 통계 — 선공/후공 승률 — 독립 카드 구현(`renderStatsView`의 "선후공 승률", 기간 필터 연동) + 매치업 리포트 내 분리(`matchupBreakdownRows(…, "playOrder")`)
- [x] 설정 — 카드 데이터 최종 갱신일 표시 — `renderCardDataInfoCard`(비관리자용 요약: 카탈로그 수·정발 효과 수·최근 갱신일). 관리자는 기존 관리 카드 유지.

**→ 초기 우선순위 목록 전체 완료.**

## 이미 구현된 것 (제안 전 확인)

- **카드 검색(홈·덱 빌더 공용)** — `js/card-search.js`. 띄어쓴 단어를 모두 만족하는 카드(AND)를 이름(일본어·예전 번역·같은 디지몬의 다른 표기 포함), 번호, 종류·색·레벨·코스트·속성·유형·레어도, 효과 문구에서 찾음. 제품 이름을 통째로 치면 그 제품만, 초성(`ㅇㄱㅁ`)도 됨. 기본 순서에서는 이름이 맞는 카드가 먼저. 상세 조건: 색상·Lv·속성·유형·수록 제품·코스트·DP·종류·레어도·정렬. 결과는 홈 300종·덱 72종씩 "더 보기"(`CARD_RESULT_PAGE`, `showMoreCards`)
- 덱 카드 수량 +/- 버튼 — `renderDeckListRow()`/`renderDeckThumb()` 스테퍼 (모바일 4모서리 배치)
- 덱 목록 카드 정렬(레벨/번호/종류순) — 빌더 tray, `state.deckTraySort`/`sortDeckCardsBy()`
- 덱 코드 복사/가져오기 — `copy-deck-code`(digimonmeta 배열), 가져오기(텍스트·JSON·digimonmeta·파일, 에라타/변형번호 처리)
- 덱 버전 스냅샷 + 버전별 승률 — `save-deck-version`, `deck.versions`, `deckVersionRecords()`
- 대회 라운드 전적 인라인 수정 — `renderTournamentCard()` 행별 ✎
- 3대3 팀전 — 대전 유형에 `3대3 팀전`(`TEAM3_MATCH_TYPE`) 선택 시 매치 폼에 `내 자리(A/B/C, teamPosition)`·`팀 결과(teamResult, 내 결과와 별개)` 노출(`team3-mode` 클래스, `.team3-fields`). 자리는 대회당 고정 — `suggestedTeamPosition()`이 같은 대회 직전 3대3 라운드 자리를 이어받고 대회 변경 시 자동 세팅. 전적 카드 `.team3-badge`(팀 승/패·자리), 통계에 팀 승률(내 승률과 분리) 카드. 오늘 전적 공유 문장에 `team3ShareSummary()`로 '내 자리 + 팀 N승 M패' + 라운드별 '팀 승/패' 표기. `normalizeMatch`(store.js)가 teamResult/teamPosition 보존
- 대회 종류 이름은 `대회 이름`과 `대전 유형` 양쪽에 문자열로 저장됨 — 이름을 고치면 `RESPACED_TYPES`(store.js)에 예전 이름을 넣어 저장된 기록도 새 이름으로 읽게 할 것(테이머배틀 → 테이머 배틀, 발매기념 → 발매 기념)
- 대회별 토너먼트 컷 설정 — 대회 추가/수정 모달의 `topCut`(2 결승만/4/8/16/32/64/128강, 기본 4). 스위스 종료 후 토너먼트 라운드 라벨이 컷부터 자동 진행(`topCutLabels`/`tournamentTopCut`로 예: 128강→64강→…→4강→결승). `TOURNAMENT_CUT_OPTIONS`, `normalizeTournament`(store.js)가 보존
- **대회일정 캘린더** — `events` 탭, `js/calendar.js`(월간격자·구글캘린더링크·.ics+알람), 관리자 공식 일정 CRUD(Supabase `tournament_events`), 지역 필터칩(보고 있는 달의 건수). 칸에는 대회 이름 대신 종류별 건수를 표시(`summarizeDay()`, 새 대회 종류는 `EVENT_KINDS`에 추가). 공식 일정은 보고 있는 달부터 받고, 지난달로 넘기면 모자란 만큼 더 받음(`loadTournamentEvents()`, `state.eventsFrom`)
- **개인 일정(본인만 보임)** — 누구나 '내 일정' 추가(`add-personal-event`). `data.personalEvents`(per-user 블록, RLS·기기간 동기화, 로그아웃 시 localStorage)에 저장 → `allCalendarEvents()`가 공식+개인 합쳐 표시. 개인 일정은 금색 칩·'내 일정' 배지, 소유자만 편집/삭제. `normalizePersonalEvents`(store.js), `savePersonalEvent`/`deletePersonalEventById`(app.js), `state.eventModalKind`("personal"/"official")
- 통계 기간 필터 + 메타 대시보드(테스트 플레이 제외) — `statsScopedMatches()`, `opponentMetaRows()`
- 카드 미리보기 일러스트 갤러리 — `renderCardPreview()` 메인 이미지 좌우 스와이프(터치)/화살표/카운터(`previewActiveImage`, touchstart·touchend). 썸네일 스트립은 제거(스와이프로 대체), 이미지 높이 `min(52vh,420px)`로 제한. 기본 일러 + 일본 공식(digimoncard.com) 패럴렐 `_P1.._Pn` 을 런타임 탐색(`loadCardParallelImages`/`probeImageLoad`, `previewParallelCache`). 카드 이미지 전부 일본 공식 통일. 덱 구성·검색은 번호당 1장 유지
- 대회일정 날짜 선택 시 일정 패널로 스크롤(`#calendar-day-panel` scrollIntoView) — 모바일에서 패널이 하단 네비에 가려 안 보이던 문제 해결
- 덱 카드별 일러 선택 — 덱 수정 중 미리보기에서 스와이프로 패럴렐을 고르고, 저장본과 다른 일러일 때만 뜨는 "이 일러로 덱에 저장" 버튼으로 저장(`save-deck-card-art`, 덱 카드 `art` 필드 `""`/`_Pn`, `imageIndexToArt`/`imageIndexFromArt`). `deckCardImageSource`/`shareCardImageSources`가 `art` 반영 → 썸네일·공유 이미지·버전 스냅샷에 적용. `normalizeCards`(store.js)가 `art` 보존
- **뒤로 가기** — 열린 창(모달, 카드 미리보기)만 위에서부터 닫힘. 적던 내용이 있으면 닫기 전에 물음(`closeTopDialog`, `dialogInput`)
- **상대 이름** — 전적을 적을 때 예전 이름을 버튼으로 제안(초성 가능), 통계의 '상대 이름 정리'에서 다르게 적은 이름을 합침(되돌리기, 복구 지점). 띄어쓰기와 대소문자만 다른 이름은 합치지 않아도 한 상대로 셈(`matchupOpponentKey`)
- 상단 ⚙ 설정 아이콘(설정 탭은 하단 네비에서 제거됨), X 문의 카드, PWA 설치 브라우저별 안내
- 보안: Supabase RLS(`jeonjeokmon_user_data`·`tournament_events`), `vercel.json` 보안 헤더, LICENSE

---

## 홍보 영상 생성

```powershell
npm run promo          # 녹화 → promo/전적몬-홍보.webm (540x960) + promo/shots/*.png
npm run promo:encode   # 인코딩 → mp4(세로/가로) · GIF · 썸네일
```
- 녹화는 `preview-server.cjs`(8787)를 자동 기동해 **실제 앱을 조작**하며 찍습니다. 자막·커서·인트로/아웃트로는 페이지에 오버레이 레이어를 주입해 그리므로 **앱 코드는 건드리지 않습니다**.
- ⚠️ Playwright 의 `recordVideo.size` 는 **축소만 하고 업스케일을 하지 않습니다.** 뷰포트보다 큰 값을 주면 프레임 좌상단에만 화면이 그려지고 나머지는 회색이 됩니다. 그래서 뷰포트 = 영상 해상도(540x960)로 맞췄고, 폭 540 은 모바일 레이아웃 브레이크포인트(`@media max-width:540px`) 경계라 **모바일 UI 를 유지하는 최대 해상도**입니다. 1080p 는 인코딩 단계에서 올립니다.
- 인코딩은 **ffmpeg 필요**(`winget install Gyan.FFmpeg`). `--bgm="음원.mp3"` 로 배경음, `--gif=시작초,길이` 로 GIF 구간, `--only=mp4` 로 일부만 뽑을 수 있습니다.
- UI·문구를 바꾸면 스토리보드 selector 가 깨질 수 있습니다. 실행 후 `건너뛴 구간` 로그가 찍히면 해당 selector 를 고치세요.
- `promo/` 는 .gitignore 처리(배포 불필요, 언제든 재생성).

## 알려진 주의 사항

- `api/` 폴더가 git에서 누락되면 카드 이미지 프록시(`/api/card-image`)가 깨집니다.
- `deck-recipe-template.js`는 버전 쿼리가 `20260516-docx`로 고정되어 있습니다 (`js/card-data.js`의 `DOCX_TEMPLATE_SRC`, 내용 변경 시만 갱신).
- 카드 데이터는 **첫 화면 뒤에 도착**합니다(`loadCardData()`). 카드 목록이나 효과가 꼭 있어야 하는 동작은 `await loadCardData()` 후에 읽고, 화면은 `refreshCardDataViews()`가 필요한 자리만 다시 그립니다(전체 `render()`는 입력 중인 폼을 지움).
- Supabase publishable key는 공개 키이므로 커밋해도 무방합니다.
- `js/` 모듈은 **`app.js`보다 먼저 로드**되어야 합니다(`window.JJM.*` 의존). `index.html`의 `<script>` 순서를 깨지 말 것.
- 모듈에 `data`를 직접 주입하면 재할당 시 stale 스냅샷이 됩니다 — 반드시 `getData: () => data` 게터 사용.
- node 테스트는 브라우저 API(canvas/네트워크/OAuth)를 못 잡습니다. 캔버스·OAuth는 여전히 수동/실기기 확인 필요하지만, **UI 흐름은 `npm run test:e2e`(Playwright)로 자동 검증**됩니다. 로컬 점검은 `node preview-server.cjs` (포트 8787).
- `node_modules/`, `test-results/`, `playwright-report/`는 .gitignore 처리 (배포 불필요). Vercel 배포에는 영향 없음.

---

## 트랙 B (코어 모듈화) — 완료

controller(`handleAction`+폼 제출)까지 분리되어 **트랙 B 7단계가 모두 완료**되었습니다(app.js ~7,500 → ~3,200줄, 모듈 23개).
app.js에 남은 것은 의도된 코어입니다: 상수/데모데이터, `loadData`/`loadCardEffectCache`(init 순서), 팩토리 조립(DI 배선), `render`/`renderCurrentTab`+공용 유틸(`deckCards` 등 다수 모듈 공유), 이벤트 리스너(let 타이머 재할당), SW 등록.
분리 작업 시 교훈(재사용): ① 의존성 스캔은 호출형(`f(`)뿐 아니라 **값 참조**(`Object.entries(x)`)도 잡을 것(colorLabels 사례) ② init 시점 즉시 실행 코드가 쓰는 함수는 TDZ 주의(catalog 사례) ③ 나중에 생성되는 팩토리 const 는 지연 화살표로 주입 ④ 이동 후 **런타임 전수 열기/제출 테스트** 필수.
