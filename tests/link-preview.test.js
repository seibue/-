/**
 * index.html 의 링크 미리보기 태그 테스트
 * 메신저는 상대 주소를 읽지 못하고, 그림이 없거나 크기가 다르면 미리보기를 빼 버린다.
 */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");

const root = path.join(__dirname, "..");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
const meta = (name) => html.match(new RegExp(`<meta (?:property|name)="${name}" content="([^"]+)"`))?.[1] || "";

// JPEG 의 SOF 표식에서 [너비, 높이]를 읽는다.
function jpegSize(bytes) {
  let offset = 2;
  while (offset < bytes.length) {
    const marker = bytes[offset + 1];
    if (marker >= 0xc0 && marker <= 0xc2) return [bytes.readUInt16BE(offset + 7), bytes.readUInt16BE(offset + 5)];
    offset += 2 + bytes.readUInt16BE(offset + 2);
  }
  return [];
}

test("링크 미리보기: 제목, 설명, 그림이 모두 있고 그림 크기가 태그와 같다", () => {
  assert.ok(meta("og:title") && meta("og:description"));
  assert.equal(meta("og:description"), meta("description"));
  assert.equal(meta("twitter:card"), "summary_large_image");
  const image = new URL(meta("og:image"));
  assert.equal(image.origin, new URL(meta("og:url")).origin);
  const bytes = fs.readFileSync(path.join(root, image.pathname));
  assert.deepEqual(jpegSize(bytes).map(String), [meta("og:image:width"), meta("og:image:height")]);
  assert.ok(bytes.length < 300 * 1024, "메신저가 받기에 너무 큰 그림");
});
