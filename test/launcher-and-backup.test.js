const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');

const tempDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'flame-phase4-'));
process.env.FLAME_DATA_DIR = tempDataDir;
process.env.PASSWORD = 'phase4-strong-test-secret-2026';
process.env.NODE_ENV = 'test';
delete process.env.SECRET;

const { startServer, stopServer } = require('../server');
const { resetAllLoginRateLimits } = require('../middleware/loginRateLimit');
const { createTestClient } = require('./helpers/httpClient');

let client;

const loadLocalSearchTs = () => {
  const ts = require('../client/node_modules/typescript');
  const sourcePath = path.join(
    __dirname,
    '..',
    'client',
    'src',
    'utility',
    'localSearch.ts'
  );
  const tsSource = fs.readFileSync(sourcePath, 'utf-8');
  const { outputText } = ts.transpileModule(tsSource, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
    },
  });

  const mod = { exports: {} };
  const fn = vm.runInThisContext(
    `(function(exports, require, module) { ${outputText} })`
  );
  fn(mod.exports, require, mod);
  return mod.exports;
};

test.before(async () => {
  client = await createTestClient(startServer, stopServer);
});

test.after(async () => {
  await client.close();
  fs.rmSync(tempDataDir, { recursive: true, force: true });
});

const request = (urlPath, options) => client.request(urlPath, options);

const loginAsAdmin = async () => {
  resetAllLoginRateLimits();
  const res = await request('/api/auth', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      password: process.env.PASSWORD,
      duration: '1h',
    }),
  });
  assert.equal(res.status, 200);
  return (await res.json()).data.token;
};

test('localSearch ranks exact aliases above name substrings and handles multi-word queries', () => {
  const { rankApps, rankBookmarks } = loadLocalSearchTs();

  const apps = [
    {
      id: 1,
      name: 'Change Detection',
      url: 'https://changes.example.test',
      description: 'Page watcher',
      aliases: 'watch',
      isPinned: true,
    },
    {
      id: 2,
      name: 'Home Automation',
      url: 'https://automation.example.test',
      description: 'Smart home hub',
      aliases: 'ha, domotics',
      isPinned: false,
    },
    {
      id: 3,
      name: 'Storage Appliance',
      url: 'https://storage.example.test',
      description: 'Network file server',
      aliases: 'nas files',
      isPinned: true,
    },
  ];

  // Typing "ha" must put "Home Automation" (exact alias "ha") #1 ahead of "Change Detection" (substring "ha")
  const haRanked = rankApps(apps, 'ha');
  assert.equal(haRanked.length, 2);
  assert.equal(haRanked[0].name, 'Home Automation');
  assert.equal(haRanked[1].name, 'Change Detection');

  // Multi-word query with spaces works without %20 issues
  const multiWord = rankApps(apps, 'home hub');
  assert.equal(multiWord.length, 1);
  assert.equal(multiWord[0].id, 2);

  // Space-separated alias "nas" finds Storage Appliance
  const nasRanked = rankApps(apps, 'nas');
  assert.equal(nasRanked.length, 1);
  assert.equal(nasRanked[0].id, 3);

  const categories = [
    {
      id: 10,
      name: 'Documentation',
      bookmarks: [
        {
          id: 101,
          name: 'Router Manual',
          url: 'https://router.example.test',
          aliases: 'gw, fw',
        },
      ],
    },
  ];
  const bmRanked = rankBookmarks(categories, 'fw');
  assert.equal(bmRanked.length, 1);
  assert.equal(bmRanked[0].id, 101);
});

