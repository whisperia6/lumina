const { app, BrowserWindow, protocol, session } = require('electron');
const { readFile } = require('node:fs/promises');
const path = require('node:path');
const { Readable } = require('node:stream');

app.setPath('userData', process.argv[2]);
app.commandLine.appendSwitch('lang', 'zh-CN');
app.disableHardwareAcceleration();

const geometry = process.argv[3] === 'geometry';
const wave1 = process.argv[3] === 'wave1';
if (geometry || wave1) protocol.registerSchemesAsPrivileged([
  { scheme: 'cwb-desktop', privileges: { standard: true, secure: true } },
]);

app.whenReady().then(async () => {
  let config = { effects: { fit: 'contain', glassTint: 'neutral', glassBlur: 22 } };
  const writes = [];
  let releaseConfig;
  const configPending = new Promise(resolve => { releaseConfig = resolve; });
  const sceneSaved = Promise.withResolvers();
  let saveRequested = false;
  let retryRequested = false;
  const sceneProjects = ['scene-a', 'scene-b', 'broken'].map(id =>
    ({ id, title: id, type: 'scene', scenePreviewAvailable: true, eligible: true, contentRating: 'everyone' }));
  const hostSync = [{ hostType: 'codex', status: 'updated' }, { hostType: 'antigravity', status: 'failed' }];
  const publicDir = path.resolve(__dirname, '../bridge-runtime/public');
  let library;
  if (wave1) {
    const { AssetLibrary } = await import('../bridge-runtime/src/asset-library.mjs');
    const { ConfigStore } = await import('../bridge-runtime/src/config-store.mjs');
    const store = new ConfigStore({ filePath: path.join(process.argv[2], 'import-fixture.json') });
    await store.load();
    library = new AssetLibrary({ configStore: store });
  }
  await session.defaultSession.protocol.handle('http', async request => {
    const pathname = new URL(request.url).pathname;
    if (pathname.startsWith('/api/')) {
      if (wave1) {
        if (pathname === '/api/inventory') return Response.json({ projects: sceneProjects });
        if (pathname === '/api/action') {
          retryRequested = (await request.json()).action === 'retry-engine';
          return Response.json({ ok: true });
        }
        if (pathname === '/api/config' && request.method === 'POST') {
          const body = await request.json();
          writes.push(body);
          if (body.selectedId === 'scene-b' && !saveRequested) {
            saveRequested = true;
            await sceneSaved.promise;
          }
          config = { ...config, ...body };
          return Response.json({ config, hostSync });
        }
        if (pathname === '/api/library/jobs') {
          return Response.json({ job: library.beginImport(await request.json()) }, { status: 202 });
        }
        const jobPath = /^\/api\/library\/jobs\/([a-f0-9-]+)(?:\/(content|cancel))?$/.exec(pathname);
        if (jobPath) {
          const [, id, action] = jobPath;
          const job = action === 'content' ? await library.upload(id, Readable.fromWeb(request.body))
            : action === 'cancel' ? library.cancel(id) : library.getJob(id);
          return Response.json({ job });
        }
        if (pathname.startsWith('/api/author-properties/')) return Response.json({}, { status: 404 });
      }
      if (geometry && pathname === '/api/config' && request.method === 'GET') {
        await configPending;
        return Response.json({ config, defaults: { fit: 'cover' } });
      }
      if (geometry && pathname === '/api/cache') return Response.json({ busy: false });
      if (pathname === '/api/config' && request.method === 'POST') {
        config = await request.json();
        writes.push(config);
      }
      if (pathname === '/api/media') return Response.json({
        power: {}, occluded: true, sources: {}, commands: [], lyric: {}, inputs: [],
      });
      return Response.json({ config, projects: [], power: {} });
    }
    const file = pathname === '/' ? 'index.html' : pathname.slice(1);
    if (wave1 && file === 'workbench-scene-preview.js') {
      return new Response(`(${mockScenePreview.toString()})()`, { headers: { 'content-type': 'text/javascript' } });
    }
    if (path.basename(file) !== file) return new Response(null, { status: 404 });
    const type = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript' }[path.extname(file)];
    if (!type) return new Response(null, { status: 404 });
    const body = await readFile(path.join(publicDir, file)).catch(() => null);
    return new Response(body, { status: body ? 200 : 404, headers: { 'content-type': type + '; charset=utf-8' } });
  });

  const window = new BrowserWindow({ width: 1024, height: 768, show: false, webPreferences: {
    offscreen: true, sandbox: true, backgroundThrottling: false,
  } });
  if (wave1) {
    const proof = await verifyWave1(window, { sceneSaved, saveRequested: () => saveRequested, retryRequested: () => retryRequested });
    await library.close();
    process.stdout.write('CWB_WAVE1 ' + JSON.stringify({ ...proof, writes }) + '\n');
    window.destroy();
    app.quit();
    return;
  }
  if (geometry) {
    const results = await verifyEmbeddedGeometry(window, releaseConfig);
    process.stdout.write('CWB_GEOMETRY ' + JSON.stringify(results) + '\n');
    window.destroy();
    app.quit();
    return;
  }
  await window.loadURL('http://lumina-fixture.test/');
  if (process.argv[3] === 'i18n') {
    const switched = await window.webContents.executeJavaScript(`(${verifyLocale.toString()})('en-US')`);
    await window.loadURL('http://lumina-fixture.test/');
    const restored = await window.webContents.executeJavaScript(`(${verifyLocale.toString()})('zh-CN')`);
    const author = await window.webContents.executeJavaScript(`(${verifyAuthorLocale.toString()})()`);
    process.stdout.write('CWB_I18N ' + JSON.stringify({ switched, restored, author, writes }) + '\n');
    window.destroy();
    app.quit();
    return;
  }
  const proof = await window.webContents.executeJavaScript(`(${verifySettings.toString()})()`);
  process.stdout.write('CWB_SETTINGS_UI ' + JSON.stringify({ ...proof, writes }) + '\n');
  window.destroy();
  app.quit();
}).catch(error => { console.error(error); app.exit(1); });

