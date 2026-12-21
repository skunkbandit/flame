import { lazy, Suspense, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';

// Redux
import { useSelector } from 'react-redux';
import { State } from '../../../store/reducers';

// CSS
import classes from './Header.module.css';

// Utils
import { getDateTime } from './functions/getDateTime';
import { greeter } from './functions/greeter';

const LazyWeatherWidget = lazy(() =>
  import('../../Widgets/WeatherWidget/WeatherWidget').then((m) => ({
    default: m.WeatherWidget,
  }))
);

export const Header = (): JSX.Element => {
  const {
    loading: configLoading,
    config: { hideHeader, hideDate, showTime, WEATHER_API_KEY },
  } = useSelector((state: State) => state.config);

  const [dateTime, setDateTime] = useState<string>(getDateTime());
  const [greeting, setGreeting] = useState<string>(greeter());

  useEffect(() => {
    const refreshMs = showTime ? 1000 : 60000;

    setDateTime(getDateTime());
    setGreeting(greeter());

    const dateTimeInterval = window.setInterval(() => {
      setDateTime(getDateTime());
      setGreeting(greeter());
    }, refreshMs);

    return () => window.clearInterval(dateTimeInterval);
  }, [showTime]);

  const weatherEnabled = !configLoading && Boolean(WEATHER_API_KEY);

  return (
    <header className={classes.Header}>
      {(!hideDate || showTime) && <p>{dateTime}</p>}

      <Link to="/settings" className={classes.SettingsLink}>
        Go to Settings
      </Link>

      {!hideHeader && (
        <span className={classes.HeaderMain}>
          <h1>{greeting}</h1>
          {weatherEnabled && (
            <Suspense fallback={null}>
              <LazyWeatherWidget />
            </Suspense>
          )}
        </span>
      )}
    </header>
  );
};
