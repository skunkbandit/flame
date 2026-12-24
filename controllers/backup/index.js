const fs = require('fs');
const { writeFile } = require('fs/promises');
const asyncWrapper = require('../../middleware/asyncWrapper');
const ErrorResponse = require('../../utils/ErrorResponse');
const App = require('../../models/App');
const Category = require('../../models/Category');
const Bookmark = require('../../models/Bookmark');
const { sequelize } = require('../../db');
const backupDB = require('../../db/utils/backupDb');
const loadConfig = require('../../utils/loadConfig');
const File = require('../../utils/File');
const { dataPath } = require('../../utils/dataDir');
const { resolveBoolean } = require('../../utils/authConfig');
const { invalidateHealthCache } = require('../../utils/healthMonitor');

// Allowlist of portable UI, layout, search, and theme keys (strictly excludes secrets, GPS coordinates, and host daemon settings)
const PORTABLE_CONFIG_KEYS = new Set([
  'isCelsius',
  'customTitle',
  'pinAppsByDefault',
  'pinCategoriesByDefault',
  'hideHeader',
  'useOrdering',
  'appsSameTab',
  'bookmarksSameTab',
  'searchSameTab',
  'hideApps',
  'hideCategories',
  'hideSearch',
  'defaultSearchProvider',
  'secondarySearchProvider',
  'useAmericanDate',
  'disableAutofocus',
  'greetingsSchema',
  'daySchema',
  'monthSchema',
  'showTime',
  'defaultTheme',
  'isKilometer',
  'weatherData',
  'hideDate',
  'enableHealthChecks',
]);

const appKey = (name, url) =>
  `${String(name).trim().toLowerCase()}|${String(url).trim().toLowerCase()}`;

const categoryKey = (name) => String(name).trim().toLowerCase();

const bookmarkKey = (name, url) =>
  `${String(name).trim().toLowerCase()}|${String(url).trim().toLowerCase()}`;

const readJsonFileSafe = (filePath, fallback) => {
  if (!fs.existsSync(filePath)) {
    return fallback;
  }
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf-8'));
  } catch {
    return fallback;
  }
};

// @desc      Export portable configuration (apps, categories/bookmarks, themes, queries, CSS, non-secret UI config)
// @route     GET /api/backup/export
// @access    Private
const exportBundle = asyncWrapper(async (req, res, next) => {
  const fullConfig = await loadConfig();
  const portableConfig = {};

  for (const key of PORTABLE_CONFIG_KEYS) {
    if (Object.prototype.hasOwnProperty.call(fullConfig, key)) {
      portableConfig[key] = fullConfig[key];
    }
  }

  const apps = await App.findAll({
    order: [
      ['orderId', 'ASC'],
      ['id', 'ASC'],
    ],
  });

  const categories = await Category.findAll({
    include: [{ model: Bookmark, as: 'bookmarks' }],
    order: [
      ['orderId', 'ASC'],
      ['id', 'ASC'],
      [{ model: Bookmark, as: 'bookmarks' }, 'orderId', 'ASC'],
      [{ model: Bookmark, as: 'bookmarks' }, 'id', 'ASC'],
    ],
  });

  const themesData = readJsonFileSafe(dataPath('themes.json'), { themes: [] });
  const customThemes = Array.isArray(themesData.themes)
    ? themesData.themes.filter((t) => t && t.isCustom)
    : [];

  const queriesData = readJsonFileSafe(dataPath('customQueries.json'), {
    queries: [],
  });
  const customQueries = Array.isArray(queriesData.queries)
    ? queriesData.queries
    : [];

  const cssPath = dataPath('flame.css');
  const customCss = fs.existsSync(cssPath) ? new File(cssPath).read() : '';

  res.setHeader('Cache-Control', 'private, no-store');
  res.status(200).json({
    success: true,
    data: {
      schemaVersion: 1,
      exportedAt: new Date().toISOString(),
      apps: apps.map((a) => ({
        name: a.name,
        url: a.url,
        icon: a.icon,
        description: a.description || '',
        aliases: a.aliases || '',
        group: a.group || '',
        isPinned: Boolean(a.isPinned),
        isPublic: Number(Boolean(a.isPublic)),
        orderId: a.orderId,
      })),
      categories: categories.map((c) => {
        const plain = c.get({ plain: true });
        return {
          name: plain.name,
          isPinned: Boolean(plain.isPinned),
          isPublic: Number(Boolean(plain.isPublic)),
          orderId: plain.orderId,
          bookmarks: (plain.bookmarks || []).map((b) => ({
            name: b.name,
            url: b.url,
            icon: b.icon || '',
            aliases: b.aliases || '',
            isPublic: Number(Boolean(b.isPublic)),
            orderId: b.orderId,
          })),
        };
      }),
      customThemes,
      customQueries,
      customCss,
      config: portableConfig,
    },
  });
});

