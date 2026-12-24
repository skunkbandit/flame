import { App } from '../interfaces';

export const UNGROUPED_SECTION_KEY = '__ungrouped__';
export const UNGROUPED_SECTION_LABEL = 'Other';
export const COLLAPSED_APP_GROUPS_STORAGE_KEY = 'flame_collapsed_app_groups';

export interface AppGroupSection {
  key: string;
  label: string;
  apps: App[];
  isUngrouped: boolean;
}

export const normalizeAppGroupKey = (group?: string): string => {
  const trimmed = (group || '').trim();
  return trimmed ? trimmed.toLowerCase() : '';
};

export const groupAppsForDisplay = (apps: App[]): AppGroupSection[] | null => {
  const hasNamedGroup = apps.some((app) => Boolean((app.group || '').trim()));
  if (!hasNamedGroup) {
    return null;
  }

  const sectionsByKey = new Map<string, AppGroupSection>();
  const orderedSections: AppGroupSection[] = [];
  const ungroupedApps: App[] = [];

  for (const app of apps) {
    const trimmed = (app.group || '').trim();
    if (!trimmed) {
      ungroupedApps.push(app);
      continue;
    }

    const key = trimmed.toLowerCase();
    let section = sectionsByKey.get(key);
    if (!section) {
      section = {
        key,
        label: trimmed,
        apps: [],
        isUngrouped: false,
      };
      sectionsByKey.set(key, section);
      orderedSections.push(section);
    }

    section.apps.push(app);
  }

  if (ungroupedApps.length > 0) {
    orderedSections.push({
      key: UNGROUPED_SECTION_KEY,
      label: UNGROUPED_SECTION_LABEL,
      apps: ungroupedApps,
      isUngrouped: true,
    });
  }

  return orderedSections;
};

export const getVisibleOrderedApps = (
  apps: App[],
  collapsedGroups?: Set<string>
): App[] => {
  const sections = groupAppsForDisplay(apps);
  if (!sections) {
    return apps;
  }

  const visible: App[] = [];
  for (const section of sections) {
    if (collapsedGroups && collapsedGroups.has(section.key)) {
      continue;
    }
    visible.push(...section.apps);
  }

  return visible;
};

export const extractDistinctGroupNames = (apps: App[]): string[] => {
  const byKey = new Map<string, string>();

  for (const app of apps) {
    const trimmed = (app.group || '').trim();
    if (!trimmed) {
      continue;
    }

    const key = trimmed.toLowerCase();
    if (!byKey.has(key)) {
      byKey.set(key, trimmed);
    }
  }

  return Array.from(byKey.values()).sort((a, b) =>
    a.localeCompare(b, undefined, { sensitivity: 'base' })
  );
};

export const loadCollapsedAppGroups = (): Set<string> => {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return new Set();
    }

    const raw = window.localStorage.getItem(COLLAPSED_APP_GROUPS_STORAGE_KEY);
    if (!raw) {
      return new Set();
    }

    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return new Set();
    }

    return new Set(
      parsed.filter((item): item is string => typeof item === 'string')
    );
  } catch {
    return new Set();
  }
};

export const saveCollapsedAppGroups = (collapsed: Set<string>): void => {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return;
    }

    window.localStorage.setItem(
      COLLAPSED_APP_GROUPS_STORAGE_KEY,
      JSON.stringify(Array.from(collapsed))
    );
  } catch {
    // Ignore storage quota or private-mode restrictions
  }
};
