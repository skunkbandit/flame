import { App, Bookmark, Category } from '../interfaces';
import { computeFrecencyScore, frecencyKey, FrecencyMap } from './frecency';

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

export const rankApps = (
  apps: App[],
  query: string,
  frecency?: FrecencyMap,
  now: number = Date.now()
): App[] => {
  return apps
    .map((app, index) => ({
      app,
      index,
      frecencyScore: frecency
        ? computeFrecencyScore(frecency[frecencyKey('app', app.id)], now)
        : 0,
      score: scoreSearchMatch(query, {
        name: app.name,
        aliases: app.aliases,
        group: app.group,
        description: app.description,
        url: app.url,
      }),
    }))
    .filter(
      (
        entry
      ): entry is {
        app: App;
        index: number;
        frecencyScore: number;
        score: number;
      } => entry.score !== null
    )
    .sort((a, b) => {
      if (a.score !== b.score) {
        return a.score - b.score;
      }

      if (b.frecencyScore !== a.frecencyScore) {
        return b.frecencyScore - a.frecencyScore;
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
  query: string,
  frecency?: FrecencyMap,
  now: number = Date.now()
): Bookmark[] => {
  const entries: {
    bookmark: Bookmark;
    index: number;
    frecencyScore: number;
    score: number;
  }[] = [];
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
        entries.push({
          bookmark,
          index,
          frecencyScore: frecency
            ? computeFrecencyScore(
                frecency[frecencyKey('bookmark', bookmark.id)],
                now
              )
            : 0,
          score,
        });
      }
      index += 1;
    }
  }

  return entries
    .sort((a, b) => {
      if (a.score !== b.score) {
        return a.score - b.score;
      }

      if (b.frecencyScore !== a.frecencyScore) {
        return b.frecencyScore - a.frecencyScore;
      }

      return a.index - b.index;
    })
    .map((entry) => entry.bookmark);
};