function mockScenePreview() {
  const slots = window.wave1Slots = new Map();
  window.cwbScenePreview = {
    createScenePreviewSlot({ node, project }) {
      const gate = Promise.withResolvers();
      if (slots.has(project.id)) gate.resolve();
      slots.set(project.id, gate);
      return {
        node, kind: 'Scene', projectId: project.id, canonicalId: 'backgroundScene', ready: gate.promise,
        activate() {}, retire() {}, release() { node.remove(); },
      };
    },
    switchScenePreviewFallback: async () => ({ ok: false }),
  };
}

async function verifyWave1(window, { sceneSaved, saveRequested, retryRequested }) {
  const origin = 'http://127.0.0.1';
  await session.defaultSession.protocol.handle('cwb-desktop', () => new Response(`
    <!doctype html><script>
      window.results = {};
      window.flush = requestId => document.querySelector('iframe').contentWindow.postMessage(
        { channel: 'cwb-control', action: 'flush-config', requestId }, ${JSON.stringify(origin)});
      window.addEventListener('message', event => {
        if (event.origin === ${JSON.stringify(origin)} && event.data.type === 'flush-complete')
          window.results[event.data.requestId] = event.data;
      });
    </script><iframe src="${origin}/?workbenchLocale=zh-CN"></iframe>`,
  { headers: { 'content-type': 'text/html; charset=utf-8' } }));
  await window.loadURL('cwb-desktop://shell/');
  const frame = window.webContents.mainFrame.frames[0];
  const evaluate = code => frame.executeJavaScript(code);
  const parent = code => window.webContents.executeJavaScript(code);
  const wait = async (condition) => {
    const deadline = Date.now() + 5000;
    while (Date.now() < deadline) {
      if (await condition()) return;
      await new Promise(resolve => setTimeout(resolve, 30));
    }
    throw Error('Timed out waiting for Wave 1 UI condition: ' + condition);
  };
  const select = id => evaluate(`document.querySelector('.wallpaper-card[data-id="${id}"]').click()`);
  await wait(() => evaluate("document.querySelector('#connectionStatus').dataset.state === 'connected'"));
  await select('scene-a');
  await parent("flush('slow')");
  await new Promise(resolve => setTimeout(resolve, 450));
  const duringPreview = await parent("Boolean(results.slow)");
  await select('scene-b');
  await evaluate("wave1Slots.get('scene-b').resolve()");
  await wait(saveRequested);
  const duringSave = await parent("Boolean(results.slow)");
  sceneSaved.resolve();
  await wait(() => parent("Boolean(results.slow)"));
  const selection = await parent("results.slow");
  const warning = () => evaluate("document.querySelector('.toast.is-warning')?.textContent");
  const warningZh = await warning();
  await evaluate("cwbWorkbenchI18n.choose('en-US')");
  const warningEn = await warning();

  await select('broken');
  await evaluate("wave1Slots.get('broken').reject(new Error('broken fixture'))");
  await parent("flush('failed')");
  await wait(() => parent("Boolean(results.failed)"));
  const failure = await parent("results.failed");

  // Simulate desktop injection, then run the normal library reload against
  // persisted config alone. Retry Scene must still reach the injected host.
  await evaluate(`window.dispatchEvent(new CustomEvent('cwb-desktop-injection-change', {
    detail: { injected: true, hostNames: ['Codex'] }
  })); const rating = document.querySelector('.asset-rating'); rating.value = 'everyone';
  rating.dispatchEvent(new Event('change', { bubbles: true }));`);
  await wait(() => evaluate("document.querySelector('#saveIndicator').textContent.includes('Library settings saved')"));
  await evaluate("document.querySelector('#engineRetryButton').click()");
  await wait(retryRequested);
  await evaluate(`cwbWorkbenchI18n.choose('zh-CN'); const transfer = new DataTransfer();
    transfer.items.add(new File(['x'], 'fixture.png'));
    const input = document.querySelector('#importWallpapersInput'); input.files = transfer.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));`);
  await wait(() => evaluate("!document.querySelector('#errorBanner').hidden"));
  const banner = () => evaluate("['#errorTitle', '#errorMessage'].map(selector => document.querySelector(selector).textContent)");
  const task = () => evaluate("document.querySelector('#assetTaskText').textContent");
  const bannerZh = await banner();
  const taskZh = await task();
  await evaluate("cwbWorkbenchI18n.choose('en-US')");
  return { duringPreview, duringSave, selection, failure, warningZh, warningEn,
    bannerZh, bannerEn: await banner(), taskZh, taskEn: await task(), retryRequested: retryRequested() };
}

