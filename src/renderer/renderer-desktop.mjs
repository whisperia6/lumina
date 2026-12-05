import { desktopText, isDesktopLocale, normalizeLocale } from "../desktop-i18n.mjs";

const api = window.cwbDesktop;
const CONTROL_CHANNEL = "cwb-control";
const CONTROL_READY_TIMEOUT_MS = 10_000;
// The embedded handshake can wait for Scene preview readiness before saving.
const CONTROL_FLUSH_TIMEOUT_MS = 180_000;
const WORKBENCH_THEME_KEY = "cwb.workbench.theme";
const WORKBENCH_LOCALE_KEY = "lumina.workbench.locale";

function savedWorkbenchTheme() {
  try { return window.localStorage.getItem(WORKBENCH_THEME_KEY) === "light" ? "light" : "dark"; }
  catch { return "dark"; }
}
function initialLocale() {
  try {
    const choice = window.localStorage.getItem(WORKBENCH_LOCALE_KEY);
    if (isDesktopLocale(choice)) return choice;
  } catch { /* Fall back to the system language. */ }
  return normalizeLocale(window.navigator?.language);
}
const elements = {
  controlFrame: document.querySelector("#controlFrame"),
  controlPlaceholder: document.querySelector("#controlPlaceholder"),
  desktopTitlebar: document.querySelector("#desktopTitlebar"),
  desktopConnectionStatus: document.querySelector("#desktopConnectionStatus"),
};
if (api.windowChrome === true) elements.desktopTitlebar.hidden = false;
let titlebarThemeRevision = 0;
let localeRevision = 0;
const state = {
  installations: [],
  activeInjectionTargets: [],
  selectedId: null,
  port: 9335,
  portsByHost: {},
  defaultPortsByHost: { codex: 9335, antigravity: 9336 },
  adaptive: true,
  desktopStartup: null,
  busy: false,
  feedback: () => t("applyTip"),
  feedbackTone: "idle",
  controlUrl: null,
  controlReady: false,
  controlLoadPromise: null,
  requestSequence: 0,
  flushRequests: new Map(),
  workbenchTheme: savedWorkbenchTheme(),
  locale: initialLocale(),
  localePreference: null,
  connection: "connecting",
  placeholder: ["startingWorkbench", () => t("firstScan")],
};
const t = (key, params) => desktopText(state.locale, key, params);
const resolveText = text => typeof text === "function" ? text() : text;

function applyWorkbenchTheme(theme) {
  if (theme !== "light" && theme !== "dark") return;
  state.workbenchTheme = theme;
  if (document.documentElement) document.documentElement.dataset.workbenchTheme = theme;
  try { window.localStorage.setItem(WORKBENCH_THEME_KEY, theme); } catch { /* Theme still works for this session. */ }
  if (api.windowChrome === true) {
    const revision = ++titlebarThemeRevision;
    void api.setWorkbenchTheme(theme).then(
      result => { if (revision === titlebarThemeRevision) document.documentElement.dataset.titlebarThemeSync = result.supported ? "ready" : "unsupported"; },
      () => { if (revision === titlebarThemeRevision) document.documentElement.dataset.titlebarThemeSync = "failed"; },
    );
  }
}
applyWorkbenchTheme(state.workbenchTheme);
paintShellLocale();

function delay(milliseconds) {
  return new Promise((resolve) => window.setTimeout(resolve, milliseconds));
}

function normalizePort(value) {
  const port = Number(value);
  if (!Number.isInteger(port) || port < 1024 || port > 65535) {
    throw new Error(t("invalidPort"));
  }
  return port;
}

function trustedControlUrl(rawUrl) {
  const parsed = new URL(rawUrl);
  if (parsed.protocol !== "http:" || parsed.hostname !== "127.0.0.1" || parsed.username || parsed.password) {
    throw new Error(t("untrustedControlUrl"));
  }
  return parsed.href;
}

function setTitlebarConnection(connection) {
  state.connection = connection;
  if (api.windowChrome !== true) return;
  elements.desktopConnectionStatus.dataset.state = connection;
  elements.desktopConnectionStatus.textContent = t(connection);
}

function paintPlaceholder() {
  const [key, detail] = state.placeholder;
  elements.controlPlaceholder.querySelector("strong").textContent = t(key);
  elements.controlPlaceholder.querySelector("p").textContent = resolveText(detail);
}

function showPlaceholder(key, detail, connection = "connecting") {
  state.placeholder = [key, detail];
  elements.controlPlaceholder.hidden = false;
  paintPlaceholder();
  setTitlebarConnection(connection);
}

