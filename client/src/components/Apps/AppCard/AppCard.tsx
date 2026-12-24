import { useEffect, useRef } from 'react';
import classes from './AppCard.module.css';
import { Icon } from '../../UI';
import {
  iconParser,
  isImage,
  isSvg,
  isUrl,
  recordLaunch,
  urlParser,
} from '../../../utility';

import { App, AppHealthStatus } from '../../../interfaces';
import { useSelector } from 'react-redux';
import { State } from '../../../store/reducers';

interface Props {
  app: App;
  isSelected?: boolean;
  health?: AppHealthStatus;
  quickJumpNumber?: number | null;
  onLaunch?: (appId: number) => void;
}

export const AppCard = ({
  app,
  isSelected = false,
  health,
  quickJumpNumber = null,
  onLaunch,
}: Props): JSX.Element => {
  const { config } = useSelector((state: State) => state.config);
  const cardRef = useRef<HTMLAnchorElement>(null);

  useEffect(() => {
    if (isSelected && cardRef.current) {
      cardRef.current.scrollIntoView({ block: 'nearest' });
    }
  }, [isSelected]);

  const [displayUrl, redirectUrl] = urlParser(app.url);

  let iconEl: JSX.Element;
  const { icon } = app;

  if (isImage(icon)) {
    const source = isUrl(icon) ? icon : `/uploads/${icon}`;

    iconEl = (
      <img
        src={source}
        alt={`${app.name} icon`}
        className={classes.CustomIcon}
      />
    );
  } else if (isSvg(icon)) {
    const source = isUrl(icon) ? icon : `/uploads/${icon}`;

    iconEl = (
      <div className={classes.CustomIcon}>
        <svg
          data-src={source}
          fill="var(--color-primary)"
          className={classes.CustomIcon}
        ></svg>
      </div>
    );
  } else {
    iconEl = <Icon icon={iconParser(icon)} path={app.iconPath} />;
  }

  const isDown = Boolean(health && health.ok === false);
  const healthTooltip = isDown
    ? health?.reason
      ? `Unreachable (${health.reason})`
      : 'Unreachable'
    : undefined;

  const handleClick = () => {
    if (onLaunch) {
      onLaunch(app.id);
    } else {
      recordLaunch('app', app.id);
    }
  };

  return (
    <a
      ref={cardRef}
      href={redirectUrl}
      target={config.appsSameTab ? '' : '_blank'}
      rel="noreferrer"
      aria-current={isSelected ? 'true' : undefined}
      onClick={handleClick}
      className={`${classes.AppCard} ${
        isSelected ? classes.AppCardSelected : ''
      }`.trim()}
    >
      <div className={classes.AppCardIcon}>{iconEl}</div>
      <div className={classes.AppCardDetails}>
        <div className={classes.AppTitleRow}>
          <h5>{app.name}</h5>
          {isDown && (
            <span
              className={classes.HealthDotDown}
              role="status"
              aria-label={healthTooltip}
              title={healthTooltip}
            />
          )}
          {quickJumpNumber !== null && (
            <span className={classes.QuickJumpBadge} aria-hidden="true">
              {quickJumpNumber}
            </span>
          )}
        </div>
        <span>{!app.description.length ? displayUrl : app.description}</span>
      </div>
    </a>
  );
};