async function verifyEmbeddedGeometry(window, releaseConfig) {
  const origin = 'http://lumina-fixture.test';
  await session.defaultSession.protocol.handle('cwb-desktop', () => new Response(`
    <!doctype html><style>body{margin:0}iframe{display:block;width:100vw;height:100vh;border:0}</style>
    <script>
      window.startupWrites = [];
      const startup = { launchAtLogin: false, shortcuts: { nextWallpaper: '' }, hotkeyStatus: 'idle' };
      const desktop = {
        installations: [{ id: 'fixture', hostType: 'antigravity', label: 'Antigravity 安装目标',
          englishLabel: 'Antigravity Desktop (additional installation)', version: '1.234.567', isRunning: true }],
        selectedId: 'fixture', port: 9336, adaptive: true,
        feedback: 'Select a wallpaper and click Apply to update the target application.', desktopStartup: startup,
      };
      window.addEventListener('message', event => {
        const { source, origin, data } = event;
        if (origin !== ${JSON.stringify(origin)} || source !== document.querySelector('iframe').contentWindow
            || data?.channel !== 'cwb-control') return;
        const send = (type, fields) => source.postMessage({ channel: 'cwb-control', type, ...fields }, origin);
        if (data.type === 'ready') {
          send('desktop-state', { state: desktop });
          send('update-state', { state: { updateAvailable: true, version: '1.5.0' } });
        }
        if (data.type === 'desktop-request' && data.action === 'set-startup-settings') {
          const patch = data.payload;
          window.startupWrites.push(patch);
          if (typeof patch.launchAtLogin === 'boolean') startup.launchAtLogin = patch.launchAtLogin;
          if (typeof patch.nextWallpaper === 'string') {
            startup.shortcuts.nextWallpaper = patch.nextWallpaper;
            startup.hotkeyStatus = patch.nextWallpaper.endsWith('Right') ? 'conflict' : patch.nextWallpaper ? 'active' : 'idle';
          }
          send('desktop-state', { state: desktop });
          send('desktop-response', { requestId: data.requestId, result: { ok: true } });
        }
      });
    </script>
    <iframe src="${origin}/?workbenchLocale=zh-CN"></iframe>
  `, { headers: { 'content-type': 'text/html; charset=utf-8' } }));
  await window.loadURL('cwb-desktop://shell/');
  const frame = window.webContents.mainFrame.frames[0];
  const evaluate = script => frame.executeJavaScript(script);
  const numbers = `Object.fromEntries(['playbackRate', 'volume', 'positionX', 'positionY', 'zoom', 'contrast', 'opacity', 'transitionDuration'].map(key => {
    const number = document.getElementById(key + 'Number');
    const range = document.querySelector('input[type="range"][data-effect="' + number.dataset.effect + '"]');
    return [key, [number.value, range.value]];
  }))`;
  const initialNumbers = await evaluate(numbers);
  releaseConfig();
  const layouts = [];
  for (const [width, height] of [[1040, 700], [1440, 900]]) {
    window.setContentSize(width, height);
    // Set the frame viewport in CSS pixels even when Windows rounds the native window size.
    await window.webContents.executeJavaScript(`Object.assign(document.querySelector('iframe').style,
      { width: '${width}px', height: '${height}px' }); void 0;`);
    await evaluate(`new Promise((resolve, reject) => {
      const ready = () => innerWidth === ${width} && innerHeight === ${height}
        && !document.querySelector('#desktopUpdatePill').hidden
        && document.querySelector('#connectionStatus').dataset.state === 'connected';
      const deadline = performance.now() + 5000;
      const check = () => {
        if (ready()) return resolve();
        if (performance.now() < deadline) return setTimeout(check, 20);
        reject(new Error(JSON.stringify({ width: innerWidth, height: innerHeight,
          updateHidden: document.querySelector('#desktopUpdatePill').hidden,
          embedded: document.documentElement.dataset.cwbDesktopEmbedded,
          connection: document.querySelector('#connectionStatus').dataset.state })));
      };
      check();
    })`);
    for (const locale of ['zh-CN', 'en-US']) {
      for (const theme of ['dark', 'light']) {
        layouts.push(await evaluate(`(${measureLayout.toString()})(${JSON.stringify(locale)}, ${JSON.stringify(theme)})`));
      }
    }
  }
  const startup = await evaluate(`(${verifyStartupSettings.toString()})()`);
  startup.writes = await window.webContents.executeJavaScript('window.startupWrites');
  return { initialNumbers, loadedNumbers: await evaluate(numbers), layouts, startup };
}