function paintShellLocale() {
  if (document.documentElement) document.documentElement.lang = state.locale;
  elements.controlFrame.title = t("settingsFrame");
  setTitlebarConnection(state.connection);
  paintPlaceholder();
}

function acceptDesktopLocale({ locale, resolvedLocale }) {
  if (!isDesktopLocale(resolvedLocale)) return;
  state.locale = resolvedLocale;
  state.localePreference = locale;
  try {
    if (isDesktopLocale(locale)) window.localStorage.setItem(WORKBENCH_LOCALE_KEY, locale);
    else window.localStorage.removeItem(WORKBENCH_LOCALE_KEY);
  } catch { /* Main-process settings remain authoritative. */ }
  paintShellLocale();
}

async function saveWorkbenchLocale(locale) {
  if (!isDesktopLocale(locale)) return;
  const revision = ++localeRevision;
  let saved = true;
  try {
    acceptDesktopLocale(await api.setLocale(locale));
  } catch {
    saved = false;
  }
  if (revision !== localeRevision) return;
  postToControl({ type: "desktop-feedback", feedback: resolveText(state.feedback), feedbackTone: state.feedbackTone });
  postToControl({
    type: "desktop-locale", locale: state.localePreference, resolvedLocale: state.locale, saved,
  });
}

function desktopPayload() {
  return {
    installations: state.installations,
    activeInjectionTargets: state.activeInjectionTargets,
    selectedId: state.selectedId,
    port: state.port,
    portsByHost: state.portsByHost,
    defaultPortsByHost: state.defaultPortsByHost,
    adaptive: state.adaptive,
    desktopStartup: state.desktopStartup,
    busy: state.busy,
    feedback: resolveText(state.feedback),
    feedbackTone: state.feedbackTone,
    workbenchTheme: state.workbenchTheme,
    locale: state.localePreference,
    resolvedLocale: state.locale,
  };
}

function postToControl(message) {
  if (!state.controlUrl || !elements.controlFrame.contentWindow) return;
  elements.controlFrame.contentWindow.postMessage(
    { channel: CONTROL_CHANNEL, ...message },
    new URL(state.controlUrl).origin,
  );
}

function sendDesktopState() {
  postToControl({ type: "desktop-state", state: desktopPayload() });
}

let updateState = { updateAvailable: false };
function sendUpdateState({ updateAvailable, version }) {
  updateState = { updateAvailable, version };
  postToControl({ type: "update-state", state: updateState });
}

function updateDesktopState(payload = {}) {
  state.installations = payload.installations || state.installations;
  if (Array.isArray(payload.activeInjectionTargets)) state.activeInjectionTargets = payload.activeInjectionTargets;
  state.selectedId = payload.selectedId || state.installations[0]?.id || null;
  if (payload.defaultPortsByHost) state.defaultPortsByHost = payload.defaultPortsByHost;
  if (payload.portsByHost) state.portsByHost = { ...payload.portsByHost };
  if (Number.isInteger(payload.port)) state.portsByHost[selectedHostType()] = payload.port;
  state.port = rememberedPort(state.selectedId);
  if (typeof payload.adaptive === "boolean") state.adaptive = payload.adaptive;
  if (payload.desktopStartup) state.desktopStartup = payload.desktopStartup;
  sendDesktopState();
}

function setFeedback(message, tone = "idle") {
  state.feedback = message;
  state.feedbackTone = tone;
  sendDesktopState();
}

function loadControlFrame(url, forceReload = false) {
  const themedUrl = new URL(url);
  themedUrl.searchParams.set("workbenchTheme", state.workbenchTheme);
  themedUrl.searchParams.set("workbenchLocale", state.locale);
  const frameUrl = themedUrl.href;
  state.controlReady = false;
  showPlaceholder("connectingWorkbench", () => t("connectingHelp"));
  if (forceReload && elements.controlFrame.src === frameUrl) {
    elements.controlFrame.src = "about:blank";
    window.setTimeout(() => { elements.controlFrame.src = frameUrl; }, 0);
  } else {
    elements.controlFrame.src = frameUrl;
  }
}

