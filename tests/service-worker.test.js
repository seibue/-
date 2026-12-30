const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const read = (name) => fs.readFileSync(path.join(root, name), "utf8");
const html = read("index.html");
const worker = read("sw.js");
const assets = [...worker.slice(0, worker.indexOf("self.addEventListener")).matchAll(/"(\/[^"]*)"/g)].map((match) => match[1]);

test("서비스워커가 저장하는 파일은 모두 실제로 있다", () => {
  const missing = assets.filter((asset) => asset !== "/" && !fs.existsSync(path.join(root, asset)));
  assert.deepEqual(missing, []);
});

test("첫 화면이 부르는 스크립트와 스타일은 모두 서비스워커 목록에 있다", () => {
  const used = [...html.matchAll(/(?:src|href)="((?:js\/)?[\w-]+\.(?:js|css))\?v=/g)].map((match) => `/${match[1]}`);
  assert.ok(used.length > 25);
  assert.deepEqual(used.filter((name) => !assets.includes(name)), []);
});

test("화면, 앱, 서비스워커의 버전이 같다", () => {
  const version = /const APP_VERSION = "([^"]+)"/.exec(read("app.js"))[1];
  assert.equal(/jeonjeokmon-shell-([^"]+)"/.exec(worker)[1], version);
  const versions = new Set([...html.matchAll(/(?:\.js|styles\.css|\.webmanifest)\?v=([^"]+)"/g)].map((match) => match[1]));
  assert.deepEqual([...versions], [version]);
});