async function verifyStartupSettings() {
  const toggle = document.querySelector('#launchAtLoginToggle');
  const select = document.querySelector('#nextWallpaperHotkeySelect');
  const status = document.querySelector('#nextWallpaperHotkeyStatus');
  const wait = async () => {
    const deadline = performance.now() + 2000;
    while (select.disabled && performance.now() < deadline) await new Promise(resolve => setTimeout(resolve, 10));
    if (select.disabled) throw new Error('Startup settings save timed out');
  };
  const choose = async value => {
    select.value = value;
    select.dispatchEvent(new Event('change', { bubbles: true }));
    await wait();
    return status.textContent;
  };
  toggle.click();
  await wait();
  const active = await choose('CommandOrControl+Alt+N');
  const conflict = await choose('CommandOrControl+Alt+Right');
  window.cwbWorkbenchI18n.choose('zh-CN');
  const conflictZh = status.textContent;
  const idle = await choose('');
  return { checked: toggle.checked, active, conflict, conflictZh, idle };
}

function measureLayout(locale, theme) {
  const $ = selector => document.querySelector(selector);
  const rect = node => node.getBoundingClientRect();
  const visible = node => node.getClientRects().length > 0;
  const fits = (inner, outer) => inner.left >= outer.left && inner.right <= outer.right;
  const overflow = node => node.scrollWidth > node.clientWidth;
  const textBounds = node => {
    const range = document.createRange();
    range.selectNodeContents(node);
    return range;
  };
  const singleLine = node => {
    const lines = textBounds(node).getClientRects();
    return lines.length === 1 && fits(lines[0], rect(node));
  };
  const tab = name => $(`[data-settings-tab-trigger="${name}"]`).click();
  window.cwbWorkbenchI18n.choose(locale);
  $(`[data-theme-choice="${theme}"]`).click();
  tab('appearance');
  const buttons = [...document.querySelectorAll('#settingsTabs button')];
  const overlappedTabs = buttons.filter(button => {
    const text = button.firstChild;
    const range = document.createRange();
    range.selectNodeContents(text);
    return overflow(button) || !fits(range.getBoundingClientRect(), rect(button));
  }).map(button => button.id);
  const tabRows = new Set(buttons.map(button => rect(button).top)).size;
  const heading = $('.settings-header h2'), importButton = $('#importWallpapersButton');
  const singleLineControls = singleLine(heading) && singleLine(importButton)
    && rect(heading).right <= rect($('.settings-header-actions')).left
    && rect(importButton).right <= rect($('.library-actions__right')).left;
  const targetBar = $('#desktopTargetBar'), pill = $('#desktopUpdatePill'), dismiss = $('#desktopDismissUpdate');
  const targetBarFits = !overflow(targetBar) && visible(dismiss) && fits(rect(dismiss), rect(pill))
    && fits(rect(pill), rect(targetBar)) && rect(pill).right <= innerWidth;
  const targetLabels = ['#desktopApplyButton', '#desktopRestoreButton'].map(selector => {
    const button = $(selector);
    return [button.textContent.trim(), button.title, button.getAttribute('aria-label')];
  });

  const welcome = $('#welcomeCard'), overlay = $('#codexOverlayPreview');
  const welcomeInitiallyVisible = visible(welcome);
  $('[data-preview-mode="codex"]').click();
  const composer = rect($('.codex-overlay__composer'));
  const messages = rect($('.codex-overlay__messages'));
  const bubbles = [...document.querySelectorAll('.codex-overlay__bubble')];
  const overlayFits = visible(overlay) && !visible(welcome) && fits(composer, rect(overlay))
    && composer.bottom <= rect(overlay).bottom && composer.top >= messages.bottom
    && bubbles.every(bubble => fits(rect(bubble), messages) && rect(bubble).bottom <= messages.bottom);
  const overlaySidebarVisible = visible($('.codex-overlay__sidebar'));
  $('[data-preview-mode="pure"]').click();
  const welcomeRestored = visible(welcome) && !visible(overlay);

  const noteTabs = [];
  for (const button of buttons) {
    button.click();
    if (visible($('.settings-note'))) noteTabs.push(button.dataset.settingsTabTrigger);
  }
  const cacheStatus = $('#cacheDirectoryStatus').textContent;
  const videoCard = visible($('#videoFpsCap')) && !$('#videoOptimizationPanel > summary');
  tab('music');
  const musicCard = visible($('[data-media="captureAudio"]')) && !$('#systemMediaPanel > summary');
  tab('playback');
  const tile = $('#pauseWhenOccludedInput').closest('label');
  const grid = rect(tile.parentElement);
  const fullWidthTile = rect(tile).left === grid.left && rect(tile).right === grid.right;
  const startup = $('#desktopStartupCard');
  startup.scrollIntoView({ block: 'center', inline: 'nearest' });
  const startupBounds = rect(startup);
  const startupFits = visible(startup) && !overflow(startup) && startupBounds.top >= 0 && startupBounds.bottom <= innerHeight
    && [...startup.children].every(node => !overflow(node) && fits(rect(node), startupBounds));
  const startupCopy = ['#desktopStartupTitle', '#desktopStartupCard label span', '.desktop-hotkey-field span', '#nextWallpaperHotkeyStatus']
    .map(selector => $(selector).textContent.trim());
  return {
    viewport: [innerWidth, innerHeight],
    locale: document.documentElement.lang,
    theme: document.documentElement.dataset.workbenchTheme,
    targetBarFits, targetLabels, overlappedTabs, tabRows, singleLineControls, welcomeInitiallyVisible, overlayFits, overlaySidebarVisible,
    welcomeRestored, fullWidthTile, cacheStatus, noteTabs, videoCard, musicCard, startupFits, startupCopy,
    compactChrome: rect($('.topbar')).height < 56 && parseFloat(getComputedStyle($('.preview-stage-bar')).top) < 14,
    previewBadge: Boolean($('.version-tag')),
  };
}

