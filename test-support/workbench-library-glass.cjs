const assert = require('node:assert/strict');
const { writeFile } = require('node:fs/promises');
const path = require('node:path');
const { app, BrowserWindow } = require('electron');

const profile = process.argv[2];
app.setPath('userData', profile);
app.commandLine.appendSwitch('no-proxy-server');
app.commandLine.appendSwitch('force-device-scale-factor', '1');
app.disableHardwareAcceleration();

const presets = {
  minimal: { liquidGlass: true, glassTint: 'neutral', glassOpacity: 24, glassBlur: 10, glassBorderOpacity: 10, glassSaturation: 115 },
  deep: { liquidGlass: true, glassTint: 'dark', glassOpacity: 64, glassBlur: 22, glassBorderOpacity: 16, glassSaturation: 135 },
  crystal: { liquidGlass: true, glassTint: 'frost', glassOpacity: 52, glassBlur: 26, glassBorderOpacity: 28, glassSaturation: 165 },
};

app.whenReady().then(async () => {
  const { ConfigStore } = await import('../bridge-runtime/src/config-store.mjs');
  const { createMediaServer } = await import('../bridge-runtime/src/media-server.mjs');
  const store = new ConfigStore({ filePath: path.join(profile, 'config.json') });
  await store.load();
  await store.set({
    selectedId: 'p0', effects: { liquidGlass: false, sidebarBlur: false, glassComposer: false },
    library: {
      hiddenIds: ['p69'], allowedRatings: ['everyone'], favoriteIds: ['p67', 'p69', 'p70'],
      pinnedIds: ['p65', 'p66'], lastUsedAtById: { p65: 30, p66: 60, p67: 1000, p68: 900 },
    },
  });
  const image = path.join(profile, 'wallpaper.png');
  await writeFile(image, Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aOZ8AAAAASUVORK5CYII=', 'base64'));
  const titles = { 62: 'alpha', 64: 'broken fixture', 65: 'zulu pin', 66: 'Beta pin', 67: 'aLpHa', 68: 'alpha' };
  const projects = Array.from({ length: 71 }, (_, index) => ({
    id: 'p' + index, title: titles[index] ?? 'Wallpaper ' + String(index).padStart(2, '0'),
    type: [65, 68].includes(index) ? 'video' : 'image', source: 'workshop', rootPath: profile,
    contentRating: index === 70 ? 'mature' : 'everyone',
    mediaPath: index === 64 ? path.join(profile, 'missing.png') : image,
  }));
  const changes = [];
  const server = createMediaServer({ configStore: store, projects, onConfigChange: (config, patch) => {
    changes.push({ config, patch });
    return { hostSync: [{ hostType: 'codex', status: 'updated' }, { hostType: 'antigravity', status: 'updated' }] };
  } });
  await server.start();
  const window = new BrowserWindow({
    width: 1040, height: 700, useContentSize: true, frame: false, show: false,
    webPreferences: { offscreen: true, sandbox: true, backgroundThrottling: false },
  });
  const evaluate = (fn, ...args) => window.webContents.executeJavaScript(`(${fn})(...${JSON.stringify(args)})`);
  try {
    const url = new URL(server.baseUrl);
    url.searchParams.set('workbenchLocale', 'zh-CN');
    await window.loadURL(url.href);
    await evaluate(installHelpers);
    assert.deepEqual(await evaluate(async () => {
      const { $, ids, wait } = window.wave2;
      await wait(() => $('.wallpaper-card[data-id="p0"][aria-selected="true"]') && !$('[data-library-flag]').disabled);
      return [ids().length, ids().slice(0, 3), ids().includes('p67')];
    }), [60, ['p65', 'p66', 'p0'], false]);
    assert.deepEqual(await evaluate(() => {
      const { $, ids, sort } = window.wave2;
      $('#favoritesFilter').click();
      const favorites = ids();
      $('[data-filter="video"]').click();
      const combination = [ids(), $('#favoritesFilter').getAttribute('aria-pressed')];
      $('[data-filter="all"]').click();
      $('#favoritesFilter').click();
      const recent = sort('recent').slice(0, 4);
      const name = sort('name').slice(0, 5);
      const type = sort('type').slice(0, 4);
      sort('name');
      return { favorites, combination, recent, name, type };
    }), {
      favorites: ['p67'], combination: [[], 'true'], recent: ['p66', 'p65', 'p67', 'p68'],
      name: ['p66', 'p65', 'p62', 'p67', 'p68'], type: ['p66', 'p65', 'p62', 'p67'],
    });
    assert.deepEqual(await evaluate(async () => {
      const { $, ids, flag, wait } = window.wave2;
      flag('p62', 'favorite').focus();
      flag('p62', 'favorite').click();
      await wait(() => flag('p62', 'favorite').getAttribute('aria-pressed') === 'true');
      const focused = document.activeElement === flag('p62', 'favorite');
      flag('p62', 'pinned').click();
      await wait(() => flag('p62', 'pinned').getAttribute('aria-pressed') === 'true');
      return [ids().slice(0, 3), $('.wallpaper-card[aria-selected="true"]').dataset.id, focused];
    }), [['p62', 'p66', 'p65'], 'p0', true]);
    assert.equal(changes.length, 0);
    assert.equal(store.get().selectedId, 'p0');
    assert.ok(store.get().library.favoriteIds.includes('p62'));
    assert.ok(store.get().library.pinnedIds.includes('p62'));

    assert.equal(await evaluate(async () => {
      const { $, sort } = window.wave2;
      sort('recent');
      $('.wallpaper-card[data-id="p67"]').click();
      await window.__cwbWallpaperSelection.promise;
      return window.__cwbWallpaperSelection.error;
    }), null);
    assert.equal(changes.length, 1);
    assert.equal(store.get().selectedId, 'p67');
    assert.ok(store.get().library.lastUsedAtById.p67 > 1000);
    assert.equal(await evaluate(async () => {
      const { $, change } = window.wave2;
      change('#searchInput', 'broken fixture', 'input');
      $('.wallpaper-card[data-id="p64"]').click();
      await window.__cwbWallpaperSelection.promise;
      return window.__cwbWallpaperSelection.error;
    }), 'selectionBeforeApply');
    assert.equal(changes.length, 1);
    assert.equal(store.get().selectedId, 'p67');
    assert.equal(store.get().library.lastUsedAtById.p64, undefined);

    window.webContents.debugger.attach();
    await window.webContents.debugger.sendCommand('Emulation.setEmulatedMedia', {
      features: [{ name: 'prefers-reduced-motion', value: 'reduce' }],
    });
    await window.loadURL(url.href);
    assert.equal(await evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches), true);
    await evaluate(installHelpers);
    assert.deepEqual(await evaluate(async () => {
      const { $, ids, wait } = window.wave2;
      await wait(() => !$('[data-glass-style]').disabled && ids().length === 60);
      return [$('#librarySort').value, ids().slice(0, 4)];
    }), ['recent', ['p66', 'p65', 'p62', 'p67']]);

    let layouts = 0;
    let presetSaves = 0;
    for (const [width, height] of [[1040, 700], [1440, 900]]) {
      window.setContentSize(width, height);
      for (const locale of ['zh-CN', 'en-US']) {
        for (const theme of ['dark', 'light']) {
          const context = `${width}×${height} ${locale} ${theme}`;
          const layout = await evaluate(verifyLayout, locale, theme);
          assert.deepEqual(layout.viewport, [width, height], context);
          assert.deepEqual(layout.copy, locale === 'zh-CN'
            ? ['收藏', '壁纸排序', '默认', '最近使用', '名称', '类型', '收藏「aLpHa」', '置顶「aLpHa」', '极简透明', '深邃磨砂', '冰霜通透']
            : ['Favorites', 'Sort wallpapers', 'Default', 'Recent', 'Name', 'Type', 'Favorite “aLpHa”', 'Pin “aLpHa”', 'Minimal Clear', 'Deep Frosted', 'Frost Crystal'], context);
          assert.equal(layout.theme, theme, context);
          assert.deepEqual(layout.overflow, [], context);
          layouts++;
          for (const [name, expected] of Object.entries(presets)) {
            const before = changes.length;
            const result = await evaluate(applyStyle, name, Object.keys(expected));
            assert.deepEqual(result.effects, expected, context);
            assert.deepEqual(result.pressed, [name], context);
            assert.equal(result.tint, expected.glassTint, context);
            assert.deepEqual(result.readouts, [`${expected.glassOpacity}%`, `${expected.glassBlur}px`,
              `${expected.glassBorderOpacity}%`, `${expected.glassSaturation}%`], context);
            assert.equal(result.visibility, 'visible', context);
            assert.equal(result.transitionDuration, '0s', context);
            assert.match(result.backdrop, new RegExp(`blur\\(${expected.glassBlur}px\\) saturate\\(${expected.glassSaturation / 100}\\)`));
            assert.ok(result.swatch.endsWith(` · ${expected.glassBlur}px`), context);
            assert.equal(changes.length, before + 1, context);
            const { config, patch } = changes.at(-1);
            for (const [key, value] of Object.entries(expected)) {
              assert.equal(patch.effects[key], value, context);
              assert.equal(config.effects[key], value, context);
            }
            assert.equal(config.effects.sidebarBlur, false, context);
            assert.equal(config.effects.glassComposer, false, context);
            assert.equal(config.selectedId, 'p67', context);
            presetSaves++;
          }
          assert.deepEqual(await evaluate(async () => {
            const { $, $$, change, saved } = window.wave2;
            change('#glassBlurRange', '27', 'input');
            const afterSlider = $$('[data-glass-style][aria-pressed="true"]').length;
            await saved();
            $('[data-glass-style="crystal"]').click();
            await saved();
            $('input[name="glassTintSelect"][value="neutral"]').click();
            const afterTint = $$('[data-glass-style][aria-pressed="true"]').length;
            await saved();
            return [afterSlider, afterTint];
          }), [0, 0], context);
        }
      }
    }
    process.stdout.write(`CWB_LIBRARY_GLASS ${layouts} layouts, ${presetSaves} preset saves\n`);
  } finally {
    window.destroy();
    await server.close();
  }
  app.quit();
}).catch(error => { console.error(error); app.exit(1); });

