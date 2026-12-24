let mdiDictionary = null;
let mdiSearchIndex = null;

const STARTER_ICON_SLUGS = [
  'server',
  'home-automation',
  'nas',
  'docker',
  'shield-lock',
  'television',
  'cloud',
  'database',
  'chart-line',
  'cog',
  'folder',
  'book-open-outline',
  'router-wireless',
  'camera',
  'music',
  'filmstrip',
  'harddisk',
  'console',
  'lock',
  'bell',
  'file-document',
  'calendar',
  'email',
  'web',
];

const getMdiDictionary = () => {
  if (!mdiDictionary) {
    mdiDictionary = require('@mdi/js');
  }

  return mdiDictionary;
};

const isCustomAssetIcon = (icon) =>
  typeof icon !== 'string' ||
  icon.trim() === '' ||
  /\.(jpeg|jpg|png|ico|svg)$/i.test(icon.trim());

const toMdiKey = (rawName) => {
  const trimmed = String(rawName || '').trim();

  if (!trimmed) {
    return 'mdiCancel';
  }

  if (/^mdi[A-Z]/.test(trimmed)) {
    return trimmed;
  }

  const normalized = trimmed.replace(/^mdi-?/i, '').replace(/[\s_]+/g, '-');
  const pascal = normalized
    .split('-')
    .filter(Boolean)
    .map((word) => `${word[0].toUpperCase()}${word.slice(1).toLowerCase()}`)
    .join('');

  return pascal ? `mdi${pascal}` : 'mdiCancel';
};

const toKebabSlug = (mdiKey) =>
  String(mdiKey)
    .slice(3)
    .replace(/(?!^)([A-Z])/g, '-$1')
    .toLowerCase();

const getMdiSearchIndex = () => {
  if (!mdiSearchIndex) {
    const dict = getMdiDictionary();
    mdiSearchIndex = Object.keys(dict)
      .filter((key) => /^mdi[A-Z0-9]/.test(key) && typeof dict[key] === 'string')
      .map((key) => {
        const name = toKebabSlug(key);
        return {
          name,
          segments: name.split('-'),
          key,
          path: dict[key],
        };
      });
  }

  return mdiSearchIndex;
};

const searchMdiIcons = (rawQuery = '', rawLimit = 24) => {
  const parsedLimit = Number.parseInt(String(rawLimit), 10);
  const limit = Number.isFinite(parsedLimit)
    ? Math.min(Math.max(parsedLimit, 1), 48)
    : 24;

  const index = getMdiSearchIndex();
  const normalizedQuery = String(rawQuery || '')
    .trim()
    .toLowerCase()
    .replace(/^mdi-?/i, '')
    .replace(/[\s_]+/g, '-');

  if (!normalizedQuery) {
    const bySlug = new Map(index.map((entry) => [entry.name, entry]));
    const starters = [];

    for (const slug of STARTER_ICON_SLUGS) {
      const hit = bySlug.get(slug);
      if (hit) {
        starters.push({ name: hit.name, key: hit.key, path: hit.path });
      }
      if (starters.length >= limit) {
        break;
      }
    }

    return starters;
  }

  const tokens = normalizedQuery.split('-').filter(Boolean);
  const matches = [];

  for (const entry of index) {
    let score = null;

    if (entry.name === normalizedQuery) {
      score = 0;
    } else if (entry.name.startsWith(normalizedQuery)) {
      score = 1;
    } else if (entry.segments.some((seg) => seg.startsWith(normalizedQuery))) {
      score = 2;
    } else if (
      tokens.length > 0 &&
      tokens.every((tok) => entry.name.includes(tok))
    ) {
      score = 3;
    }

    if (score !== null) {
      matches.push({ entry, score });
    }
  }

  matches.sort((a, b) => {
    if (a.score !== b.score) {
      return a.score - b.score;
    }
    if (a.entry.name.length !== b.entry.name.length) {
      return a.entry.name.length - b.entry.name.length;
    }
    return a.entry.name.localeCompare(b.entry.name);
  });

  return matches.slice(0, limit).map(({ entry }) => ({
    name: entry.name,
    key: entry.key,
    path: entry.path,
  }));
};

const resolveMdiPath = (icon) => {
  if (isCustomAssetIcon(icon)) {
    return null;
  }

  const dict = getMdiDictionary();
  const key = toMdiKey(icon);

  return dict[key] || dict.mdiCancel;
};

const toPlainObject = (item) =>
  item && typeof item.get === 'function' ? item.get({ plain: true }) : { ...item };

const attachIconPath = (item) => {
  if (!item) {
    return item;
  }

  const plain = toPlainObject(item);
  return {
    ...plain,
    iconPath: resolveMdiPath(plain.icon),
  };
};

const attachCategoryIconPaths = (category) => {
  if (!category) {
    return category;
  }

  const plain = toPlainObject(category);
  return {
    ...plain,
    bookmarks: Array.isArray(plain.bookmarks)
      ? plain.bookmarks.map(attachIconPath)
      : plain.bookmarks,
  };
};

module.exports = {
  toMdiKey,
  toKebabSlug,
  searchMdiIcons,
  resolveMdiPath,
  attachIconPath,
  attachCategoryIconPaths,
};
