import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import electron from "electron";
import { desktopDictionaries, desktopText, normalizeLocale, resolveDesktopLocale } from "../src/desktop-i18n.mjs";
import { createTrayController } from "../src/tray-controller.mjs";
import { desktopRendererHarness, workbenchI18n } from "../test-support/desktop-ui.mjs";

const localeKey = "lumina.workbench.locale";
const tokens = value => [...value.matchAll(/\{(\w+)\}/g)].map(match => match[1]).sort();

test("both catalogs have complete key and interpolation parity", async () => {
  const workbench = workbenchI18n();
  for (const dictionaries of [workbench.dictionaries, desktopDictionaries]) {
    const zh = dictionaries["zh-CN"], en = dictionaries["en-US"];
    assert.deepEqual(Object.keys(zh).sort(), Object.keys(en).sort());
    for (const [key, text] of Object.entries(zh)) {
      assert.ok(text.trim() && en[key].trim(), key);
      assert.deepEqual(tokens(text), tokens(en[key]), key);
    }
  }
  const html = await readFile(new URL("../bridge-runtime/public/index.html", import.meta.url), "utf8");
  for (const [, keys] of html.matchAll(/ data-i18n(?:-[a-z-]+)?="([^"]+)"/g)) {
    for (const key of keys.split(" ")) {
      if (key !== "-") assert.ok(Object.hasOwn(workbench.dictionaries["zh-CN"], key), key);
    }
  }
  assert.equal(workbench.t("updateAvailable", { version: "1.2.3" }), "发现新版 v1.2.3");
  assert.equal(desktopText("en-US", "restartMessage", { label: "Codex" }), "Codex is running. Close it and continue?");
});

test("locale normalization and browser/desktop preference precedence", () => {
  for (const [input, expected] of [
    ["zh-CN", "zh-CN"], ["zh-TW", "zh-CN"], ["zh-Hant-TW", "zh-CN"], ["en-GB", "en-US"],
    ["en-US", "en-US"], ["ja-JP", "en-US"], [null, "zh-CN"], [42, "zh-CN"], ["<script>", "zh-CN"],
  ]) {
    assert.equal(normalizeLocale(input), expected);
    assert.equal(workbenchI18n().normalizeLocale(input), expected);
  }
  assert.equal(resolveDesktopLocale(null, "ja-JP"), "en-US");
  assert.equal(resolveDesktopLocale("zh-CN", "ja-JP"), "zh-CN");
  assert.equal(resolveDesktopLocale("en-US", "zh-TW"), "en-US");
  const fakeWindow = { navigator: { language: "en-GB" }, localStorage: { getItem: () => "zh-CN" } };
  assert.equal(workbenchI18n(fakeWindow).current(), "zh-CN");
  fakeWindow.localStorage.getItem = () => "invalid";
  assert.equal(workbenchI18n(fakeWindow).current(), "en-US");
  fakeWindow.location = { search: "?workbenchLocale=zh-CN" };
  assert.equal(workbenchI18n(fakeWindow).current(), "zh-CN");
  fakeWindow.parent = fakeWindow;
  assert.equal(workbenchI18n(fakeWindow).current(), "en-US");
});

test("tray rebuilds menu and tooltip and uses the new locale for resident notices", () => {
  class Tray {
    setToolTip(value) { this.tooltip = value; }
    setContextMenu(value) { this.menu = value; }
    on() {}
    displayBalloon(value) { this.balloon = value; }
  }
  const controller = createTrayController({
    TrayCtor: Tray, MenuApi: { buildFromTemplate: template => template },
    nativeImageApi: { createFromDataURL: () => ({ resize() {} }) }, actions: {},
  });
  const labels = () => controller.tray.menu.map(({ label }) => label).filter(Boolean);
  assert.deepEqual(labels(), ["打开壁纸设置", "暂停壁纸", "下一张壁纸", "收藏壁纸", "应用壁纸", "恢复官方外观", "打开本地日志目录", "退出"]);
  controller.setLocale("en-US");
  assert.deepEqual(labels(), ["Open Lumina", "Pause Wallpaper", "Next Wallpaper", "Favorites", "Apply Wallpaper", "Restore Official Appearance", "Open Logs Folder", "Quit"]);
  assert.equal(controller.tray.tooltip, "Lumina Wallpaper Workbench");
  if (process.platform === "win32") {
    controller.showResidentNotice();
    assert.equal(controller.tray.balloon.title, "Lumina is still running");
  }
});

