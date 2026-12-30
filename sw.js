const CACHE_NAME = "jeonjeokmon-shell-20261230-cloud-merge-1";
const VERSION = CACHE_NAME.replace("jeonjeokmon-shell-", "");
// 앱이 열리는 데 필요한 파일. 하나라도 빠지면 통신이 끊겼을 때 앱이 열리지 않는다.
const CORE_ASSETS = [
  "/",
  "/index.html",
  "/styles.css",
  "/js/diagnostics.js",
  "/js/format.js",
  "/js/store.js",
  "/js/lookups.js",
  "/js/catalog.js",
  "/js/card-data.js",
  "/js/card-search.js",
  "/js/status.js",
  "/js/persistence.js",
  "/js/data-io.js",
  "/js/docx-export.js",
  "/js/share-image.js",
  "/js/card-effects.js",
  "/js/deck-import.js",
  "/js/stats.js",
  "/js/deck.js",
  "/js/sync-merge.js",
  "/js/cloud.js",
  "/js/calendar.js",
  "/js/views-stats.js",
  "/js/views-settings.js",
  "/js/views-tournaments.js",
  "/js/views-matches.js",
  "/js/views-home.js",
  "/js/views-decks.js",
  "/js/views-card-filters.js",
  "/js/views-modals.js",
  "/js/opponents.js",
  "/js/dialog-history.js",
  "/js/controller.js",
  "/app.js",
  "/manifest.webmanifest",
  "/icon.svg",
  "/icon-192.png"
];
// 처음 화면이 뜬 뒤에 불러오는 큰 파일. 받지 못해도 앱은 열리므로 설치를 막지 않는다.
const CARD_DATA_ASSETS = ["/card-catalog.js", "/korean-card-effects.js"];
// 통신이 느릴 때 첫 문서를 이만큼만 기다리고 저장해 둔 것을 쓴다.
const PAGE_WAIT_MS = 1000;

// 문서(/, /index.html)가 아닌 파일은 화면이 요청하는 주소와 똑같이 버전을 붙여 저장한다.
const versioned = (asset) => (/^\/(index\.html)?$/.test(asset) ? asset : `${asset}?v=${VERSION}`);

// 로컬 미리보기 서버는 no-store 로 보낸다. 저장하지 않아야 고친 파일이 바로 보인다.
function canSave(response) {
  return response.ok && !/no-store/.test(response.headers.get("Cache-Control") || "");
}

async function download(cache, asset) {
  const response = await fetch(versioned(asset));
  if (!response.ok) throw new Error(`${asset} ${response.status}`);
  if (canSave(response)) await cache.put(versioned(asset), response);
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE_NAME);
      // 하나라도 받지 못하면 설치하지 않는다. 쓰던 버전이 온전히 남고 다음에 열 때 다시 받는다.
      await Promise.all(CORE_ASSETS.map((asset) => download(cache, asset)));
      await Promise.allSettled(CARD_DATA_ASSETS.map((asset) => download(cache, asset)));
      await self.skipWaiting();
    })()
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key)));
      await self.clients.claim();
      // 예전 버전으로 열려 있는 화면이 새 버전이 준비된 것을 알 수 있게 한다.
      const pages = await self.clients.matchAll();
      pages.forEach((page) => page.postMessage({ appVersion: VERSION }));
    })()
  );
});

// 첫 문서는 서버 것을 먼저 쓴다. 새로 배포한 버전이 바로 보이고, 느리거나 끊기면 저장해 둔 것으로 연다.
// 받은 문서는 저장하지 않는다. 문서만 새것이고 나머지 파일은 옛것인 채로 남으면 통신이 끊겼을 때 열리지 않는다.
async function openPage(request) {
  const cache = await caches.open(CACHE_NAME);
  const saved = await cache.match("/index.html");
  if (!saved) return fetch(request);
  const waited = new Promise((resolve) => setTimeout(resolve, PAGE_WAIT_MS));
  const response = await Promise.race([fetch(request).catch(() => null), waited]);
  return response && response.status < 500 ? response : saved;
}

async function networkFirst(request) {
  try {
    const response = await fetch(request);
    if (canSave(response)) {
      const copy = response.clone();
      caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
    }
    return response;
  } catch (error) {
    const cached = await caches.match(request, { ignoreSearch: true });
    if (cached) return cached;
    if (request.mode === "navigate") return (await caches.match("/index.html")) || Response.error();
    return Response.error();
  }
}

// 버전이 붙은 주소는 내용이 바뀌지 않으므로 저장해 둔 것이 있으면 서버에 묻지 않는다.
async function savedFirst(request) {
  const cache = await caches.open(CACHE_NAME);
  return (await cache.match(request)) || networkFirst(request);
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/")) return;

  if (request.mode === "navigate" && /^\/(index\.html)?$/.test(url.pathname)) event.respondWith(openPage(request));
  else event.respondWith(url.searchParams.has("v") ? savedFirst(request) : networkFirst(request));
});