function installHelpers() {
  const $ = selector => document.querySelector(selector);
  const $$ = selector => [...document.querySelectorAll(selector)];
  const wait = async predicate => {
    const deadline = Date.now() + 5000;
    while (!predicate()) {
      if (Date.now() >= deadline) throw Error('Workbench update timed out');
      await new Promise(resolve => setTimeout(resolve, 20));
    }
  };
  const ids = () => $$('.wallpaper-card').map(card => card.dataset.id);
  const flag = (id, action) => $(`.wallpaper-entry:has([data-id="${id}"]) [data-library-flag="${action}"]`);
  const change = (selector, value, event = 'change') => {
    const input = $(selector);
    input.value = value;
    input.dispatchEvent(new Event(event, { bubbles: true }));
  };
  const sort = mode => { change('#librarySort', mode); return ids(); };
  const saved = async () => {
    await wait(() => !$('#saveIndicator').classList.contains('is-saving'));
    if ($('#saveIndicator').classList.contains('is-error')) throw Error('Workbench save failed');
  };
  window.wave2 = { $, $$, wait, ids, flag, change, sort, saved };
}

async function verifyLayout(locale, theme) {
  const { $, $$, flag } = window.wave2;
  window.cwbWorkbenchI18n.choose(locale);
  $(`[data-theme-choice="${theme}"]`).click();
  $('[data-settings-tab-trigger="glass"]').click();
  await new Promise(requestAnimationFrame);
  const inside = (element, container) => {
    const rect = element.getBoundingClientRect();
    const outer = container.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0 && rect.left >= outer.left - 1 && rect.right <= outer.right + 1
      && rect.top >= outer.top - 1 && rect.bottom <= outer.bottom + 1
      && rect.left >= -1 && rect.right <= innerWidth + 1;
  };
  const checks = [
    ...['#favoritesFilter', '#librarySort'].map(selector => [$(selector), $('.library')]),
    ...$$('.wallpaper-card-actions button').map(node => [node, node.closest('.wallpaper-entry').querySelector('.wallpaper-card__preview')]),
    ...$$('[data-glass-style]').map(node => [node, $('.settings')]),
  ];
  const overflow = checks
    .filter(([node, boundary]) => !inside(node, boundary) || node.scrollWidth > node.clientWidth + 1)
    .map(([node]) => node.id || node.dataset.libraryFlag || node.dataset.glassStyle);
  for (const panel of [document.documentElement, $('.library'), $('.settings'), $('#wallpaperList')]) {
    if (panel.scrollWidth > panel.clientWidth + 1) overflow.push(panel.className || 'document');
  }
  return {
    viewport: [innerWidth, innerHeight], theme: document.documentElement.dataset.workbenchTheme, overflow,
    copy: [$('#favoritesFilter [data-i18n]').textContent, $('#librarySort').getAttribute('aria-label'),
      ...$$('#librarySort option').map(node => node.textContent),
      flag('p67', 'favorite').getAttribute('aria-label'), flag('p67', 'pinned').title,
      ...$$('[data-glass-style]').map(node => node.textContent)],
  };
}

async function applyStyle(name, keys) {
  const { $, $$, saved } = window.wave2;
  $(`[data-glass-style="${name}"]`).click();
  await saved();
  const from = key => {
    const control = $(`[data-effect="${key}"]`);
    return control.type === 'checkbox' ? control.checked : control.type === 'range' ? Number(control.value) : control.value;
  };
  const swatch = getComputedStyle($('.glass-swatch-pill'));
  return {
    effects: Object.fromEntries(keys.map(key => [key, from(key)])),
    pressed: $$('[data-glass-style][aria-pressed="true"]').map(node => node.dataset.glassStyle),
    tint: $('input[name="glassTintSelect"]:checked').value,
    readouts: $$('[data-glass-value]').map(output => output.value),
    visibility: swatch.visibility, transitionDuration: swatch.transitionDuration,
    backdrop: swatch.backdropFilter, swatch: $('#glassSwatchStatus').value,
  };
}
