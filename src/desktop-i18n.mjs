export function isDesktopLocale(value) {
  return value === "zh-CN" || value === "en-US";
}

export function normalizeLocale(value, fallback = "zh-CN") {
  const language = typeof value === "string" ? value.trim() : "";
  if (!/^[a-z]{2,3}(?:[-_][a-z0-9]{1,8})*$/i.test(language)) return fallback;
  return /^zh(?:[-_]|$)/i.test(language) ? "zh-CN" : "en-US";
}

export function resolveDesktopLocale(preference, systemLocale) {
  return isDesktopLocale(preference) ? preference : normalizeLocale(systemLocale);
}

const messages = {
  desktopStartup: ["桌面启动与快捷键", "Desktop startup & shortcut"],
  launchAtLogin: ["开机静默启动（托盘）", "Launch at login (to tray)"],
  nextWallpaperHotkey: ["下一张壁纸热键", "Next wallpaper hotkey"],
  hotkeyOff: ["关闭", "Off"],
  hotkeyIdle: ["热键未启用", "Hotkey inactive"],
  hotkeyActive: ["热键已启用", "Hotkey active"],
  hotkeyConflict: ["热键已被占用，请选择其他组合", "Hotkey is in use. Choose another shortcut."],
  desktopStartupInvalid: ["桌面启动或热键设置无效", "Invalid desktop startup or shortcut setting"],
  desktopStartupSaveFailed: ["无法保存桌面启动与快捷键设置", "Could not save desktop startup and shortcut settings"],
  trayPause: ["暂停壁纸", "Pause Wallpaper"],
  trayResume: ["继续壁纸", "Resume Wallpaper"],
  trayNext: ["下一张壁纸", "Next Wallpaper"],
  trayFavorites: ["收藏壁纸", "Favorites"],
  trayNoFavorites: ["暂无收藏", "No favorites yet"],
  trayNextPaused: ["壁纸已手动暂停，请继续播放后再切换。", "Wallpaper is paused. Resume playback before switching."],
  trayNextBusy: ["资源库正在处理任务，请稍后再切换。", "The library is busy. Try switching again shortly."],
  trayNextUnavailable: ["没有可切换的下一张壁纸。", "No next wallpaper is available."],
  trayFavoriteUnavailable: ["该收藏壁纸已不可用。", "This favorite is no longer available."],
  trayPlaybackUnavailable: ["壁纸操作暂时不可用。", "Wallpaper playback is temporarily unavailable."],
  trayTooltip: ["Lumina", "Lumina Wallpaper Workbench"],
  trayOpen: ["打开壁纸设置", "Open Lumina"],
  applyWallpaper: ["应用壁纸", "Apply Wallpaper"],
  restoreAppearance: ["恢复官方外观", "Restore Official Appearance"],
  trayLogs: ["打开本地日志目录", "Open Logs Folder"],
  trayQuit: ["退出", "Quit"],
  residentTitle: ["Lumina 仍在运行", "Lumina is still running"],
  residentDetail: ["已驻留系统托盘；双击图标可重新打开。", "Lumina is in the system tray. Double-click its icon to reopen the window."],
  chooseExe: ["选择 Codex 或 Antigravity 可执行文件", "Choose a Codex or Antigravity executable"],
  windowsExecutables: ["Windows 可执行文件", "Windows executables"],
  confirmExeTitle: ["确认所选可执行文件", "Confirm selected executable"],
  confirmExeMessage: ["所选程序未检测到 Codex / Antigravity 身份标识，是否仍要将其作为目标？", "The selected program could not be identified as Codex or Antigravity. Add it as a target?"],
  confirmExeDetail: ["{path}\n\n应用壁纸时若该程序正在运行，本程序会尝试关闭并重启该路径对应的所有进程。若不确定它是 Codex 或 Antigravity 桌面版，建议取消。", "{path}\n\nApplying wallpaper while this program is running may close and restart all processes for this executable. Cancel if you are unsure whether it is the Codex or Antigravity desktop app."],
  addAnyway: ["仍要添加", "Add anyway"],
  cancel: ["取消", "Cancel"],
  restartTitle: ["{host} 正在运行", "{host} is running"],
  restartMessage: ["{label}正在运行，是否关闭并继续？", "{label} is running. Close it and continue?"],
  restartDetail: ["将只关闭下面路径对应的 {host} 进程，然后以调试模式重新启动并自动完成快速流式注入。请先保存尚未发送的输入。\n\n{path}\n\n已发现进程：{count} 个", "Only {host} processes for the path below will close. The app will restart in debug mode and Lumina will apply the wallpaper automatically. Save any unsent input first.\n\n{path}\n\nProcesses found: {count}"],
  restartContinue: ["关闭并继续", "Close and continue"],
  launchSeparateTitle: ["将启动另一版本的 {host}", "Open another version of {host}"],
  launchSeparateMessage: ["所选 {host} 与正在运行的版本不同，是否另开窗口？", "The selected version of {host} differs from the running version. Open a separate window?"],
  launchSeparateDetail: ["正在运行（不会关闭）：\n{running}\n\n即将启动：\n{label}\n{path}\n\n继续会使用独立调试配置打开新窗口，壁纸将应用到新窗口，不会应用到原有窗口。若要给原有版本应用壁纸，请取消并在工作台顶部选择对应版本。", "Will stay open:\n{running}\n\nWill start:\n{label}\n{path}\n\nThe new window will use a separate debug profile and receive the wallpaper. To apply to the existing window, cancel and select its version at the top of the workbench."],
  launchSeparateContinue: ["另开所选版本", "Open selected version"],
  quitCleanupTitle: ["退出清理未完成", "Shutdown cleanup incomplete"],
  quitCleanupDetail: ["壁纸服务尚未确认退出，请稍后再次从托盘退出。详情见本地日志。", "The wallpaper service has yet to confirm shutdown. Try quitting from the system tray again. Details are in the local logs."],
  settingsCorruptBackup: ["桌面设置已损坏，原文件已备份至 {backup}。", "Desktop settings are corrupt. The original was backed up to {backup}."],
  settingsReadFailed: ["无法安全读取或备份桌面设置：{error}", "Could not safely read or back up desktop settings: {error}"],
  settingsWriteFailed: ["无法保存桌面设置：{error}", "Could not save desktop settings: {error}"],
  settingsFrame: ["Lumina 壁纸设置", "Lumina wallpaper settings"],
  startingWorkbench: ["正在启动壁纸工作台", "Starting wallpaper workbench"],
  firstScan: ["首次扫描 Wallpaper Engine 项目可能需要几秒。", "The first Wallpaper Engine scan may take a few seconds."],
  connecting: ["正在连接本地服务", "Connecting to local service"],
  connected: ["本地服务已连接", "Local service connected"],
  disconnected: ["本地服务连接已断开", "Local service disconnected"],
  error: ["本地服务连接失败", "Could not connect to local service"],
  applyTip: ["选择壁纸后，点击应用即可生效", "Select a wallpaper, then click Apply"],
  connectingWorkbench: ["正在连接壁纸工作台", "Connecting to wallpaper workbench"],
  connectingHelp: ["配置、目标应用和应用操作都将在同一页完成。", "Settings, target selection, and wallpaper application are available on the same page."],
  workbenchStartFailed: ["壁纸工作台启动失败", "Could not start the wallpaper workbench"],
  workbenchLoadFailed: ["壁纸工作台载入失败", "Could not load the wallpaper workbench"],
  workbenchDisconnected: ["壁纸工作台连接已断开", "Wallpaper workbench disconnected"],
  reconnecting: ["正在尝试重新连接…", "Reconnecting…"],
  workbenchNotReady: ["壁纸工作台尚未就绪，请稍后重试", "The wallpaper workbench is still loading. Try again shortly"],
  untrustedControlUrl: ["壁纸工作台地址不是受信任的本机回环地址", "The workbench address is not a trusted loopback address"],
  invalidPort: ["CDP 端口必须在 1024 到 65535 之间", "The CDP port must be between 1024 and 65535"],
  portOccupied: ["CDP 端口 {port} 已被 {host} 占用，请为当前安装选择不同的端口", "CDP port {port} is in use by {host}. Choose a different port for this installation"],
  flushTimeout: ["等待壁纸设置保存超时", "Timed out waiting for wallpaper settings to save"],
  flushFailed: ["壁纸设置保存失败", "Could not save wallpaper settings"],
  savingWallpaper: ["正在保存壁纸设置…", "Saving wallpaper settings…"],
  chooseTarget: ["请选择目标应用", "Select a target app"],
  chooseValidTarget: ["请选择有效的目标应用", "Select a valid target app"],
  targetBusy: ["壁纸操作进行中，请稍后切换目标", "A wallpaper operation is in progress. Try changing the target shortly"],
  applyingToHost: ["正在应用到 {host}…", "Applying to {host}…"],
  appliedToHost: ["已应用到 {host}", "Applied to {host}"],
  applyCanceled: ["已取消，{host} 未被关闭", "Cancelled. {host} was kept open"],
  runningApplyCanceled: ["已取消，{host} 保持运行", "Cancelled. {host} is still running"],
  separateApplyCanceled: ["已取消，未启动另一版本，原有 {host} 窗口保持不变", "Cancelled. The existing {host} window is still open"],
  applyFailed: ["应用失败，详情已写入本地日志", "Could not apply wallpaper. Details are in the local logs"],
  launchedAndApplied: ["{host} 已启动并应用壁纸；媒体服务将在托盘中保持运行", "{host} started with the wallpaper applied. The media service stays active in the system tray"],
  reapplied: ["壁纸已重新应用到正在调试的 {host}", "Wallpaper reapplied to the running {host} debug session"],
  restoring: ["正在恢复官方外观…", "Restoring official appearance…"],
  restored: ["已恢复官方外观", "Official appearance restored"],
  restoreFailed: ["恢复失败，详情已写入本地日志", "Could not restore official appearance. Details are in the local logs"],
  desktopBusy: ["当前操作尚未完成，请稍候", "Another operation is still running"],
  detectedTargets: ["已发现 {count} 个可用目标", "Available targets found: {count}"],
  exeListUpdated: ["本地 EXE 列表已更新", "Local EXE list updated"],
  unsupportedAction: ["不支持的桌面操作：{action}", "Unsupported desktop action: {action}"],
  operationFailed: ["操作失败，详情已写入本地日志", "Operation failed. Details are in the local logs"],
  quitting: ["正在退出，不能启动新的壁纸操作", "Lumina is closing and cannot start a wallpaper operation"],
  localeSaveFailed: ["无法保存语言设置", "Could not save language preference"],
  invalidLocale: ["不支持此语言设置", "Unsupported language preference"],
};

export const desktopDictionaries = Object.freeze({
  "zh-CN": Object.freeze(Object.fromEntries(Object.entries(messages).map(([key, [zh]]) => [key, zh]))),
  "en-US": Object.freeze(Object.fromEntries(Object.entries(messages).map(([key, [, en]]) => [key, en]))),
});

export function desktopText(locale, key, params = {}) {
  const dictionary = desktopDictionaries[normalizeLocale(locale)];
  const message = Object.hasOwn(dictionary, key) ? dictionary[key] : key;
  return message.replace(/\{(\w+)\}/g, (token, name) => Object.hasOwn(params, name) ? String(params[name]) : token);
}

const englishInstallationLabels = new Map([
  ["Microsoft Store 版", "Microsoft Store edition"],
  ["本地 EXE 版（自动发现）", "Local EXE (detected)"],
  ["本地 EXE 版", "Local EXE"],
  ["Antigravity（自动发现）", "Antigravity (detected)"],
  ["Antigravity（手动选择）", "Antigravity (manually selected)"],
]);

export function installationLabelFor(locale, label) {
  return locale === "en-US" ? englishInstallationLabels.get(label) ?? label : label;
}
