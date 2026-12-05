(() => {
  if (window.parent === window) return;

  const i18n = window.cwbWorkbenchI18n;
  const { t, paint } = i18n;
  const CHANNEL = "cwb-control";
  const DESKTOP_RENDERER_ORIGIN = "cwb-desktop://shell";
  const CONFIG_QUIET_MS = 360;
  const FLUSH_TIMEOUT_MS = 5_000;
  const SELECTION_FLUSH_TIMEOUT_MS = 175_000;
  const DESKTOP_REQUEST_TIMEOUT_MS = 190_000;
  const pendingWrites = new Set();
  const desktopRequests = new Map();
  let lastMutationAt = 0;
  let requestSequence = 0;
  let latestDesktopState = null;
  let updateVersion = null;
  let startupSaving = false;
  let startupSaveError = false;

  function renderStartupSettings(state) {
    const card = document.querySelector("#desktopStartupCard");
    if (!card || !state) return;
    const login = card.querySelector("#launchAtLoginToggle");
    const shortcut = card.querySelector("#nextWallpaperHotkeySelect");
    const status = card.querySelector("#nextWallpaperHotkeyStatus");
    card.hidden = false;
    login.checked = state.launchAtLogin === true;
    shortcut.value = state.shortcuts?.nextWallpaper || "";
    login.disabled = shortcut.disabled = startupSaving;
    status.dataset.status = startupSaveError ? "error" : state.hotkeyStatus;
    const keys = { idle: "hotkeyIdle", active: "hotkeyActive", conflict: "hotkeyConflict", error: "desktopStartupSaveFailed" };
    paint(status, "textContent", () => t(keys[status.dataset.status] || "hotkeyIdle"));
  }

  async function saveStartupSettings(patch) {
    if (startupSaving) return;
    startupSaving = true;
    startupSaveError = false;
    renderStartupSettings({ ...latestDesktopState.desktopStartup, ...("launchAtLogin" in patch ? patch : { shortcuts: patch }) });
    try { startupSaveError = (await requestDesktop("set-startup-settings", patch))?.ok !== true; }
    catch { startupSaveError = true; }
    finally {
      startupSaving = false;
      renderStartupSettings(latestDesktopState.desktopStartup);
    }
  }

  function renderUpdateState(state) {
    const pill = document.querySelector("#desktopUpdatePill");
    const open = document.querySelector("#desktopOpenUpdate");
    updateVersion = state?.updateAvailable === true && typeof state.version === "string"
      && /^\d+\.\d+\.\d+$/.test(state.version) ? state.version : null;
    if (!pill || !open) return;
    pill.hidden = !updateVersion;
    paint(open, "textContent", () => updateVersion ? t("updateAvailable", { version: updateVersion }) : "");
  }

  function notify(type, detail = {}) {
    window.parent.postMessage({ channel: CHANNEL, type, ...detail }, DESKTOP_RENDERER_ORIGIN);
  }

  function isConfigWrite(input, init = {}) {
    const rawUrl = typeof input === "string" ? input : input?.url;
    const method = String(init.method || input?.method || "GET").toUpperCase();
    if (!["POST", "PUT"].includes(method) || !rawUrl) return false;
    try {
      const pathname = new URL(rawUrl, window.location.href).pathname;
      return pathname.endsWith("/api/config") || pathname.includes("/api/library/") || pathname.includes("/api/playlists/")
        || pathname.includes("/api/author-properties/");
    } catch {
      return false;
    }
  }

  const originalFetch = window.fetch.bind(window);
  window.fetch = (input, init) => {
    const request = originalFetch(input, init);
    if (!isConfigWrite(input, init)) return request;

    pendingWrites.add(request);
    notify("saving", { pending: pendingWrites.size });
    const settle = () => {
      pendingWrites.delete(request);
      if (pendingWrites.size === 0) notify("saved", { pending: 0 });
    };
    request.then(settle, settle);
    return request;
  };

  function markMutation(event) {
    const target = event.target;
    if (!(target instanceof Element)) return;
    if (!target.closest(
      ".wallpaper-card,.asset-controls,#libraryTools,#playlistTools,#authorPropertiesPanel,[data-effect],[data-glass-style],[data-library-flag],[data-media],[data-video],#engineFallbackSelect,#importWallpapersButton,#importWallpapersInput,#brightnessRange,#darknessRange,#blurRange,#saturationRange,#fitSelect,#playbackToggle,#resetEffectsButton",
    )) return;
    lastMutationAt = Date.now();
    notify("dirty");
  }

  async function waitForConfigQuiet() {
    const selectionDeadline = Date.now() + SELECTION_FLUSH_TIMEOUT_MS;
    let deadline = Date.now() + FLUSH_TIMEOUT_MS;
    while (Date.now() < selectionDeadline) {
      const selection = window.__cwbWallpaperSelection;
      if (selection?.pending) deadline = Date.now() + FLUSH_TIMEOUT_MS;
      else if (selection?.error) throw new Error(t(selection.error));
      else if (Date.now() >= deadline) break;
      const quietFor = Date.now() - lastMutationAt;
      if (!selection?.pending && pendingWrites.size === 0 && !window.__cwbPlaylistBusy && !window.__cwbAuthorPropertiesBusy && quietFor >= CONFIG_QUIET_MS) {
        const saveIndicator = document.querySelector("#saveIndicator");
        if (saveIndicator?.classList.contains("is-error")) {
          throw new Error(t("saveBeforeApply"));
        }
        if (!saveIndicator?.classList.contains("is-saving")) return;
      }
      await new Promise((resolve) => window.setTimeout(resolve, 40));
    }
    throw new Error(t("applySaveTimeout"));
  }

  function requestDesktop(action, payload = {}) {
    const requestId = `desktop-${Date.now()}-${++requestSequence}`;
    const response = new Promise((resolve, reject) => {
      const timer = window.setTimeout(() => {
        desktopRequests.delete(requestId);
        reject(new Error(t("desktopRequestTimeout")));
      }, DESKTOP_REQUEST_TIMEOUT_MS + (action === "apply" ? SELECTION_FLUSH_TIMEOUT_MS : 0));
      desktopRequests.set(requestId, { resolve, reject, timer });
    });
    notify("desktop-request", { requestId, action, payload });
    return response;
  }

  function controls() {
    return {
      bar: document.querySelector("#desktopTargetBar"),
      heading: document.querySelector("#desktopTargetBar .desktop-target-bar__identity strong"),
      status: document.querySelector("#desktopApplyStatus"),
      installation: document.querySelector("#desktopInstallationSelect"),
      refresh: document.querySelector("#desktopRefreshButton"),
      choose: document.querySelector("#desktopChooseButton"),
      port: document.querySelector("#desktopPortInput"),
      adaptive: document.querySelector("#desktopAdaptiveInput"),
      restore: document.querySelector("#desktopRestoreButton"),
      apply: document.querySelector("#desktopApplyButton"),
    };
  }

  function selectedInstallation(selectedId) {
    const id = selectedId || controls().installation?.value || latestDesktopState?.selectedId || "";
    return (latestDesktopState?.installations || []).find((entry) => entry.id === id) || null;
  }

  function hostDisplayLabel(installation) {
    if (installation?.hostType === "antigravity" || /(?:^|[\\/])antigravity\.exe$/i.test(String(installation?.path || ""))) {
      return "Antigravity";
    }
    return "Codex";
  }

  function rememberedPort(installationId) {
    const isAntigravity = hostDisplayLabel(selectedInstallation(installationId)) === "Antigravity";
    const hostType = isAntigravity ? "antigravity" : "codex";
    return latestDesktopState?.portsByHost?.[hostType] ?? latestDesktopState?.defaultPortsByHost?.[hostType]
      ?? (isAntigravity ? 9336 : 9335);
  }

  function syncTargetCopy(selectedId, disabled = Boolean(latestDesktopState?.busy)) {
    const elements = controls();
    const hostName = hostDisplayLabel(selectedInstallation(selectedId));
    if (elements.heading) paint(elements.heading, "textContent", () => t("applyToHost", { host: hostName }));
    const applyLabel = elements.apply?.querySelector("span");
    const fullLabel = () => disabled ? t("desktopProcessing") : t("applyToHost", { host: hostName });
    if (applyLabel) paint(applyLabel, "textContent", () => disabled || i18n.current() === "zh-CN" ? fullLabel() : t("applyShort"));
    paint(elements.apply, "title", fullLabel);
    paint(elements.apply, "ariaLabel", fullLabel);
  }

  function setStatus(message, tone = "idle") {
    const element = controls().status;
    if (!element) return;
    paint(element, "textContent", message);
    element.dataset.tone = tone;
  }

  function installationLabel(installation) {
    const running = installation.isRunning ? t("runningTargetSuffix") : "";
    const label = i18n.current() === "en-US" ? installation.englishLabel ?? installation.label : installation.label;
    const version = installation.version === "未知" ? t("unknownVersion") : installation.version;
    return `${label} · ${version}${running}`;
  }

  function renderDesktopState(state) {
    latestDesktopState = state;
    renderStartupSettings(state.desktopStartup);
    window.cwbWorkbenchTheme?.restore(state.workbenchTheme);
    const elements = controls();
    if (!elements.bar) return;
    elements.bar.hidden = false;

    const currentValue = state.selectedId || "";
    elements.installation.replaceChildren();
    if (!state.installations?.length) {
      const option = document.createElement("option");
      option.value = "";
      paint(option, "textContent", () => t("noTargetExe"));
      elements.installation.append(option);
    } else {
      for (const installation of state.installations) {
        const option = document.createElement("option");
        option.value = installation.id;
        paint(option, "textContent", () => installationLabel(installation));
        option.title = installation.path;
        elements.installation.append(option);
      }
      elements.installation.value = currentValue;
    }
    elements.port.value = String(state.port ?? rememberedPort(currentValue));
    elements.adaptive.checked = state.adaptive !== false;
    setStatus(state.feedback || (() => t("applyTip")), state.feedbackTone || "idle");

    const disabled = Boolean(state.busy);
    elements.installation.disabled = disabled;
    elements.refresh.disabled = disabled;
    elements.choose.disabled = disabled;
    elements.port.disabled = disabled;
    elements.adaptive.disabled = disabled;
    elements.restore.disabled = disabled;
    elements.apply.disabled = disabled || !currentValue;
    elements.apply.classList.toggle("is-busy", disabled);
    syncTargetCopy(currentValue, disabled);
  }

  function currentPayload() {
    const elements = controls();
    return {
      installationId: elements.installation.value || latestDesktopState?.selectedId || null,
      port: Number(elements.port.value),
      adaptive: elements.adaptive.checked,
    };
  }

  async function runControlAction(action, payload) {
    try {
      if (action === "apply") {
        const owner = latestDesktopState?.activeInjectionTargets?.find(({ installationId, port, reconcilePending }) =>
          reconcilePending !== true && port === payload.port && installationId !== payload.installationId);
        if (owner) {
          const message = () => t("portOccupied", { port: payload.port, host: hostDisplayLabel(owner) });
          setStatus(message, "error");
          return { ok: false, message: message() };
        }
      }
      const result = await requestDesktop(action, payload);
      if (!result?.ok && !result?.canceled) setStatus(result?.message || (() => t("operationFailed")), "error");
      if (result?.ok && !result?.canceled && (action === "apply" || action === "restore")) {
        const hostNames = result.activeHosts?.length
          ? result.activeHosts.map(({ hostType }) => hostDisplayLabel({ hostType }))
          : [hostDisplayLabel(selectedInstallation(payload?.installationId))];
        window.dispatchEvent(new CustomEvent("cwb-desktop-injection-change", {
          detail: {
            injected: result.injectorActive ?? action === "apply",
            hostNames,
            hostName: hostNames.join(t("listSeparator")),
          },
        }));
      }
      return result;
    } catch (error) {
      setStatus(error.message, "error");
      return { ok: false, message: error.message };
    }
  }

  window.addEventListener("message", (event) => {
    const message = event.data;
    if (event.source !== window.parent || event.origin !== DESKTOP_RENDERER_ORIGIN || message?.channel !== CHANNEL) return;

    if (message.type === "desktop-state" && message.state) {
      renderDesktopState(message.state);
      return;
    }
    if (message.type === "update-state") {
      renderUpdateState(message.state);
      return;
    }
    if (message.type === "desktop-feedback") {
      setStatus(message.feedback, message.feedbackTone);
      return;
    }
    if (message.type === "desktop-locale") {
      i18n.restore(message.resolvedLocale, message.locale);
      if (message.saved === false) setStatus(() => t("localeSaveFailed"), "error");
      return;
    }
    if (message.type === "desktop-response" && typeof message.requestId === "string") {
      const pending = desktopRequests.get(message.requestId);
      if (!pending) return;
      window.clearTimeout(pending.timer);
      desktopRequests.delete(message.requestId);
      pending.resolve(message.result);
      return;
    }
    if (message.action !== "flush-config" || typeof message.requestId !== "string") return;
    waitForConfigQuiet().then(
      () => notify("flush-complete", { requestId: message.requestId, ok: true }),
      (error) => notify("flush-complete", {
        requestId: message.requestId,
        ok: false,
        message: error.message,
      }),
    );
  });

  document.addEventListener("input", markMutation, true);
  window.addEventListener("cwb-workbench-theme-change", event => {
    const theme = event.detail?.theme;
    if (theme === "light" || theme === "dark") notify("workbench-theme", { theme });
  });
  window.addEventListener("cwb-workbench-locale-change", event => {
    notify("workbench-locale", { locale: event.detail.locale });
  });
  document.addEventListener("change", markMutation, true);
  document.addEventListener("click", markMutation, true);
  document.documentElement.dataset.cwbDesktopEmbedded = "true";

  const style = document.createElement("style");
  style.textContent = "#injectButton,#restoreButton{display:none!important}";
  document.head.append(style);

  window.addEventListener("DOMContentLoaded", () => {
    const elements = controls();
    elements.bar.hidden = false;
    document.querySelector("#launchAtLoginToggle")?.addEventListener("change", ({ target }) => {
      void saveStartupSettings({ launchAtLogin: target.checked });
    });
    document.querySelector("#nextWallpaperHotkeySelect")?.addEventListener("change", ({ target }) => {
      void saveStartupSettings({ nextWallpaper: target.value });
    });
    elements.installation.addEventListener("change", () => {
      elements.port.value = String(rememberedPort(elements.installation.value));
      syncTargetCopy(elements.installation.value);
      notify("target-change", currentPayload());
    });
    elements.port.addEventListener("change", () => notify("target-change", currentPayload()));
    elements.adaptive.addEventListener("change", () => notify("target-change", currentPayload()));
    elements.refresh.addEventListener("click", () => void runControlAction("refresh-installations"));
    elements.choose.addEventListener("click", () => void runControlAction("choose-executable"));
    elements.apply.addEventListener("click", () => void runControlAction("apply", currentPayload()));
    elements.restore.addEventListener("click", () => void runControlAction("restore", currentPayload()));
    for (const [id, action] of [["desktopOpenUpdate", "open-update-url"], ["desktopDismissUpdate", "dismiss-update"]]) {
      document.querySelector("#" + id)?.addEventListener("click", () => {
        if (updateVersion) void requestDesktop(action, { version: updateVersion }).catch(() => {});
      });
    }

    const saveIndicator = document.querySelector("#saveIndicator");
    if (saveIndicator) {
      const observer = new MutationObserver(() => {
        if (saveIndicator.classList.contains("is-error")) notify("save-error");
      });
      observer.observe(saveIndicator, { attributes: true, childList: true, subtree: true });
    }
    notify("ready");
  }, { once: true });
})();