async function verifyLocale(next) {
  const $ = selector => document.querySelector(selector);
  const toggle = $('#workbenchLocaleToggle');
  for (let frame = 0; frame < 120; frame++) {
    if ($('#glassSwatchStatus').value.endsWith('22px') && $('#playbackPolicyStatus').textContent) break;
    await new Promise(requestAnimationFrame);
  }
  const snapshot = () => ({
    lang: document.documentElement.lang,
    text: [...document.querySelectorAll('[role="tab"]')].map(node => node.textContent.trim()),
    search: $('#searchInput').placeholder,
    fit: $('input[name="fitSelect"][value="contain"] + span').textContent,
    tint: $('#glassTintSelect').selectedOptions[0].textContent,
    swatch: $('#glassSwatchStatus').value,
    paused: $('#playbackPolicyStatus').textContent,
    saved: $('#saveIndicator').textContent.trim(),
    pressed: toggle.getAttribute('aria-pressed'),
    aria: toggle.getAttribute('aria-label'),
    choice: localStorage.getItem('lumina.workbench.locale'),
  });
  const before = snapshot();
  $('#searchInput').value = 'draft';
  toggle.click();
  if (document.documentElement.lang !== next) throw Error('Language toggle did not update lang');
  const after = snapshot();
  return { before, after, draft: $('#searchInput').value, fit: $('#fitSelect').value };
}

