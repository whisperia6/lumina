import { HOST_TYPES } from "../bridge-runtime/src/host-profiles.mjs";

export const NEXT_WALLPAPER_SHORTCUTS = Object.freeze([
  "", "CommandOrControl+Alt+N", "CommandOrControl+Alt+Right", "CommandOrControl+Shift+Alt+N",
]);

export function normalizeDesktopStartupSettings(value = {}) {
  const reattachByHost = {};
  for (const hostType of HOST_TYPES) {
    const entry = value?.reattachByHost?.[hostType];
    if (!entry || typeof entry.enabled !== "boolean" || typeof entry.installationId !== "string"
      || !/^[^\x00-\x1f\x7f]{1,512}$/.test(entry.installationId) || !entry.installationId.trim()
      || !Number.isInteger(entry.port) || entry.port < 1024 || entry.port > 65535) continue;
    reattachByHost[hostType] = { enabled: entry.enabled, installationId: entry.installationId,
      port: entry.port, adaptive: entry.adaptive !== false };
  }
  const nextWallpaper = value?.shortcuts?.nextWallpaper;
  return {
    launchAtLogin: value?.launchAtLogin === true,
    shortcuts: { nextWallpaper: NEXT_WALLPAPER_SHORTCUTS.includes(nextWallpaper) ? nextWallpaper : "" },
    reattachByHost,
  };
}

export function createNextWallpaperShortcut(adapter, onNext) {
  let registered = "";
  return {
    sync(accelerator) {
      if (!adapter || !NEXT_WALLPAPER_SHORTCUTS.includes(accelerator)) return "idle";
      if (registered && registered === accelerator) return "active";
      if (registered) adapter.unregister(registered);
      registered = "";
      if (!accelerator) return "idle";
      try {
        if (adapter.register(accelerator, onNext)) {
          registered = accelerator;
          return "active";
        }
      } catch { /* Electron can also throw when the platform rejects an accelerator. */ }
      return "conflict";
    },
    dispose() {
      adapter?.unregisterAll();
      registered = "";
    },
  };
}
