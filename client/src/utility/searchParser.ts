import searchQueries from './searchQueries.json';
import { Query, SearchResult } from '../interfaces';
import { store } from '../store/store';
import { isUrlOrIp } from '.';

export interface SearchBangProvider extends Query {
  isCustom: boolean;
}

export interface SearchBangHint {
  mode: 'suggest' | 'active';
  typedPrefix: string;
  activeProvider: SearchBangProvider | null;
  matches: SearchBangProvider[];
}

export const matchSearchBangs = (
  rawInput: string,
  customQueries: Query[] = []
): SearchBangHint | null => {
  if (!rawInput.startsWith('/')) {
    return null;
  }

  const parsed = rawInput.match(/^\/([a-z0-9]*)(?:\s+(.*))?$/i);
  if (!parsed) {
    return null;
  }

  const typedPrefix = (parsed[1] || '').toLowerCase();
  const hasSpace = /^\/[a-z0-9]*\s/i.test(rawInput);

  const builtIn: SearchBangProvider[] = searchQueries.queries
    .filter((q) => q.prefix !== 'l')
    .map((q) => ({ ...q, isCustom: false }));
  const custom: SearchBangProvider[] = customQueries.map((q) => ({
    ...q,
    isCustom: true,
  }));
  const allProviders = [...custom, ...builtIn];

  if (hasSpace) {
    const exact =
      allProviders.find((p) => p.prefix.toLowerCase() === typedPrefix) || null;
    return {
      mode: 'active',
      typedPrefix,
      activeProvider: exact,
      matches: exact ? [exact] : [],
    };
  }

  const matches = allProviders
    .filter(
      (p) =>
        !typedPrefix ||
        p.prefix.toLowerCase().startsWith(typedPrefix) ||
        p.name.toLowerCase().includes(typedPrefix)
    )
    .slice(0, 8);

  return {
    mode: 'suggest',
    typedPrefix,
    activeProvider: null,
    matches,
  };
};

export const searchParser = (searchQuery: string): SearchResult => {
  const queries = searchQueries.queries;

  const result: SearchResult = {
    isLocal: false,
    isURL: false,
    sameTab: false,
    encodedURL: '',
    localQuery: '',
    primarySearch: {
      name: '',
      prefix: '',
      template: '',
    },
    secondarySearch: {
      name: '',
      prefix: '',
      template: '',
    },
    rawQuery: searchQuery,
  };

  const { customQueries, config } = store.getState().config;

  // Check if url or ip was passed
  result.isURL = isUrlOrIp(searchQuery);

  // Match prefix and query
  const splitQuery = searchQuery.match(/^\/([a-z0-9]+)[ ](.+)$/i);

  // Extract prefix
  const prefix = splitQuery ? splitQuery[1] : config.defaultSearchProvider;
  const effectiveQuery = splitQuery ? splitQuery[2] : searchQuery;

  // Encode url
  const encodedURL = encodeURIComponent(effectiveQuery);

  // Find primary search engine template
  const findProvider = (targetPrefix: string) => {
    const normalized = (targetPrefix || '').toLowerCase();
    return [...queries, ...customQueries].find(
      (q) => q.prefix.toLowerCase() === normalized
    );
  };

  const primarySearch = findProvider(prefix);
  const secondarySearch = findProvider(config.secondarySearchProvider);

  // If search providers were found
  if (primarySearch) {
    result.primarySearch = primarySearch;
    result.encodedURL = encodedURL;
    result.localQuery = effectiveQuery;

    if (prefix.toLowerCase() === 'l') {
      result.isLocal = true;
    }

    result.sameTab = config.searchSameTab;

    if (secondarySearch) {
      result.secondarySearch = secondarySearch;
    }

    return result;
  }

  return result;
};
