const test = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { Sequelize } = require('sequelize');
const Umzug = require('umzug');

const repoRoot = path.resolve(__dirname, '..');
const serverEntry = path.join(repoRoot, 'server.js');
const { slugify } = require('../db/utils/slugify');

test('slugify handles missing VERSION env when .env is excluded in container images', () => {
  const prevVersion = process.env.VERSION;
  delete process.env.VERSION;
  try {
    assert.equal(slugify(), 'db-240-backup.sqlite');
  } finally {
    if (prevVersion !== undefined) {
      process.env.VERSION = prevVersion;
    }
  }
});

const runServerExpectFailure = (extraEnv) => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'flame-failclosed-'));
  try {
    return spawnSync(process.execPath, [serverEntry], {
      cwd: repoRoot,
      env: {
        PATH: process.env.PATH,
        NODE_ENV: 'production',
        PORT: '0',
        FLAME_DATA_DIR: tmpDir,
        ...extraEnv,
      },
      encoding: 'utf-8',
      timeout: 10000,
    });
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
};

test('fails closed on startup when PASSWORD is missing or set to stock defaults', () => {
  const missing = runServerExpectFailure({});
  assert.equal(missing.status, 1);
  assert.match(missing.stdout + missing.stderr, /Startup failed: PASSWORD/i);

  const stockDocker = runServerExpectFailure({ PASSWORD: 'flame_password' });
  assert.equal(stockDocker.status, 1);
  assert.match(
    stockDocker.stdout + stockDocker.stderr,
    /insecure stock default/i
  );

  const stockEnv = runServerExpectFailure({ PASSWORD: 'change_me' });
  assert.equal(stockEnv.status, 1);
  assert.match(stockEnv.stdout + stockEnv.stderr, /insecure stock default/i);
});

test('migrates a pre-v2.4 SQLite data volume cleanly, backs up db.sqlite, and supports PASSWORD_FILE', async () => {
  const legacyDir = fs.mkdtempSync(path.join(os.tmpdir(), 'flame-migration-'));
  const secretFile = path.join(legacyDir, 'admin_password');
  fs.writeFileSync(secretFile, 'file-backed-strong-secret-2026\n', {
    mode: 0o600,
  });

  try {
    const legacyDbPath = path.join(legacyDir, 'db.sqlite');
    const legacySeq = new Sequelize({
      dialect: 'sqlite',
      storage: legacyDbPath,
      logging: false,
    });

    const legacyUmzug = new Umzug({
      migrations: {
        path: path.join(repoRoot, 'db', 'migrations'),
        params: [legacySeq.getQueryInterface()],
      },
      storage: 'sequelize',
      storageOptions: { sequelize: legacySeq },
    });

    const prevDataDir = process.env.FLAME_DATA_DIR;
    process.env.FLAME_DATA_DIR = legacyDir;
    try {
      await legacyUmzug.up({ to: '00_initial.js' });
      const now = new Date().toISOString();
      await legacySeq.getQueryInterface().bulkInsert('config', [
        {
          key: 'customTitle',
          value: 'Legacy Startpage',
          valueType: 'string',
          isLocked: 0,
          createdAt: now,
          updatedAt: now,
        },
        {
          key: 'pinAppsByDefault',
          value: '1',
          valueType: 'boolean',
          isLocked: 0,
          createdAt: now,
          updatedAt: now,
        },
      ]);

      await legacyUmzug.up({ to: '03_weather.js' });

      await legacySeq.getQueryInterface().bulkInsert('apps', [
        {
          name: 'Budget Tracker',
          url: 'https://budget.example.test',
          icon: 'cash-multiple',
          isPinned: 1,
          isPublic: 1,
          orderId: 1,
          createdAt: now,
          updatedAt: now,
        },
      ]);
      await legacySeq.getQueryInterface().bulkInsert('categories', [
        {
          name: 'Services',
          isPinned: 1,
          isPublic: 1,
          orderId: 1,
          createdAt: now,
          updatedAt: now,
        },
      ]);
      await legacySeq.getQueryInterface().bulkInsert('bookmarks', [
        {
          name: 'Hypervisor UI',
          url: 'https://192.0.2.20',
          categoryId: 1,
          icon: 'server',
          isPublic: 1,
          createdAt: now,
          updatedAt: now,
        },
      ]);
    } finally {
      if (prevDataDir === undefined) {
        delete process.env.FLAME_DATA_DIR;
      } else {
        process.env.FLAME_DATA_DIR = prevDataDir;
      }
      await legacySeq.close();
    }

    const verifyScript = `
      (async () => {
        const assert = require('node:assert/strict');
        const fs = require('node:fs');
        const path = require('node:path');
        const { startServer, stopServer } = require('./server');
        const { createTestClient } = require('./test/helpers/httpClient');

        const client = await createTestClient(startServer, stopServer);
        try {
          const backups = fs.readdirSync(path.join(process.env.FLAME_DATA_DIR, 'db_backups'));
          assert.ok(backups.length >= 1, 'Expected pre-migration SQLite backup');

          const authRes = await client.request('/api/auth', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ password: 'file-backed-strong-secret-2026', duration: '1h' }),
          });
          assert.equal(authRes.status, 200);

          const apps = (await (await client.request('/api/apps')).json()).data;
          assert.equal(apps.length, 1);
          assert.equal(apps[0].name, 'Budget Tracker');
          assert.equal(apps[0].description, '');
          assert.equal(apps[0].group, '');

          const cats = (await (await client.request('/api/categories')).json()).data;
          assert.equal(cats.length, 1);
          assert.equal(cats[0].bookmarks.length, 1);
          assert.equal(cats[0].bookmarks[0].name, 'Hypervisor UI');
          assert.equal(cats[0].bookmarks[0].orderId, null);

          const cfg = (await (await client.request('/api/config')).json()).data;
          assert.equal(cfg.customTitle, 'Legacy Startpage');
          assert.match(cfg.defaultTheme, /^#/);
        } finally {
          await client.close();
        }
      })().catch((err) => {
        console.error(err);
        process.exit(1);
      });
    `;

    const boot = spawnSync(process.execPath, ['-e', verifyScript], {
      cwd: repoRoot,
      env: {
        PATH: process.env.PATH,
        NODE_ENV: 'production',
        FLAME_DATA_DIR: legacyDir,
        PASSWORD_FILE: secretFile,
      },
      encoding: 'utf-8',
      timeout: 15000,
    });

    assert.equal(
      boot.status,
      0,
      `Migration boot failed:\nSTDOUT:\n${boot.stdout}\nSTDERR:\n${boot.stderr}`
    );
  } finally {
    fs.rmSync(legacyDir, { recursive: true, force: true });
  }
});
