import { useCallback, useMemo, useState } from 'react';
import classes from './AppGrid.module.css';
import { Link } from 'react-router-dom';
import { App, AppHealthMap } from '../../../interfaces/App';

import { AppCard } from '../AppCard/AppCard';
import { Message } from '../../UI';
import {
  groupAppsForDisplay,
  loadCollapsedAppGroups,
  saveCollapsedAppGroups,
} from '../../../utility';

interface Props {
  apps: App[];
  totalApps?: number;
  searching: boolean;
  selectedAppId?: number | null;
  healthMap?: AppHealthMap;
  quickJumpMap?: Record<number, number>;
  collapsedGroups?: Set<string>;
  onToggleGroup?: (groupKey: string) => void;
  onAppLaunch?: (appId: number) => void;
}

export const AppGrid = (props: Props): JSX.Element => {
  const [internalCollapsed, setInternalCollapsed] = useState<Set<string>>(() =>
    loadCollapsedAppGroups()
  );

  const activeCollapsed = props.collapsedGroups ?? internalCollapsed;

  const internalToggleGroup = useCallback((groupKey: string): void => {
    setInternalCollapsed((prev) => {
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

  const toggleGroup = props.onToggleGroup ?? internalToggleGroup;

  const sections = useMemo(() => {
    if (props.searching) {
      return null;
    }
    return groupAppsForDisplay(props.apps);
  }, [props.apps, props.searching]);

  const renderCard = (app: App): JSX.Element => (
    <AppCard
      key={app.id}
      app={app}
      isSelected={props.selectedAppId === app.id}
      health={props.healthMap ? props.healthMap[app.id] : undefined}
      quickJumpNumber={
        props.quickJumpMap && props.quickJumpMap[app.id]
          ? props.quickJumpMap[app.id]
          : null
      }
      onLaunch={props.onAppLaunch}
    />
  );

  if (props.searching || props.apps.length) {
    if (!props.apps.length) {
      return <Message>No apps match your search criteria</Message>;
    }

    if (sections) {
      return (
        <div className={classes.GroupedAppSections}>
          {sections.map((section) => {
            const isCollapsed = activeCollapsed.has(section.key);

            return (
              <section
                key={section.key}
                className={`${classes.AppGroupSection} ${
                  isCollapsed ? classes.AppGroupSectionCollapsed : ''
                }`.trim()}
              >
                <button
                  type="button"
                  className={classes.GroupHeader}
                  onClick={() => toggleGroup(section.key)}
                  aria-expanded={!isCollapsed}
                >
                  <svg
                    viewBox="0 0 24 24"
                    aria-hidden="true"
                    className={`${classes.GroupChevron} ${
                      isCollapsed ? classes.GroupChevronCollapsed : ''
                    }`.trim()}
                  >
                    <path d="M7.41,8.58L12,13.17L16.59,8.58L18,10L12,16L6,10L7.41,8.58Z" />
                  </svg>
                  <span className={classes.GroupTitle}>{section.label}</span>
                  <span className={classes.GroupCount}>
                    ({section.apps.length})
                  </span>
                </button>

                {!isCollapsed && (
                  <div className={classes.AppGrid}>
                    {section.apps.map(renderCard)}
                  </div>
                )}
              </section>
            );
          })}
        </div>
      );
    }

    return <div className={classes.AppGrid}>{props.apps.map(renderCard)}</div>;
  }

  if (props.totalApps) {
    return (
      <Message>
        There are no pinned applications. You can pin them from the{' '}
        <Link to="/applications">/applications</Link> menu
      </Message>
    );
  }

  return (
    <Message>
      You don't have any applications. You can add a new one from{' '}
      <Link to="/applications">/applications</Link> menu
    </Message>
  );
};