test('persists aliases and performs secret-free export + dry-run preview + transactional import', async () => {
  // Unauthenticated export/import must return 401
  assert.equal((await request('/api/backup/export')).status, 401);
  assert.equal(
    (
      await request('/api/backup/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ bundle: { schemaVersion: 1 } }),
      })
    ).status,
    401
  );

  const token = await loginAsAdmin();
  const authHeaders = {
    'Content-Type': 'application/json',
    'Authorization-Flame': `Bearer ${token}`,
  };

  // Seed sensitive + portable config, custom CSS, custom theme, query, app with aliases, category + bookmark with aliases
  await request('/api/config', {
    method: 'PUT',
    headers: authHeaders,
    body: JSON.stringify({
      WEATHER_API_KEY: 'private-weather-secret',
      lat: 48.8566,
      long: 2.3522,
      dockerHost: '127.0.0.1:1',
      dockerApps: false,
      customTitle: 'Portable Launcher',
      appsSameTab: true,
    }),
  });

  await request('/api/config/0/css', {
    method: 'PUT',
    headers: authHeaders,
    body: JSON.stringify({ styles: '/* portable-css */' }),
  });

  await request('/api/themes', {
    method: 'POST',
    headers: authHeaders,
    body: JSON.stringify({
      name: 'nordic-custom',
      isCustom: true,
      colors: {
        primary: '#ECEFF4',
        accent: '#88C0D0',
        background: '#2E3440',
      },
    }),
  });

  await request('/api/queries', {
    method: 'POST',
    headers: authHeaders,
    body: JSON.stringify({
      name: 'Code Search',
      prefix: 'cs',
      template: 'https://search.example.test/?q=',
    }),
  });

  const appRes = await request('/api/apps', {
    method: 'POST',
    headers: authHeaders,
    body: JSON.stringify({
      name: 'Home Automation',
      url: 'https://automation.example.test',
      icon: 'home-automation',
      description: 'Automation server',
      aliases: 'ha, smart',
      isPinned: true,
      isPublic: 1,
    }),
  });
  assert.equal(appRes.status, 201);
  assert.equal((await appRes.json()).data.aliases, 'ha, smart');

  const catRes = await request('/api/categories', {
    method: 'POST',
    headers: authHeaders,
    body: JSON.stringify({
      name: 'Reference',
      isPinned: true,
      isPublic: 1,
    }),
  });
  const catId = (await catRes.json()).data.id;

  const bmRes = await request('/api/bookmarks', {
    method: 'POST',
    headers: authHeaders,
    body: JSON.stringify({
      name: 'Network Storage',
      url: 'https://nas.example.test',
      categoryId: catId,
      icon: 'nas',
      aliases: 'nas, files',
      isPublic: 1,
    }),
  });
  assert.equal(bmRes.status, 201);
  assert.equal((await bmRes.json()).data.aliases, 'nas, files');

  // 1. Export bundle and verify secrets/coordinates/host daemon keys are completely absent
  const exportRes = await request('/api/backup/export', {
    headers: { 'Authorization-Flame': `Bearer ${token}` },
  });
  assert.equal(exportRes.status, 200);
  const exported = (await exportRes.json()).data;

  assert.equal(exported.schemaVersion, 1);
  assert.equal(exported.apps.length, 1);
  assert.equal(exported.apps[0].aliases, 'ha, smart');
  assert.equal(exported.categories.length, 1);
  assert.equal(exported.categories[0].bookmarks[0].aliases, 'nas, files');
  assert.equal(exported.customThemes.length, 1);
  assert.equal(exported.customThemes[0].name, 'nordic-custom');
  assert.equal(exported.customQueries.length, 1);
  assert.equal(exported.customCss, '/* portable-css */');
  assert.equal(exported.config.customTitle, 'Portable Launcher');
  assert.equal(exported.config.appsSameTab, true);
  assert.equal('WEATHER_API_KEY' in exported.config, false);
  assert.equal('lat' in exported.config, false);
  assert.equal('long' in exported.config, false);
  assert.equal('dockerHost' in exported.config, false);
  assert.equal('dockerApps' in exported.config, false);

  // 2. Dry-run preview with 1 updated app, 1 new app, and injected secret keys (must report & ignore secrets without writing)
  const importPayload = {
    ...exported,
    apps: [
      {
        ...exported.apps[0],
        aliases: 'ha, smart, hub',
      },
      {
        name: 'Media Server',
        url: 'https://media.example.test',
        icon: 'television',
        description: 'Streaming',
        aliases: 'tv, movies',
        isPinned: false,
        isPublic: 1,
      },
    ],
    config: {
      ...exported.config,
      customTitle: 'Imported Launcher',
      WEATHER_API_KEY: 'attacker-injected-key',
      dockerHost: 'attacker.example.test:2375',
    },
  };

  const previewRes = await request('/api/backup/import', {
    method: 'POST',
    headers: authHeaders,
    body: JSON.stringify({
      bundle: importPayload,
      mode: 'merge',
      dryRun: true,
    }),
  });
  assert.equal(previewRes.status, 200);
  const previewData = (await previewRes.json()).data;
  assert.equal(previewData.dryRun, true);
  assert.equal(previewData.summary.apps.toCreate, 1);
  assert.equal(previewData.summary.apps.toUpdate, 1);
  assert.deepEqual(
    previewData.summary.ignoredSecretOrHostKeys.sort(),
    ['WEATHER_API_KEY', 'dockerHost']
  );

  // Verify dry-run mutated nothing
  const appsAfterDryRun = (await (await request('/api/apps')).json()).data;
  assert.equal(appsAfterDryRun.length, 1);

  // 3. Apply merge import (dryRun: false) and confirm secrets on disk were NOT touched
  const applyRes = await request('/api/backup/import', {
    method: 'POST',
    headers: authHeaders,
    body: JSON.stringify({
      bundle: importPayload,
      mode: 'merge',
      dryRun: false,
    }),
  });
  assert.equal(applyRes.status, 200);

  const appsAfterImport = (
    await (await request('/api/apps', { headers: authHeaders })).json()
  ).data;
  assert.equal(appsAfterImport.length, 2);
  const updatedHa = appsAfterImport.find((a) => a.name === 'Home Automation');
  const addedMedia = appsAfterImport.find((a) => a.name === 'Media Server');
  assert.equal(updatedHa.aliases, 'ha, smart, hub');
  assert.equal(addedMedia.aliases, 'tv, movies');
  assert.equal(addedMedia.isPinned, false);

  const cfgAfterImport = (
    await (await request('/api/config', { headers: authHeaders })).json()
  ).data;
  assert.equal(cfgAfterImport.customTitle, 'Imported Launcher');
  assert.equal(cfgAfterImport.WEATHER_API_KEY, 'private-weather-secret');
  assert.equal(cfgAfterImport.dockerHost, '127.0.0.1:1');
  assert.equal(cfgAfterImport.lat, 48.8566);
});
