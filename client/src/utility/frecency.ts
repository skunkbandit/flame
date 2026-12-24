export const FRECENCY_STORAGE_KEY = 'flame_launch_frecency';
const MAX_FRECENCY_ENTRIES = 200;

const DAY_MS = 24 * 60 * 60 * 1000;

export interface FrecencyEntry {
  count: number;
  lastUsed: number;
}

export type FrecencyMap = Record<string, FrecencyEntry>;

export const frecencyKey = (type: 'app' | 'bookmark', id: number): string =>
  `${type}:${id}`;

export const computeFrecencyScore = (
  entry?: FrecencyEntry,
  now: number = Date.now()
): number => {
  if (!entry || typeof entry.count !== 'number' || entry.count <= 0) {
    return 0;
  }

  const ageMs = Math.max(0, now - (entry.lastUsed || 0));
  let weight = 0.2;

  if (ageMs <= DAY_MS) {
    weight = 1.0;
  } else if (ageMs <= 7 * DAY_MS) {
    weight = 0.7;
  } else if (ageMs <= 30 * DAY_MS) {
    weight = 0.4;
  }

  return entry.count * weight;
};

export const loadFrecencyMap = (): FrecencyMap => {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return {};
    }

    const raw = window.localStorage.getItem(FRECENCY_STORAGE_KEY);
    if (!raw) {
      return {};
    }

    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return {};
    }

    const cleaned: FrecencyMap = {};
    for (const [key, val] of Object.entries(parsed)) {
      if (
        val &&
        typeof val === 'object' &&
        typeof (val as FrecencyEntry).count === 'number' &&
        (val as FrecencyEntry).count > 0
      ) {
        cleaned[key] = {
          count: Math.floor((val as FrecencyEntry).count),
          lastUsed: Number((val as FrecencyEntry).lastUsed) || 0,
        };
      }
    }

    return cleaned;
  } catch {
    return {};
  }
};

export const saveFrecencyMap = (map: FrecencyMap): void => {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return;
    }

    window.localStorage.setItem(FRECENCY_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota or private-mode restrictions
  }
};

export const recordLaunch = (
  type: 'app' | 'bookmark',
  id: number,
  now: number = Date.now()
): FrecencyMap => {
  const current = loadFrecencyMap();
  const key = frecencyKey(type, id);
  const existing = current[key];

  const updated: FrecencyMap = {
    ...current,
    [key]: {
      count: (existing?.count || 0) + 1,
      lastUsed: now,
    },
  };

  const keys = Object.keys(updated);
  if (keys.length > MAX_FRECENCY_ENTRIES) {
    const trimmedEntries = Object.entries(updated)
      .sort(
        (a, b) =>
          computeFrecencyScore(b[1], now) - computeFrecencyScore(a[1], now)
      )
      .slice(0, MAX_FRECENCY_ENTRIES);

    const bounded: FrecencyMap = {};
    for (const [k, v] of trimmedEntries) {
      bounded[k] = v;
    }
    saveFrecencyMap(bounded);
    return bounded;
  }

  saveFrecencyMap(updated);
  return updated;
};
