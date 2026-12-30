/**
 * 전적몬 — 클라우드 동기화(Supabase) 모듈 (트랙 B, 신중 분리)
 *
 * Supabase 클라이언트 로드/생성, Google 로그인, 클라우드 저장/불러오기/충돌 처리를 담당.
 * 렌더링 상태 표시(cloudStatusText/syncTone)와 cloudClient 보관은 app.js에 남겨
 * diagnostics ↔ cloud 간 순환 의존을 끊는다.
 *
 * 노출:
 *  - 브라우저: window.JJM.cloud.createCloud(deps)
 *  - Node(테스트): module.exports 동일
 *
 * data 는 재할당되므로 getData()/setData() 로, cloudClient 도 getCloudClient()/setCloudClient() 로 주입.
 *
 * 저장과 불러오기는 모두 syncWithCloud() 하나로 한다. 마지막으로 맞춘 상태(state.syncBase) 이후 양쪽에서 바뀐 것을
 * js/sync-merge.js 규칙으로 합쳐 쓴다. 클라우드 데이터로 이 기기를 덮어쓰거나, 읽지 않고 클라우드를 덮어쓰지 말 것.
 */
(function (global) {
  "use strict";

  function createCloud(deps) {
    const {
      SUPABASE_URL,
      SUPABASE_PUBLISHABLE_KEY,
      HAS_CLOUD_CONFIG,
      CLOUD_TABLE,
      APP_VERSION,
      getCloudClient,
      setCloudClient,
      getData,
      setData,
      state,
      mergeData,
      createDefaultData,
      createDemoData,
      syncMerge: { marksOf, sameMarks, mergeChanges, planSync, countChanges, countText },
      writeLocalData,
      saveRecoveryPoint,
      recordDiagnostic,
      notifyToast,
      updateAuthControls,
      render,
      renderUnlessEditing,
      dataSummary,
    } = deps;

    // 다른 기기나 Aegis 연동이 같은 때에 저장하면 다시 읽고 합친다. 이만큼 겹치면 조건 없이 쓴다.
    const GUARDED_WRITES = 3;
    // 이 기기 기록이 한꺼번에 이만큼 바뀌면 복구 지점을 남긴다.
    const MANY_CHANGES = 5;

    let supabaseLibraryPromise = null;
    let cloudSaveTimer = null;
    let lastSync = Promise.resolve();

    function createCloudClient() {
      if (!window.supabase?.createClient || !SUPABASE_URL || !SUPABASE_PUBLISHABLE_KEY) return null;
      return window.supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
        auth: {
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: true,
        },
      });
    }

    function loadSupabaseLibrary() {
      if (window.supabase?.createClient) return Promise.resolve();
      if (supabaseLibraryPromise) return supabaseLibraryPromise;
      supabaseLibraryPromise = new Promise((resolve, reject) => {
        const script = document.createElement("script");
        script.src = "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2";
        script.async = true;
        script.onload = () => resolve();
        script.onerror = () => reject(new Error("Supabase 라이브러리를 불러오지 못했습니다."));
        document.head.append(script);
        setTimeout(() => {
          if (!window.supabase?.createClient) reject(new Error("Supabase 라이브러리 연결 시간이 초과되었습니다."));
        }, 10000);
      });
      // 오프라인에서 열었으면 연결된 뒤에 다시 받을 수 있어야 한다.
      supabaseLibraryPromise.catch(() => {
        supabaseLibraryPromise = null;
      });
      return supabaseLibraryPromise;
    }

    async function ensureCloudClient() {
      if (getCloudClient()) return getCloudClient();
      if (!HAS_CLOUD_CONFIG) return null;
      await loadSupabaseLibrary();
      setCloudClient(createCloudClient());
      return getCloudClient();
    }

    async function fetchCloudRow(user) {
      const { data: row, error } = await getCloudClient()
        .from(CLOUD_TABLE)
        .select("data, updated_at")
        .eq("user_id", user.id)
        .maybeSingle();
      if (error) throw error;
      return row || null;
    }

    // row 를 읽은 뒤에 다른 곳에서 먼저 저장했으면 쓰지 않고 false 를 돌려준다. row 가 없으면 조건 없이 쓴다.
    async function writeCloudRow(user, data, updatedAt, row) {
      const table = getCloudClient().from(CLOUD_TABLE);
      if (!row) {
        const { error } = await table.upsert({ user_id: user.id, data, updated_at: updatedAt }, { onConflict: "user_id" });
        if (error) throw error;
        return true;
      }
      const { data: written, error } = await table
        .update({ data, updated_at: updatedAt })
        .eq("user_id", user.id)
        .eq("updated_at", row.updated_at)
        .select("user_id");
      if (error) throw error;
      return written.length > 0;
    }

    /**
     * 이 기기와 클라우드를 맞춘다. choice 는 배너에서 고른 답이다("merge" 합치기, "cloud" 클라우드만 쓰기).
     * 돌려주는 값: { asked } 또는 { first, sent, received, clashes, recovery, settled }
     * sent, received 는 countChanges 결과, settled 는 통신하는 동안 이 기기에서 바뀐 것이 없었는지
     */
    async function syncWithCloud(user, choice) {
      const pushed = !choice && (await pushChanges(user));
      if (pushed) return pushed;
      for (let attempt = 1; ; attempt += 1) {
        const row = await fetchCloudRow(user);
        const local = mergeData(getData());
        const cloud = row?.data ? mergeData(row.data) : null;
        const cloudData = cloud || mergeData(createDefaultData());
        const plan =
          choice === "cloud"
            ? { data: cloudData, clashes: 0 }
            : planSync({ local, cloud, base: state.syncBase, userId: user.id, starter: mergeData(createDemoData()), confirmed: choice === "merge" });
        if (plan.ask) {
          state.cloudConflict = plan.ask;
          state.cloudReady = true;
          return { asked: true, settled: true };
        }
        const next = mergeData(plan.data);
        const [localMarks, cloudMarks, nextMarks] = [local, cloudData, next].map(marksOf);
        let updatedAt = row?.updated_at || "";
        if (!cloud || !sameMarks(cloudMarks, nextMarks)) {
          updatedAt = new Date().toISOString();
          if (!(await writeCloudRow(user, next, updatedAt, attempt <= GUARDED_WRITES ? row : null))) continue;
        }
        const received = countChanges(localMarks, nextMarks);
        const replaced = choice === "cloud" ? received.lost > 0 : plan.clashes > 0 || received.lost >= MANY_CHANGES;
        const recovery = replaced && saveRecoveryPoint(getData(), "클라우드와 맞추기 전");
        const settled = settle(user, localMarks, next, nextMarks, updatedAt);
        return { first: !cloud, sent: countChanges(cloudMarks, nextMarks), received, clashes: plan.clashes, recovery, settled };
      }
    }

    // 클라우드가 마지막으로 맞춘 그대로면 내려받지 않고 바로 쓴다. 올릴 것이 없거나 다른 곳에서 먼저 저장했으면 null.
    async function pushChanges(user) {
      const base = state.syncBase;
      if (base?.userId !== user.id || base.signedOut || !base.updatedAt) return null;
      const local = mergeData(getData());
      const marks = marksOf(local);
      const sent = countChanges(base.marks, marks);
      const updatedAt = new Date().toISOString();
      if (sameMarks(base.marks, marks) || !(await writeCloudRow(user, local, updatedAt, { updated_at: base.updatedAt }))) return null;
      return { first: false, sent, received: countChanges(marks, marks), clashes: 0, recovery: false, settled: settle(user, marks, local, marks, updatedAt) };
    }

    function settle(user, localMarks, next, nextMarks, updatedAt) {
      if (state.authUser?.id !== user.id) throw new Error("Account changed while syncing");
      const settled = keepUp(localMarks, next, nextMarks);
      state.syncBase = { userId: user.id, version: APP_VERSION, updatedAt, marks: nextMarks };
      writeLocalData();
      state.cloudUpdatedAt = updatedAt;
      state.cloudConflict = null;
      state.cloudReady = true;
      return settled;
    }

    // 맞춘 결과를 이 기기에 반영한다. 통신하는 동안 적은 기록과 되돌리기에 남은 데이터에도 같은 변경을 더한다.
    // 통신하는 동안 바뀐 것이 없었으면 true.
    function keepUp(localMarks, next, nextMarks) {
      const now = mergeData(getData());
      const settled = sameMarks(marksOf(now), localMarks);
      if (sameMarks(localMarks, nextMarks)) return settled;
      Object.keys(state.undoSnapshots).forEach((id) => {
        state.undoSnapshots[id] = mergeData(mergeChanges(localMarks, state.undoSnapshots[id], next).data);
      });
      setData(settled ? next : mergeData(mergeChanges(localMarks, now, next).data));
      return settled;
    }

    // 한 번에 하나씩 맞춘다. 겹치면 앞서 맞춘 결과를 모른 채 예전 기준으로 합친다.
    function syncInTurn(choice = "") {
      const user = state.authUser;
      const run = () => syncWithCloud(user, choice);
      lastSync = lastSync.then(run, run);
      return lastSync;
    }

    function clashNote({ clashes }) {
      return clashes ? ` 두 기기에서 함께 고친 ${clashes}건은 나중에 고친 내용을 남겼습니다.` : "";
    }

    function announceReceived(result) {
      if (!result.received.total) return false;
      notifyToast("클라우드 변경 반영", `클라우드에서 바뀐 기록(${countText(result.received)})을 이 기기에 반영했습니다.${clashNote(result)}`, "info", 6000);
      return true;
    }

    function announceLoaded(result) {
      if (result.first) notifyToast("동기화 완료", `${dataSummary()} 저장됨`, "success");
      else if (result.sent.total) {
        notifyToast("클라우드와 합침", `이 기기에서 바뀐 기록(${countText(result.sent)})을 클라우드에 저장했습니다.${clashNote(result)}`, "success", 6000);
      } else notifyToast("클라우드 데이터 불러옴", dataSummary(), "success");
    }

    // 배너를 바로 띄울 수 없을 때(적는 중)만 알림으로 알린다.
    function askWhichToKeep() {
      if (renderUnlessEditing()) return;
      notifyToast("합칠지 골라 주세요", "이 기기에만 있는 기록이 있습니다. 적던 내용을 마치면 안내가 나옵니다.", "warning", 8000);
    }

    function scheduleCloudSave() {
      if (!getCloudClient() || !state.authUser || state.cloudLoading || state.cloudConflict) return;
      clearTimeout(cloudSaveTimer);
      state.cloudError = "";
      state.cloudStatus = "저장 대기 중";
      updateAuthControls();
      cloudSaveTimer = setTimeout(() => {
        saveCloudData();
      }, 700);
    }

    async function saveCloudData({ notify = false } = {}) {
      if (!getCloudClient() || !state.authUser) return false;
      clearTimeout(cloudSaveTimer);
      state.cloudSaving = true;
      state.cloudError = "";
      state.cloudStatus = "클라우드 저장 중";
      updateAuthControls();
      try {
        const result = await syncInTurn();
        state.cloudSaving = false;
        if (result.asked) {
          askWhichToKeep();
          return false;
        }
        state.cloudStatus = "클라우드 저장 완료";
        if (!result.settled) scheduleCloudSave();
        if (announceReceived(result)) renderUnlessEditing();
        else if (notify) notifyToast("동기화 완료", `${dataSummary()} 저장됨`, "success");
        return true;
      } catch (error) {
        state.cloudError = "클라우드 저장 실패";
        console.error(error);
        recordDiagnostic("cloud-save-failed", error?.message || "Cloud save failed", {
          code: error?.code || "",
          details: error?.details || "",
        });
        const kept = state.localSaveError ? "네트워크를 확인한 뒤 다시 저장해 주세요." : "기록은 이 기기에 남아 있습니다. 다음에 연결되면 클라우드에도 저장합니다.";
        notifyToast("클라우드 저장 실패", kept, "danger", 0, { label: "다시 저장", action: "retry-cloud-save" });
        return false;
      } finally {
        state.cloudSaving = false;
        updateAuthControls();
      }
    }

    async function loadCloudData(choice) {
      state.cloudLoading = true;
      state.cloudError = "";
      state.cloudStatus = "클라우드 데이터 확인 중";
      updateAuthControls();
      let result;
      try {
        result = await syncInTurn(choice);
      } finally {
        state.cloudLoading = false;
      }
      state.cloudStatus = "클라우드와 맞춤";
      if (!result.settled) scheduleCloudSave();
      if (result.asked) askWhichToKeep();
      else renderUnlessEditing();
      updateAuthControls();
      return result;
    }

    async function applyAuthSession(session) {
      const nextUser = session?.user || null;
      if (!nextUser) {
        clearTimeout(cloudSaveTimer);
        state.authUser = null;
        state.authLoading = false;
        state.cloudReady = false;
        state.cloudLoading = false;
        state.cloudSaving = false;
        state.cloudStatus = "로그인하면 클라우드 데이터 불러오기";
        state.cloudError = "";
        state.cloudConflict = null;
        if (state.syncBase && !state.syncBase.signedOut) {
          state.syncBase = { ...state.syncBase, signedOut: true };
          writeLocalData();
        }
        updateAuthControls();
        return;
      }
      if (state.authUser?.id === nextUser.id && (state.cloudReady || state.cloudLoading)) {
        state.authUser = nextUser;
        updateAuthControls();
        return;
      }
      state.authUser = nextUser;
      state.authLoading = false;
      try {
        const result = await loadCloudData();
        if (!result.asked) announceLoaded(result);
      } catch (error) {
        state.cloudReady = false;
        state.cloudError = "클라우드 불러오기 실패";
        console.error(error);
        recordDiagnostic("cloud-load-failed", error?.message || "Cloud load failed", {
          userId: nextUser.id,
          code: error?.code || "",
        });
        updateAuthControls();
      }
    }

    async function initializeCloudAuth() {
      state.authLoading = HAS_CLOUD_CONFIG;
      try {
        await ensureCloudClient();
      } catch (error) {
        state.authLoading = false;
        state.cloudError = "DB 연결 실패";
        console.error(error);
        recordDiagnostic("cloud-init-failed", error?.message || "Cloud init failed");
        updateAuthControls();
        return;
      }
      const cloudClient = getCloudClient();
      if (!cloudClient) {
        state.authLoading = false;
        updateAuthControls();
        return;
      }
      await checkSession();
      cloudClient.auth.onAuthStateChange((event, session) => {
        // 오프라인에서 열어 로그인을 확인하지 못했으면, 연결된 뒤 토큰을 새로 받을 때 이어서 불러온다.
        if (event === "TOKEN_REFRESHED" && state.authUser) return;
        applyAuthSession(session);
      });
    }

    async function checkSession() {
      try {
        const { data: sessionData, error } = await getCloudClient().auth.getSession();
        if (error) throw error;
        await applyAuthSession(sessionData.session);
        if (window.location.hash.includes("access_token")) {
          history.replaceState(null, "", `${window.location.pathname}${window.location.search}`);
        }
      } catch (error) {
        state.authLoading = false;
        state.cloudError = "로그인 확인 실패";
        console.error(error);
        updateAuthControls();
      }
    }

    // 인터넷이 다시 연결됐을 때. 오프라인에서 열었으면 로그인 확인부터 다시 한다.
    async function reconnectCloud() {
      if (state.authUser) return saveCloudData({ notify: true });
      if (state.authLoading || !HAS_CLOUD_CONFIG) return false;
      return getCloudClient() ? checkSession() : initializeCloudAuth();
    }

    async function loginWithGoogle() {
      try {
        await ensureCloudClient();
      } catch (error) {
        state.cloudError = "DB 연결 실패";
        console.error(error);
        updateAuthControls();
      }
      const cloudClient = getCloudClient();
      if (!cloudClient) {
        alert("Supabase 연결 설정을 확인해 주세요.");
        return;
      }
      state.cloudStatus = "Google 로그인으로 이동 중";
      updateAuthControls();
      const redirectTo = `${window.location.origin}${window.location.pathname}`;
      const { error } = await cloudClient.auth.signInWithOAuth({
        provider: "google",
        options: { redirectTo },
      });
      if (error) {
        state.cloudError = "Google 로그인 시작 실패";
        console.error(error);
        updateAuthControls();
        alert("Google 로그인을 시작하지 못했습니다. Supabase 설정을 확인해 주세요.");
      }
    }

    async function logoutGoogle() {
      const cloudClient = getCloudClient();
      if (!cloudClient) return;
      // 합칠지 아직 고르지 않았으면 이 기기 기록은 그대로 두고 로그아웃한다. 다음에 로그인하면 다시 묻는다.
      if (!state.cloudConflict && !(await saveCloudData()) && state.cloudError) return;
      const { error } = await cloudClient.auth.signOut();
      if (error) {
        alert("로그아웃에 실패했습니다.");
        console.error(error);
        return;
      }
      await applyAuthSession(null);
      notifyToast("로그아웃 완료", "이 기기에는 로컬 데이터가 남아 있습니다.", "info");
    }

    async function loadCloudNow() {
      if (!getCloudClient() || !state.authUser) {
        loginWithGoogle();
        return;
      }
      await reloadCloud("", announceLoaded);
    }

    async function applyCloudConflictVersion() {
      if (!state.cloudConflict) return;
      await reloadCloud("cloud", ({ recovery }) => {
        notifyToast("클라우드 데이터 적용", recovery ? "바꾸기 전 데이터는 설정의 복구 지점에 남겼습니다." : dataSummary(), "success", 6000);
      });
    }

    async function mergeCloudConflictVersion() {
      if (!state.cloudConflict) return;
      await reloadCloud("merge", announceLoaded);
    }

    async function reloadCloud(choice, announce) {
      try {
        const result = await loadCloudData(choice);
        if (!result.asked) announce(result);
      } catch (error) {
        state.cloudError = "클라우드 불러오기 실패";
        console.error(error);
        notifyToast("클라우드 불러오기 실패", "잠시 후 다시 시도해 주세요.", "danger", 7000);
        updateAuthControls();
      }
    }

    return {
      ensureCloudClient,
      scheduleCloudSave,
      saveCloudData,
      applyAuthSession,
      initializeCloudAuth,
      reconnectCloud,
      loginWithGoogle,
      logoutGoogle,
      loadCloudNow,
      applyCloudConflictVersion,
      mergeCloudConflictVersion,
    };
  }

  const api = { createCloud };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }

  global.JJM = global.JJM || {};
  global.JJM.cloud = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
