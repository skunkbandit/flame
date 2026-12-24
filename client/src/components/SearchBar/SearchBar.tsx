import {
  useRef,
  useEffect,
  useCallback,
  useMemo,
  useState,
  ChangeEvent,
  KeyboardEvent as ReactKeyboardEvent,
} from 'react';

// Redux
import { useDispatch, useSelector } from 'react-redux';

// Typescript
import { NavigableSearchTarget } from '../../utility';

// CSS
import classes from './SearchBar.module.css';

// Utils
import {
  matchSearchBangs,
  searchParser,
  urlParser,
  redirectUrl,
} from '../../utility';
import { State } from '../../store/reducers';
import { bindActionCreators } from 'redux';
import { actionCreators } from '../../store';

interface Props {
  setLocalSearch: (query: string) => void;
  navigableTargets: NavigableSearchTarget[];
  quickJumpTargets: NavigableSearchTarget[];
  selectedIndex: number;
  setSelectedIndex: (idx: number) => void;
  onTargetLaunch: (target: NavigableSearchTarget) => void;
  onAltHoldChange?: (held: boolean) => void;
}

const isEditableElement = (el: Element | null): boolean => {
  if (!el) {
    return false;
  }

  const tag = el.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') {
    return true;
  }

  return (el as HTMLElement).isContentEditable === true;
};

