import {
  useRef,
  useEffect,
  useCallback,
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
import { searchParser, urlParser, redirectUrl } from '../../utility';
import { State } from '../../store/reducers';
import { bindActionCreators } from 'redux';
import { actionCreators } from '../../store';

interface Props {
  setLocalSearch: (query: string) => void;
  navigableTargets: NavigableSearchTarget[];
  selectedIndex: number;
  setSelectedIndex: (idx: number) => void;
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
  const { config, loading } = useSelector((state: State) => state.config);

  const dispatch = useDispatch();
  const { createNotification } = bindActionCreators(actionCreators, dispatch);

  const {
    setLocalSearch,
    navigableTargets,
    selectedIndex,
    setSelectedIndex,
  } = props;

  const inputRef = useRef<HTMLInputElement>(null);

  const clearSearch = useCallback(() => {
    if (inputRef.current) {
      inputRef.current.value = '';
    }
    setLocalSearch('');
    setSelectedIndex(0);
  }, [setLocalSearch, setSelectedIndex]);

  // Search bar autofocus once config has loaded
  useEffect(() => {
    if (!loading && !config.disableAutofocus) {
      inputRef.current?.focus();
    }
  }, [loading, config.disableAutofocus]);

  // Global keyboard shortcuts: '/', '`', or Cmd/Ctrl+K to focus search; Escape to clear
  useEffect(() => {
    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      const active = document.activeElement;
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
        if ((e.key === '/' || e.key === '`') && !e.metaKey && !e.ctrlKey && !e.altKey) {
          e.preventDefault();
          inputRef.current?.focus();
          inputRef.current?.select();
        }
      }
    };

    window.addEventListener('keydown', handleGlobalKeyDown);
    return () => window.removeEventListener('keydown', handleGlobalKeyDown);
  }, [clearSearch]);

  const handleInputChange = (e: ChangeEvent<HTMLInputElement>) => {
    const rawValue = e.target.value;
    const { isLocal, localQuery } = searchParser(rawValue);

    if (isLocal) {
      setLocalSearch(localQuery ?? rawValue);
    } else {
      setLocalSearch('');
    }
    setSelectedIndex(0);
  };

  const handleKeyDown = (e: ReactKeyboardEvent<HTMLInputElement>) => {
    const total = navigableTargets.length;
    const clampedIdx = total > 0 ? Math.min(Math.max(selectedIndex, 0), total - 1) : 0;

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
    </div>
  );
};
