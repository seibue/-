const test = require("node:test");
const assert = require("node:assert/strict");
const { createDialogHistory } = require("../js/dialog-history.js");

// 브라우저처럼 go() 는 나중에 끝나고 popstate 를 부른다. settle() 이 그 "나중"이다.
function makeApp({ refuse = false, entries = [null], index = entries.length - 1 } = {}) {
  const dialogs = [];
  const waiting = [];
  const app = { dialogs, refuse, left: false };
  const move = (step) => {
    index += step;
    if (index < 0) {
      app.left = true;
      return;
    }
    dialogHistory.handlePopState({ state: entries[index] });
  };
  const history = {
    get state() {
      return entries[index];
    },
    pushState(state) {
      entries.splice(index + 1, Infinity, state);
      index += 1;
    },
    go: (step) => waiting.push(step),
  };
  const dialogHistory = createDialogHistory({
    history,
    openCount: () => dialogs.length,
    closeTop: () => {
      if (app.refuse) return false;
      app.close();
      return true;
    },
  });
  app.open = (name) => {
    dialogs.push(name);
    dialogHistory.sync();
  };
  app.close = () => {
    dialogs.pop();
    dialogHistory.sync();
  };
  app.settle = () => {
    while (waiting.length) move(waiting.shift());
  };
  app.back = (steps = 1) => {
    move(-steps);
    app.settle();
  };
  app.forward = () => {
    move(1);
    app.settle();
  };
  app.sync = dialogHistory.sync;
  app.position = () => index;
  return app;
}

test("뒤로 가기: 창이 열려 있으면 맨 위 창만 닫고, 없으면 앱에서 나간다", () => {
  const app = makeApp();
  app.open("덱 수정");
  app.open("카드 미리보기");
  app.back();
  assert.deepEqual(app.dialogs, ["덱 수정"]);
  app.back();
  assert.deepEqual(app.dialogs, []);
  assert.equal(app.left, false);
  app.back();
  assert.equal(app.left, true);
});

test("버튼으로 닫으면 쌓은 방문 기록도 되돌려 다음 뒤로 가기가 헛돌지 않는다", () => {
  const app = makeApp();
  app.open("기록 추가");
  app.close();
  app.settle();
  assert.equal(app.position(), 0);
  app.back();
  assert.equal(app.left, true);
});

test("닫자마자 다시 열어도 뒤로 가기 한 번에 창 하나가 닫힌다", () => {
  const app = makeApp();
  app.open("기록 추가");
  app.close();
  app.open("덱 수정");
  app.settle();
  assert.deepEqual(app.dialogs, ["덱 수정"]);
  assert.equal(app.position(), 1);
  app.back();
  assert.deepEqual(app.dialogs, []);
  assert.equal(app.left, false);
});

test("닫지 않겠다고 하면 창이 남고, 다음 뒤로 가기에서 다시 묻는다", () => {
  const app = makeApp({ refuse: true });
  app.open("기록 추가");
  app.back();
  assert.deepEqual(app.dialogs, ["기록 추가"]);
  assert.equal(app.position(), 1);
  app.refuse = false;
  app.back();
  assert.deepEqual(app.dialogs, []);
});

test("한 번에 두 칸을 되돌아가면 창 두 개가 모두 닫힌다", () => {
  const app = makeApp();
  app.open("덱 수정");
  app.open("카드 미리보기");
  app.back(2);
  assert.deepEqual(app.dialogs, []);
  assert.equal(app.position(), 0);
});

test("앞으로 가기는 닫은 창을 되살리지 않고 제자리로 돌아온다", () => {
  const app = makeApp();
  app.open("기록 추가");
  app.back();
  app.forward();
  assert.deepEqual(app.dialogs, []);
  assert.equal(app.position(), 0);
});

test("창을 연 채로 새로 고치면 남은 방문 기록을 정리한다", () => {
  const app = makeApp({ entries: [null, { jjmDialogs: 1 }] });
  app.sync();
  app.settle();
  assert.equal(app.position(), 0);
});
