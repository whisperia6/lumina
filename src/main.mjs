import {
  app,
  BrowserWindow,
  dialog,
  globalShortcut,
  ipcMain,
  Menu,
  nativeImage,
  protocol,
  session,
  shell,
  Tray,
  utilityProcess,
} from "electron";
import { appendFile, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  invokeBridgeAction,
  invokeDesktopPlayback,
  resolveBridgeRoot,
  resolveBridgeUtilityPath,
  startBridgePreview,
} from "./bridge-runner.mjs";
import {
  collectCdpDiagnostics,
  isCdpEndpointReady,
  waitForCodexTarget,
} from "./cdp-client.mjs";
import { closeCodexProcesses, launchCodex } from "./codex-launcher.mjs";
import { hasAnyCodexDebugPort, listCodexProcesses } from "./codex-processes.mjs";
import { runCodexTakeoverFlow } from "./codex-takeover-flow.mjs";
import { startCodexProcessMonitor } from "./codex-process-monitor.mjs";
import { createCodexTakeoverWatcher } from "./codex-takeover.mjs";
import { detectInstallations, inspectExecutableIdentity, selectInstallationId, validateCdpPort, validateExecutable } from "./installations.mjs";
import { runLaunchAndInjectFlow } from "./launch-flow.mjs";
import { dailyLogFilename, formatLogEntry, sanitizeLogText } from "./local-logging.mjs";
import { createTrayController, TRAY_ICON_DATA_URL } from "./tray-controller.mjs";
import { desktopText, installationLabelFor, isDesktopLocale, resolveDesktopLocale } from "./desktop-i18n.mjs";
import { readDesktopSettings, writeDesktopSettings } from "./desktop-settings-file.mjs";
import { createNextWallpaperShortcut, NEXT_WALLPAPER_SHORTCUTS, normalizeDesktopStartupSettings } from "./desktop-startup-settings.mjs";
import { desktopWindowChromeOptions, setWindowChromeTheme } from "./window-chrome.mjs";
import { prepareAcceptanceContext } from "./acceptance-context.mjs";
import { verifyCdpEndpointOwner } from "./cdp-owner.mjs";
import { createPreviewSession, stopPreviewProcess } from "./preview-session.mjs";
import { createDesktopEngineHost } from "./desktop-engine-host.mjs";
import { registerDesktopRendererScheme, installDesktopRendererProtocol } from "./desktop-renderer-protocol.mjs";
import { checkForUpdates, dismissUpdate, getUpdateState, isAllowedReleaseUrl, normalizeUpdateSettings } from "./update-checker.mjs";
import { DESKTOP_RENDERER_URL } from "../bridge-runtime/src/desktop-origin.mjs";
import { defaultCdpPort, extractPreservedLaunchArgs, HOST_TYPES, hostDisplayName, hostPortConflict, installationHostType } from "../bridge-runtime/src/host-profiles.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const rendererRoot = path.join(here, "renderer");
const preloadPath = path.join(here, "preload.cjs");
const rendererUrl = DESKTOP_RENDERER_URL;
registerDesktopRendererScheme(protocol);
const acceptanceContext = await prepareAcceptanceContext({ appPath: app.getAppPath(), isPackaged: app.isPackaged });
const backgroundChecksEnabled = !acceptanceContext && process.env.NODE_ENV !== "test" && !process.env.NODE_TEST_CONTEXT;
const autostart = process.argv?.includes("--autostart") === true;
const loginItemsEnabled = backgroundChecksEnabled && app.isPackaged && process.platform === "win32";
const nextWallpaperShortcut = createNextWallpaperShortcut(backgroundChecksEnabled ? globalShortcut : null,
  () => void runTrayPlayback({ action: "next" }));
if (acceptanceContext) app.setPath("userData", acceptanceContext.userData);
const hasSingleInstanceLock = app.requestSingleInstanceLock();
let mainWindow = null;
let trayController = null;
let desktopReady = false;
let windowRequested = false;
let trayPlaybackUrl = null;
let trayPlaybackTimer = null;
let trayPlaybackRequest = 0;
let trayPlaybackBusy = false;
let hotkeyStatus = "idle";
let isQuitting = false;
let shutdownRequested = false;
let shutdownComplete = false;
let shutdownPromise = null;
let hasShownTrayNotice = false;
const defaultPortsByHost = () => Object.fromEntries(HOST_TYPES.map((hostType) => [hostType, defaultCdpPort(hostType)]));
let migratedLegacyPort = null;
let selectedHostType = "codex";
let settings = {
  manualExecutables: [],
  selectedId: null,
  port: defaultCdpPort("codex"),
  portsByHost: defaultPortsByHost(),
  adaptive: true,
  locale: null,
  preservedLaunchArgs: {},
  ...normalizeDesktopStartupSettings(),
  ...normalizeUpdateSettings(),
};
let updateTimer = null;
let updateCheck = null;
let activeOperation = null;
let settingsPath = null;
let settingsLoadError = null;
let settingsWriteQueue = Promise.resolve();
let localeWriteQueue = Promise.resolve();
let startupWriteQueue = Promise.resolve();
let logsRoot = null;
let bridgeRoot = null;
let logWriteQueue = Promise.resolve();
let nativeEngineHost = null;
let nativeEngineClosing = false;
// Keep executable descriptors for the resident bridge. Every attachment still verifies ownership.
const verifiedEndpointInstallations = new Map();
const pendingOwnerChecks = new Map();
const takeovers = new Map();
const loginReattachments = new Map();
const loginReattachIntervalMs = 3_000;
const loginReattachWindowMs = 90_000;
let controlSessionPort = null;
let previewRecoveryPending = false;
const preservedLaunchArgs = new Map();
const previewSession = createPreviewSession({
  start: async (port, { onChild }) => {
    if (nativeEngineClosing) await closeNativeEngineHost();
    assertNotQuitting();
    if (previewRecoveryPending) verifiedEndpointInstallations.clear();
    return startBridgePreview({
      executablePath: process.execPath,
      bridgeRoot,
      port,
      onLog: log,
      processFactory: forkBridgeUtility,
      onChild,
    });
  },
  stop: stopPreviewProcess,
  validateUrl: assertTrustedControlUrl,
  onDisconnected: () => {
    verifiedEndpointInstallations.clear();
    trayPlaybackUrl = null;
    trayController?.setPlayback(null);
    if (!isQuitting) mainWindow?.webContents.send("cwb:tray-action", "control-disconnected");
  },
});

async function closeNativeEngineHost() {
  if (!nativeEngineHost) return;
  nativeEngineClosing = true;
  await nativeEngineHost.close();
  nativeEngineHost = null;
  nativeEngineClosing = false;
}