async function verifyAuthorLocale() {
  const root = document.querySelector('#authorPropertiesPanel');
  const i18n = window.cwbWorkbenchI18n;
  const schema = {
    enabled: { type: 'bool', label: 'Enabled' },
    speed: { type: 'slider', label: 'Speed', min: 0, max: 10, integer: true },
    text: { type: 'textinput', label: 'Caption' },
    color: { type: 'color', label: 'Color' },
    style: { type: 'combo', label: 'Style', options: [{ label: 'A', value: 'a' }, { label: 'B', value: 'b' }] },
    picture: { type: 'file', label: 'Picture', extensions: ['.png'] },
    folder: { type: 'directory', label: 'Folder', extensions: ['.png'] },
  };
  const values = { enabled: true, speed: 3, text: 'confirmed', color: '0 0.5 1', style: 'a', picture: '', folder: '' };
  const saves = [];
  const panel = cwbAuthorProperties.createAuthorPropertiesPanel({
    root,
    fetchState: async id => ({ id, revision: 1, schema, values }),
    saveState: async (...args) => { saves.push(args); },
    uploadFile: async () => {},
    uploadDirectory: async () => {},
  });
  await panel.select({ id: 'scene-fixture', type: 'scene' });
  const control = key => root.querySelector(`[data-author-property="${key}"] input, [data-author-property="${key}"] select`);
  const labels = () => [...root.querySelectorAll('summary, [data-author-reset], .localized-file-picker b')].map(node => node.textContent);
  const controls = () => [...root.querySelectorAll('input, select, option, button')];
  control('text').value = 'unsaved draft';
  control('text').dispatchEvent(new Event('input', { bubbles: true }));
  control('speed').value = '7';
  control('enabled').checked = false;
  control('color').value = '0.25';
  control('style').value = '1';
  const transfer = new DataTransfer();
  transfer.items.add(new File(['draft'], 'draft.png', { type: 'image/png' }));
  control('picture').files = transfer.files;

  const before = labels();
  const originalControls = controls();
  const events = [];
  const errors = [];
  window.addEventListener('cwb-workbench-locale-change', ({ detail }) => events.push(detail.locale));
  const originalError = console.error;
  console.error = (...args) => errors.push(args.map(String).join(' '));
  try {
    i18n.choose('en-US');
    const translatedControls = controls();
    const drafts = Object.fromEntries(Object.keys(schema).map(key => {
      const node = control(key);
      return [key, node?.type === 'checkbox' ? node.checked : node?.files ? Array.from(node.files, file => file.name) : node?.value];
    }));
    const switched = {
      before, after: labels(), count: translatedControls.length,
      sameNodes: originalControls.every((node, index) => node === translatedControls[index]),
      drafts, saves: saves.length, errors: errors.splice(0),
    };

    await panel.select({ id: 'image-fixture', type: 'image' });
    events.length = 0;
    i18n.choose('zh-CN');
    const afterImage = {
      hidden: root.hidden, values: panel.status().values, status: root.querySelector('p').textContent,
      locale: i18n.current(), stored: localStorage.getItem('lumina.workbench.locale'),
      events: events.splice(0), errors: errors.splice(0),
    };

    const failing = document.createElement('span');
    const following = document.createElement('span');
    root.append(failing, following);
    i18n.paint(failing, 'textContent', () => {
      if (i18n.current() === 'en-US') throw Error('intentional translation failure');
      return '';
    });
    i18n.paint(following, 'textContent', () => i18n.t('authorReset'));
    i18n.choose('en-US');
    const isolatedFailure = {
      following: following.textContent, stored: localStorage.getItem('lumina.workbench.locale'), events, errors,
    };
    return { switched, afterImage, isolatedFailure };
  } finally {
    console.error = originalError;
  }
}

