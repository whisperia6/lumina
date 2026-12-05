import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { ConfigStore } from '../bridge-runtime/src/config-store.mjs';
import { createMediaServer } from '../bridge-runtime/src/media-server.mjs';
import { invokeDesktopPlayback } from '../src/bridge-runner.mjs';

test('selection usage and playlist rollback survive an effect write during host sync', async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'cwb-selection-race-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const mediaPath = path.join(root, 'sample.png');
  await writeFile(mediaPath, 'present');
  const store = new ConfigStore({ filePath: path.join(root, 'config.json') });
  await store.load();
  let selectionGate;
  let effectGate;
  const server = createMediaServer({ configStore: store,
    projects: ['a', 'b'].map(id => ({ id, type: 'image', rootPath: root, mediaPath, playable: true })),
    onConfigChange: async (_, patch) => {
      if (patch.effects?.brightness !== undefined) effectGate?.resolve();
      if (patch.selectedId && selectionGate) {
        const { entered, release } = selectionGate;
        selectionGate = null;
        entered.resolve();
        await release.promise;
      }
    },
  });
  await server.start();
  t.after(() => server.close());
  const post = (route, body) => fetch(new URL(route, server.baseUrl), { method: 'POST',
    headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  async function race(route, body, brightness) {
    const gate = selectionGate = { entered: Promise.withResolvers(), release: Promise.withResolvers() };
    effectGate = Promise.withResolvers();
    const switching = post(route, body);
    await gate.entered.promise;
    const revision = store.revision;
    const edit = post('api/config', { effects: { brightness } });
    await effectGate.promise;
    gate.release.resolve();
    assert.ok(store.revision > revision);
    const [result, edited] = await Promise.all([switching, edit]);
    assert.equal(edited.status, 200);
    assert.equal(result.status, 200);
    return result.json();
  }
  const selected = await race('api/config', { selectedId: 'a' }, 86);
  assert.equal(selected.config.effects.brightness, 86);
  assert.ok(selected.config.library.lastUsedAtById.a > 0);
  await post('api/playlists/manage', { action: 'create', name: 'race', ids: ['a', 'b'] });
  const next = await race('api/playlists/next', {}, 72);
  assert.equal(next.config.selectedId, 'b');
  assert.equal(next.config.effects.brightness, 72);
  assert.ok(next.config.library.lastUsedAtById.b > 0);
  const failed = await post('api/playlists/failed', { selectedId: 'b', revision: next.revision });
  assert.equal(failed.status, 200);
  const rollback = await failed.json();
  assert.equal(rollback.config.selectedId, 'a');
  assert.equal(rollback.config.effects.brightness, 72);
  assert.ok(rollback.status.failedIds.includes('b'));
  assert.equal(rollback.config.library.lastUsedAtById.b, undefined);
});

async function selectionRaceFixture(t, ids, onConfigChange) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'cwb-selection-race-'));
  const mediaPath = path.join(root, 'sample.png');
  await writeFile(mediaPath, 'present');
  const store = new ConfigStore({ filePath: path.join(root, 'config.json') });
  await store.set({ selectedId: 'a' });
  const server = createMediaServer({ configStore: store, onConfigChange,
    projects: ids.map(id => ({ id, type: 'image', rootPath: root, mediaPath, playable: true })) });
  await server.start();
  t.after(async () => {
    await server.close();
    await rm(root, { recursive: true, force: true });
  });
  const post = (route, body) => fetch(new URL(route, server.baseUrl), { method: 'POST',
    headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  assert.equal((await post('api/playlists/manage', { action: 'create', name: 'race', ids })).status, 200);
  return { store, post };
}

test('a failed playlist host sync rolls back to A and preserves concurrent brightness 73', async (t) => {
  const entered = Promise.withResolvers();
  const release = Promise.withResolvers();
  const effect = Promise.withResolvers();
  const { store, post } = await selectionRaceFixture(t, ['a', 'b'], async (_, patch) => {
    if (patch.effects?.brightness === 73) effect.resolve();
    if (patch.selectedId === 'b') {
      entered.resolve();
      await release.promise;
      throw new Error('host sync failed');
    }
  });
  const switching = post('api/playlists/next', {});
  await entered.promise;
  const { revision, selectionRevision } = store;
  const brightening = post('api/config', { effects: { brightness: 73 } });
  await effect.promise;
  release.resolve();
  assert.ok(store.revision > revision);
  assert.equal(store.selectionRevision, selectionRevision);
  const [switched, edited] = await Promise.all([switching, brightening]);
  assert.equal(switched.status, 200);
  assert.equal(edited.status, 200);
  const { config } = await switched.json();
  assert.equal(config.selectedId, 'a');
  assert.equal(config.effects.brightness, 73);
  assert.deepEqual(config.library.lastUsedAtById, {});
});

test('a playlist switch superseded by manual C then B cannot claim a later B decode failure', async (t) => {
  const playlistEntered = Promise.withResolvers();
  const playlistRelease = Promise.withResolvers();
  const manualC = Promise.withResolvers();
  const manualB = Promise.withResolvers();
  let firstB = true;
  const { store, post } = await selectionRaceFixture(t, ['a', 'b', 'c'], async (_, patch) => {
    if (patch.selectedId === 'c') manualC.resolve();
    if (patch.selectedId !== 'b') return;
    if (!firstB) { manualB.resolve(); return; }
    firstB = false;
    playlistEntered.resolve();
    await playlistRelease.promise;
  });
  const switching = post('api/playlists/next', {});
  await playlistEntered.promise;
  const { selectionRevision } = store;
  const selectingC = post('api/config', { selectedId: 'c' });
  await manualC.promise;
  const selectingB = post('api/config', { selectedId: 'b' });
  await manualB.promise;
  playlistRelease.resolve();
  assert.equal(store.selectionRevision, selectionRevision + 2);
  const responses = await Promise.all([switching, selectingC, selectingB]);
  assert.deepEqual(responses.map(({ status }) => status), [200, 200, 200]);
  const failed = await post('api/playlists/failed', { selectedId: 'b', revision: store.revision });
  assert.equal(failed.status, 409);
  assert.equal(store.get().selectedId, 'b');
  assert.ok(store.get().library.lastUsedAtById.b > 0);
});

test('stale manual host sync cannot record usage for a newer explicit selection of the same wallpaper', async (t) => {
  const oldB = { entered: Promise.withResolvers(), release: Promise.withResolvers() };
  const newB = { entered: Promise.withResolvers(), release: Promise.withResolvers() };
  const gates = [oldB, newB];
  const { store, post } = await selectionRaceFixture(t, ['a', 'b'], async (_, patch) => {
    if (patch.selectedId !== 'b') return;
    const gate = gates.shift();
    gate.entered.resolve();
    await gate.release.promise;
  });
  const older = post('api/config', { selectedId: 'b' });
  await oldB.entered.promise;
  const { selectionRevision } = store;
  const newer = post('api/config', { selectedId: 'b' });
  await newB.entered.promise;
  oldB.release.resolve();
  try {
    assert.equal((await older).status, 200);
    assert.equal(store.selectionRevision, selectionRevision + 1);
    assert.equal(store.get().library.lastUsedAtById.b, undefined);
  } finally {
    newB.release.resolve();
    await newer;
  }
  assert.ok(store.get().library.lastUsedAtById.b > 0);
});

test('trusted desktop playback updates pause, eligible favorites and next wallpaper', async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'cwb-tray-playback-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const mediaPath = path.join(root, 'sample.png');
  await writeFile(mediaPath, 'present');
  const projects = Array.from({ length: 18 }, (_, index) => ({ id: `wallpaper-${index}`,
    title: `Wallpaper ${index}`, type: 'image', rootPath: root, mediaPath, playable: true }));
  const server = createMediaServer({ projects, initialConfig: { selectedId: 'wallpaper-1',
    library: { favoriteIds: projects.slice(0, -1).map(({ id }) => id), hiddenIds: ['wallpaper-0'] } } });
  await server.start();
  t.after(() => server.close());
  const playback = command => invokeDesktopPlayback(server.baseUrl, command);
  const status = await playback();
  assert.equal(status.playing, true);
  assert.deepEqual(status.favorites, projects.slice(1, 16).map(({ id, title }) => ({ id, title })));
  await playback({ action: 'playing', playing: false });
  assert.equal((await playback()).playing, false);
  await assert.rejects(playback({ action: 'next' }), { playbackCode: 'tray_next_paused' });
  for (const id of ['wallpaper-0', 'wallpaper-17', 'missing']) {
    await assert.rejects(playback({ action: 'favorite', id }), { playbackCode: 'tray_favorite_unavailable' });
  }
  const config = async () => (await (await fetch(new URL('api/config', server.baseUrl))).json()).config;
  await playback({ action: 'favorite', id: 'wallpaper-2' });
  assert.equal((await config()).selectedId, 'wallpaper-2');
  await playback({ action: 'playing', playing: true });
  await playback({ action: 'next' });
  assert.equal((await config()).selectedId, 'wallpaper-3');
  const blocked = await fetch(new URL('api/desktop-playback', server.baseUrl), {
    method: 'POST', headers: { Origin: 'https://untrusted.test', 'Content-Type': 'application/json' }, body: '{"action":"next"}',
  });
  assert.equal(blocked.status, 403);
  await assert.rejects(invokeDesktopPlayback('http://localhost:9335/token/', { action: 'next' }), /本机服务/);
});

