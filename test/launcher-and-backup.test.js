const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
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

const tsModuleCache = new Map();

const loadClientUtilityTs = (fileName) => {
  const normalized = fileName.endsWith('.ts') ? fileName : `${fileName}.ts`;
  if (tsModuleCache.has(normalized)) {
    return tsModuleCache.get(normalized);
  }

  const ts = require('../client/node_modules/typescript');
  const sourcePath = path.join(
    __dirname,
    '..',
    'client',
    'src',
    'utility',
    normalized
  );
  const tsSource = fs.readFileSync(sourcePath, 'utf-8');
  const { outputText } = ts.transpileModule(tsSource, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
    },
  });

  const mod = { exports: {} };
  tsModuleCache.set(normalized, mod.exports);

  const localRequire = (specifier) => {
    if (specifier.startsWith('./')) {
      return loadClientUtilityTs(specifier.slice(2));
    }
    return require(specifier);
  };

  const fn = vm.runInThisContext(
    `(function(exports, require, module) { ${outputText} })`
  );
  fn(mod.exports, localRequire, mod);
  return mod.exports;
};

const loadLocalSearchTs = () => loadClientUtilityTs('localSearch.ts');
const loadAppGroupsTs = () => loadClientUtilityTs('appGroups.ts');
const loadFrecencyTs = () => loadClientUtilityTs('frecency.ts');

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

test('appGroups partitions grouped apps cleanly, preserves flat layout when ungrouped, and integrates with search', () => {
  const { rankApps } = loadLocalSearchTs();
  const {
    groupAppsForDisplay,
    extractDistinctGroupNames,
    UNGROUPED_SECTION_KEY,
  } = loadAppGroupsTs();

  // Flat fallback when no apps define a group
  assert.equal(
    groupAppsForDisplay([
      { id: 1, name: 'Alpha', url: 'https://a.example.test', group: '' },
      { id: 2, name: 'Beta', url: 'https://b.example.test', group: '   ' },
    ]),
    null
  );

  const mixedApps = [
    {
      id: 1,
      name: 'Container Manager',
      url: 'https://containers.example.test',
      description: 'Cluster UI',
      group: 'Infrastructure',
      isPinned: true,
    },
    {
      id: 2,
      name: 'Scratchpad',
      url: 'https://notes.example.test',
      description: 'Quick notes',
      group: '',
      isPinned: true,
    },
    {
      id: 3,
      name: 'DNS Resolver',
      url: 'https://dns.example.test',
      description: 'Authoritative DNS',
      group: '  infrastructure ',
      isPinned: true,
    },
    {
      id: 4,
      name: 'Misc Tool',
      url: 'https://misc.example.test',
      description: 'Explicit Other group',
      group: 'Other',
      isPinned: true,
    },
  ];

  const sections = groupAppsForDisplay(mixedApps);
  assert.ok(Array.isArray(sections));
  assert.equal(sections.length, 3);
  assert.equal(sections[0].key, 'infrastructure');
  assert.equal(sections[0].label, 'Infrastructure');
  assert.deepEqual(
    sections[0].apps.map((a) => a.id),
    [1, 3]
  );
  // Explicit "Other" group must not collide with trailing ungrouped bucket
  assert.equal(sections[1].key, 'other');
  assert.equal(sections[1].isUngrouped, false);
  assert.deepEqual(
    sections[1].apps.map((a) => a.id),
    [4]
  );
  assert.equal(sections[2].key, UNGROUPED_SECTION_KEY);
  assert.equal(sections[2].label, 'Other');
  assert.equal(sections[2].isUngrouped, true);
  assert.deepEqual(
    sections[2].apps.map((a) => a.id),
    [2]
  );

  assert.deepEqual(extractDistinctGroupNames(mixedApps), [
    'Infrastructure',
    'Other',
  ]);

  // Group prefix query returns all apps in that group
  const infraMatches = rankApps(mixedApps, 'infra');
  assert.deepEqual(
    infraMatches.map((a) => a.id),
    [1, 3]
  );

  // Multi-word group + name token query narrows to matching app inside group
  const infraDns = rankApps(mixedApps, 'infra dns');
  assert.deepEqual(
    infraDns.map((a) => a.id),
    [3]
  );

  // Visible ordered apps follow grouped section order and skip collapsed sections
  const { getVisibleOrderedApps } = loadAppGroupsTs();
  assert.deepEqual(
    getVisibleOrderedApps(mixedApps).map((a) => a.id),
    [1, 3, 4, 2]
  );
  assert.deepEqual(
    getVisibleOrderedApps(mixedApps, new Set(['infrastructure'])).map(
      (a) => a.id
    ),
    [4, 2]
  );
});

