const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const tempDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'flame-api-smoke-'));
process.env.FLAME_DATA_DIR = tempDataDir;
process.env.PASSWORD = 'test-strong-secret-password-2026';
process.env.NODE_ENV = 'test';
process.env.AUTH_RATE_LIMIT_MAX = '3';
process.env.AUTH_RATE_LIMIT_WINDOW_MS = '60000';
delete process.env.SECRET;

const { startServer, stopServer } = require('../server');
const { resetAllLoginRateLimits } = require('../middleware/loginRateLimit');
const { createTestClient } = require('./helpers/httpClient');

let client;
let createdTestIndex = null;

test.before(async () => {
  const publicDir = path.join(__dirname, '..', 'public');
  fs.mkdirSync(publicDir, { recursive: true });
  const indexHtml = path.join(publicDir, 'index.html');
  if (!fs.existsSync(indexHtml)) {
    fs.writeFileSync(indexHtml, '<!doctype html><html><body>Flame</body></html>');
    createdTestIndex = indexHtml;
  }

  client = await createTestClient(startServer, stopServer);
});

test.after(async () => {
  if (createdTestIndex && fs.existsSync(createdTestIndex)) {
    fs.unlinkSync(createdTestIndex);
  }
  await client.close();
  fs.rmSync(tempDataDir, { recursive: true, force: true });
});

const request = (urlPath, options) => client.request(urlPath, options);

const loginAsAdmin = async (duration = '1h') => {
  resetAllLoginRateLimits();
  const res = await request('/api/auth', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      password: process.env.PASSWORD,
      duration,
    }),
  });
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.success, true);
  assert.ok(body.data.token);
  return body.data.token;
};

test('creates data/.secret with 0600 permissions and serves homepage + custom CSS from data dir', async () => {
  const secretPath = path.join(tempDataDir, '.secret');
  assert.equal(fs.existsSync(secretPath), true);
  const mode = fs.statSync(secretPath).mode & 0o777;
  assert.equal(mode, 0o600);

  const homeRes = await request('/');
  assert.equal(homeRes.status, 200);

  const cssRes = await request('/flame.css');
  assert.equal(cssRes.status, 200);
  assert.match(cssRes.headers['content-type'] || '', /text\/css/);

  // Unauthenticated CSS write must fail
  const unauthCss = await request('/api/config/0/css', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ styles: 'body { background: red; }' }),
  });
  assert.equal(unauthCss.status, 401);

  const token = await loginAsAdmin();
  const authCss = await request('/api/config/0/css', {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      'Authorization-Flame': `Bearer ${token}`,
    },
    body: JSON.stringify({ styles: '/* custom-flame-css */' }),
  });
  assert.equal(authCss.status, 200);

  // Verify served from data/flame.css without mutating public/flame.css
  const updatedCss = await (await request('/flame.css')).text();
  assert.equal(updatedCss, '/* custom-flame-css */');
  assert.equal(
    fs.existsSync(path.join(__dirname, '..', 'public', 'flame.css')),
    false
  );
});