test('playlist HTTP CRUD rejects forged config/unknown items and lightweight polling excludes library', async (t) => {
  const server = createMediaServer({ projects: [{ id: 'a', type: 'image', playable: true }], onAction: async () => ({ ok: true }) });
  await server.start(); t.after(() => server.close());
  const post = (route, body, headers = {}) => fetch(new URL(route, server.baseUrl), { method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) });
  assert.equal((await post('api/config', { playlists: { items: [] } })).status, 400);
  assert.equal((await post('api/playlists/manage', { action: 'create', name: 'x', ids: ['unknown'] })).status, 400);
  assert.equal((await post('api/playlists/manage', { action: 'create', name: 'x', ids: ['a'] }, { Origin: 'https://evil.test' })).status, 403);
  const created = await (await post('api/playlists/manage', { action: 'create', name: '<script>not code</script>', ids: ['a'] })).json();
  assert.equal(created.config.playlists.items.length, 1);
  const id = created.config.playlists.items[0].id;
  assert.equal((await post('api/playlists/manage', { action: 'update', id, name: 'renamed' })).status, 200);
  const state = await (await fetch(new URL('api/playlists?state=1', server.baseUrl))).json();
  assert.equal(Object.hasOwn(state.config, 'library'), false);
  assert.equal(Object.hasOwn(state.config, 'playlists'), false);
  assert.equal((await post('api/playlists/manage', { action: 'delete', id })).status, 200);
  const result = await (await fetch(new URL('api/playlists', server.baseUrl))).json();
  assert.deepEqual(result.config.playlists.items, []);
});

