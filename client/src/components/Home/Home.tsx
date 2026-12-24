import { useState, useEffect, useMemo, useCallback, Fragment } from 'react';
import { Link } from 'react-router-dom';

// Redux
import { useDispatch, useSelector } from 'react-redux';
import { State } from '../../store/reducers';
import { bindActionCreators } from 'redux';
import { actionCreators } from '../../store';

// Typescript
import { Category } from '../../interfaces';

// UI
import { Icon, Container, SectionHeadline, Spinner, Message } from '../UI';

// CSS
import classes from './Home.module.css';

// Components
import { AppGrid } from '../Apps/AppGrid/AppGrid';
import { BookmarkGrid } from '../Bookmarks/BookmarkGrid/BookmarkGrid';
import { SearchBar } from '../SearchBar/SearchBar';
import { Header } from './Header/Header';

// Utils
import {
  FrecencyMap,
  NavigableSearchTarget,
  getVisibleOrderedApps,
  loadCollapsedAppGroups,
  loadFrecencyMap,
  rankApps,
  rankBookmarks,
  recordLaunch,
  saveCollapsedAppGroups,
  useAppsHealth,
} from '../../utility';

export const Home = (): JSX.Element => {
  const {
    apps: { apps, loading: appsLoading, bootstrapped: appsBootstrapped },
    bookmarks: {
      categories,
      loading: bookmarksLoading,
      bootstrapped: bookmarksBootstrapped,
    },
    config: { config },
    auth: { isAuthenticated },
  } = useSelector((state: State) => state);

  const dispatch = useDispatch();
  const { getApps, getCategories } = useMemo(
    () => bindActionCreators(actionCreators, dispatch),
    [dispatch]
  );

  const [localSearch, setLocalSearch] = useState<string>('');
  const [selectedIndex, setSelectedIndex] = useState<number>(0);
  const [altHeld, setAltHeld] = useState<boolean>(false);
  const [frecencyMap, setFrecencyMap] = useState<FrecencyMap>(() =>
    loadFrecencyMap()
  );
  const [collapsedGroups, setCollapsedGroups] = useState<Set<string>>(() =>
    loadCollapsedAppGroups()
  );

  const healthMap = useAppsHealth(
    Boolean(config.enableHealthChecks),
    isAuthenticated
  );

  const trimmedQuery = localSearch.trim();
  const isSearching = trimmedQuery.length > 0;

  // Load applications if not already bootstrapped at startup
  useEffect(() => {
    if (!appsBootstrapped) {
      getApps();
    }
  }, [appsBootstrapped, getApps]);

  // Load bookmark categories if not already bootstrapped at startup
  useEffect(() => {
    if (!bookmarksBootstrapped) {
      getCategories();
    }
  }, [bookmarksBootstrapped, getCategories]);

  const handleToggleGroup = useCallback((groupKey: string) => {
    setCollapsedGroups((prev) => {
      const next = new Set(prev);
      if (next.has(groupKey)) {
        next.delete(groupKey);
      } else {
        next.add(groupKey);
      }
      saveCollapsedAppGroups(next);
      return next;
    });
  }, []);

  const handleRecordTargetLaunch = useCallback(
    (target: NavigableSearchTarget) => {
      setFrecencyMap(recordLaunch(target.type, target.id));
    },
    []
  );

  const handleAppLaunch = useCallback((appId: number) => {
    setFrecencyMap(recordLaunch('app', appId));
  }, []);

  const handleBookmarkLaunch = useCallback((bookmarkId: number) => {
    setFrecencyMap(recordLaunch('bookmark', bookmarkId));
  }, []);

  const pinnedApps = useMemo(
    () => apps.filter(({ isPinned }) => isPinned),
    [apps]
  );

  // Derive ranked results synchronously from live state + local frecency tie-breaker
  const appSearchResult = useMemo(() => {
    if (!isSearching) {
      return null;
    }
    return rankApps(apps, trimmedQuery, frecencyMap);
  }, [isSearching, apps, trimmedQuery, frecencyMap]);

  const matchedBookmarks = useMemo(() => {
    if (!isSearching) {
      return null;
    }
    return rankBookmarks(categories, trimmedQuery, frecencyMap);
  }, [isSearching, categories, trimmedQuery, frecencyMap]);

  const bookmarkSearchResult = useMemo<Category[] | null>(() => {
    if (!isSearching || !matchedBookmarks) {
      return null;
    }

    return [
      {
        id: -1,
        name: 'Search Results',
        isPinned: true,
        isPublic: true,
        orderId: 0,
        createdAt: new Date(0),
        updatedAt: new Date(0),
        bookmarks: matchedBookmarks,
      },
    ];
  }, [isSearching, matchedBookmarks]);

  const showAppsSection =
    !config.hideApps &&
    (isAuthenticated || isSearching || pinnedApps.length > 0);

  const showBookmarksSection =
    !config.hideCategories &&
    (isAuthenticated ||
      (isSearching &&
        (categories.length > 0 || (matchedBookmarks?.length ?? 0) > 0)) ||
      categories.some((c) => c.isPinned));

  const navigableTargets = useMemo<NavigableSearchTarget[]>(() => {
    if (!isSearching) {
      return [];
    }

    const targets: NavigableSearchTarget[] = [];

    if (showAppsSection && appSearchResult) {
      for (const app of appSearchResult) {
        targets.push({ type: 'app', id: app.id, url: app.url });
      }
    }

    if (showBookmarksSection && matchedBookmarks) {
      for (const bookmark of matchedBookmarks) {
        targets.push({
          type: 'bookmark',
          id: bookmark.id,
          url: bookmark.url,
        });
      }
    }

    return targets;
  }, [
    isSearching,
    showAppsSection,
    appSearchResult,
    showBookmarksSection,
    matchedBookmarks,
  ]);

  // Alt+1..9 targets: top 9 search hits while searching, or top 9 visible (non-collapsed) pinned apps otherwise
  const quickJumpTargets = useMemo<NavigableSearchTarget[]>(() => {
    if (isSearching) {
      return navigableTargets.slice(0, 9);
    }

    if (!showAppsSection) {
      return [];
    }

    return getVisibleOrderedApps(pinnedApps, collapsedGroups)
      .slice(0, 9)
      .map((app) => ({ type: 'app', id: app.id, url: app.url }));
  }, [
    isSearching,
    navigableTargets,
    showAppsSection,
    pinnedApps,
    collapsedGroups,
  ]);

  const { appQuickJumpMap, bookmarkQuickJumpMap } = useMemo(() => {
    if (!altHeld) {
      return {
        appQuickJumpMap: undefined,
        bookmarkQuickJumpMap: undefined,
      };
    }

    const appMap: Record<number, number> = {};
    const bmMap: Record<number, number> = {};

    quickJumpTargets.forEach((target, idx) => {
      if (target.type === 'app') {
        appMap[target.id] = idx + 1;
      } else {
        bmMap[target.id] = idx + 1;
      }
    });

    return {
      appQuickJumpMap: appMap,
      bookmarkQuickJumpMap: bmMap,
    };
  }, [altHeld, quickJumpTargets]);

  const activeTarget =
    navigableTargets.length > 0
      ? navigableTargets[Math.min(selectedIndex, navigableTargets.length - 1)]
      : null;

  return (
    <Container>
      {!config.hideSearch ? (
        <SearchBar
          setLocalSearch={setLocalSearch}
          navigableTargets={navigableTargets}
          quickJumpTargets={quickJumpTargets}
          selectedIndex={selectedIndex}
          setSelectedIndex={setSelectedIndex}
          onTargetLaunch={handleRecordTargetLaunch}
          onAltHoldChange={setAltHeld}
        />
      ) : (
        <div></div>
      )}

      <Header />

      {!isAuthenticated &&
      !isSearching &&
      pinnedApps.length === 0 &&
      !categories.some((c) => c.isPinned) ? (
        <Message>
          Welcome to Flame! Go to <Link to="/settings/app">/settings</Link>,
          login and start customizing your new homepage
        </Message>
      ) : (
        <></>
      )}

      {showAppsSection ? (
        <Fragment>
          <SectionHeadline title="Applications" link="/applications" />
          {appsLoading ? (
            <Spinner />
          ) : (
            <AppGrid
              apps={!appSearchResult ? pinnedApps : appSearchResult}
              totalApps={apps.length}
              searching={isSearching}
              selectedAppId={
                activeTarget?.type === 'app' ? activeTarget.id : null
              }
              healthMap={healthMap}
              quickJumpMap={appQuickJumpMap}
              collapsedGroups={collapsedGroups}
              onToggleGroup={handleToggleGroup}
              onAppLaunch={handleAppLaunch}
            />
          )}
          <div className={classes.HomeSpace}></div>
        </Fragment>
      ) : (
        <></>
      )}

      {showBookmarksSection ? (
        <Fragment>
          <SectionHeadline title="Bookmarks" link="/bookmarks" />
          {bookmarksLoading ? (
            <Spinner />
          ) : (
            <BookmarkGrid
              categories={
                !bookmarkSearchResult
                  ? categories.filter(
                      ({ isPinned, bookmarks }) => isPinned && bookmarks.length
                    )
                  : bookmarkSearchResult
              }
              totalCategories={categories.length}
              searching={isSearching}
              fromHomepage={true}
              selectedBookmarkId={
                activeTarget?.type === 'bookmark' ? activeTarget.id : null
              }
              quickJumpMap={bookmarkQuickJumpMap}
              onBookmarkLaunch={handleBookmarkLaunch}
            />
          )}
          <div className={classes.HomeSpace}></div>
        </Fragment>
      ) : (
        <></>
      )}

      <Link to="/settings" className={classes.SettingsButton}>
        <Icon icon="mdiCog" color="var(--color-primary)" />
      </Link>
    </Container>
  );
};