function forkBridgeUtility(modulePath, args, { cwd }) {
  const utilityPath = resolveBridgeUtilityPath({
    isPackaged: app.isPackaged,
    compiledRoot: here,
    resourcesPath: process.resourcesPath,
  });
  const ownedNativeProvider = args[0] === "preview";
  const bridgeEnv = { ...process.env, ...acceptanceContext?.bridgeEnv };
  if (ownedNativeProvider) nativeEngineHost ??= createDesktopEngineHost({
    electron: { BrowserWindow, session, nativeImage, ipcMain }, env: bridgeEnv,
    verifyEndpoint: async (port, hostType, purpose) => {
      const installation = verifiedEndpointInstallations.get(port)?.installation;
      if (!installation || (hostType !== undefined && installationHostType(installation) !== hostType)) {
        throw new Error("此 CDP 端口只允许连接已核验的目标应用");
      }
      const { processId } = await verifySelectedOwner(installation, port, { restoring: purpose === "restore" });
      return { verified: true, processId };
    },
  });
  const child = utilityProcess.fork(utilityPath, args, {
    cwd,
    env: {
      ...bridgeEnv,
      CWB_BRIDGE_CLI: modulePath,
      CWB_NATIVE_ENGINE_PROVIDER: ownedNativeProvider ? "owned-parent-v1" : "",
      CWB_WINDOW_OCCLUSION: ownedNativeProvider && backgroundChecksEnabled ? "1" : "",
    },
    stdio: "pipe",
    serviceName: "Lumina",
  });
  if (ownedNativeProvider) {
    try { nativeEngineHost.attach(child); }
    catch { child.kill(); throw new Error("原生引擎资源通道未能建立"); }
  }
  return child;
}

function log(entry) {
  const normalized = {
    stream: entry?.stream || "system",
    text: sanitizeLogText(entry?.text),
    at: new Date().toISOString(),
  };
  if (!normalized.text) return;
  if (!logsRoot) return;
  const append = async () => {
    await mkdir(logsRoot, { recursive: true });
    await appendFile(
      path.join(logsRoot, dailyLogFilename(new Date(normalized.at))),
      formatLogEntry(normalized),
      "utf8",
    );
  };
  logWriteQueue = logWriteQueue.then(append, append).catch(() => {});
}

function logStartupPhase({ phase, elapsedMs, ok }) {
  const labels = {
    discovery: "安装发现", endpoint: "调试端口探测", owner: "进程身份核验",
    confirmation: "等待用户确认", close: "关闭已确认实例", launch: "启动目标应用",
    target: "等待目标页面", control: "准备壁纸服务", inject: "注入流程",
    apply: "等待注入及媒体就绪", total: "点击到流程结束",
  };
  if (!labels[phase] || !Number.isFinite(elapsedMs)) return;
  log({ stream: "system", text: `[注入计时] ${labels[phase]}：${Math.round(elapsedMs)} ms${ok ? "" : "（未成功）"}\n` });
}

async function measureStartupPhase(phase, task) {
  const startedAt = performance.now();
  let ok = false;
  try { const result = await task(); ok = true; return result; }
  finally { logStartupPhase({ phase, elapsedMs: performance.now() - startedAt, ok }); }
}

function sanitizeSavedLaunchArgs(raw) {
  const result = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return result;
  for (const [id, list] of Object.entries(raw)) {
    if (typeof id !== "string" || !id || !Array.isArray(list)) continue;
    const cleaned = extractPreservedLaunchArgs([`app.exe ${list.filter((item) => typeof item === "string").join(" ")}`]);
    if (cleaned.length) result[id] = cleaned;
  }
  return result;
}

async function rememberPreservedLaunchArgs(installationId, processes) {
  const ordinary = processes.map(({ commandLine }) => commandLine)
    .filter((line) => line?.trim() && !hasAnyCodexDebugPort(line));
  if (!ordinary.length) return;
  const extraArgs = extractPreservedLaunchArgs(ordinary);
  const currentSaved = Object.hasOwn(settings.preservedLaunchArgs, installationId)
    ? settings.preservedLaunchArgs[installationId] : undefined;
  if (extraArgs.length) {
    preservedLaunchArgs.set(installationId, extraArgs);
    settings.preservedLaunchArgs = { ...settings.preservedLaunchArgs, [installationId]: extraArgs };
  } else {
    preservedLaunchArgs.delete(installationId);
    delete settings.preservedLaunchArgs[installationId];
  }
  if (JSON.stringify(currentSaved) !== JSON.stringify(extraArgs.length ? extraArgs : undefined)) {
    await saveSettings().catch((error) => log({ stream: "stderr", text: t("settingsWriteFailed", { error: error.message }) }));
  }
}

function getPreservedLaunchArgs(installationId) {
  if (!installationId) return [];
  return preservedLaunchArgs.get(installationId)
    || settings.preservedLaunchArgs?.[installationId]
    || [];
}

async function loadSettings() {
  try {
    const parsed = await readDesktopSettings(settingsPath, (backup) => {
      log({ stream: "stderr", text: t("settingsCorruptBackup", { backup }) });
    });
    if (!parsed) return;
    const portsByHost = defaultPortsByHost();
    for (const hostType of HOST_TYPES) {
      try { portsByHost[hostType] = validateCdpPort(parsed.portsByHost?.[hostType]); } catch {}
    }
    // Resolve legacy port ownership once the saved installation has been discovered.
    if (!parsed.portsByHost) {
      try { migratedLegacyPort = validateCdpPort(parsed.port); } catch {}
    }
    const savedArgs = sanitizeSavedLaunchArgs(parsed.preservedLaunchArgs);
    preservedLaunchArgs.clear();
    for (const [id, args] of Object.entries(savedArgs)) preservedLaunchArgs.set(id, args);
    settings = {
      manualExecutables: Array.isArray(parsed.manualExecutables) ? parsed.manualExecutables : [],
      selectedId: typeof parsed.selectedId === "string" ? parsed.selectedId : null,
      port: migratedLegacyPort ?? portsByHost.codex,
      portsByHost,
      adaptive: parsed.adaptive !== false,
      locale: isDesktopLocale(parsed.locale) ? parsed.locale : null,
      preservedLaunchArgs: savedArgs,
      ...normalizeDesktopStartupSettings(parsed),
      ...normalizeUpdateSettings(parsed),
    };
  } catch (error) {
    settingsLoadError = error;
    log({ stream: "stderr", text: t("settingsReadFailed", { error: error.message }) });
  }
}

function saveSettings() {
  const contents = JSON.stringify(settings, null, 2);
  const write = settingsWriteQueue.then(async () => {
    if (settingsLoadError) throw settingsLoadError;
    await writeDesktopSettings(settingsPath, contents);
  });
  settingsWriteQueue = write.catch(() => {});
  return write;
}

const desktopUpdateState = () => getUpdateState(settings, app.getVersion());
const currentLocale = () => resolveDesktopLocale(settings.locale, app.getLocale?.());
const t = (key, params) => desktopText(currentLocale(), key, params);
const localeState = () => ({ locale: settings.locale, resolvedLocale: currentLocale() });
const startupState = () => ({ launchAtLogin: settings.launchAtLogin, shortcuts: { ...settings.shortcuts }, hotkeyStatus });

function syncLoginItem() {
  if (loginItemsEnabled) {
    app.setLoginItemSettings({ openAtLogin: Boolean(settings.launchAtLogin), path: process.execPath, args: ["--autostart"] });
  }
}