test('automatic rotation survives partial restore and stops after the last host restores', async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'cwb-playlist-http-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  await writeFile(path.join(root, 'a.png'), Buffer.from([137, 80, 78, 71]));
  const selected = [];
  let anotherHostActive = true;
  const store = new ConfigStore({ filePath: path.join(root, 'config.json') });
  await store.load();
  const server = createMediaServer({ configStore: store, projects: ['a', 'b'].map((id) => ({ id, type: 'image', rootPath: root, mediaPath: path.join(root, 'a.png'), playable: true })),
    onConfigChange: async (config) => selected.push(config.selectedId), onAction: async () => ({ ok: true, injectorActive: anotherHostActive }) });
  await server.start(); t.after(() => server.close());
  const post = async (route, body) => { const r = await fetch(new URL(route, server.baseUrl), { method: 'POST',
    headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); assert.equal(r.status, 200); return r.json(); };
  await post('api/config', { selectedId: 'a' });
  const created = await post('api/playlists/manage', { action: 'create', name: 'rotate', ids: ['a', 'b'] });
  const startedAt = Date.now();
  await post('api/playlists/manage', { action: 'settings', activeId: created.config.playlists.items[0].id, enabled: true, intervalSeconds: 5 });
  const until = Date.now() + 7500;
  while (!store.get().library.lastUsedAtById.b && Date.now() < until) await new Promise((r) => setTimeout(r, 50));
  assert.ok(selected.includes('b'));
  assert.ok(JSON.parse(await readFile(store.filePath, 'utf8')).library.lastUsedAtById.b >= startedAt);
  assert.equal((await post('api/action', { action: 'restore' })).injectorActive, true);
  const partial = await (await fetch(new URL('api/playlists', server.baseUrl))).json();
  assert.equal(partial.config.playlists.enabled, true);
  anotherHostActive = false;
  assert.equal((await post('api/action', { action: 'restore' })).injectorActive, false);
  const result = await (await fetch(new URL('api/playlists', server.baseUrl))).json();
  assert.equal(result.config.playlists.enabled, false);
  assert.equal(result.status.state, 'stopped');
});

