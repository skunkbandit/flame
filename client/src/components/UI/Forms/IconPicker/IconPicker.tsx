import {
  useEffect,
  useRef,
  useState,
  KeyboardEvent as ReactKeyboardEvent,
} from 'react';
import axios from 'axios';
import { InputGroup } from '../InputGroup/InputGroup';
import { ApiResponse } from '../../../../interfaces';
import classes from './IconPicker.module.css';

interface IconSearchHit {
  name: string;
  key: string;
  path: string;
}

interface SingleIconLookup {
  icon: string;
  path: string | null;
}

interface Props {
  id: string;
  name: string;
  label: string;
  value: string;
  required?: boolean;
  placeholder?: string;
  onChange: (nextIcon: string) => void;
  onSwitchToUpload: () => void;
}

const isDirectAssetOrUrl = (val: string): boolean => {
  const trimmed = val.trim();
  if (!trimmed) {
    return false;
  }
  return (
    /^https?:\/\//i.test(trimmed) ||
    /\.(jpeg|jpg|png|ico|svg)$/i.test(trimmed)
  );
};

export const IconPicker = ({
  id,
  name,
  label,
  value,
  required = false,
  placeholder = 'server, nas, home-automation...',
  onChange,
  onSwitchToUpload,
}: Props): JSX.Element => {
  const [isOpen, setIsOpen] = useState<boolean>(false);
  const [results, setResults] = useState<IconSearchHit[]>([]);
  const [previewPath, setPreviewPath] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  const trimmedValue = (value || '').trim();
  const isCustomAsset = isDirectAssetOrUrl(trimmedValue);

  // Close tray when clicking outside
  useEffect(() => {
    if (!isOpen) {
      return;
    }

    const handlePointerDown = (e: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setIsOpen(false);
      }
    };

    document.addEventListener('mousedown', handlePointerDown);
    return () => document.removeEventListener('mousedown', handlePointerDown);
  }, [isOpen]);

  // Keep live SVG preview synchronized with typed/edited MDI slug
  useEffect(() => {
    if (!trimmedValue || isCustomAsset) {
      setPreviewPath(null);
      return;
    }

    const exactInTray = results.find(
      (item) => item.name === trimmedValue.toLowerCase().replace(/^mdi-?/i, '')
    );
    if (exactInTray) {
      setPreviewPath(exactInTray.path);
      return;
    }

    let cancelled = false;
    const timer = window.setTimeout(() => {
      axios
        .get<ApiResponse<SingleIconLookup>>(
          `/api/icons/${encodeURIComponent(trimmedValue)}`
        )
        .then((res) => {
          if (!cancelled) {
            setPreviewPath(res.data.data?.path || null);
          }
        })
        .catch(() => {
          if (!cancelled) {
            setPreviewPath(null);
          }
        });
    }, 120);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [trimmedValue, isCustomAsset, results]);

  // Fetch ranked MDI icon matches while tray is open
  useEffect(() => {
    if (!isOpen || isCustomAsset) {
      return;
    }

    let cancelled = false;
    const timer = window.setTimeout(() => {
      axios
        .get<ApiResponse<IconSearchHit[]>>('/api/icons', {
          params: { q: trimmedValue, limit: 24 },
        })
        .then((res) => {
          if (!cancelled) {
            setResults(res.data.data || []);
          }
        })
        .catch(() => {
          if (!cancelled) {
            setResults([]);
          }
        });
    }, 120);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [isOpen, trimmedValue, isCustomAsset]);

  const handleInputKeyDown = (e: ReactKeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape' && isOpen) {
      e.preventDefault();
      e.stopPropagation();
      setIsOpen(false);
    }
  };

  const handlePick = (hit: IconSearchHit) => {
    setPreviewPath(hit.path);
    onChange(hit.name);
    setIsOpen(false);
  };

  const customAssetSrc =
    isCustomAsset && trimmedValue
      ? /^https?:\/\//i.test(trimmedValue)
        ? trimmedValue
        : `/uploads/${trimmedValue}`
      : null;

  return (
    <div ref={containerRef} className={classes.PickerWrapper}>
      <InputGroup>
        <label htmlFor={id}>{label}</label>
        <div className={classes.InputRow}>
          <div className={classes.IconPreview} aria-hidden="true">
            {customAssetSrc ? (
              <img
                src={customAssetSrc}
                alt=""
                className={classes.PreviewImg}
              />
            ) : previewPath ? (
              <svg viewBox="0 0 24 24" className={classes.PreviewSvg}>
                <path d={previewPath} />
              </svg>
            ) : (
              <span className={classes.PreviewPlaceholder}>?</span>
            )}
          </div>
          <input
            type="text"
            name={name}
            id={id}
            placeholder={placeholder}
            required={required}
            autoComplete="off"
            value={value}
            onFocus={() => setIsOpen(true)}
            onKeyDown={handleInputKeyDown}
            onChange={(e) => {
              onChange(e.target.value);
              setIsOpen(true);
            }}
          />
        </div>

        {isOpen && !isCustomAsset && results.length > 0 && (
          <div
            className={classes.ResultsTray}
            role="listbox"
            aria-label="Matching Material Design Icons"
          >
            {results.map((hit) => {
              const isSelected =
                trimmedValue.toLowerCase().replace(/^mdi-?/i, '') === hit.name;

              return (
                <button
                  key={hit.key}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  title={hit.name}
                  className={`${classes.IconOption} ${
                    isSelected ? classes.IconOptionSelected : ''
                  }`.trim()}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => handlePick(hit)}
                >
                  <svg viewBox="0 0 24 24" className={classes.OptionSvg}>
                    <path d={hit.path} />
                  </svg>
                  <span className={classes.OptionLabel}>{hit.name}</span>
                </button>
              );
            })}
          </div>
        )}

        <span>
          Type to search MDI icons visually, or enter an image URL.
        </span>
        <span onClick={onSwitchToUpload} className={classes.Switch}>
          Switch to custom icon upload
        </span>
      </InputGroup>
    </div>
  );
};
