import { ChangeEvent, Fragment, useState } from 'react';
import axios from 'axios';
import { useDispatch } from 'react-redux';
import { bindActionCreators } from 'redux';
import { actionCreators } from '../../../store';
import { ApiResponse } from '../../../interfaces';
import { Button, InputGroup, Message, SettingsHeadline } from '../../UI';
import { applyAuth } from '../../../utility';

interface ImportCounts {
  toCreate: number;
  toUpdate: number;
  toRemove: number;
}

interface ImportSummary {
  mode: 'merge' | 'replace';
  apps: ImportCounts;
  categories: ImportCounts;
  bookmarks: ImportCounts;
  customThemes: number;
  customQueries: number;
  configKeysApplied: string[];
  ignoredSecretOrHostKeys: string[];
  updatesCustomCss: boolean;
}

interface ImportResponse {
  dryRun: boolean;
  summary: ImportSummary;
}

export const BackupSettings = (): JSX.Element => {
  const dispatch = useDispatch();
  const {
    createNotification,
    getApps,
    getCategories,
    getConfig,
    fetchThemes,
    fetchQueries,
  } = bindActionCreators(actionCreators, dispatch);

  const [parsedBundle, setParsedBundle] = useState<Record<string, unknown> | null>(
    null
  );
  const [selectedFileName, setSelectedFileName] = useState<string>('');
  const [mode, setMode] = useState<'merge' | 'replace'>('merge');
  const [preview, setPreview] = useState<ImportSummary | null>(null);
  const [busy, setBusy] = useState<boolean>(false);

  const handleExport = async () => {
    try {
      setBusy(true);
      const res = await axios.get<ApiResponse<Record<string, unknown>>>(
        '/api/backup/export',
        { headers: applyAuth() }
      );

      const blob = new Blob([JSON.stringify(res.data.data, null, 2)], {
        type: 'application/json',
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      const dateSlug = new Date().toISOString().slice(0, 10);
      link.href = url;
      link.download = `flame-export-${dateSlug}.json`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);

      createNotification({
        title: 'Success',
        message: 'Portable configuration exported (secrets excluded)',
      });
    } catch (err: any) {
      createNotification({
        title: 'Error',
        message: err?.response?.data?.error || 'Failed to export configuration',
      });
    } finally {
      setBusy(false);
    }
  };

  const runPreview = async (
    bundle: Record<string, unknown>,
    importMode: 'merge' | 'replace'
  ) => {
    try {
      setBusy(true);
      const res = await axios.post<ApiResponse<ImportResponse>>(
        '/api/backup/import',
        {
          bundle,
          mode: importMode,
          dryRun: true,
        },
        { headers: applyAuth() }
      );
      setPreview(res.data.data.summary);
    } catch (err: any) {
      setPreview(null);
      createNotification({
        title: 'Error',
        message: err?.response?.data?.error || 'Invalid import file',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleFileSelect = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) {
      setParsedBundle(null);
      setPreview(null);
      setSelectedFileName('');
      return;
    }

    try {
      const text = await file.text();
      const json = JSON.parse(text);
      setSelectedFileName(file.name);
      setParsedBundle(json);
      await runPreview(json, mode);
    } catch {
      setParsedBundle(null);
      setPreview(null);
      createNotification({
        title: 'Error',
        message: 'Selected file is not valid JSON',
      });
    }
  };

  const handleModeChange = async (e: ChangeEvent<HTMLSelectElement>) => {
    const nextMode = e.target.value === 'replace' ? 'replace' : 'merge';
    setMode(nextMode);
    if (parsedBundle) {
      await runPreview(parsedBundle, nextMode);
    }
  };

  const handleApplyImport = async () => {
    if (!parsedBundle || !preview) {
      return;
    }

    try {
      setBusy(true);
      await axios.post<ApiResponse<ImportResponse>>(
        '/api/backup/import',
        {
          bundle: parsedBundle,
          mode,
          dryRun: false,
        },
        { headers: applyAuth() }
      );

      getConfig();
      getApps();
      getCategories();
      fetchThemes();
      fetchQueries();

      setPreview(null);
      setParsedBundle(null);
      setSelectedFileName('');

      createNotification({
        title: 'Success',
        message: 'Configuration imported',
      });
    } catch (err: any) {
      createNotification({
        title: 'Error',
        message: err?.response?.data?.error || 'Import failed',
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Fragment>
      <SettingsHeadline text="Portable Export" />
      <Message isPrimary={false}>
        Exports apps, bookmarks, categories, aliases, pins, layout, custom
        themes, custom queries, and custom CSS as JSON. Passwords, API keys,
        coordinates, and Docker host settings are never exported.
      </Message>
      <Button click={handleExport}>
        {busy ? 'Working...' : 'Download JSON Export'}
      </Button>

      <SettingsHeadline text="Import with Preview" />
      <InputGroup>
        <label htmlFor="importMode">Import mode</label>
        <select id="importMode" value={mode} onChange={handleModeChange}>
          <option value="merge">
            Merge (add new items and update matching names/URLs)
          </option>
          <option value="replace">
            Replace (clear current apps/bookmarks before importing)
          </option>
        </select>
      </InputGroup>

      <InputGroup>
        <label htmlFor="importBundleFile">Configuration JSON file</label>
        <input
          id="importBundleFile"
          type="file"
          accept=".json,application/json"
          onChange={handleFileSelect}
        />
        {selectedFileName && <span>Selected: {selectedFileName}</span>}
      </InputGroup>

      {preview && (
        <Fragment>
          <Message isPrimary={false}>
            <strong>Preview ({preview.mode}):</strong> Apps +{preview.apps.toCreate}{' '}
            new / {preview.apps.toUpdate} updated
            {preview.apps.toRemove > 0 ? ` / -${preview.apps.toRemove} replaced` : ''}
            {' · '}Categories +{preview.categories.toCreate} new /{' '}
            {preview.categories.toUpdate} updated
            {' · '}Bookmarks +{preview.bookmarks.toCreate} new /{' '}
            {preview.bookmarks.toUpdate} updated
            {' · '}Custom themes: {preview.customThemes}
            {' · '}Custom queries: {preview.customQueries}
            {' · '}UI settings: {preview.configKeysApplied.length} keys
            {preview.updatesCustomCss ? ' · Custom CSS included' : ''}
            {preview.ignoredSecretOrHostKeys.length > 0
              ? ` · Ignored non-portable keys: ${preview.ignoredSecretOrHostKeys.join(', ')}`
              : ''}
          </Message>
          <Button click={handleApplyImport}>
            {busy ? 'Applying...' : 'Apply Import'}
          </Button>
        </Fragment>
      )}
    </Fragment>
  );
};