function setStartupSettings({ launchAtLogin, nextWallpaper } = {}) {
  if ((launchAtLogin !== undefined && typeof launchAtLogin !== "boolean")
    || (nextWallpaper !== undefined && !NEXT_WALLPAPER_SHORTCUTS.includes(nextWallpaper))) {
    throw new Error(t("desktopStartupInvalid"));
  }
  const write = startupWriteQueue.then(async () => {
    assertNotQuitting();
    const previous = startupState();
    settings.launchAtLogin = launchAtLogin ?? previous.launchAtLogin;
    settings.shortcuts.nextWallpaper = nextWallpaper ?? previous.shortcuts.nextWallpaper;
    try {
      await saveSettings();
    } catch {
      settings.launchAtLogin = previous.launchAtLogin;
      settings.shortcuts = previous.shortcuts;
      throw new Error(t("desktopStartupSaveFailed"));
    }
    if (launchAtLogin !== undefined) {
      try { syncLoginItem(); }
      catch (error) {
        log({ stream: "stderr", text: error.message });
        settings.launchAtLogin = previous.launchAtLogin;
        await saveSettings();
        throw new Error(t("desktopStartupSaveFailed"));
      }
      if (launchAtLogin === false) await cancelLoginReattach();
    }
    if (nextWallpaper !== undefined && !shutdownRequested) hotkeyStatus = nextWallpaperShortcut.sync(nextWallpaper);
    return startupState();
  });
  startupWriteQueue = write.catch(() => {});
  return write;
}

async function rememberReattachIntent(installation, attachment) {
  const hostType = installationHostType(installation);
  if (!attachment) await cancelLoginReattach(hostType);
  const previous = settings.reattachByHost[hostType];
  if (attachment) settings.reattachByHost[hostType] = { enabled: true, installationId: installation.id, ...attachment };
  else if (previous) delete settings.reattachByHost[hostType];
  else return;
  try { await saveSettings(); }
  catch (error) {
    if (previous) settings.reattachByHost[hostType] = previous;
    else delete settings.reattachByHost[hostType];
    throw error;
  }
}

function setDesktopLocale(locale) {
  if (locale !== null && !isDesktopLocale(locale)) throw new Error(t("invalidLocale"));
  const update = localeWriteQueue.then(async () => {
    const previous = settings.locale;
    if (locale === previous) return localeState();
    settings.locale = locale;
    try {
      await saveSettings();
    } catch {
      settings.locale = previous;
      throw new Error(t("localeSaveFailed"));
    }
    if (!isQuitting) trayController?.setLocale(currentLocale());
    return localeState();
  });
  localeWriteQueue = update.catch(() => {});
  return update;
}

function publishUpdateState() {
  const state = desktopUpdateState();
  if (mainWindow && !mainWindow.webContents.isDestroyed()) mainWindow.webContents.send("cwb:update-state", state);
  return state;
}

async function checkDesktopUpdates() {
  if (!backgroundChecksEnabled || isQuitting) return desktopUpdateState();
  if (!updateCheck) {
    updateCheck = (async () => {
      const before = settings.lastUpdateCheckAt;
      const next = await checkForUpdates({ settings, currentVersion: app.getVersion() });
      if (isQuitting || next.lastUpdateCheckAt === before) return desktopUpdateState();
      // A dismissal can arrive while the network request is pending.
      settings.lastUpdateCheckAt = next.lastUpdateCheckAt;
      settings.latestUpdate = next.latestUpdate;
      await saveSettings().catch(() => {});
      return isQuitting ? desktopUpdateState() : publishUpdateState();
    })().finally(() => { updateCheck = null; });
  }
  return updateCheck;
}

async function currentState({ forceRefresh = false } = {}) {
  const installations = await detectInstallations({
    manualExecutables: settings.manualExecutables,
    forceRefresh,
  });
  if (migratedLegacyPort !== null) {
    const legacyHostType = installationHostType(installations.find(({ id }) => id === settings.selectedId));
    settings.portsByHost[legacyHostType] = migratedLegacyPort;
    migratedLegacyPort = null;
  }
  settings.selectedId = selectInstallationId(installations, settings.selectedId);
  selectedHostType = installationHostType(installations.find(({ id }) => id === settings.selectedId));
  settings.port = settings.portsByHost[selectedHostType];
  return {
    installations: installations.map(installation => ({
      ...installation, englishLabel: installationLabelFor("en-US", installation.label),
    })),
    selectedId: settings.selectedId,
    hasStoreInstall: installations.some(({ kind }) => kind === "store"),
    activeOperation,
    activeInjectionTargets: activeInjectionTargets(),
    port: settings.port,
    portsByHost: { ...settings.portsByHost },
    defaultPortsByHost: defaultPortsByHost(),
    adaptive: settings.adaptive,
    desktopStartup: startupState(),
    ...localeState(),
  };
}

async function rememberOperationSettings({ installation, port, adaptive } = {}) {
  if (installation) {
    settings.selectedId = installation.id;
    selectedHostType = installationHostType(installation);
  }
  if (port !== undefined) settings.portsByHost[selectedHostType] = validateCdpPort(port);
  settings.port = settings.portsByHost[selectedHostType];
  if (adaptive !== undefined) settings.adaptive = Boolean(adaptive);
  await saveSettings();
}

function assertTrustedEvent(event) {
  const sourceUrl = event.senderFrame?.url || "";
  if (sourceUrl !== rendererUrl) throw new Error("拒绝来自非本地页面的 IPC 请求");
}

function registerHandler(channel, handler) {
  ipcMain.handle(channel, async (event, payload) => {
    assertTrustedEvent(event);
    assertNotQuitting();
    return handler(payload);
  });
}

async function runOperation(name, task) {
  if (shutdownRequested) return { ok: false, message: "正在退出，不能启动新的壁纸操作" };
  if (activeOperation) return { ok: false, message: `正在执行“${activeOperation}”，请稍候` };
  activeOperation = name;
  log({ stream: "system", text: `\n[${name}] 开始\n` });
  try {
    const detail = await task();
    log({ stream: "system", text: `[${name}] 完成\n` });
    return { ok: true, message: `${name}完成`, ...detail };
  } catch (error) {
    log({ stream: "stderr", text: `[${name}] ${error.message}\n` });
    return { ok: false, message: error.message };
  } finally {
    activeOperation = null;
  }
}

async function resolveInstallation(installationId, snapshot = null) {
  const state = snapshot ?? await currentState();
  const installation = state.installations.find(({ id }) => id === installationId);
  if (!installation) throw new Error(t("chooseValidTarget"));
  return installation;
}