test('CVE-2026-100418: redacts sensitive config fields for guests and protects masked key on save', async () => {
  const token = await loginAsAdmin();

  const saveRes = await request('/api/config', {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      'Authorization-Flame': `Bearer ${token}`,
    },
    body: JSON.stringify({
      WEATHER_API_KEY: 'super-secret-weather-key',
      lat: 51.5074,
      long: -0.1278,
      dockerHost: '192.0.2.10:2375',
      customTitle: 'Example Startpage',
    }),
  });
  assert.equal(saveRes.status, 200);

  // Guest read: secret masked (truthy for WeatherWidget), coordinates & dockerHost zeroed
  const guestRes = await request('/api/config');
  assert.equal(guestRes.status, 200);
  assert.match(guestRes.headers['cache-control'] || '', /no-store/);
  const guestConfig = (await guestRes.json()).data;
  assert.equal(guestConfig.customTitle, 'Example Startpage');
  assert.equal(guestConfig.WEATHER_API_KEY, '********');
  assert.equal(guestConfig.lat, 0);
  assert.equal(guestConfig.long, 0);
  assert.equal(guestConfig.dockerHost, '');

  // Authenticated read: receives real values
  const adminRes = await request('/api/config', {
    headers: { 'Authorization-Flame': `Bearer ${token}` },
  });
  assert.equal(adminRes.status, 200);
  const adminConfig = (await adminRes.json()).data;
  assert.equal(adminConfig.WEATHER_API_KEY, 'super-secret-weather-key');
  assert.equal(adminConfig.lat, 51.5074);
  assert.equal(adminConfig.long, -0.1278);
  assert.equal(adminConfig.dockerHost, '192.0.2.10:2375');

  // Saving masked sentinel never overwrites real key on disk
  const maskedUpdate = await request('/api/config', {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      'Authorization-Flame': `Bearer ${token}`,
    },
    body: JSON.stringify({
      WEATHER_API_KEY: '********',
      customTitle: 'Updated Startpage',
    }),
  });
  assert.equal(maskedUpdate.status, 200);

  const afterMasked = (
    await (
      await request('/api/config', {
        headers: { 'Authorization-Flame': `Bearer ${token}` },
      })
    ).json()
  ).data;
  assert.equal(afterMasked.WEATHER_API_KEY, 'super-secret-weather-key');
  assert.equal(afterMasked.customTitle, 'Updated Startpage');

  // Guest cannot trigger outbound /api/weather/update
  const unauthWeatherUpdate = await request('/api/weather/update');
  assert.equal(unauthWeatherUpdate.status, 401);
});

test('CVE-2026-100502 & password rotation: enforces bounded token durations and revokes JWTs when PASSWORD changes', async () => {
  resetAllLoginRateLimits();

  for (const badDuration of ['100y', '1y', '31d', '0s', '-5m', 'forever']) {
    const res = await request('/api/auth', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        password: process.env.PASSWORD,
        duration: badDuration,
      }),
    });
    assert.equal(
      res.status,
      400,
      `Expected 400 for bad duration "${badDuration}", got ${res.status}`
    );
  }

  const token = await loginAsAdmin('14d');
  const validCheck = await request('/api/auth/validate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token }),
  });
  assert.equal(validCheck.status, 200);

  // Rotate PASSWORD while keeping data/.secret intact -> old JWT must immediately fail
  const originalPassword = process.env.PASSWORD;
  process.env.PASSWORD = 'rotated-new-strong-password-2026';
  try {
    const afterRotateCheck = await request('/api/auth/validate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token }),
    });
    assert.equal(afterRotateCheck.status, 401);

    const writeWithOldToken = await request('/api/apps', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization-Flame': `Bearer ${token}`,
      },
      body: JSON.stringify({
        name: 'Should Fail',
        url: 'https://blocked.example.test',
      }),
    });
    assert.equal(writeWithOldToken.status, 401);
  } finally {
    process.env.PASSWORD = originalPassword;
  }
});