test('preview failure feedback skips the selected candidate and rejects stale or forged reports', async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'cwb-playlist-feedback-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  await writeFile(path.join(root, 'fixture.png'), 'invalid but present');
  const server = createMediaServer({ projects: ['a', 'bad', 'b'].map((id) => ({ id, type: 'image',
    rootPath: root, mediaPath: path.join(root, 'fixture.png'), playable: true })) });
  await server.start(); t.after(() => server.close());
  const post = (route, body, headers = {}) => fetch(new URL(route, server.baseUrl), { method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) });
  await post('api/config', { selectedId: 'a' });
  const created = await (await post('api/playlists/manage', { action: 'create', name: 'feedback', ids: ['a', 'bad', 'b'] })).json();
  await post('api/playlists/manage', { action: 'settings', activeId: created.config.playlists.items[0].id });
  const next = await (await post('api/playlists/next', {})).json();
  assert.equal(next.config.selectedId, 'bad');
  assert.ok(next.config.library.lastUsedAtById.bad > 0);
  const body = { selectedId: 'bad', revision: next.revision };
  assert.equal((await post('api/playlists/failed', body, { Origin: 'https://evil.test' })).status, 403);
  assert.equal((await post('api/playlists/failed', { ...body, selectedId: 'unknown' })).status, 409);
  const result = await (await post('api/playlists/failed', body)).json();
  assert.equal(result.config.selectedId, 'b');
  assert.ok(result.status.failedIds.includes('bad'));
  assert.equal(Object.hasOwn(result.config.library.lastUsedAtById, 'bad'), false);
  assert.ok(result.config.library.lastUsedAtById.b > 0);
  assert.equal((await post('api/playlists/failed', body)).status, 409);
  await post('api/playlists/manage', { action: 'retry' });
  await post('api/config', { selectedId: 'a' });
  const again = await (await post('api/playlists/next', {})).json();
  await post('api/config', { selectedId: 'b' });
  await post('api/config', { selectedId: 'bad' }); // ABA: same ID, newer selection.
  assert.equal((await post('api/playlists/failed', { selectedId: 'bad', revision: again.revision })).status, 409);
  assert.equal((await (await fetch(new URL('api/playlists?state=1', server.baseUrl))).json()).config.selectedId, 'bad');
});
