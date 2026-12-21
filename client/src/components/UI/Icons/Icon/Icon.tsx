import { useEffect, useState } from 'react';
import classes from './Icon.module.css';

import { Icon as MDIcon } from '@mdi/react';
import {
  mdiCancel,
  mdiClose,
  mdiCog,
  mdiDelete,
  mdiEye,
  mdiEyeOff,
  mdiPencil,
  mdiPin,
  mdiPinOff,
  mdiPlusBox,
} from '@mdi/js';

const STATIC_UI_ICONS: Record<string, string> = {
  mdiCancel,
  mdiClose,
  mdiCog,
  mdiDelete,
  mdiEye,
  mdiEyeOff,
  mdiPencil,
  mdiPin,
  mdiPinOff,
  mdiPlusBox,
};

const dynamicIconCache = new Map<string, string>();
const inflightRequests = new Map<string, Promise<string>>();

const fetchDynamicIconPath = (iconName: string): Promise<string> => {
  const cached = dynamicIconCache.get(iconName);
  if (cached) {
    return Promise.resolve(cached);
  }

  const inflight = inflightRequests.get(iconName);
  if (inflight) {
    return inflight;
  }

  const request = fetch(`/api/icons/${encodeURIComponent(iconName)}`)
    .then((res) => (res.ok ? res.json() : null))
    .then((payload) => {
      const resolved: string = payload?.data?.path || mdiCancel;
      dynamicIconCache.set(iconName, resolved);
      return resolved;
    })
    .catch(() => mdiCancel)
    .finally(() => {
      inflightRequests.delete(iconName);
    });

  inflightRequests.set(iconName, request);
  return request;
};

interface Props {
  icon: string;
  path?: string | null;
  color?: string;
}

export const Icon = ({ icon, path, color }: Props): JSX.Element => {
  const immediatePath =
    path || STATIC_UI_ICONS[icon] || dynamicIconCache.get(icon) || null;
  const [fetchedPath, setFetchedPath] = useState<string | null>(immediatePath);

  useEffect(() => {
    if (path || STATIC_UI_ICONS[icon]) {
      setFetchedPath(path || STATIC_UI_ICONS[icon]);
      return;
    }

    const cached = dynamicIconCache.get(icon);
    if (cached) {
      setFetchedPath(cached);
      return;
    }

    let cancelled = false;
    fetchDynamicIconPath(icon).then((resolved) => {
      if (!cancelled) {
        setFetchedPath(resolved);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [icon, path]);

  return (
    <MDIcon
      className={classes.Icon}
      path={immediatePath || fetchedPath || mdiCancel}
      color={color ? color : 'var(--color-primary)'}
    />
  );
};