test('guest vs editor visibility, Authorization-Flame header contract, and explicit isPinned preservation', async () => {
  const token = await loginAsAdmin();

  // pinAppsByDefault is true in initialConfig; explicit isPinned: false must NOT be overwritten
  const unpinnedPublicRes = await request('/api/apps', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization-Flame': `Bearer ${token}`,
    },
    body: JSON.stringify({
      name: 'Containers',
      url: 'https://containers.example.test',
      icon: 'docker',
      description: 'Container manager',
      isPublic: 1,
      isPinned: false,
    }),
  });
  assert.equal(unpinnedPublicRes.status, 201);
  const unpinnedPublic = (await unpinnedPublicRes.json()).data;
  assert.equal(unpinnedPublic.isPinned, false);

  // Omitting isPinned falls back to pinAppsByDefault (true), and isPublic: 0 hides from guests
  const privatePinnedRes = await request('/api/apps', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization-Flame': `Bearer ${token}`,
    },
    body: JSON.stringify({
      name: 'Admin Console',
      url: 'https://admin.example.test',
      icon: 'server-network',
      isPublic: 0,
    }),
  });
  assert.equal(privatePinnedRes.status, 201);
  const privatePinned = (await privatePinnedRes.json()).data;
  assert.equal(privatePinned.isPinned, true);

  // Standard Authorization header (instead of Authorization-Flame) stays guest/public-only
  const wrongHeaderApps = (
    await (
      await request('/api/apps', {
        headers: { Authorization: `Bearer ${token}` },
      })
    ).json()
  ).data;
  assert.equal(wrongHeaderApps.length, 1);
  assert.equal(wrongHeaderApps[0].name, 'Containers');

  // Editor with Authorization-Flame sees both public and private apps
  const editorApps = (
    await (
      await request('/api/apps', {
        headers: { 'Authorization-Flame': `Bearer ${token}` },
      })
    ).json()
  ).data;
  assert.equal(editorApps.length, 2);

  // Updating non-existent app returns 404 (not 500 ReferenceError)
  const missingUpdate = await request('/api/apps/99999', {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      'Authorization-Flame': `Bearer ${token}`,
    },
    body: JSON.stringify({ name: 'Ghost' }),
  });
  assert.equal(missingUpdate.status, 404);

  // Category creation also respects explicit isPinned: false
  const catRes = await request('/api/categories', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization-Flame': `Bearer ${token}`,
    },
    body: JSON.stringify({
      name: 'Documentation',
      isPublic: 1,
      isPinned: false,
    }),
  });
  assert.equal(catRes.status, 201);
  const createdCategory = (await catRes.json()).data;
  assert.equal(createdCategory.isPinned, false);

  // Server attaches pre-resolved MDI SVG iconPath on apps, bookmarks, and /api/icons/:name
  assert.match(unpinnedPublic.iconPath || '', /^M\d/);

  const customImageApp = (
    await (
      await request('/api/apps', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization-Flame': `Bearer ${token}`,
        },
        body: JSON.stringify({
          name: 'Custom Logo App',
          url: 'https://custom.example.test',
          icon: 'custom-logo.png',
          isPublic: 1,
        }),
      })
    ).json()
  ).data;
  assert.equal(customImageApp.iconPath, null);

  const bmRes = await request('/api/bookmarks', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization-Flame': `Bearer ${token}`,
    },
    body: JSON.stringify({
      name: 'Reference',
      url: 'https://docs.example.test',
      categoryId: createdCategory.id,
      icon: 'mdi-book-open-outline',
      isPublic: 1,
    }),
  });
  assert.equal(bmRes.status, 201);
  const createdBookmark = (await bmRes.json()).data;
  assert.match(createdBookmark.iconPath || '', /^M\d/);

  const categoriesWithIcons = (await (await request('/api/categories')).json())
    .data;
  const matchedCat = categoriesWithIcons.find(
    (c) => c.id === createdCategory.id
  );
  assert.match(matchedCat.bookmarks[0].iconPath || '', /^M\d/);

  const iconEndpointRes = await request('/api/icons/server-network');
  assert.equal(iconEndpointRes.status, 200);
  assert.match(iconEndpointRes.headers['cache-control'] || '', /max-age=86400/);
  const iconEndpointBody = await iconEndpointRes.json();
  assert.equal(iconEndpointBody.data.icon, 'mdiServerNetwork');
  assert.match(iconEndpointBody.data.path || '', /^M\d/);
});

test('CVE-2026-100501: rate-limits repeated failed login attempts with 429 and Retry-After', async () => {
  resetAllLoginRateLimits();

  for (let i = 0; i < 3; i += 1) {
    const res = await request('/api/auth', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: 'wrong-password', duration: '1h' }),
    });
    assert.equal(res.status, 401);
  }

  // 4th attempt is blocked even with the valid password until window expires
  const blockedRes = await request('/api/auth', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      password: process.env.PASSWORD,
      duration: '1h',
    }),
  });
  assert.equal(blockedRes.status, 429);
  assert.ok(Number(blockedRes.headers['retry-after']) >= 1);

  resetAllLoginRateLimits();
});
