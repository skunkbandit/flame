import { useEffect, useState } from 'react';
import axios from 'axios';
import { ApiResponse, AppHealthMap } from '../interfaces';
import { applyAuth } from './applyAuth';

interface HealthEndpointPayload {
  enabled: boolean;
  statuses: AppHealthMap;
}

const POLL_MS = 60_000;

export const useAppsHealth = (
  enabled: boolean,
  isAuthenticated: boolean
): AppHealthMap => {
  const [healthMap, setHealthMap] = useState<AppHealthMap>({});

  useEffect(() => {
    if (!enabled) {
      setHealthMap({});
      return;
    }

    let cancelled = false;
    let lastFetchedAt = 0;

    const fetchHealth = () => {
      if (
        typeof document !== 'undefined' &&
        document.visibilityState === 'hidden'
      ) {
        return;
      }

      lastFetchedAt = Date.now();
      axios
        .get<ApiResponse<HealthEndpointPayload>>('/api/apps/health', {
          headers: applyAuth(),
        })
        .then((res) => {
          if (!cancelled) {
            const payload = res.data.data;
            setHealthMap(payload?.enabled ? payload.statuses || {} : {});
          }
        })
        .catch(() => {
          // Fail silent: never flash false unreachable dots if the dashboard API itself blips
        });
    };

    const win = window as Window & {
      requestIdleCallback?: (cb: () => void) => number;
      cancelIdleCallback?: (id: number) => void;
    };

    let idleId: number | null = null;
    let initTimerId: number | null = null;

    if (typeof win.requestIdleCallback === 'function') {
      idleId = win.requestIdleCallback(fetchHealth);
    } else {
      initTimerId = window.setTimeout(fetchHealth, 150);
    }

    const intervalId = window.setInterval(fetchHealth, POLL_MS);

    const handleVisibilityChange = () => {
      if (
        document.visibilityState === 'visible' &&
        Date.now() - lastFetchedAt >= POLL_MS
      ) {
        fetchHealth();
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      cancelled = true;
      if (idleId !== null) {
        win.cancelIdleCallback?.(idleId);
      }
      if (initTimerId !== null) {
        window.clearTimeout(initTimerId);
      }
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [enabled, isAuthenticated]);

  return healthMap;
};