const validateAndNormalizeBundle = (bundle) => {
  if (!bundle || typeof bundle !== 'object' || Array.isArray(bundle)) {
    throw new ErrorResponse('Import bundle must be a JSON object', 400);
  }

  if (bundle.schemaVersion !== 1) {
    throw new ErrorResponse(
      `Unsupported bundle schemaVersion (expected 1, received ${bundle.schemaVersion})`,
      400
    );
  }

  const rawApps = bundle.apps === undefined ? [] : bundle.apps;
  if (!Array.isArray(rawApps)) {
    throw new ErrorResponse('bundle.apps must be an array', 400);
  }

  const apps = rawApps.map((item, idx) => {
    if (
      !item ||
      typeof item.name !== 'string' ||
      !item.name.trim() ||
      typeof item.url !== 'string' ||
      !item.url.trim()
    ) {
      throw new ErrorResponse(
        `bundle.apps[${idx}] requires non-empty string name and url`,
        400
      );
    }

    return {
      name: item.name.trim(),
      url: item.url.trim(),
      icon: typeof item.icon === 'string' && item.icon.trim() ? item.icon.trim() : 'cancel',
      description: typeof item.description === 'string' ? item.description : '',
      aliases: typeof item.aliases === 'string' ? item.aliases.trim() : '',
      group: typeof item.group === 'string' ? item.group.trim() : '',
      isPinned: resolveBoolean(item.isPinned, true),
      isPublic: resolveBoolean(item.isPublic, true) ? 1 : 0,
      orderId: Number.isInteger(item.orderId) ? item.orderId : null,
    };
  });

  const rawCategories = bundle.categories === undefined ? [] : bundle.categories;
  if (!Array.isArray(rawCategories)) {
    throw new ErrorResponse('bundle.categories must be an array', 400);
  }

  const categories = rawCategories.map((cat, cIdx) => {
    if (!cat || typeof cat.name !== 'string' || !cat.name.trim()) {
      throw new ErrorResponse(
        `bundle.categories[${cIdx}] requires a non-empty string name`,
        400
      );
    }

    const rawBookmarks = cat.bookmarks === undefined ? [] : cat.bookmarks;
    if (!Array.isArray(rawBookmarks)) {
      throw new ErrorResponse(
        `bundle.categories[${cIdx}].bookmarks must be an array`,
        400
      );
    }

    const bookmarks = rawBookmarks.map((bm, bIdx) => {
      if (
        !bm ||
        typeof bm.name !== 'string' ||
        !bm.name.trim() ||
        typeof bm.url !== 'string' ||
        !bm.url.trim()
      ) {
        throw new ErrorResponse(
          `bundle.categories[${cIdx}].bookmarks[${bIdx}] requires non-empty string name and url`,
          400
        );
      }

      return {
        name: bm.name.trim(),
        url: bm.url.trim(),
        icon: typeof bm.icon === 'string' ? bm.icon.trim() : '',
        aliases: typeof bm.aliases === 'string' ? bm.aliases.trim() : '',
        isPublic: resolveBoolean(bm.isPublic, true) ? 1 : 0,
        orderId: Number.isInteger(bm.orderId) ? bm.orderId : null,
      };
    });

    return {
      name: cat.name.trim(),
      isPinned: resolveBoolean(cat.isPinned, true),
      isPublic: resolveBoolean(cat.isPublic, true) ? 1 : 0,
      orderId: Number.isInteger(cat.orderId) ? cat.orderId : null,
      bookmarks,
    };
  });

  const rawThemes = bundle.customThemes === undefined ? [] : bundle.customThemes;
  if (!Array.isArray(rawThemes)) {
    throw new ErrorResponse('bundle.customThemes must be an array', 400);
  }
  const customThemes = rawThemes
    .filter(
      (t) =>
        t &&
        typeof t.name === 'string' &&
        t.name.trim() &&
        t.colors &&
        typeof t.colors.primary === 'string' &&
        typeof t.colors.accent === 'string' &&
        typeof t.colors.background === 'string'
    )
    .map((t) => ({
      name: t.name.trim(),
      colors: {
        primary: t.colors.primary,
        accent: t.colors.accent,
        background: t.colors.background,
      },
      isCustom: true,
    }));

  const rawQueries = bundle.customQueries === undefined ? [] : bundle.customQueries;
  if (!Array.isArray(rawQueries)) {
    throw new ErrorResponse('bundle.customQueries must be an array', 400);
  }
  const customQueries = rawQueries
    .filter(
      (q) =>
        q &&
        typeof q.name === 'string' &&
        typeof q.prefix === 'string' &&
        typeof q.template === 'string' &&
        q.prefix.trim()
    )
    .map((q) => ({
      name: q.name.trim(),
      prefix: q.prefix.trim(),
      template: q.template.trim(),
    }));

  const filteredConfig = {};
  const ignoredSecretOrHostKeys = [];
  if (bundle.config && typeof bundle.config === 'object' && !Array.isArray(bundle.config)) {
    for (const [key, val] of Object.entries(bundle.config)) {
      if (PORTABLE_CONFIG_KEYS.has(key)) {
        filteredConfig[key] = val;
      } else {
        ignoredSecretOrHostKeys.push(key);
      }
    }
  }

  const customCss =
    typeof bundle.customCss === 'string' ? bundle.customCss : undefined;

  return {
    apps,
    categories,
    customThemes,
    customQueries,
    filteredConfig,
    ignoredSecretOrHostKeys,
    customCss,
  };
};

