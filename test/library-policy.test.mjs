import assert from 'node:assert/strict';
import test from 'node:test';
import { CONTENT_RATINGS, MAX_LIBRARY_ITEMS, MAX_RECENT_ITEMS, eligibleProjects, normalizeLibrary, projectPolicy } from '../bridge-runtime/src/library-policy.mjs';
import { mergeConfig, normalizeConfig } from '../bridge-runtime/src/config-store.mjs';

test('version 2 keeps effect patches independent of library index and policy', () => {
  const before = normalizeConfig({ library: { hiddenIds: ['one'], ratings: { two: 'PG13' } } });
  const after = mergeConfig(before, { effects: { brightness: 90 }, library: { allowedRatings: ['everyone'] } });
  assert.deepEqual(after.library.hiddenIds, ['one']);
  assert.equal(after.library.ratings.two, 'pg13');
  assert.deepEqual(after.library.allowedRatings, ['everyone']);
  assert.equal(after.effects.brightness, 90);
});

test('library index rejects arbitrary paths, mismatched hash identities and invalid sizes', () => {
  const hash = 'a'.repeat(64);
  const asset = { hash, id: `upload:${hash}`, fileName: `${hash}.png`, size: 100, title: '图', rating: 'Mature' };
  const library = normalizeLibrary({ assets: [asset, asset, { ...asset, fileName: '../original.png' },
    { ...asset, id: 'some-other-id' }, { ...asset, size: -1 }], hiddenIds: ['one', 'one', null] });
  assert.equal(library.assets.length, 1);
  assert.equal(library.assets[0].type, 'image');
  assert.equal(library.assets[0].rating, 'mature');
  assert.deepEqual(library.hiddenIds, ['one']);
  assert.deepEqual(library.allowedRatings, CONTENT_RATINGS);
});

test('all candidate consumers share hidden, rating overrides and unrated policy', () => {
  const projects = [{ id: 'a', metadata: { contentRating: 'Everyone' } },
    { id: 'b', contentRating: 'PG-13' }, { id: 'c', contentRating: 'Mature' }, { id: 'd' }];
  const config = normalizeConfig({ library: { hiddenIds: ['a'], ratings: { b: 'Everyone' }, allowedRatings: ['everyone'] } });
  assert.deepEqual(eligibleProjects(projects, config).map(({ id }) => id), ['b']);
  assert.deepEqual(projectPolicy(projects[0], config), { contentRating: 'everyone', hidden: true, eligible: false });
  assert.deepEqual(eligibleProjects(projects, { library: { allowedRatings: [] } }), []);
  assert.deepEqual(eligibleProjects(projects, {}), projects);
});

test('object prototype keys cannot masquerade as per-project rating overrides', () => {
  const project = { id: 'constructor', contentRating: 'Everyone' };
  assert.equal(projectPolicy(project, normalizeConfig()).contentRating, 'everyone');
  const ratings = Object.fromEntries([['__proto__', 'mature']]);
  assert.equal(projectPolicy({ id: '__proto__' }, normalizeConfig({ library: { ratings } })).contentRating, 'mature');
});

test('wallpaper metadata defaults, deduplicates IDs and prunes the oldest timestamps', () => {
  const legacy = normalizeConfig({ library: { hiddenIds: ['we'] } });
  assert.deepEqual(legacy.library.favoriteIds, []);
  assert.deepEqual(legacy.library.pinnedIds, []);
  assert.deepEqual(legacy.library.lastUsedAtById, {});
  const ids = Array.from({ length: MAX_LIBRARY_ITEMS + 1 }, (_, index) => `id-${index}`);
  const timestamps = Object.fromEntries(Array.from({ length: MAX_RECENT_ITEMS + 2 }, (_, index) => [ids[index], index + 1]));
  const library = normalizeLibrary({
    favoriteIds: ['we', 'we', 5, '', 'a'.repeat(513), 'a\0b', ...ids],
    pinnedIds: ['we', 'we', {}, 'upload:hash'],
    lastUsedAtById: { ...timestamps, ['__proto__']: 99999, '': 99999, nullTime: null,
      negative: -1, zero: 0, notFinite: Infinity, notNumeric: '20' },
  });
  assert.deepEqual(library.favoriteIds, ['we', ...ids.slice(0, MAX_LIBRARY_ITEMS - 1)]);
  assert.deepEqual(library.pinnedIds, ['we', 'upload:hash']);
  assert.deepEqual(library.lastUsedAtById, Object.fromEntries([
    ...Object.entries(timestamps).slice(3), ['__proto__', 99999],
  ]));
  assert.equal(Object.getPrototypeOf(library.lastUsedAtById), Object.prototype);
  assert.deepEqual(normalizeLibrary({ favoriteIds: 'we', pinnedIds: {}, lastUsedAtById: [12] }).lastUsedAtById, {});
  const merged = mergeConfig({ library }, { library: { pinnedIds: null }, effects: { brightness: 80 } });
  assert.deepEqual(merged.library.favoriteIds, library.favoriteIds);
  assert.deepEqual(merged.library.pinnedIds, []);
  assert.deepEqual(merged.library.lastUsedAtById, library.lastUsedAtById);
});
