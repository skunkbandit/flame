import { App, Bookmark, Category } from '../interfaces';

export interface NavigableSearchTarget {
  type: 'app' | 'bookmark';
  id: number;
  url: string;
}

export const parseAliases = (aliases?: string): string[] => {
  if (!aliases) {
    return [];
  }

  return aliases
    .split(/[,;\s]+/)
    .map((alias) => alias.trim().toLowerCase())
    .filter(Boolean);
};

export const scoreSearchMatch = (
  rawQuery: string,
  fields: {
    name: string;
    aliases?: string;
    group?: string;
    description?: string;
    url?: string;
    extra?: string;
  }
): number | null => {
  const q = rawQuery.trim().toLowerCase();
  if (!q) {
    return null;
  }

  const nameLower = (fields.name || '').toLowerCase();
  const groupLower = (fields.group || '').trim().toLowerCase();
  const aliasList = parseAliases(fields.aliases);
  const nameWords = nameLower.split(/[\s\-_/]+/).filter(Boolean);
  const groupWords = groupLower.split(/[\s\-_/&]+/).filter(Boolean);

  if (aliasList.includes(q)) {
    return 0;
  }

  if (nameLower === q) {
    return 1;
  }

  if (aliasList.some((alias) => alias.startsWith(q))) {
    return 2;
  }

  if (nameLower.startsWith(q)) {
    return 3;
  }

  if (nameWords.some((word) => word.startsWith(q))) {
    return 4;
  }

  if (groupLower && groupLower === q) {
    return 5;
  }

  if (
    groupLower &&
    (groupLower.startsWith(q) || groupWords.some((word) => word.startsWith(q)))
  ) {
    return 6;
  }

  if (aliasList.some((alias) => alias.includes(q))) {
    return 7;
  }

  if (nameLower.includes(q)) {
    return 8;
  }

  const haystack = [
    nameLower,
    aliasList.join(' '),
    groupLower,
    (fields.description || '').toLowerCase(),
    (fields.url || '').toLowerCase(),
    (fields.extra || '').toLowerCase(),
  ].join(' ');

  const tokens = q.split(/\s+/).filter(Boolean);
  if (tokens.length > 0 && tokens.every((token) => haystack.includes(token))) {
    return 9;
  }

  return null;
};

export const rankApps = (apps: App[], query: string): App[] => {
  return apps
    .map((app, index) => ({
      app,
      index,
      score: scoreSearchMatch(query, {
        name: app.name,
        aliases: app.aliases,
        group: app.group,
        description: app.description,
        url: app.url,
      }),
    }))
    .filter(
      (entry): entry is { app: App; index: number; score: number } =>
        entry.score !== null
    )
    .sort((a, b) => {
      if (a.score !== b.score) {
        return a.score - b.score;
      }

      const pinDiff = (b.app.isPinned ? 1 : 0) - (a.app.isPinned ? 1 : 0);
      if (pinDiff !== 0) {
        return pinDiff;
      }

      return a.index - b.index;
    })
    .map((entry) => entry.app);
};

export const rankBookmarks = (
  categories: Category[],
  query: string
): Bookmark[] => {
  const entries: { bookmark: Bookmark; index: number; score: number }[] = [];
  let index = 0;

  for (const category of categories) {
    for (const bookmark of category.bookmarks || []) {
      const score = scoreSearchMatch(query, {
        name: bookmark.name,
        aliases: bookmark.aliases,
        url: bookmark.url,
        extra: category.name,
      });

      if (score !== null) {
        entries.push({ bookmark, index, score });
      }
      index += 1;
    }
  }

  return entries
    .sort((a, b) => (a.score !== b.score ? a.score - b.score : a.index - b.index))
    .map((entry) => entry.bookmark);
};