test('frecency breaks ties within equal match tiers without overriding exact aliases', () => {
  const { rankApps } = loadLocalSearchTs();
  const { computeFrecencyScore, frecencyKey } = loadFrecencyTs();

  const now = 1_800_000_000_000;
  const dayMs = 24 * 60 * 60 * 1000;

  assert.equal(computeFrecencyScore({ count: 10, lastUsed: now - 1000 }, now), 10);
  assert.equal(
    computeFrecencyScore({ count: 10, lastUsed: now - 3 * dayMs }, now),
    7
  );
  assert.equal(
    computeFrecencyScore({ count: 10, lastUsed: now - 15 * dayMs }, now),
    4
  );
  assert.equal(
    computeFrecencyScore({ count: 10, lastUsed: now - 60 * dayMs }, now),
    2
  );

  const candidates = [
    {
      id: 10,
      name: 'Paper Archive',
      url: 'https://docs.example.test',
      aliases: '',
      isPinned: true,
    },
    {
      id: 11,
      name: 'Package Registry',
      url: 'https://packages.example.test',
      aliases: '',
      isPinned: true,
    },
    {
      id: 12,
      name: 'Photo Vault',
      url: 'https://photos.example.test',
      aliases: 'pa',
      isPinned: true,
    },
  ];

  const frecency = {
    [frecencyKey('app', 11)]: { count: 12, lastUsed: now - 5_000 },
    [frecencyKey('app', 10)]: { count: 2, lastUsed: now - 10 * dayMs },
  };

  // Query "pa": Photo Vault has exact alias "pa" (score 0) so it still wins #1;
  // Package Registry beats Paper Archive on frecency tie-break among score-3 prefix hits.
  const rankedPa = rankApps(candidates, 'pa', frecency, now);
  assert.deepEqual(
    rankedPa.map((a) => a.id),
    [12, 11, 10]
  );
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
      group: '  Home & IoT  ',
      isPinned: true,
      isPublic: 1,
    }),
  });
  assert.equal(appRes.status, 201);
  const createdAppBody = (await appRes.json()).data;
  assert.equal(createdAppBody.aliases, 'ha, smart');
  assert.equal(createdAppBody.group, 'Home & IoT');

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
  assert.equal(exported.apps[0].group, 'Home & IoT');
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
        group: '  Media  ',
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
  assert.equal(updatedHa.group, 'Home & IoT');
  assert.equal(addedMedia.aliases, 'tv, movies');
  assert.equal(addedMedia.group, 'Media');
  assert.equal(addedMedia.isPinned, false);

  const cfgAfterImport = (
    await (await request('/api/config', { headers: authHeaders })).json()
  ).data;
  assert.equal(cfgAfterImport.customTitle, 'Imported Launcher');
  assert.equal(cfgAfterImport.WEATHER_API_KEY, 'private-weather-secret');
  assert.equal(cfgAfterImport.dockerHost, '127.0.0.1:1');
  assert.equal(cfgAfterImport.lat, 48.8566);
});

test('MDI icon search endpoint ranks icons, clamps limits, and round-trips slugs cleanly', async () => {
  const starterRes = await request('/api/icons?limit=999');
  assert.equal(starterRes.status, 200);
  const starters = (await starterRes.json()).data;
  assert.ok(Array.isArray(starters));
  assert.ok(starters.length > 0 && starters.length <= 48);

  const searchRes = await request('/api/icons?q=home&limit=8');
  assert.equal(searchRes.status, 200);
  const hits = (await searchRes.json()).data;
  assert.equal(hits.length, 8);
  assert.equal(hits[0].name, 'home');
  assert.match(hits[0].path, /^M/);

  for (const hit of hits) {
    const singleRes = await request(`/api/icons/${encodeURIComponent(hit.name)}`);
    assert.equal(singleRes.status, 200);
    const single = (await singleRes.json()).data;
    assert.equal(single.path, hit.path);
  }
});

