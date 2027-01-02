import { buildFileExplorerCacheKey } from '../../utils/file-path.utils';

import {
  clearFileExplorerDocumentIdLookup,
  clearFileExplorerVerifyResult,
  collapseFileExplorerPath,
  downloadFileExplorerByDocumentId,
  downloadFileExplorerByDocumentIdFailure,
  downloadFileExplorerFile,
  downloadFileExplorerFileFailure,
  downloadFileExplorerByDocumentIdSuccess,
  expandFileExplorerPath,
  listFileExplorerDirectorySuccess,
  refreshFileExplorer,
  reloadFileExplorerDirectorySuccess,
  setFileExplorerView,
  verifyFileExplorerFileSuccess,
} from './file-explorer.actions';
import { fileExplorerReducer, INITIAL_FILE_EXPLORER_STATE } from './file-explorer.reducer';

describe('fileExplorerReducer', () => {
  it('resets cache when view changes', () => {
    const seeded = {
      ...INITIAL_FILE_EXPLORER_STATE,
      directoriesByPath: { 'tenant||invoices': [] },
      expandedPaths: ['', 'invoices'],
    };
    const next = fileExplorerReducer(seeded, setFileExplorerView({ view: 'unified' }));

    expect(next.directoriesByPath).toEqual({});
    expect(next.expandedPaths).toEqual(['']);
    expect(next.view).toBe('unified');
  });

  it('stores directory listings by cache key', () => {
    const entries = [{ name: 'invoices', path: 'invoices', type: 'directory' as const }];
    const cacheKey = buildFileExplorerCacheKey('tenant', 'default', '');
    const next = fileExplorerReducer(
      INITIAL_FILE_EXPLORER_STATE,
      listFileExplorerDirectorySuccess({
        cacheKey,
        path: '',
        view: 'tenant',
        viewTenantId: 'default',
        entries,
      }),
    );

    expect(next.directoriesByPath[cacheKey]).toEqual(entries);
    expect(next.viewTenantId).toBe('default');
  });

  it('keeps expanded paths when refreshing', () => {
    const seeded = {
      ...INITIAL_FILE_EXPLORER_STATE,
      view: 'tenant' as const,
      viewTenantId: 'default',
      directoriesByPath: { 'tenant|default|': [], 'tenant|default|customer': [] },
      expandedPaths: ['', 'customer', 'customer/invoices'],
    };
    const next = fileExplorerReducer(seeded, refreshFileExplorer());

    expect(next.directoriesByPath).toEqual({});
    expect(next.expandedPaths).toEqual(['', 'customer', 'customer/invoices']);
    expect(next.loadingPath).toBe('');
  });

  it('expands and collapses paths including descendants', () => {
    const expanded = fileExplorerReducer(
      {
        ...INITIAL_FILE_EXPLORER_STATE,
        expandedPaths: ['', 'customer'],
      },
      expandFileExplorerPath({ path: 'customer/invoices' }),
    );

    expect(expanded.expandedPaths).toEqual(['', 'customer', 'customer/invoices']);

    const collapsed = fileExplorerReducer(expanded, collapseFileExplorerPath({ path: 'customer' }));

    expect(collapsed.expandedPaths).toEqual(['']);
  });

  it('stores and clears verify results', () => {
    const withResult = fileExplorerReducer(
      INITIAL_FILE_EXPLORER_STATE,
      verifyFileExplorerFileSuccess({
        result: { verdict: 'authentic', contentSha256: 'a'.repeat(64) },
      }),
    );

    expect(withResult.verifyResult?.verdict).toBe('authentic');
    expect(withResult.verifyLoading).toBe(false);

    const cleared = fileExplorerReducer(withResult, clearFileExplorerVerifyResult());

    expect(cleared.verifyResult).toBeNull();
    expect(cleared.verifyError).toBeNull();
  });

  it('tracks document id lookup loading success and failure', () => {
    const loading = fileExplorerReducer(
      INITIAL_FILE_EXPLORER_STATE,
      downloadFileExplorerByDocumentId({ documentId: 'abcdef1' }),
    );

    expect(loading.documentIdLookupLoading).toBe(true);
    expect(loading.documentIdLookupError).toBeNull();
    expect(loading.documentIdLookupSuccess).toBe(false);

    const success = fileExplorerReducer(loading, downloadFileExplorerByDocumentIdSuccess());

    expect(success.documentIdLookupLoading).toBe(false);
    expect(success.documentIdLookupSuccess).toBe(true);

    const failure = fileExplorerReducer(loading, downloadFileExplorerByDocumentIdFailure({ error: 'No file found' }));

    expect(failure.documentIdLookupLoading).toBe(false);
    expect(failure.documentIdLookupError).toBe('No file found');
    expect(failure.documentIdLookupSuccess).toBe(false);

    const cleared = fileExplorerReducer(failure, clearFileExplorerDocumentIdLookup());

    expect(cleared.documentIdLookupError).toBeNull();
    expect(cleared.documentIdLookupSuccess).toBe(false);
  });

  it('keeps download failures apart from listing errors', () => {
    const downloading = fileExplorerReducer(
      { ...INITIAL_FILE_EXPLORER_STATE, error: 'listing', downloadError: 'old' },
      downloadFileExplorerFile({ params: { path: 'a.pdf' } as never }),
    );

    expect(downloading).toEqual(
      expect.objectContaining({ downloadLoading: true, downloadError: null, error: 'listing' }),
    );

    const failed = fileExplorerReducer(downloading, downloadFileExplorerFileFailure({ error: 'Gone' }));

    expect(failed).toEqual(
      expect.objectContaining({ downloadLoading: false, downloadError: 'Gone', error: 'listing' }),
    );
  });

  it('replaces the entries of an open folder in the background and nothing else', () => {
    const cacheKey = buildFileExplorerCacheKey('tenant', 'acme', '');
    const entries = [{ name: 'new.pdf', path: 'new.pdf', type: 'file' as const }];
    const state = {
      ...INITIAL_FILE_EXPLORER_STATE,
      viewTenantId: 'acme',
      expandedPaths: ['', 'customer'],
      directoriesByPath: { [cacheKey]: [] },
    };

    expect(fileExplorerReducer(state, reloadFileExplorerDirectorySuccess({ cacheKey, entries }))).toEqual({
      ...state,
      directoriesByPath: { [cacheKey]: entries },
    });
  });

  it('ignores the folders of a view that was left in the meantime', () => {
    const cacheKey = buildFileExplorerCacheKey('tenant', 'acme', '');

    expect(
      fileExplorerReducer(INITIAL_FILE_EXPLORER_STATE, reloadFileExplorerDirectorySuccess({ cacheKey, entries: [] })),
    ).toBe(INITIAL_FILE_EXPLORER_STATE);
  });
});