async function writeCompatibilityDiagnostic({ port, installationId, reason }) {
  let diagnostics = { targets: [] };
  let collectionError = null;
  const current = await currentState().catch(() => ({ installations: [] }));
  const installation = current.installations.find(({ id }) => id === installationId) || null;
  try {
    await verifySelectedOwner(installation, validateCdpPort(port));
    const collected = await collectCdpDiagnostics(validateCdpPort(port), {
      hostType: installationHostType(installation),
    });
    // URLs and probe titles are needed internally for target detection, not in
    // saved reports: they can contain an auth route or a conversation title.
    diagnostics = {
      collectedAt: collected.collectedAt,
      browser: collected.browser,
      targets: collected.targets.map(({ type, score, titleMatchesCodex, probe, diagnostics: surfaces }, targetIndex) => ({
        targetIndex, type, score, titleMatchesCodex,
        probe: {
          hasRoot: probe?.hasRoot === true,
          semanticHookCount: probe?.semanticHookCount,
          composerHookCount: probe?.composerHookCount,
          descendantCount: probe?.descendantCount,
        },
        diagnostics: surfaces,
      })),
    };
  } catch {
    collectionError = "诊断采集失败或目标身份未核验";
  }
  const report = {
    schemaVersion: 2,
    createdAt: new Date().toISOString(),
    note: "自动兼容诊断不采集对话正文，仅包含版本、DOM 语义命中和表面样式摘要。",
    reason: sanitizeLogText(reason),
    port: Number.isInteger(port) ? port : null,
    collectionError,
    installation: installation ? {
      id: installation.id,
      kind: installation.kind,
      label: installation.label,
      version: installation.version,
      executableName: path.basename(installation.path),
    } : null,
    ...diagnostics,
  };
  await mkdir(logsRoot, { recursive: true });
  const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
  const diagnosticPath = path.join(logsRoot, `codex-compat-${timestamp}.json`);
  await writeFile(diagnosticPath, JSON.stringify(report, null, 2), "utf8");
  return diagnosticPath;
}

async function injectOnceAtPort({ installation, port, adaptive, signal }) {
  signal?.throwIfAborted();
  assertNotQuitting();
  const startedAt = performance.now();
  const control = await measureStartupPhase("control", () => ensureControlPanel(port));
  assertNotQuitting();
  signal?.throwIfAborted();
  const hostType = installationHostType(installation);
  await reconcileEndpointRegistrations();
  signal?.throwIfAborted();
  assertNotQuitting();
  const binding = rememberEndpoint(installation, port);
  const injection = await measureStartupPhase("apply", () => invokeBridgeAction({
    controlUrl: control.url, action: "inject", adaptive: Boolean(adaptive), hostType, port,
  })).catch(async (error) => {
    await reconcileEndpointError(binding, error, control.url);
    throw error;
  });
  forgetReleasedEndpoints(hostType, [{ hostType, port }]);
  const elapsedMs = Math.round((performance.now() - startedAt) * 10) / 10;
  return {
    compatibility: injection.compatibility || [],
    adaptive: Boolean(adaptive),
    injection,
    elapsedMs,
    message: `${injection.message || "Runtime 与背景 DOM 已注入"}；总流程 ${elapsedMs} ms`,
  };
}

async function confirmCloseRunningCodex(installation) {
  if (typeof mainWindow?.isVisible === "function" && (!mainWindow.isVisible() || mainWindow.isMinimized())) {
    showMainWindow();
  }
  const hostName = hostDisplayName(installationHostType(installation));
  const processCount = installation.processIds?.length || 0;
  const result = await dialog.showMessageBox(mainWindow, {
    type: "warning",
    title: t("restartTitle", { host: hostName }),
    message: t("restartMessage", { label: installationLabelFor(currentLocale(), installation.label) }),
    detail: t("restartDetail", { host: hostName, path: installation.path, count: processCount }),
    buttons: [t("restartContinue"), t("cancel")],
    defaultId: 1,
    cancelId: 1,
    noLink: true,
  });
  return result.response === 0;
}

async function confirmLaunchSeparateCodex(installation, runningInstallations) {
  assertNotQuitting();
  if (typeof mainWindow?.isVisible === "function" && (!mainWindow.isVisible() || mainWindow.isMinimized())) {
    showMainWindow();
  }
  const hostName = hostDisplayName(installationHostType(installation));
  const locale = currentLocale();
  const runningDetails = runningInstallations.map(({ label, path: executablePath }) => `${installationLabelFor(locale, label)}\n${executablePath}`).join("\n\n");
  const result = await dialog.showMessageBox(mainWindow, {
    type: "warning",
    title: t("launchSeparateTitle", { host: hostName }),
    message: t("launchSeparateMessage", { host: hostName }),
    detail: t("launchSeparateDetail", { running: runningDetails, label: installationLabelFor(locale, installation.label), path: installation.path }),
    buttons: [t("launchSeparateContinue"), t("cancel")],
    defaultId: 1,
    cancelId: 1,
    noLink: true,
  });
  return result.response === 0;
}

