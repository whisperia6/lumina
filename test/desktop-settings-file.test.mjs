import assert from 'node:assert/strict';
import { mkdir, mkdtemp, open, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { readDesktopSettings, writeDesktopSettings } from '../src/desktop-settings-file.mjs';
import { normalizeDesktopStartupSettings } from '../src/desktop-startup-settings.mjs';

test('desktop startup settings default off and only keep valid host intents and accelerators', () => {
  const defaults = { launchAtLogin: false, shortcuts: { nextWallpaper: '' }, reattachByHost: {} };
  assert.deepEqual(normalizeDesktopStartupSettings(), defaults);
  assert.deepEqual(normalizeDesktopStartupSettings({ launchAtLogin: 'true', shortcuts: { nextWallpaper: 'Alt+F4' },
    reattachByHost: { codex: { enabled: true, installationId: 'local', port: '9335' },
      antigravity: { enabled: true, installationId: '\nwrong', port: 9336 }, unknown: { enabled: true, installationId: 'x', port: 9337 } },
  }), defaults);
  assert.deepEqual(normalizeDesktopStartupSettings({ launchAtLogin: true,
    shortcuts: { nextWallpaper: 'CommandOrControl+Shift+Alt+N' },
    reattachByHost: { codex: { enabled: false, installationId: 'local', port: 9335, adaptive: false, extra: 'unused' } },
  }), { launchAtLogin: true, shortcuts: { nextWallpaper: 'CommandOrControl+Shift+Alt+N' },
    reattachByHost: { codex: { enabled: false, installationId: 'local', port: 9335, adaptive: false } } });
});

async function fixture(t) {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'cwb-desktop-settings-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  return { directory, file: path.join(directory, 'settings.json') };
}

test('desktop settings are replaced atomically and failed publication cleans its temporary file', async t => {
  const { directory, file } = await fixture(t);
  await writeDesktopSettings(file, '{"port":9335}');
  const old = await open(file, 'r');
  try {
    const replacement = writeDesktopSettings(file, '{"port":9336}');
    if (process.platform === 'win32') await assert.rejects(replacement, { code: 'EPERM' });
    else await replacement;
    assert.equal(await old.readFile('utf8'), '{"port":9335}');
  } finally {
    await old.close();
  }
  await writeDesktopSettings(file, '{"port":9336}');
  assert.equal(await readFile(file, 'utf8'), '{"port":9336}');
  const blocked = path.join(directory, 'blocked');
  await mkdir(blocked);
  await writeFile(path.join(blocked, 'keep'), 'untouched');
  await assert.rejects(writeDesktopSettings(blocked, '{}'));
  assert.equal(await readFile(path.join(blocked, 'keep'), 'utf8'), 'untouched');
  assert.deepEqual((await readdir(directory)).sort(), ['blocked', 'settings.json']);
});

test('first run uses defaults silently and corruption is backed up byte for byte before saving', async t => {
  const { file } = await fixture(t);
  assert.equal(await readDesktopSettings(file, assert.fail), null);
  const bytes = Buffer.from([0x7b, 0xff, 0x18]);
  await writeFile(file, bytes);
  let backup;
  assert.equal(await readDesktopSettings(file, name => { backup = name; }), null);
  assert.match(path.basename(backup), /^settings\.json\.\d+-[\da-f-]+\.corrupt$/);
  assert.deepEqual(await readFile(file), bytes);
  await writeDesktopSettings(file, '{"adaptive":false}');
  assert.deepEqual(await readDesktopSettings(file, assert.fail), { adaptive: false });
  assert.deepEqual(await readFile(backup), bytes);
});
