const http = require('http');
const https = require('https');
const App = require('../models/App');
const loadConfig = require('./loadConfig');

const CACHE_TTL_MS = 30_000;
const POLL_INTERVAL_MS = 60_000;
const PROBE_TIMEOUT_MS = 4_000;
const RETRY_DELAY_MS = 200;
const MAX_CONCURRENCY = 4;

const BLOCKED_METADATA_HOSTS = new Set([
  '169.254.169.254',
  '[fd00:ec2::254]',
  'fd00:ec2::254',
  'metadata.google.internal',
]);

let cachedAtMs = 0;
let cachedStatuses = new Map();
let inFlightSweep = null;
let pollTimer = null;

const hasScheme = (raw) => /^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(raw);

const normalizeHttpProbeUrl = (rawUrl) => {
  if (typeof rawUrl !== 'string') {
    return null;
  }

  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return null;
  }

  const candidate = hasScheme(trimmed) ? trimmed : `http://${trimmed}`;

  let parsed;
  try {
    parsed = new URL(candidate);
  } catch {
    return null;
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return null;
  }

  if (!parsed.hostname) {
    return null;
  }

  const hostLower = parsed.hostname.toLowerCase();
  if (
    BLOCKED_METADATA_HOSTS.has(hostLower) ||
    hostLower.startsWith('169.254.')
  ) {
    return null;
  }

  // Never transmit embedded credentials or URL fragments during passive reachability probes
  parsed.username = '';
  parsed.password = '';
  parsed.hash = '';

  return parsed;
};

const sanitizeErrorCode = (err) => {
  const code = err && typeof err.code === 'string' ? err.code.trim() : '';
  if (/^[A-Z0-9_]{2,32}$/.test(code)) {
    return code;
  }
  return 'UNREACHABLE';
};

const probeOnce = (parsedUrl, method = 'HEAD', timeoutMs = PROBE_TIMEOUT_MS) =>
  new Promise((resolve) => {
    const transport = parsedUrl.protocol === 'https:' ? https : http;
    let settled = false;

    const finish = (result) => {
      if (!settled) {
        settled = true;
        resolve(result);
      }
    };

    const req = transport.request(
      parsedUrl,
      {
        method,
        timeout: timeoutMs,
        // Passive reachability probe sends zero credentials and discards bodies;
        // tolerate self-signed LAN certificates so local appliances do not false-alarm.
        rejectUnauthorized: false,
        headers: {
          'User-Agent': 'Flame-HealthCheck/1.0',
          Accept: '*/*',
          Connection: 'close',
        },
      },
      (res) => {
        const statusCode = Number(res.statusCode) || 0;
        res.resume();
        req.destroy();

        if (statusCode >= 100 && statusCode < 500) {
          finish({ ok: true, statusCode });
        } else {
          finish({
            ok: false,
            statusCode,
            reason: statusCode ? `HTTP ${statusCode}` : 'UNREACHABLE',
          });
        }
      }
    );

    req.on('timeout', () => {
      req.destroy();
      finish({ ok: false, reason: 'TIMEOUT' });
    });

    req.on('error', (err) => {
      finish({ ok: false, reason: sanitizeErrorCode(err) });
    });

    req.end();
  });

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const probeAppReachability = async (parsedUrl) => {
  const first = await probeOnce(parsedUrl, 'HEAD');
  if (first.ok) {
    return {
      ok: true,
      checkedAt: new Date().toISOString(),
    };
  }

  // Confirm failure once with GET after a brief pause to avoid transient blips and HEAD-hostile servers
  await delay(RETRY_DELAY_MS);
  const second = await probeOnce(parsedUrl, 'GET');
  if (second.ok) {
    return {
      ok: true,
      checkedAt: new Date().toISOString(),
    };
  }

  return {
    ok: false,
    reason: second.reason || first.reason || 'UNREACHABLE',
    checkedAt: new Date().toISOString(),
  };
};

const runSweep = async () => {
  const config = await loadConfig();
  if (!config.enableHealthChecks) {
    cachedStatuses = new Map();
    cachedAtMs = 0;
    return cachedStatuses;
  }

  const pinnedApps = await App.findAll({
    where: { isPinned: true },
    attributes: ['id', 'url', 'isPublic', 'isPinned'],
  });

  const targets = [];
  for (const app of pinnedApps) {
    const parsedUrl = normalizeHttpProbeUrl(app.url);
    if (parsedUrl) {
      targets.push({
        id: app.id,
        isPublic: Boolean(app.isPublic),
        parsedUrl,
      });
    }
  }

  const results = new Map();
  let cursor = 0;

  const worker = async () => {
    while (cursor < targets.length) {
      const target = targets[cursor];
      cursor += 1;
      const status = await probeAppReachability(target.parsedUrl);
      results.set(target.id, {
        ...status,
        isPublic: target.isPublic,
      });
    }
  };

  const workerCount = Math.min(MAX_CONCURRENCY, targets.length);
  await Promise.all(Array.from({ length: workerCount }, () => worker()));

  cachedStatuses = results;
  cachedAtMs = Date.now();
  return cachedStatuses;
};

const triggerSweepSingleFlight = () => {
  if (!inFlightSweep) {
    inFlightSweep = runSweep().finally(() => {
      inFlightSweep = null;
    });
  }
  return inFlightSweep;
};

const ensureBackgroundMonitor = () => {
  if (pollTimer) {
    return;
  }

  pollTimer = setInterval(() => {
    loadConfig()
      .then((cfg) => {
        if (cfg.enableHealthChecks) {
          return triggerSweepSingleFlight();
        }
        stopHealthMonitor();
        return null;
      })
      .catch(() => {});
  }, POLL_INTERVAL_MS);

  if (typeof pollTimer.unref === 'function') {
    pollTimer.unref();
  }
};

const stopHealthMonitor = () => {
  if (pollTimer) {
    clearInterval(pollTimer);
    pollTimer = null;
  }
  cachedStatuses = new Map();
  cachedAtMs = 0;
};

const invalidateHealthCache = () => {
  cachedAtMs = 0;
};

const getHealthSnapshot = async ({ isAuthenticated = false } = {}) => {
  const config = await loadConfig();
  if (!config.enableHealthChecks) {
    stopHealthMonitor();
    return {
      enabled: false,
      statuses: {},
    };
  }

  ensureBackgroundMonitor();

  const isFresh = cachedAtMs > 0 && Date.now() - cachedAtMs < CACHE_TTL_MS;
  const map = isFresh ? cachedStatuses : await triggerSweepSingleFlight();

  const statuses = {};
  for (const [appId, entry] of map.entries()) {
    if (!isAuthenticated && !entry.isPublic) {
      continue;
    }

    statuses[appId] = isAuthenticated
      ? {
          ok: entry.ok,
          ...(entry.reason ? { reason: entry.reason } : {}),
          checkedAt: entry.checkedAt,
        }
      : {
          ok: entry.ok,
          checkedAt: entry.checkedAt,
        };
  }

  return {
    enabled: true,
    statuses,
  };
};

module.exports = {
  normalizeHttpProbeUrl,
  getHealthSnapshot,
  invalidateHealthCache,
  stopHealthMonitor,
};