async function verifySettings() {
  const noTransition = document.createElement('style');
  noTransition.textContent = '*, *::before, *::after { transition: none !important; animation: none !important; }';
  document.head.append(noTransition);
  const $ = selector => document.querySelector(selector);
  const $$ = selector => [...document.querySelectorAll(selector)];
  const activeTab = () => $('[role="tab"][aria-selected="true"]').dataset.settingsTabTrigger;
  const tab = name => $(`[data-settings-tab-trigger="${name}"]`);
  const change = (selector, value, type = 'change') => {
    const input = $(selector);
    input.value = value;
    input.dispatchEvent(new Event(type, { bubbles: true }));
  };
  const picked = id => $(`input[name="${id}"]:checked`)?.value;
  const choose = (id, value) => $(`input[name="${id}"][value="${value}"]`).click();
  const swatch = () => {
    const style = getComputedStyle($('.glass-swatch-pill'));
    return { text: $('#glassSwatchStatus').value, background: style.backgroundColor, border: style.borderColor,
      filter: style.backdropFilter, visibility: style.visibility };
  };
  const waitFor = async selector => {
    for (let attempt = 0; attempt < 120; attempt++) {
      if ($(selector)) return;
      await new Promise(requestAnimationFrame);
    }
    throw Error('Timed out waiting for ' + selector);
  };
  await waitFor('input[name="fitSelect"][value="contain"]:checked');
  const initial = { tab: activeTab(), fit: picked('fitSelect'), framingOpen: $('#framingTools').open };
  choose('fitSelect', 'fill');
  const fitByPill = $('#fitSelect').value;
  change('#fitSelect', 'cover');
  const fitBySelect = picked('fitSelect');

  tab('appearance').focus();
  tab('appearance').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
  const navigation = { tab: activeTab(), focus: document.activeElement.id,
    panel: $('[role="tabpanel"]:not([hidden])').id, tabbable: $$('[role="tab"]').filter(button => button.tabIndex === 0).length };
  const dark = swatch();
  choose('glassTintSelect', 'frost');
  const tintByPill = $('#glassTintSelect').value;
  change('#glassTintSelect', 'dark', 'input');
  const tintByInput = picked('glassTintSelect');
  change('#glassTintSelect', 'frost');
  const tintBySelect = picked('glassTintSelect');
  change('#glassOpacityRange', '80', 'input');
  change('#glassBlurRange', '31', 'input');
  change('#glassBorderOpacityRange', '45', 'input');
  change('#glassSaturationRange', '175', 'input');
  const edited = swatch();
  $('#sidebarBlurToggle').click();
  $('#liquidGlassToggle').click();
  const disabled = { ...swatch(), fieldset: $('#liquidGlassControls').disabled,
    controls: $$('#liquidGlassControls input, #liquidGlassControls select').every(input => input.matches(':disabled')) };
  $('#liquidGlassToggle').click();
  const restored = { ...swatch(), fieldset: $('#liquidGlassControls').disabled, sidebar: $('#sidebarBlurToggle').checked };

  $('[data-theme-choice="light"]').click();
  const light = { theme: document.documentElement.dataset.workbenchTheme, ...swatch(),
    card: getComputedStyle($('#settings-panel-glass .settings-card')).backgroundColor };
  tab('playback').click();
  await waitFor('#playbackPolicyStatus:not(:empty)');
  const occlusion = { enabled: $('#pauseWhenOccludedInput').checked, status: $('#playbackPolicyStatus').textContent };
  $('#pauseWhenOccludedInput').click();
  const playback = { tab: activeTab(), webOpen: $('#webLoopTools').open, transitionOpen: $('#transitionTools').open,
    desktopStartupHidden: $('#desktopStartupCard').getClientRects().length === 0 };
  tab('appearance').click();
  const framingOpen = $('#framingTools').open;
  await waitFor('#saveIndicator:not(.is-saving, .is-error)');
  return { initial, fitByPill, fitBySelect, navigation, dark, tintByPill, tintByInput, tintBySelect, edited,
    disabled, restored, light, playback, occlusion, framingOpen };
}