async function ensureControlPanel({ forceReload = false } = {}) {
  if (!forceReload && state.controlReady) return state.controlUrl;
  if (state.controlLoadPromise) return state.controlLoadPromise;

  state.controlLoadPromise = (async () => {
    const result = await api.openControlPanel({});
    if (!result?.ok) throw new Error(result?.message || t("workbenchStartFailed"));
    const url = trustedControlUrl(result.url);
    const shouldReload = forceReload || state.controlUrl !== url;
    state.controlUrl = url;
    if (shouldReload || !state.controlReady) loadControlFrame(url, shouldReload);
    return url;
  })();

  try {
    return await state.controlLoadPromise;
  } catch (error) {
    state.controlReady = false;
    showPlaceholder("workbenchLoadFailed", error.message, "error");
    throw error;
  } finally {
    state.controlLoadPromise = null;
  }
}

async function waitForControlReady() {
  const deadline = Date.now() + CONTROL_READY_TIMEOUT_MS;
  while (!state.controlReady && Date.now() < deadline) await delay(50);
  if (!state.controlReady) throw new Error(t("workbenchNotReady"));
}

async function flushControlSettings() {
  if (!state.controlReady) await ensureControlPanel();
  await waitForControlReady();
  const requestId = `flush-${Date.now()}-${++state.requestSequence}`;
  const result = new Promise((resolve, reject) => {
    const timer = window.setTimeout(() => {
      state.flushRequests.delete(requestId);
      reject(new Error(t("flushTimeout")));
    }, CONTROL_FLUSH_TIMEOUT_MS);
    state.flushRequests.set(requestId, { resolve, reject, timer });
  });
  postToControl({ action: "flush-config", requestId });
  return result;
}

function selectedHostType(installationId = state.selectedId) {
  const entry = state.installations.find((item) => item.id === installationId);
  if (entry?.hostType === "antigravity" || /(?:^|[\\/])antigravity\.exe$/i.test(String(entry?.path || ""))) {
    return "antigravity";
  }
  return "codex";
}

function rememberedPort(installationId) {
  const hostType = selectedHostType(installationId);
  return state.portsByHost[hostType] ?? state.defaultPortsByHost[hostType];
}

function selectTarget(installationId, port) {
  const selectedPort = normalizePort(port ?? rememberedPort(installationId));
  state.selectedId = installationId;
  state.portsByHost[selectedHostType()] = selectedPort;
  state.port = selectedPort;
  return selectedPort;
}

async function applyCodex(payload = {}) {
  const selectedId = payload.installationId || state.selectedId;
  const adaptive = payload.adaptive !== false;
  if (!selectedId) throw new Error(t("chooseTarget"));
  const selectedPort = normalizePort(payload.port ?? rememberedPort(selectedId));
  const owner = state.activeInjectionTargets.find(({ installationId, port, reconcilePending }) =>
    reconcilePending !== true && port === selectedPort && installationId !== selectedId);
  if (owner) {
    const hostName = owner.hostType === "antigravity" ? "Antigravity" : "Codex";
    throw new Error(t("portOccupied", { port: selectedPort, host: hostName }));
  }
  selectTarget(selectedId, selectedPort);
  state.adaptive = adaptive;
  const hostName = selectedHostType(selectedId) === "antigravity" ? "Antigravity" : "Codex";

  setFeedback(() => t("savingWallpaper"), "busy");
  await flushControlSettings();
  setFeedback(() => t("applyingToHost", { host: hostName }), "busy");
  const result = await api.applyCodex({ installationId: selectedId, port: selectedPort, adaptive });
  if (Array.isArray(result?.activeInjectionTargets)) state.activeInjectionTargets = result.activeInjectionTargets;
  const feedback = key => () => result?.messageKey
    ? t(result.messageKey, result.messageParams)
    : result?.message || t(key, { host: hostName });
  if (result?.canceled) setFeedback(feedback("applyCanceled"), "idle");
  else if (result?.ok) setFeedback(feedback("appliedToHost"), "success");
  else setFeedback(feedback("applyFailed"), "error");

  return result;
}

async function restoreOfficialAppearance(payload = {}) {
  const installationId = payload.installationId || state.selectedId;
  const selectedPort = selectTarget(installationId, payload.port);
  setFeedback(() => t("restoring"), "busy");
  const result = await api.restore({ installationId, port: selectedPort });
  if (Array.isArray(result?.activeInjectionTargets)) state.activeInjectionTargets = result.activeInjectionTargets;
  if (result?.ok) setFeedback(() => t("restored"), "success");
  else setFeedback(() => result?.message || t("restoreFailed"), "error");
  return result;
}