test('opt-in quiet health monitor enforces anti-SSRF URL rules, stays idle when disabled, and respects visibility', async () => {
  const { normalizeHttpProbeUrl } = require('../utils/healthMonitor');

  // Anti-SSRF URL sanitizer unit checks
  assert.equal(normalizeHttpProbeUrl('steam://rungameid/10'), null);
  assert.equal(normalizeHttpProbeUrl('javascript:alert(1)'), null);
  assert.equal(normalizeHttpProbeUrl('file:///etc/passwd'), null);
  assert.equal(
    normalizeHttpProbeUrl('http://169.254.169.254/latest/meta-data/'),
    null
  );
  assert.equal(
    normalizeHttpProbeUrl('http://metadata.google.internal/computeMetadata/v1/'),
    null
  );

  const stripped = normalizeHttpProbeUrl(
    'http://user:secret@service.example.test:8080/status#frag'
  );
  assert.ok(stripped);
  assert.equal(stripped.username, '');
  assert.equal(stripped.password, '');
  assert.equal(stripped.hash, '');
  assert.equal(stripped.href, 'http://service.example.test:8080/status');

  // Spin up ephemeral local mock upstream
  let upstreamHits = 0;
  const upstream = http.createServer((req, res) => {
    upstreamHits += 1;
    if (req.url === '/ok') {
      res.writeHead(200);
      res.end('ok');
    } else if (req.url === '/sso') {
      res.writeHead(302, { Location: 'https://sso.example.test/login' });
      res.end();
    } else if (req.url === '/head-hostile') {
      if (req.method === 'HEAD') {
        res.writeHead(500);
        res.end();
      } else {
        res.writeHead(200);
        res.end('get-ok');
      }
    } else {
      res.writeHead(502);
      res.end('bad gateway');
    }
  });

  await new Promise((resolve) => upstream.listen(0, '127.0.0.1', resolve));
  const upstreamPort = upstream.address().port;

  try {
    const token = await loginAsAdmin();
    const authHeaders = {
      'Content-Type': 'application/json',
      'Authorization-Flame': `Bearer ${token}`,
    };

    const createTestApp = async (payload) => {
      const r = await request('/api/apps', {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify(payload),
      });
      assert.equal(r.status, 201);
      return (await r.json()).data;
    };

    const okApp = await createTestApp({
      name: 'Healthy App',
      url: `http://127.0.0.1:${upstreamPort}/ok`,
      icon: 'server',
      isPinned: true,
      isPublic: 1,
    });
    const ssoApp = await createTestApp({
      name: 'SSO Protected App',
      url: `http://127.0.0.1:${upstreamPort}/sso`,
      icon: 'shield-lock',
      isPinned: true,
      isPublic: 1,
    });
    const headHostileApp = await createTestApp({
      name: 'GET Fallback App',
      url: `http://127.0.0.1:${upstreamPort}/head-hostile`,
      icon: 'web',
      isPinned: true,
      isPublic: 1,
    });
    const downPublicApp = await createTestApp({
      name: 'Down Public App',
      url: `http://127.0.0.1:${upstreamPort}/bad-gateway`,
      icon: 'alert',
      isPinned: true,
      isPublic: 1,
    });
    const downPrivateApp = await createTestApp({
      name: 'Down Private App',
      url: `http://127.0.0.1:${upstreamPort}/bad-gateway`,
      icon: 'lock',
      isPinned: true,
      isPublic: 0,
    });
    const unpinnedDownApp = await createTestApp({
      name: 'Unpinned Down App',
      url: `http://127.0.0.1:${upstreamPort}/bad-gateway`,
      icon: 'pin-off',
      isPinned: false,
      isPublic: 1,
    });
    const steamApp = await createTestApp({
      name: 'Steam Shortcut',
      url: 'steam://rungameid/730',
      icon: 'gamepad',
      isPinned: true,
      isPublic: 1,
    });

    // 1. Default disabled: zero outbound probes
    const disabledRes = await request('/api/apps/health');
    assert.equal(disabledRes.status, 200);
    const disabledData = (await disabledRes.json()).data;
    assert.equal(disabledData.enabled, false);
    assert.deepEqual(disabledData.statuses, {});
    assert.equal(upstreamHits, 0);

    // 2. Enable opt-in health checks
    const enableRes = await request('/api/config', {
      method: 'PUT',
      headers: authHeaders,
      body: JSON.stringify({ enableHealthChecks: true }),
    });
    assert.equal(enableRes.status, 200);

    // Guest health view: public pinned HTTP apps only, no diagnostic reason leaked
    const guestHealthRes = await request('/api/apps/health');
    assert.equal(guestHealthRes.status, 200);
    const guestHealth = (await guestHealthRes.json()).data;
    assert.equal(guestHealth.enabled, true);
    assert.equal(guestHealth.statuses[okApp.id]?.ok, true);
    assert.equal(guestHealth.statuses[ssoApp.id]?.ok, true);
    assert.equal(guestHealth.statuses[headHostileApp.id]?.ok, true);
    assert.equal(guestHealth.statuses[downPublicApp.id]?.ok, false);
    assert.equal('reason' in guestHealth.statuses[downPublicApp.id], false);
    assert.equal(downPrivateApp.id in guestHealth.statuses, false);
    assert.equal(unpinnedDownApp.id in guestHealth.statuses, false);
    assert.equal(steamApp.id in guestHealth.statuses, false);

    // Authenticated health view: includes private pinned apps + diagnostic reason
    const adminHealthRes = await request('/api/apps/health', {
      headers: { 'Authorization-Flame': `Bearer ${token}` },
    });
    assert.equal(adminHealthRes.status, 200);
    const adminHealth = (await adminHealthRes.json()).data;
    assert.equal(adminHealth.statuses[downPublicApp.id]?.reason, 'HTTP 502');
    assert.equal(adminHealth.statuses[downPrivateApp.id]?.ok, false);
    assert.equal(adminHealth.statuses[downPrivateApp.id]?.reason, 'HTTP 502');

    // Disable again and confirm monitor clears
    await request('/api/config', {
      method: 'PUT',
      headers: authHeaders,
      body: JSON.stringify({ enableHealthChecks: false }),
    });
    const reDisabled = (await (await request('/api/apps/health')).json()).data;
    assert.equal(reDisabled.enabled, false);
  } finally {
    await new Promise((resolve) => upstream.close(resolve));
  }
});
