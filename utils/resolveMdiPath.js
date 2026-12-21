let mdiDictionary = null;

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

  const normalized = trimmed.replace(/^mdi-/i, '');
  const pascal = normalized
    .split('-')
    .filter(Boolean)
    .map((word) => `${word[0].toUpperCase()}${word.slice(1)}`)
    .join('');

  return pascal ? `mdi${pascal}` : 'mdiCancel';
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
  resolveMdiPath,
  attachIconPath,
  attachCategoryIconPaths,
};