async function executeDesktopAction(action, payload = {}) {
  if (state.busy) return { ok: false, message: t("desktopBusy") };
  state.busy = true;
  try {
    if (action !== "apply" && action !== "restore") sendDesktopState();
    if (action === "refresh-installations") {
      const result = await api.refreshInstallations();
      updateDesktopState(result);
      setFeedback(() => t("detectedTargets", { count: result.installations?.length || 0 }), "success");
      return { ok: true, ...result };
    }
    if (action === "choose-executable") {
      const result = await api.chooseExecutable();
      updateDesktopState(result);
      setFeedback(() => t("exeListUpdated"), "success");
      return { ok: true, ...result };
    }
    if (action === "apply") return await applyCodex(payload);
    if (action === "restore") return await restoreOfficialAppearance(payload);
    throw new Error(t("unsupportedAction", { action }));
  } catch (error) {
    setFeedback(() => error.message || t("operationFailed"), "error");
    return { ok: false, message: error.message || String(error) };
  } finally {
    state.busy = false;
    sendDesktopState();
  }
}

async function handleDesktopRequest(message) {
  let result;
  try {
    if (message.action === "dismiss-update") {
      sendUpdateState(await api.dismissUpdate(message.payload?.version));
      result = { ok: true };
    } else if (message.action === "open-update-url") {
      result = await api.openUpdateUrl(message.payload?.version);
    } else if (message.action === "set-startup-settings") {
      state.desktopStartup = await api.setStartupSettings(message.payload);
      sendDesktopState();
      result = { ok: true };
    } else {
      result = await executeDesktopAction(message.action, message.payload);
    }
  } catch {
    result = { ok: false };
  }
  postToControl({ type: "desktop-response", requestId: message.requestId, result });
}

window.addEventListener("message", (event) => {
  const message = event.data;
  if (event.source !== elements.controlFrame.contentWindow || message?.channel !== CONTROL_CHANNEL) return;
  if (state.controlUrl && event.origin !== new URL(state.controlUrl).origin) return;

  if (message.type === "workbench-theme" && state.controlUrl) {
    if (message.theme !== "light" && message.theme !== "dark") return;
    applyWorkbenchTheme(message.theme);
    // A UI preference must not redraw/reset unsaved Codex target or port controls.
    return;
  }
  if (message.type === "workbench-locale" && state.controlUrl) {
    void saveWorkbenchLocale(message.locale);
    return;
  }

  if (message.type === "ready") {
    state.controlReady = true;
    setTitlebarConnection("connected");
    elements.controlPlaceholder.hidden = true;
    sendDesktopState();
    sendUpdateState(updateState);
    return;
  }
  if (message.type === "target-change" && state.controlUrl && !state.busy) {
    if (!state.installations.some(({ id }) => id === message.installationId)) return;
    try {
      selectTarget(message.installationId, message.port);
      if (typeof message.adaptive === "boolean") state.adaptive = message.adaptive;
      sendDesktopState();
    } catch (error) {
      setFeedback(error.message, "error");
    }
    return;
  }
  if (message.type === "desktop-request" && typeof message.requestId === "string") {
    void handleDesktopRequest(message);
    return;
  }
  if (message.type !== "flush-complete" || typeof message.requestId !== "string") return;
  const pending = state.flushRequests.get(message.requestId);
  if (!pending) return;
  window.clearTimeout(pending.timer);
  state.flushRequests.delete(message.requestId);
  if (message.ok) pending.resolve(message);
  else pending.reject(new Error(message.message || t("flushFailed")));
});

api.onTrayAction((action) => {
  if (action === "control-disconnected") {
    state.controlReady = false;
    state.activeInjectionTargets = [];
    showPlaceholder("workbenchDisconnected", () => t("reconnecting"), "disconnected");
    void ensureControlPanel({ forceReload: true }).catch(() => {});
    return;
  }
  if (action === "apply") void executeDesktopAction("apply", {
    installationId: state.selectedId,
    port: state.port,
    adaptive: state.adaptive,
  });
  if (action === "restore") void executeDesktopAction("restore", { port: state.port });
});

window.addEventListener("unhandledrejection", (event) => {
  setFeedback(event.reason?.message || String(event.reason), "error");
});

async function initialize() {
  try {
    const initialState = await api.getState();
    acceptDesktopLocale(initialState);
    updateDesktopState(initialState);
    await ensureControlPanel();
  } catch (error) {
    showPlaceholder("workbenchStartFailed", error.message, "error");
  }
}

api.onUpdateState(sendUpdateState);
void api.getUpdateState().then(sendUpdateState).catch(() => {});
void initialize();
