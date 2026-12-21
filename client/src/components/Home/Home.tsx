import { useState, useEffect, useMemo, Fragment } from 'react';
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
  NavigableSearchTarget,
  rankApps,
  rankBookmarks,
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
  const { getApps, getCategories } = bindActionCreators(
    actionCreators,
    dispatch
  );

  const [localSearch, setLocalSearch] = useState<string>('');
  const [selectedIndex, setSelectedIndex] = useState<number>(0);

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

  // Derive ranked results synchronously from live state so search entered while loading never stays stale
  const appSearchResult = useMemo(() => {
    if (!isSearching) {
      return null;
    }
    return rankApps(apps, trimmedQuery);
  }, [isSearching, apps, trimmedQuery]);

  const matchedBookmarks = useMemo(() => {
    if (!isSearching) {
      return null;
    }
    return rankBookmarks(categories, trimmedQuery);
  }, [isSearching, categories, trimmedQuery]);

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
    (isAuthenticated || isSearching || apps.some((a) => a.isPinned));

  const showBookmarksSection =
    !config.hideCategories &&
    (isAuthenticated ||
      (isSearching && (categories.length > 0 || (matchedBookmarks?.length ?? 0) > 0)) ||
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
          selectedIndex={selectedIndex}
          setSelectedIndex={setSelectedIndex}
        />
      ) : (
        <div></div>
      )}

      <Header />

      {!isAuthenticated &&
      !isSearching &&
      !apps.some((a) => a.isPinned) &&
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
              apps={
                !appSearchResult
                  ? apps.filter(({ isPinned }) => isPinned)
                  : appSearchResult
              }
              totalApps={apps.length}
              searching={isSearching}
              selectedAppId={
                activeTarget?.type === 'app' ? activeTarget.id : null
              }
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
            />
          )}
        </Fragment>
      ) : (
        <></>
      )}

      <Link to="/settings" className={classes.SettingsButton}>
        <Icon icon="mdiCog" color="var(--color-background)" />
      </Link>
    </Container>
  );
};