// @desc      Preview (dryRun) or apply portable configuration import
// @route     POST /api/backup/import
// @access    Private
const importBundle = asyncWrapper(async (req, res, next) => {
  const mode = req.body?.mode === 'replace' ? 'replace' : 'merge';
  // Fail-safe default: dryRun unless explicitly set to false
  const dryRun = req.body?.dryRun !== false;

  const normalized = validateAndNormalizeBundle(req.body?.bundle);

  const existingApps = await App.findAll();
  const existingCategories = await Category.findAll({
    include: [{ model: Bookmark, as: 'bookmarks' }],
  });

  const existingAppsByKey = new Map(
    existingApps.map((a) => [appKey(a.name, a.url), a])
  );
  const existingCatsByKey = new Map(
    existingCategories.map((c) => [categoryKey(c.name), c])
  );

  let appsToCreate = 0;
  let appsToUpdate = 0;
  const appsToRemove = mode === 'replace' ? existingApps.length : 0;

  if (mode === 'replace') {
    appsToCreate = normalized.apps.length;
  } else {
    for (const app of normalized.apps) {
      if (existingAppsByKey.has(appKey(app.name, app.url))) {
        appsToUpdate += 1;
      } else {
        appsToCreate += 1;
      }
    }
  }

  let catsToCreate = 0;
  let catsToUpdate = 0;
  const catsToRemove = mode === 'replace' ? existingCategories.length : 0;

  let bmsToCreate = 0;
  let bmsToUpdate = 0;
  const totalExistingBookmarks = existingCategories.reduce(
    (sum, c) => sum + (c.bookmarks ? c.bookmarks.length : 0),
    0
  );
  const bmsToRemove = mode === 'replace' ? totalExistingBookmarks : 0;

  if (mode === 'replace') {
    catsToCreate = normalized.categories.length;
    bmsToCreate = normalized.categories.reduce(
      (sum, c) => sum + c.bookmarks.length,
      0
    );
  } else {
    for (const cat of normalized.categories) {
      const existingCat = existingCatsByKey.get(categoryKey(cat.name));
      if (existingCat) {
        catsToUpdate += 1;
        const bmMap = new Map(
          (existingCat.bookmarks || []).map((b) => [bookmarkKey(b.name, b.url), b])
        );
        for (const bm of cat.bookmarks) {
          if (bmMap.has(bookmarkKey(bm.name, bm.url))) {
            bmsToUpdate += 1;
          } else {
            bmsToCreate += 1;
          }
        }
      } else {
        catsToCreate += 1;
        bmsToCreate += cat.bookmarks.length;
      }
    }
  }

  const summary = {
    mode,
    apps: {
      toCreate: appsToCreate,
      toUpdate: appsToUpdate,
      toRemove: appsToRemove,
    },
    categories: {
      toCreate: catsToCreate,
      toUpdate: catsToUpdate,
      toRemove: catsToRemove,
    },
    bookmarks: {
      toCreate: bmsToCreate,
      toUpdate: bmsToUpdate,
      toRemove: bmsToRemove,
    },
    customThemes: normalized.customThemes.length,
    customQueries: normalized.customQueries.length,
    configKeysApplied: Object.keys(normalized.filteredConfig),
    ignoredSecretOrHostKeys: normalized.ignoredSecretOrHostKeys,
    updatesCustomCss: normalized.customCss !== undefined,
  };

  if (dryRun) {
    return res.status(200).json({
      success: true,
      data: {
        dryRun: true,
        summary,
      },
    });
  }

  // Create pre-import SQLite backup before mutating database
  backupDB();

  await sequelize.transaction(async (transaction) => {
    if (mode === 'replace') {
      await Bookmark.destroy({ where: {}, transaction });
      await Category.destroy({ where: {}, transaction });
      await App.destroy({ where: {}, transaction });

      for (const app of normalized.apps) {
        await App.create(app, { transaction });
      }

      for (const cat of normalized.categories) {
        const createdCat = await Category.create(
          {
            name: cat.name,
            isPinned: cat.isPinned,
            isPublic: cat.isPublic,
            orderId: cat.orderId,
          },
          { transaction }
        );

        for (const bm of cat.bookmarks) {
          await Bookmark.create(
            {
              ...bm,
              categoryId: createdCat.id,
            },
            { transaction }
          );
        }
      }
    } else {
      for (const app of normalized.apps) {
        const existing = existingAppsByKey.get(appKey(app.name, app.url));
        if (existing) {
          await existing.update(app, { transaction });
        } else {
          const created = await App.create(app, { transaction });
          existingAppsByKey.set(appKey(created.name, created.url), created);
        }
      }

      for (const cat of normalized.categories) {
        let targetCat = existingCatsByKey.get(categoryKey(cat.name));
        if (targetCat) {
          await targetCat.update(
            {
              isPinned: cat.isPinned,
              isPublic: cat.isPublic,
              orderId: cat.orderId ?? targetCat.orderId,
            },
            { transaction }
          );
        } else {
          targetCat = await Category.create(
            {
              name: cat.name,
              isPinned: cat.isPinned,
              isPublic: cat.isPublic,
              orderId: cat.orderId,
            },
            { transaction }
          );
          targetCat.bookmarks = [];
          existingCatsByKey.set(categoryKey(cat.name), targetCat);
        }

        const bmMap = new Map(
          (targetCat.bookmarks || []).map((b) => [bookmarkKey(b.name, b.url), b])
        );
        for (const bm of cat.bookmarks) {
          const existingBm = bmMap.get(bookmarkKey(bm.name, bm.url));
          if (existingBm) {
            await existingBm.update(bm, { transaction });
          } else {
            const createdBm = await Bookmark.create(
              {
                ...bm,
                categoryId: targetCat.id,
              },
              { transaction }
            );
            bmMap.set(bookmarkKey(createdBm.name, createdBm.url), createdBm);
          }
        }
      }
    }
  });

  // Apply non-secret portable config keys while preserving existing secrets/coordinates/host settings
  if (Object.keys(normalized.filteredConfig).length > 0) {
    const existingConfig = await loadConfig();
    const mergedConfig = {
      ...existingConfig,
      ...normalized.filteredConfig,
    };
    await writeFile(dataPath('config.json'), JSON.stringify(mergedConfig));
  }

  // Apply custom themes (always preserving built-in themes)
  if (normalized.customThemes.length > 0 || mode === 'replace') {
    const themesPath = dataPath('themes.json');
    const themesData = readJsonFileSafe(themesPath, { themes: [] });
    const builtinThemes = (themesData.themes || []).filter((t) => !t.isCustom);
    const existingCustom =
      mode === 'replace'
        ? []
        : (themesData.themes || []).filter((t) => t.isCustom);

    const customByName = new Map(existingCustom.map((t) => [t.name, t]));
    for (const theme of normalized.customThemes) {
      customByName.set(theme.name, theme);
    }

    await writeFile(
      themesPath,
      JSON.stringify({
        themes: [...builtinThemes, ...Array.from(customByName.values())],
      })
    );
  }

  // Apply custom search queries
  if (normalized.customQueries.length > 0 || mode === 'replace') {
    const queriesPath = dataPath('customQueries.json');
    const queriesData = readJsonFileSafe(queriesPath, { queries: [] });
    const existingQueries =
      mode === 'replace' ? [] : queriesData.queries || [];

    const queriesByPrefix = new Map(existingQueries.map((q) => [q.prefix, q]));
    for (const query of normalized.customQueries) {
      queriesByPrefix.set(query.prefix, query);
    }

    await writeFile(
      queriesPath,
      JSON.stringify({ queries: Array.from(queriesByPrefix.values()) })
    );
  }

  // Apply custom CSS if included in bundle
  if (normalized.customCss !== undefined) {
    await writeFile(dataPath('flame.css'), normalized.customCss);
  }

  invalidateHealthCache();

  res.status(200).json({
    success: true,
    data: {
      dryRun: false,
      summary,
    },
  });
});

module.exports = {
  PORTABLE_CONFIG_KEYS,
  exportBundle,
  importBundle,
};
