/**
 * js/dialog-history.js — 열린 창과 브라우저 방문 기록 맞추기
 *
 * 휴대폰에서 뒤로 가기를 누르면 앱에서 나가는 대신 맨 위에 열린 창이 닫히게 한다.
 * 창이 열리면 방문 기록을 하나 쌓고, 버튼으로 닫으면 쌓은 만큼 되돌린다.
 * 되돌리기(history.go)는 나중에 popstate 로 끝나므로 그동안에는 새로 쌓지 않는다.
 *
 * DI: history, 열린 창 수를 세는 함수, 맨 위 창을 닫는 함수만 주입. 화면(DOM) 의존 없음.
 *
 * - 브라우저: window.JJM.dialogHistory.createDialogHistory(deps)
 * - Node(테스트): module.exports 동일
 */
(function () {
  const countIn = (historyState) => Number(historyState?.jjmDialogs) || 0;

  /**
   * @param {object} deps
   * @param {History} deps.history
   * @param {() => number} deps.openCount 지금 열려 있는 창 수
   * @param {() => boolean} deps.closeTop 맨 위 창을 닫는다. 사용자가 닫지 않겠다고 하면 false
   */
  function createDialogHistory({ history, openCount, closeTop }) {
    // 창을 연 채로 새로 고치면 방문 기록에는 쌓은 항목이 남아 있다.
    let stacked = countIn(history.state);
    let busy = false;
    let returning = false;

    function sync() {
      if (busy || returning) return;
      const open = openCount();
      if (stacked > open) {
        returning = true;
        history.go(open - stacked);
        return;
      }
      while (stacked < open) {
        stacked += 1;
        history.pushState({ jjmDialogs: stacked }, "");
      }
    }

    function handlePopState(event) {
      const pressedBack = !returning;
      returning = false;
      stacked = countIn(event.state);
      if (pressedBack) {
        busy = true;
        while (openCount() > stacked && closeTop());
        busy = false;
      }
      sync();
    }

    return { sync, handlePopState };
  }

  const api = { createDialogHistory };

  if (typeof window !== "undefined") {
    window.JJM = window.JJM || {};
    window.JJM.dialogHistory = api;
  }
  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
})();
