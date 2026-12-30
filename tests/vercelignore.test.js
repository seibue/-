const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const read = (name) => fs.readFileSync(path.join(root, name), "utf8");
const ignored = read(".vercelignore")
  .split("\n")
  .map((line) => line.trim().replace(/^\//, ""))
  .filter((line) => line && !line.startsWith("#") && !line.includes("*"));
const isIgnored = (file) => ignored.some((name) => file === name || file.startsWith(`${name}/`));

test("배포에서 빼는 파일을 화면, 서비스워커, 서버 함수가 부르지 않는다", () => {
  const used = [
    ...[...read("index.html").matchAll(/(?:src|href)="([\w./-]+)(?:\?[^"]*)?"/g)].map((match) => match[1]),
    ...[...read("sw.js").matchAll(/"\/([\w./-]+)"/g)].map((match) => match[1]),
    ...fs
      .readdirSync(path.join(root, "api"))
      .flatMap((name) => [...read(`api/${name}`).matchAll(/require\("\.\.\/([^"]+)"\)/g)].map((match) => match[1])),
  ];
  assert.ok(used.includes("app.js") && used.includes("card-catalog.js"));
  assert.deepEqual(used.filter(isIgnored), []);
});