function createMainWindow() {
  const windowIcon = typeof nativeImage?.createFromDataURL === "function"
    ? nativeImage.createFromDataURL(TRAY_ICON_DATA_URL)
    : undefined;
  const window = new BrowserWindow({
    width: 1540,
    height: 900,
    minWidth: 1040,
    minHeight: 700,
    show: false,
    backgroundColor: "#0c0d10",
    title: "Lumina",
    ...(windowIcon ? { icon: windowIcon } : {}),
    ...desktopWindowChromeOptions(process.platform),
    webPreferences: {
      preload: preloadPath,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  window.removeMenu();
  window.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  window.webContents.on("will-navigate", (event, url) => {
    if (url !== rendererUrl) event.preventDefault();
  });
  window.loadURL(rendererUrl);
  const hideToTray = (event) => {
    if (isQuitting) return;
    event.preventDefault();
    window.hide();
    if (!hasShownTrayNotice) {
      hasShownTrayNotice = true;
      trayController?.showResidentNotice();
    }
  };
  window.on("minimize", hideToTray);
  window.on("close", hideToTray);
  window.on("closed", () => {
    mainWindow = null;
  });
  return window;
}

function showMainWindow() {
  if (!desktopReady) { windowRequested = true; return; }
  if (!mainWindow || mainWindow.isDestroyed()) mainWindow = createMainWindow();
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}

function sendTrayAction(action) {
  showMainWindow();
  if (!mainWindow) return;
  const send = () => mainWindow?.webContents.send("cwb:tray-action", action);
  if (mainWindow.webContents.isLoadingMainFrame()) {
    mainWindow.webContents.once("did-finish-load", send);
  } else {
    send();
  }
}

function assertNotQuitting() {
  if (shutdownRequested) throw new Error(t("quitting"));
}

async function verifySelectedOwner(installation, port, { restoring = false } = {}) {
  if (!restoring) assertNotQuitting();
  if (!installation) throw new Error("没有所选的目标应用");
  assertAcceptanceTarget(installation, port);
  const expected = acceptanceContext?.expectedHost;
  const key = JSON.stringify([installation.id, path.win32.normalize(installation.path).toLowerCase(), port, restoring]);
  // Coalesce overlapping identical queries only. A settled promise is removed,
  // so reconnects and subsequent operations can never inherit stale ownership.
  if (pendingOwnerChecks.has(key)) return pendingOwnerChecks.get(key);
  const query = Promise.resolve().then(() => verifyCdpEndpointOwner({
    installation, port,
    ...(expected ? { expectedProcess: { pid: expected.pid, creation: expected.creation, profile: expected.profile } } : {}),
  })).then((result) => {
    if (!restoring) assertNotQuitting();
    return result;
  }).finally(() => {
    pendingOwnerChecks.delete(key);
  });
  pendingOwnerChecks.set(key, query);
  return query;
}

function assertAcceptanceTarget(installation, port) {
  const expected = acceptanceContext?.expectedHost;
  if (acceptanceContext && (!expected || port !== expected.port
    || path.win32.normalize(installation.path).toLowerCase() !== path.win32.normalize(expected.exe).toLowerCase())) {
    throw new Error("独立验收只允许 target.json 指定的测试宿主和端口");
  }
}

function assertPortAvailable(installation, port) {
  const assigned = verifiedEndpointInstallations.get(port)?.installation;
  if (assigned && assigned.id !== installation.id) {
    throw hostPortConflict(port, installationHostType(assigned));
  }
}

function rememberEndpoint(installation, port) {
  assertPortAvailable(installation, port);
  const existing = verifiedEndpointInstallations.get(port);
  if (existing) return existing;
  const binding = { port, installation: {
    id: installation.id, path: installation.path, hostType: installationHostType(installation),
  }, registered: false };
  verifiedEndpointInstallations.set(port, binding);
  return binding;
}

function activeInjectionTargets() {
  return [...verifiedEndpointInstallations.values()].filter(({ registered }) => registered)
    .map(({ port, installation, reconcileUrl }) => ({
      port, installationId: installation.id, hostType: installation.hostType,
      ...(reconcileUrl ? { reconcilePending: true } : {}),
    }));
}

function assertRestoreTarget(installation, port) {
  const hostType = installationHostType(installation);
  const owner = [...verifiedEndpointInstallations.values()].find((binding) =>
    binding.registered && binding.installation.hostType === hostType
    && (binding.port !== port || binding.installation.id !== installation.id));
  if (owner) {
    throw new Error(`${hostDisplayName(hostType)} 当前使用 CDP 端口 ${owner.port}，请选择原安装及该端口恢复`);
  }
  const takeover = takeovers.get(hostType);
  if (takeover && !takeover.controller.signal.aborted
    && (takeover.port !== port || takeover.installation.id !== installation.id)) {
    throw new Error(`${hostDisplayName(hostType)} 正在 CDP 端口 ${takeover.port} 自动接管，请选择原安装及该端口恢复`);
  }
  assertPortAvailable(installation, port);
}

function forgetReleasedEndpoints(hostType, registeredHosts) {
  for (const [port, binding] of verifiedEndpointInstallations) {
    if (binding.installation.hostType !== hostType) continue;
    if (!registeredHosts.some((entry) => entry.hostType === hostType && entry.port === port)) {
      verifiedEndpointInstallations.delete(port);
    } else {
      binding.registered = true;
      binding.reconcileUrl = null;
    }
  }
}

async function reconcileEndpointRegistrations() {
  const pending = [...verifiedEndpointInstallations.values()].filter(({ reconcileUrl }) => reconcileUrl);
  if (!pending.length) return;
  try {
    const status = await invokeBridgeAction({ controlUrl: pending[0].reconcileUrl, action: "injection-status" });
    if (!Array.isArray(status.registeredHosts)) return;
    for (const binding of pending) {
      if (verifiedEndpointInstallations.get(binding.port) === binding) {
        forgetReleasedEndpoints(binding.installation.hostType, status.registeredHosts);
      }
    }
  } catch {
    // Retain the verification binding while the bridge outcome is unknown.
    // The next operation retries reconciliation or the child exit clears it.
  }
}

async function reconcileEndpointError(binding, error, controlUrl) {
  if (verifiedEndpointInstallations.get(binding.port) !== binding) return;
  if (Array.isArray(error.registeredHosts)) {
    forgetReleasedEndpoints(binding.installation.hostType, error.registeredHosts);
  } else if (error.notExecuted === true || (error.statusCode >= 400 && error.statusCode < 500)) {
    if (!binding.registered && !binding.reconcileUrl) verifiedEndpointInstallations.delete(binding.port);
  } else {
    binding.reconcileUrl = controlUrl;
    for (const previous of verifiedEndpointInstallations.values()) {
      if (previous.registered && previous.installation.hostType === binding.installation.hostType) {
        previous.reconcileUrl = controlUrl;
      }
    }
    await reconcileEndpointRegistrations();
  }
}

function assertTrustedControlUrl(rawUrl) {
  const parsed = new URL(rawUrl);
  if (parsed.protocol !== "http:" || parsed.hostname !== "127.0.0.1" || parsed.username || parsed.password) {
    throw new Error("壁纸控制页必须来自本机 127.0.0.1");
  }
  return parsed.href;
}

async function ensureControlPanel(port) {
  assertNotQuitting();
  controlSessionPort ??= validateCdpPort(port);
  const control = await previewSession.ensure(controlSessionPort);
  previewRecoveryPending = false;
  if (trayPlaybackUrl !== control.url) {
    trayPlaybackUrl = control.url;
    trayController?.setPlayback(null);
    void refreshTrayPlayback();
  }
  return control;
}

async function refreshTrayPlayback() {
  const url = trayPlaybackUrl;
  if (!url || shutdownRequested) return;
  const request = ++trayPlaybackRequest;
  const playback = await invokeDesktopPlayback(url).catch(() => null);
  if (request === trayPlaybackRequest && trayPlaybackUrl === url && !shutdownRequested) trayController?.setPlayback(playback);
}

const playbackErrors = {
  tray_next_paused: "trayNextPaused",
  tray_next_busy: "trayNextBusy",
  tray_next_unavailable: "trayNextUnavailable",
  tray_favorite_unavailable: "trayFavoriteUnavailable",
};

async function runTrayPlayback(command) {
  if (trayPlaybackBusy || shutdownRequested) return;
  trayPlaybackBusy = true;
  try {
    const { url } = await ensureControlPanel(settings.port);
    await invokeDesktopPlayback(url, command);
  } catch (error) {
    if (!shutdownRequested) trayController?.showPlaybackNotice(playbackErrors[error.playbackCode] || "trayPlaybackUnavailable");
  } finally {
    trayPlaybackBusy = false;
    if (!shutdownRequested) await refreshTrayPlayback();
  }
}

function scheduleTrayRefresh() {
  trayPlaybackTimer = setTimeout(async () => {
    await refreshTrayPlayback();
    if (!shutdownRequested) scheduleTrayRefresh();
  }, 2000);
  trayPlaybackTimer.unref?.();
}

function createApplicationTray() {
  trayController = createTrayController({
    TrayCtor: Tray,
    MenuApi: Menu,
    nativeImageApi: nativeImage,
    locale: currentLocale(),
    actions: {
      showWindow: showMainWindow,
      apply: () => sendTrayAction("apply"),
      restore: () => sendTrayAction("restore"),
      setPlaying: (playing) => runTrayPlayback({ action: "playing", playing }),
      nextWallpaper: () => runTrayPlayback({ action: "next" }),
      favorite: (id) => runTrayPlayback({ action: "favorite", id }),
      openLogs: async () => {
        await mkdir(logsRoot, { recursive: true });
        const error = await shell.openPath(logsRoot);
        if (error) throw new Error(error);
      },
      quit: () => {
        isQuitting = true;
        app.quit();
      },
    },
    onError: (error) => log({ stream: "stderr", text: `托盘操作失败：${error.message}\n` }),
  });
}

function stopCodexTakeover(context) {
  if (context.controller.signal.aborted) return;
  context.controller.abort();
  context.watcher?.stop();
  context.monitor?.stop();
  context.snapshot = null;
  if (!context.task) takeovers.delete(context.hostType);
}

async function cancelCodexTakeover(hostType) {
  const contexts = hostType === undefined ? [...takeovers.values()] : [takeovers.get(hostType)].filter(Boolean);
  for (const context of contexts) stopCodexTakeover(context);
  await Promise.all(contexts.map(({ task }) => task));
}

async function drainTakeoverForTarget(installationId, port) {
  const running = [...takeovers.values()].find(({ task }) => task);
  if (!running) return;
  const state = await currentState();
  const installation = state.installations.find(({ id }) => id === (installationId || state.selectedId));
  if (!installation || installationHostType(installation) !== running.hostType || takeovers.get(running.hostType) !== running) return;
  try { assertPortAvailable(installation, validateCdpPort(port ?? settings.portsByHost[running.hostType])); }
  catch { return; }
  await cancelCodexTakeover(running.hostType);
}

function startCodexTakeover({ installation, port, adaptive, baselineProcessIds = [], silentBoot = false }) {
  if (acceptanceContext || shutdownRequested || !installation?.path) return;
  const hostType = installationHostType(installation);
  const hostName = hostDisplayName(hostType);
  const context = {
    installation: { ...installation }, port: validateCdpPort(port),
    adaptive: Boolean(adaptive), hostType, controller: new AbortController(),
    watcher: null, monitor: null, snapshot: null, task: null,
  };
  takeovers.set(hostType, context);
  const isCurrent = () => takeovers.get(hostType) === context && !context.controller.signal.aborted && !shutdownRequested && !isQuitting;
  const failClosed = (error) => {
    if (!isCurrent()) return;
    stopCodexTakeover(context);
    log({ stream: "stderr", text: `[自动接管 ${hostName}] 已暂停，请重新应用壁纸后再试：${error.message}\n` });
  };
  try {
    context.monitor = startCodexProcessMonitor({
      executablePath: context.installation.path, port: context.port, intervalMs: 3_000,
      onSnapshot: (snapshot) => { if (isCurrent()) context.snapshot = snapshot; },
      onError: failClosed,
    });
    if (!isCurrent()) { context.monitor.stop(); return; }
    context.watcher = createCodexTakeoverWatcher({
      port: context.port, intervalMs: 5_000,
      isEnabled: isCurrent,
      isBusy: () => Boolean(activeOperation) || (silentBoot && !mainWindow?.isVisible()),
      ignoredProcessIds: baselineProcessIds,
      listProcesses: async () => context.snapshot,
      onTakeover: ({ ordinary }) => {
        if (!isCurrent() || activeOperation) return;
        const task = runOperation(`自动接管 ${hostName}`, async () => {
          const result = await runCodexTakeoverFlow({
            installation: context.installation, port: context.port, adaptive: context.adaptive,
            expectedProcesses: ordinary, signal: context.controller.signal, isCurrent,
            listProcesses: (selected) => listCodexProcesses({ executablePath: selected.path, port: context.port }),
            isEndpointReady: isCdpEndpointReady,
            confirmClose: confirmCloseRunningCodex,
            closeCodex: async (selected, expectedProcesses) => {
              await rememberPreservedLaunchArgs(selected.id, expectedProcesses);
              context.controller.signal.throwIfAborted();
              return closeCodexProcesses({
                installation: selected, expectedProcesses, signal: context.controller.signal, onLog: log,
              });
            },
            launchCodex: (options) => launchCodex({
              ...options,
              profileRoot: path.join(app.getPath("userData"), "codex-profiles"),
              extraArgs: getPreservedLaunchArgs(context.installation.id),
              onLog: log,
            }),
            waitForTarget: (selectedPort, signal) => waitForCodexTarget(selectedPort, { signal, hostType: context.hostType }),
            verifyOwner: verifySelectedOwner,
            injectOnce: (options) => injectOnceAtPort({ ...options, installation: context.installation }),
          });
          if (result.restored) await cancelLoginReattach(context.hostType);
          if (result.canceled || result.skipped) stopCodexTakeover(context);
          return result;
        }).then((operation) => {
          if (!operation.ok) failClosed(new Error(operation.message));
          return operation;
        }).finally(() => {
          context.snapshot = null;
          context.task = null;
          if (context.controller.signal.aborted && takeovers.get(hostType) === context) takeovers.delete(hostType);
        });
        context.task = task;
        return task;
      },
      onError: failClosed,
    });
    context.watcher.start();
    log({ stream: "system", text: "[自动接管] 已启用监控：普通实例重开后需确认才重启；取消或失败将暂停接管\n" });
  } catch (error) { failClosed(error); }
}

function stopLoginReattach(context) {
  context.controller.abort();
  clearTimeout(context.timer);
  loginReattachments.delete(context.hostType);
}

async function cancelLoginReattach(hostType) {
  const contexts = hostType === undefined ? [...loginReattachments.values()] : [loginReattachments.get(hostType)].filter(Boolean);
  for (const context of contexts) stopLoginReattach(context);
  // Once an injection has been sent, let it settle before a manual operation or shutdown.
  await Promise.all(contexts.map(({ injection }) => injection));
}

async function cancelLoginReattachForTarget(installationId) {
  if (!loginReattachments.size) return;
  const state = await currentState();
  const installation = state.installations.find(({ id }) => id === (installationId || state.selectedId));
  if (installation) await cancelLoginReattach(installationHostType(installation));
}

async function pollLoginReattach(context, installation) {
  const { hostType, intent, deadline, controller: { signal } } = context;
  const { port, adaptive } = intent;
  const isCurrent = () => !signal.aborted && !shutdownRequested
    && settings.reattachByHost[hostType] === intent && intent.enabled && performance.now() < deadline;
  let attached = false;
  try {
    if (!isCurrent() || activeOperation || !await isCdpEndpointReady(port)) return;
    if (!isCurrent() || activeOperation) return;
    await verifySelectedOwner(installation, port);
    if (!isCurrent() || activeOperation) return;
    context.injection = runOperation(`自动恢复 ${hostDisplayName(hostType)}`, async () => {
      await reconcileEndpointRegistrations();
      assertPortAvailable(installation, port);
      if (!isCurrent()) return;
      await injectOnceAtPort({ installation, port, adaptive, signal });
      attached = true;
    });
    await context.injection;
  } catch (error) {
    if (isCurrent()) log({ stream: "stderr", text: `[自动恢复 ${hostDisplayName(hostType)}] ${error.message}\n` });
  } finally {
    context.injection = null;
    if (!signal.aborted) {
      if (attached || !isCurrent()) stopLoginReattach(context);
      else {
        context.timer = setTimeout(() => pollLoginReattach(context, installation),
          Math.min(loginReattachIntervalMs, deadline - performance.now()));
        context.timer.unref?.();
      }
    }
  }
}

async function reattachAtLogin() {
  const deadline = performance.now() + loginReattachWindowMs;
  const contexts = [];
  for (const [hostType, intent] of Object.entries(settings.reattachByHost)) {
    if (!intent.enabled) continue;
    const context = { hostType, intent, deadline, controller: new AbortController(), timer: null, injection: null };
    loginReattachments.set(hostType, context);
    contexts.push(context);
  }
  if (!contexts.length) return;
  let snapshot;
  try { snapshot = await currentState({ forceRefresh: true }); }
  catch (error) {
    await cancelLoginReattach();
    throw error;
  }
  for (const context of contexts) {
    if (context.controller.signal.aborted) continue;
    const { hostType, intent } = context;
    const installation = snapshot.installations.find((entry) => entry.id === intent.installationId
      && installationHostType(entry) === hostType);
    if (!installation) { stopLoginReattach(context); continue; }
    const { port, adaptive } = intent;
    startCodexTakeover({ installation, port, adaptive, baselineProcessIds: installation.processIds || [], silentBoot: true });
    await pollLoginReattach(context, installation);
  }
}

function registerIpcHandlers() {
  registerHandler("cwb:get-update-state", desktopUpdateState);
  registerHandler("cwb:check-updates", checkDesktopUpdates);
  registerHandler("cwb:dismiss-update", async ({ version } = {}) => {
    const next = dismissUpdate(settings, app.getVersion(), version);
    if (settings.dismissedUpdateVersion !== next.dismissedUpdateVersion) {
      settings.dismissedUpdateVersion = next.dismissedUpdateVersion;
      await saveSettings().catch(() => {});
    }
    return publishUpdateState();
  });
  registerHandler("cwb:open-update-url", async ({ version } = {}) => {
    const state = desktopUpdateState();
    if (!state.updateAvailable || state.version !== version || !isAllowedReleaseUrl(state.releaseUrl)) return { ok: false };
    await shell.openExternal(state.releaseUrl);
    return { ok: true };
  });
  registerHandler("cwb:get-state", () => currentState());
  registerHandler("cwb:set-locale", setDesktopLocale);
  registerHandler("cwb:set-startup-settings", setStartupSettings);
  registerHandler("cwb:set-workbench-theme", (theme) => setWindowChromeTheme(mainWindow, theme, process.platform));
  registerHandler("cwb:refresh-installations", async () => {
    const state = await currentState({ forceRefresh: true });
    await saveSettings();
    return state;
  });
  registerHandler("cwb:choose-executable", async () => {
    const result = await dialog.showOpenDialog(mainWindow, {
      title: t("chooseExe"),
      properties: ["openFile"],
      filters: [{ name: t("windowsExecutables"), extensions: ["exe"] }],
    });
    if (result.canceled || !result.filePaths[0]) return currentState();
    assertNotQuitting();
    if (activeOperation) throw new Error(t("targetBusy"));
    const executablePath = await validateExecutable(result.filePaths[0]);
    if (typeof inspectExecutableIdentity === "function") {
      const identity = await inspectExecutableIdentity(executablePath).catch(() => null);
      if (identity && !identity.looksLikeCodex && !identity.looksLikeAntigravity) {
        const confirm = await dialog.showMessageBox(mainWindow, {
          type: "warning",
          title: t("confirmExeTitle"),
          message: t("confirmExeMessage"),
          detail: t("confirmExeDetail", { path: executablePath }),
          buttons: [t("addAnyway"), t("cancel")],
          defaultId: 1,
          cancelId: 1,
          noLink: true,
        });
        if (confirm.response !== 0) return currentState();
      }
    }
    if (!settings.manualExecutables.some((entry) => entry.toLowerCase() === executablePath.toLowerCase())) {
      settings.manualExecutables.push(executablePath);
    }
    const state = await currentState({ forceRefresh: true });
    const selected = state.installations.find(({ path: entry }) => entry.toLowerCase() === executablePath.toLowerCase());
    settings.selectedId = selected?.id || settings.selectedId;
    const updatedState = await currentState();
    await saveSettings();
    return updatedState;
  });
  registerHandler("cwb:apply-codex", async ({ installationId, port, adaptive = true } = {}) => {
    await cancelLoginReattachForTarget(installationId);
    await drainTakeoverForTarget(installationId, port);
    const result = await runOperation("应用壁纸", async () => {
    const operationStartedAt = performance.now();
    let completed = false;
    let resolvedInstallationId = installationId;
    let resolvedPort = port;
    try {
      const snapshot = await measureStartupPhase("discovery", currentState);
      resolvedInstallationId = installationId || snapshot.selectedId;
      const installation = await resolveInstallation(resolvedInstallationId, snapshot);
      const hostType = installationHostType(installation);
      const hostName = hostDisplayName(hostType);
      const normalizedPort = resolvedPort = validateCdpPort(port ?? settings.portsByHost[hostType]);
      await reconcileEndpointRegistrations();
      assertPortAvailable(installation, normalizedPort);
      assertAcceptanceTarget(installation, normalizedPort);
      if (previewRecoveryPending) await ensureControlPanel(normalizedPort);
      await cancelCodexTakeover(hostType);
      await rememberOperationSettings({ installation, port: normalizedPort, adaptive });
      // Reuse the process snapshot taken before applying. Every process that
      // already existed is ignored by the takeover watcher; only a target
      // process created after this point may trigger a reclaim.
      const baselineProcessIds = installation.processIds || [];
      const flow = await runLaunchAndInjectFlow({
        installation,
        runningInstallations: snapshot.installations.filter(
          (entry) => entry.isRunning && installationHostType(entry) === hostType,
        ),
        port: normalizedPort,
        adaptive: Boolean(adaptive),
        onPhase: logStartupPhase,
        isEndpointReady: async (selectedPort) => {
          assertNotQuitting();
          const ready = await isCdpEndpointReady(selectedPort);
          if (acceptanceContext && !ready) throw new Error("独立验收只连接预先启动的测试实例，不启动或关闭 Codex");
          return ready;
        },
        verifyEndpointOwner: verifySelectedOwner,
        confirmClose: confirmCloseRunningCodex,
        confirmLaunchSeparate: confirmLaunchSeparateCodex,
        closeCodex: async (selected) => {
          assertNotQuitting();
          if (acceptanceContext) throw new Error("独立验收不得关闭 Codex");
          try {
            const processes = await listCodexProcesses({ executablePath: selected.path, port: normalizedPort });
            await rememberPreservedLaunchArgs(selected.id, processes);
          } catch {}
          assertNotQuitting();
          return closeCodexProcesses({ installation: selected, onLog: log });
        },
        launchCodex: ({ installation: selected, port: selectedPort }) => {
          assertNotQuitting();
          if (acceptanceContext) throw new Error("独立验收不得启动 Codex");
          const extraArgs = getPreservedLaunchArgs(selected.id);
          return launchCodex({
            installation: selected,
            port: selectedPort,
            profileRoot: path.join(app.getPath("userData"), "codex-profiles"),
            ...(extraArgs.length ? { extraArgs } : {}),
            onLog: log,
          });
        },
        waitForTarget: (selectedPort) => waitForCodexTarget(selectedPort, { hostType }),
        injectOnce: (options) => injectOnceAtPort({ ...options, installation }),
      });
      if (flow.canceled) {
        const messageKey = installation.isRunning ? "runningApplyCanceled" : "separateApplyCanceled";
        return { ...flow, messageKey, messageParams: { host: hostName }, message: t(messageKey, { host: hostName }) };
      }
      await rememberReattachIntent(installation, { port: normalizedPort, adaptive: Boolean(adaptive) });
      completed = true;
      try {
        startCodexTakeover({ installation, port: normalizedPort, adaptive: Boolean(adaptive), baselineProcessIds });
      } catch (error) {
        log({ stream: "stderr", text: `[自动接管] 启用失败：${error.message}\n` });
      }
      const messageKey = flow.launch ? "launchedAndApplied" : "reapplied";
      return {
        result: flow.launch,
        compatibility: flow.injection.compatibility,
        adaptive: flow.injection.adaptive,
        activeHosts: flow.injection.injection.activeHosts,
        injectorActive: flow.injection.injection.injectorActive,
        closedCount: flow.closed?.closedCount || 0,
        messageKey,
        messageParams: { host: hostName },
        message: t(messageKey, { host: hostName }),
      };
    } catch (error) {
      try {
        const diagnosticPath = await writeCompatibilityDiagnostic({
          port: resolvedPort,
          installationId: resolvedInstallationId,
          reason: error.message,
        });
        log({ stream: "system", text: `已自动写入兼容诊断：${diagnosticPath}\n` });
      } catch (diagnosticError) {
        log({ stream: "stderr", text: `兼容诊断写入失败：${diagnosticError.message}\n` });
      }
      throw error;
    } finally {
      logStartupPhase({ phase: "total", elapsedMs: performance.now() - operationStartedAt, ok: completed });
    }
    });
    return { ...result, activeInjectionTargets: activeInjectionTargets() };
  });
  registerHandler("cwb:restore", async ({ installationId, port } = {}) => {
    await cancelLoginReattachForTarget(installationId);
    const resolveTarget = async () => {
      const snapshot = await currentState();
      const installation = await resolveInstallation(installationId || snapshot.selectedId, snapshot);
      const hostType = installationHostType(installation);
      const normalizedPort = validateCdpPort(port ?? settings.portsByHost[hostType]);
      await reconcileEndpointRegistrations();
      assertRestoreTarget(installation, normalizedPort);
      return { installation, hostType, normalizedPort };
    };
    let target;
    if ([...takeovers.values()].some(({ task }) => task)) {
      try { target = await resolveTarget(); }
      catch (error) { return { ok: false, message: error.message, activeInjectionTargets: activeInjectionTargets() }; }
      if (takeovers.get(target.hostType)?.task) await cancelCodexTakeover(target.hostType);
    }
    const operation = await runOperation("恢复官方外观", async () => {
      const { installation, hostType, normalizedPort } = target ?? await resolveTarget();
      assertRestoreTarget(installation, normalizedPort);
      await cancelCodexTakeover(hostType);
      await rememberReattachIntent(installation, null);
      await verifySelectedOwner(installation, normalizedPort);
      await rememberOperationSettings({ installation, port: normalizedPort });
      assertNotQuitting();
      const control = await ensureControlPanel(normalizedPort);
      const binding = rememberEndpoint(installation, normalizedPort);
      try {
        const result = await invokeBridgeAction({ controlUrl: control.url, action: "restore", hostType, port: normalizedPort });
        verifiedEndpointInstallations.delete(normalizedPort);
        return result;
      } catch (error) {
        await reconcileEndpointError(binding, error, control.url);
        throw error;
      }
    });
    return { ...operation, activeInjectionTargets: activeInjectionTargets() };
  });
  registerHandler("cwb:open-control-panel", async ({ port } = {}) => {
    return runOperation("载入壁纸面板", async () => {
      await currentState();
      const normalizedPort = validateCdpPort(port ?? settings.port);
      await rememberOperationSettings({ port: normalizedPort });
      return ensureControlPanel(normalizedPort);
    });
  });
}

const quitRunningInstanceRequested = Array.isArray(process.argv) && process.argv.includes("--quit-running-instance");
if (!hasSingleInstanceLock || quitRunningInstanceRequested) {
  app.quit();
} else {
  app.on("second-instance", (_event, argv) => {
    if (Array.isArray(argv) && argv.includes("--quit-running-instance")) {
      isQuitting = true;
      app.quit();
      return;
    }
    if (argv?.includes("--autostart")) return;
    showMainWindow();
  });
  app.whenReady().then(async () => {
    app.setAppUserModelId("com.local.codex-wallpaper-desktop");
    session?.defaultSession?.setPermissionRequestHandler?.((_webContents, _permission, callback) => callback(false));
    session?.defaultSession?.setPermissionCheckHandler?.(() => false);
    await installDesktopRendererProtocol({ protocol, rendererRoot });
    settingsPath = path.join(app.getPath("userData"), "settings.json");
    logsRoot = acceptanceContext?.logsRoot || path.join(process.env.LOCALAPPDATA || app.getPath("userData"), "CodexWallpaperDesktop", "logs");
    bridgeRoot = resolveBridgeRoot({
      isPackaged: app.isPackaged,
      appPath: app.getAppPath(),
      resourcesPath: process.resourcesPath,
    });
    await loadSettings();
    if (!settingsLoadError) {
      try { syncLoginItem(); }
      catch (error) { log({ stream: "stderr", text: error.message }); }
    }
    hotkeyStatus = nextWallpaperShortcut.sync(settings.shortcuts.nextWallpaper);
    registerIpcHandlers();
    desktopReady = true;
    if (windowRequested) showMainWindow();
    else if (!autostart) {
      mainWindow = createMainWindow();
      const window = mainWindow;
      window.once("ready-to-show", () => window.show());
    }
    createApplicationTray();
    scheduleTrayRefresh();
    if (backgroundChecksEnabled) {
      updateTimer = setTimeout(() => {
        updateTimer = null;
        void checkDesktopUpdates().catch(() => {});
      }, 4000);
      updateTimer.unref?.();
    }
    app.on("activate", () => {
      showMainWindow();
    });
    if (autostart) {
      try {
        await ensureControlPanel(settings.port);
        if (!acceptanceContext) await reattachAtLogin();
      } catch (error) {
        log({ stream: "stderr", text: error.message });
      }
    }
  });
}

app.on("before-quit", (event) => {
  isQuitting = true;
  clearTimeout(updateTimer);
  clearTimeout(trayPlaybackTimer);
  updateTimer = null;
  shutdownRequested = true;
  if (shutdownComplete) return;
  event.preventDefault();
  if (shutdownPromise) return;
  shutdownPromise = Promise.all([cancelLoginReattach(), cancelCodexTakeover()])
    .then(() => previewSession.shutdown())
    .then(() => closeNativeEngineHost())
    .then(() => localeWriteQueue)
    .then(() => startupWriteQueue)
    .then(() => settingsWriteQueue)
    .then(() => logWriteQueue)
    .then(() => {
      shutdownComplete = true;
      app.quit();
    })
    .catch((error) => {
      shutdownPromise = null;
      isQuitting = false;
      shutdownRequested = false;
      previewSession.reopen();
      previewRecoveryPending = controlSessionPort !== null;
      scheduleTrayRefresh();
      log({ stream: "stderr", text: `退出清理失败：${error.message}\n` });
      showMainWindow();
      if (previewRecoveryPending) mainWindow?.webContents.send("cwb:tray-action", "control-disconnected");
      dialog.showErrorBox(t("quitCleanupTitle"), t("quitCleanupDetail"));
    });
});

app.on("will-quit", () => {
  nextWallpaperShortcut.dispose();
  trayController?.destroy();
  trayController = null;
});
