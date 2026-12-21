import { lazy, Suspense, useEffect, useMemo } from 'react';
import { BrowserRouter, Route, Switch } from 'react-router-dom';
import 'external-svg-loader';

// Redux
import { useDispatch, useSelector } from 'react-redux';
import { bindActionCreators } from 'redux';
import {
  autoLogin,
  getApps,
  getCategories,
  getConfig,
} from './store/action-creators';
import { actionCreators, store } from './store';
import { State } from './store/reducers';

// Utils
import { decodeToken, parsePABToTheme } from './utility';

// Critical-path route & UI
import { Home } from './components/Home/Home';
import { NotificationCenter } from './components/NotificationCenter/NotificationCenter';
import { Spinner } from './components/UI';

// Lazy-loaded management & editing screens
const Settings = lazy(() =>
  import('./components/Settings/Settings').then((m) => ({
    default: m.Settings,
  }))
);
const Apps = lazy(() =>
  import('./components/Apps/Apps').then((m) => ({ default: m.Apps }))
);
const Bookmarks = lazy(() =>
  import('./components/Bookmarks/Bookmarks').then((m) => ({
    default: m.Bookmarks,
  }))
);

// Apply saved theme immediately before first render to avoid flash
if (localStorage.theme) {
  store.dispatch<any>(actionCreators.setTheme(parsePABToTheme(localStorage.theme)));
}

// Kick off critical data fetches in parallel before React mounts
store.dispatch<any>(getConfig());

if (localStorage.token) {
  // autoLogin validates token and dispatches getConfig, getApps, and getCategories
  store.dispatch<any>(autoLogin());
} else {
  store.dispatch<any>(getApps());
  store.dispatch<any>(getCategories());
}

export const App = (): JSX.Element => {
  const { config, loading } = useSelector((state: State) => state.config);
  const { token } = useSelector((state: State) => state.auth);

  const dispatch = useDispatch();
  const { fetchQueries, setTheme, logout, createNotification } = useMemo(
    () => bindActionCreators(actionCreators, dispatch),
    [dispatch]
  );

  // Defer custom search query prefixes off the initial link-render critical path
  useEffect(() => {
    const win = window as Window & {
      requestIdleCallback?: (cb: () => void) => number;
      cancelIdleCallback?: (id: number) => void;
    };

    if (typeof win.requestIdleCallback === 'function') {
      const idleId = win.requestIdleCallback(() => fetchQueries());
      return () => win.cancelIdleCallback?.(idleId);
    }

    const timerId = window.setTimeout(() => fetchQueries(), 0);
    return () => window.clearTimeout(timerId);
  }, [fetchQueries]);

  // Schedule a single exact timeout for session expiration instead of a 1Hz polling interval
  useEffect(() => {
    const activeToken = token || localStorage.token;
    if (!activeToken) {
      return;
    }

    let remainingMs = 0;
    try {
      const expiresAtMs = decodeToken(activeToken).exp * 1000;
      remainingMs = expiresAtMs - Date.now();
    } catch {
      remainingMs = -1;
    }

    const expireSession = () => {
      logout();
      createNotification({
        title: 'Info',
        message: 'Session expired. You have been logged out',
      });
    };

    if (remainingMs <= 0) {
      expireSession();
      return;
    }

    // setTimeout max safe 32-bit signed delay (~24.8 days); cap and re-evaluate on next mount/update
    const MAX_TIMEOUT_MS = 2_147_483_647;
    const delayMs = Math.min(remainingMs, MAX_TIMEOUT_MS);
    const timeoutId = window.setTimeout(() => {
      if (Date.now() >= decodeToken(activeToken).exp * 1000) {
        expireSession();
      }
    }, delayMs);

    return () => window.clearTimeout(timeoutId);
  }, [token, createNotification, logout]);

  // If there is no user theme, apply the server default theme once config arrives
  useEffect(() => {
    if (!loading && !localStorage.theme) {
      setTheme(parsePABToTheme(config.defaultTheme), false);
    }
  }, [loading, config.defaultTheme, setTheme]);

  return (
    <>
      <BrowserRouter>
        <Suspense fallback={<Spinner />}>
          <Switch>
            <Route exact path="/" component={Home} />
            <Route path="/settings" component={Settings} />
            <Route path="/applications" component={Apps} />
            <Route path="/bookmarks" component={Bookmarks} />
          </Switch>
        </Suspense>
      </BrowserRouter>
      <NotificationCenter />
    </>
  );
};