export const SearchBar = (props: Props): JSX.Element => {
  const { config, customQueries, loading } = useSelector(
    (state: State) => state.config
  );

  const dispatch = useDispatch();
  const { createNotification } = useMemo(
    () => bindActionCreators(actionCreators, dispatch),
    [dispatch]
  );

  const {
    setLocalSearch,
    navigableTargets,
    quickJumpTargets,
    selectedIndex,
    setSelectedIndex,
    onTargetLaunch,
    onAltHoldChange,
  } = props;

  const inputRef = useRef<HTMLInputElement>(null);
  const [rawInput, setRawInput] = useState<string>('');

  const bangHint = useMemo(
    () => matchSearchBangs(rawInput, customQueries),
    [rawInput, customQueries]
  );

  const applyInputValue = useCallback(
    (nextValue: string) => {
      if (inputRef.current) {
        inputRef.current.value = nextValue;
      }
      setRawInput(nextValue);

      const { isLocal, localQuery } = searchParser(nextValue);
      if (isLocal) {
        setLocalSearch(localQuery ?? nextValue);
      } else {
        setLocalSearch('');
      }
      setSelectedIndex(0);
    },
    [setLocalSearch, setSelectedIndex]
  );

  const clearSearch = useCallback(() => {
    applyInputValue('');
  }, [applyInputValue]);

  // Search bar autofocus once config has loaded
  useEffect(() => {
    if (!loading && !config.disableAutofocus) {
      inputRef.current?.focus();
    }
  }, [loading, config.disableAutofocus]);

  // Track Alt/Option hold state for subtle 1..9 card shortcut badges
  useEffect(() => {
    if (!onAltHoldChange) {
      return;
    }

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Alt' && !e.metaKey && !e.ctrlKey) {
        onAltHoldChange(true);
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'Alt' || !e.altKey) {
        onAltHoldChange(false);
      }
    };

    const handleBlur = () => onAltHoldChange(false);

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('blur', handleBlur);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('blur', handleBlur);
    };
  }, [onAltHoldChange]);

  // Global keyboard shortcuts: '/', '`', Cmd/Ctrl+K, Escape, and Alt+1..9 quick-jump
  useEffect(() => {
    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      const active = document.activeElement;

      // Alt+1..9 (Option+1..9 on macOS via physical e.code) quick-launches top 9 targets
      if (e.altKey && !e.metaKey && !e.ctrlKey && !e.shiftKey) {
        const digitMatch = e.code.match(/^Digit([1-9])$/);
        if (
          digitMatch &&
          (active === inputRef.current || !isEditableElement(active))
        ) {
          const slotIndex = Number(digitMatch[1]) - 1;
          const target = quickJumpTargets[slotIndex];
          if (target) {
            e.preventDefault();
            onAltHoldChange?.(false);
            onTargetLaunch(target);
            const sameTab =
              target.type === 'app'
                ? config.appsSameTab
                : config.bookmarksSameTab;
            redirectUrl(target.url, sameTab);
          }
          return;
        }
      }

      const isCmdK =
        (e.metaKey || e.ctrlKey) &&
        !e.shiftKey &&
        !e.altKey &&
        e.key.toLowerCase() === 'k';

      if (isCmdK) {
        e.preventDefault();
        inputRef.current?.focus();
        inputRef.current?.select();
        return;
      }

      if (e.key === 'Escape' && active !== inputRef.current) {
        clearSearch();
        return;
      }

      if (active !== inputRef.current && !isEditableElement(active)) {
        if (
          (e.key === '/' || e.key === '`') &&
          !e.metaKey &&
          !e.ctrlKey &&
          !e.altKey
        ) {
          e.preventDefault();
          inputRef.current?.focus();
          inputRef.current?.select();
        }
      }
    };

    window.addEventListener('keydown', handleGlobalKeyDown);
    return () => window.removeEventListener('keydown', handleGlobalKeyDown);
  }, [
    clearSearch,
    config.appsSameTab,
    config.bookmarksSameTab,
    onAltHoldChange,
    onTargetLaunch,
    quickJumpTargets,
  ]);

  const handleInputChange = (e: ChangeEvent<HTMLInputElement>) => {
    applyInputValue(e.target.value);
  };

  const selectBangPrefix = (prefix: string) => {
    const next = `/${prefix} `;
    applyInputValue(next);
    inputRef.current?.focus();
  };

  const handleKeyDown = (e: ReactKeyboardEvent<HTMLInputElement>) => {
    const total = navigableTargets.length;
    const clampedIdx =
      total > 0 ? Math.min(Math.max(selectedIndex, 0), total - 1) : 0;

    if (
      e.key === 'Tab' &&
      !e.shiftKey &&
      bangHint?.mode === 'suggest' &&
      bangHint.matches.length > 0
    ) {
      e.preventDefault();
      selectBangPrefix(bangHint.matches[0].prefix);
      return;
    }

    if (e.key === 'ArrowDown' || (e.ctrlKey && e.key.toLowerCase() === 'n')) {
      if (total > 0) {
        e.preventDefault();
        setSelectedIndex((clampedIdx + 1) % total);
      }
      return;
    }

    if (e.key === 'ArrowUp' || (e.ctrlKey && e.key.toLowerCase() === 'p')) {
      if (total > 0) {
        e.preventDefault();
        setSelectedIndex((clampedIdx - 1 + total) % total);
      }
      return;
    }

    if (e.key === 'Escape') {
      e.preventDefault();
      if (inputRef.current?.value) {
        clearSearch();
      } else {
        inputRef.current?.blur();
      }
      return;
    }

    if (e.key === 'Enter') {
      e.preventDefault();
      const currentValue = inputRef.current?.value || '';
      const {
        isLocal,
        encodedURL,
        primarySearch,
        secondarySearch,
        isURL,
        sameTab,
        rawQuery,
      } = searchParser(currentValue);

      // Cmd/Ctrl+Enter always opens in a new tab; Shift+Enter opens in same tab
      const effectiveSameTab =
        e.metaKey || e.ctrlKey ? false : e.shiftKey ? true : sameTab;

      if (!primarySearch.prefix) {
        createNotification({
          title: 'Error',
          message: 'Prefix not found',
        });
      } else if (isURL) {
        const url = urlParser(currentValue)[1];
        redirectUrl(url, effectiveSameTab);
      } else if (isLocal) {
        const activeTarget = total > 0 ? navigableTargets[clampedIdx] : null;

        if (activeTarget) {
          onTargetLaunch(activeTarget);
          redirectUrl(activeTarget.url, effectiveSameTab);
        } else if (!/^ *$/.test(rawQuery)) {
          let template = primarySearch.template;
          if (primarySearch.prefix === 'l') {
            template = secondarySearch.template;
          }
          const url = `${template}${encodedURL}`;
          redirectUrl(url, effectiveSameTab);
        }
      } else {
        const url = `${primarySearch.template}${encodedURL}`;
        redirectUrl(url, effectiveSameTab);
      }
    }
  };

  return (
    <div className={classes.SearchContainer}>
      <input
        ref={inputRef}
        type="text"
        className={classes.SearchBar}
        aria-label="Search applications and bookmarks"
        onChange={handleInputChange}
        onKeyDown={handleKeyDown}
        onDoubleClick={clearSearch}
      />

      {bangHint && (
        <div className={classes.BangHintsRow} aria-live="polite">
          {bangHint.mode === 'suggest' ? (
            bangHint.matches.length > 0 ? (
              bangHint.matches.map((provider) => (
                <button
                  key={`${provider.isCustom ? 'c' : 'b'}-${provider.prefix}`}
                  type="button"
                  className={classes.BangPill}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => selectBangPrefix(provider.prefix)}
                >
                  <span className={classes.BangPrefix}>
                    /{provider.prefix}
                  </span>
                  <span>{provider.name}</span>
                </button>
              ))
            ) : (
              <span className={classes.BangStatus}>
                No search provider matches /{bangHint.typedPrefix}
              </span>
            )
          ) : bangHint.activeProvider ? (
            <span className={classes.BangStatus}>
              Search with{' '}
              <strong className={classes.BangActiveName}>
                {bangHint.activeProvider.name}
              </strong>{' '}
              (/{bangHint.activeProvider.prefix}) — press Enter
            </span>
          ) : (
            <span className={classes.BangStatus}>
              Unknown search prefix /{bangHint.typedPrefix}
            </span>
          )}
        </div>
      )}
    </div>
  );
};