test("tray playback labels, actions, and favorites follow current bridge state", async () => {
  class Tray {
    setToolTip() {}
    setContextMenu(menu) { this.menu = menu; }
    on() {}
  }
  const actions = [];
  const controller = createTrayController({
    TrayCtor: Tray, MenuApi: { buildFromTemplate: template => template },
    nativeImageApi: { createFromDataURL: () => ({ resize() {} }) },
    actions: { setPlaying: playing => actions.push(playing), nextWallpaper: () => actions.push("next"), favorite: id => actions.push(id) },
  });
  const item = label => controller.tray.menu.find(entry => entry.label === label);
  assert.deepEqual(item("收藏壁纸").submenu, [{ label: "暂无收藏", enabled: false }]);
  const favorites = Array.from({ length: 18 }, (_, index) => ({ id: `wallpaper-${index}`, title: `Rain & Light ${index}` }));
  controller.setPlayback({ playing: true, favorites });
  await item("暂停壁纸").click();
  await item("下一张壁纸").click();
  assert.equal(item("收藏壁纸").submenu.length, 15);
  assert.equal(item("收藏壁纸").submenu[0].label, "Rain && Light 0");
  await item("收藏壁纸").submenu[0].click();
  controller.setPlayback({ playing: false, favorites: [] });
  controller.setLocale("en-US");
  await item("Resume Wallpaper").click();
  assert.deepEqual(item("Favorites").submenu, [{ label: "No favorites yet", enabled: false }]);
  assert.deepEqual(actions, [false, "next", "wallpaper-0", true]);
});

test("desktop shell forwards the trusted workbench locale without resetting target controls", async context => {
  const h = await desktopRendererHarness(context);
  const priorStates = h.messages.filter(({ message }) => message.type === "desktop-state").length;
  const frameUrl = h.frame.src;
  h.emitFrom({}, new URL(frameUrl).origin, { type: "workbench-locale", locale: "en-US" });
  h.emit({ type: "workbench-locale", locale: "ja-JP" });
  h.emit({ type: "workbench-locale", locale: "en-US" });
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(h.calls.locale, ["en-US"]);
  assert.equal(h.storage.get(localeKey), "en-US");
  assert.equal(h.snapshot().resolvedLocale, "en-US");
  assert.equal(h.snapshot().feedback, "Select a wallpaper, then click Apply");
  assert.equal(h.messages.filter(({ message }) => message.type === "desktop-state").length, priorStates);
  assert.equal(h.frame.src, frameUrl);
});

test("Electron workbench switches and persists language without changing settings", async context => {
  const profile = await mkdtemp(path.join(os.tmpdir(), "cwb-i18n-"));
  context.after(() => rm(profile, { recursive: true, force: true }));
  const env = { ...process.env };
  delete env.ELECTRON_RUN_AS_NODE;
  const fixture = fileURLToPath(new URL("../test-support/settings-ui-fixture.cjs", import.meta.url));
  const { stdout } = await promisify(execFile)(electron, [fixture, profile, "i18n"], { env, windowsHide: true, timeout: 30_000 });
  const result = stdout.match(/^CWB_I18N (.+)$/m);
  assert.ok(result, stdout);
  const { switched, restored, author, writes } = JSON.parse(result[1]);
  assert.deepEqual(switched.before, {
    lang: "zh-CN", text: ["画面", "玻璃", "播放", "作者", "音乐", "视频"], search: "搜索本机壁纸…",
    fit: "适应", tint: "中性", swatch: "中性 · 22px", paused: "壁纸暂停：窗口被遮挡",
    saved: "设置已保存", pressed: "false", aria: "切换工作台语言", choice: null,
  });
  assert.deepEqual(switched.after, {
    lang: "en-US", text: ["Appearance", "Glass", "Playback", "Author", "Music", "Video"], search: "Search local wallpapers…",
    fit: "Contain", tint: "Neutral", swatch: "Neutral · 22px", paused: "Wallpaper paused: Window covered",
    saved: "Settings saved", pressed: "true", aria: "Switch workbench language", choice: "en-US",
  });
  assert.deepEqual(restored.before, switched.after);
  assert.deepEqual(restored.after, { ...switched.before, choice: "zh-CN" });
  assert.equal(switched.draft, "draft");
  assert.equal(switched.fit, "contain");
  assert.deepEqual(writes, []);

  await context.test("Scene author controls and unsaved drafts survive translation", () => {
    assert.deepEqual(author.switched, {
      before: ["WE 作者属性", "选择文件", "选择目录", "恢复作者默认值"],
      after: ["WE author properties", "Choose file", "Choose folder", "Restore author defaults"],
      count: 16,
      sameNodes: true,
      drafts: { enabled: false, speed: "7", text: "unsaved draft", color: "0.25", style: "1", picture: ["draft.png"], folder: [] },
      saves: 0,
      errors: [],
    });
  });

  await context.test("switching to an image clears the Scene status and still emits the locale change", () => {
    assert.deepEqual(author.afterImage, {
      hidden: true, values: null, status: "", locale: "zh-CN", stored: "zh-CN", events: ["zh-CN"], errors: [],
    });
  });

  await context.test("a failing translation binding does not interrupt later updates or the locale event", () => {
    assert.deepEqual(author.isolatedFailure, {
      following: "Restore author defaults", stored: "en-US", events: ["en-US"],
      errors: ["Failed to refresh workbench translation Error: intentional translation failure"],
    });
  });
});
