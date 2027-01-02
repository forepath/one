import { TestBed } from '@angular/core/testing';
import { saveFile } from '@forepath/shared/frontend/util-download';
import { Actions } from '@ngrx/effects';
import { provideMockActions } from '@ngrx/effects/testing';
import { MockStore, provideMockStore } from '@ngrx/store/testing';
import { concat, firstValueFrom, of, Subject, throwError, toArray } from 'rxjs';

import { RELOAD_DELAY_MS } from '../../constants/file-explorer.constants';
import { FilesService } from '../../services/files.service';
import { createTestFile } from '../../testing/file-explorer.testing';
import { buildFileExplorerCacheKey } from '../../utils/file-path.utils';

import {
  downloadFileExplorerArchive,
  downloadFileExplorerArchiveFailure,
  downloadFileExplorerArchiveSuccess,
  downloadFileExplorerByDocumentId,
  downloadFileExplorerByDocumentIdFailure,
  downloadFileExplorerByDocumentIdSuccess,
  downloadFileExplorerFile,
  downloadFileExplorerFileFailure,
  downloadFileExplorerFileSuccess,
  listFileExplorerDirectory,
  listFileExplorerDirectoryFailure,
  listFileExplorerDirectorySuccess,
  refreshFileExplorer,
  reloadFileExplorer,
  reloadFileExplorerDirectorySuccess,
  verifyFileExplorerFile,
  verifyFileExplorerFileFailure,
  verifyFileExplorerFileSuccess,
} from './file-explorer.actions';
import {
  downloadFileExplorerArchive$,
  downloadFileExplorerByDocumentId$,
  downloadFileExplorerFile$,
  listFileExplorerDirectory$,
  refreshFileExplorer$,
  reloadFileExplorer$,
  reportFileExplorerDownloadFailure$,
  verifyFileExplorerFile$,
} from './file-explorer.effects';
import { INITIAL_FILE_EXPLORER_STATE } from './file-explorer.reducer';
import { selectFileExplorerState } from './file-explorer.selectors';

jest.mock('@forepath/shared/frontend/util-download', () => ({ saveFile: jest.fn() }));

describe('FileExplorerEffects', () => {
  let actions$: Actions;
  let service: jest.Mocked<Pick<FilesService, 'listFolder'>>;

  beforeEach(() => {
    service = {
      listFolder: jest.fn(),
    };

    TestBed.configureTestingModule({
      providers: [
        provideMockActions(() => actions$),
        provideMockStore({
          initialState: {
            fileExplorer: {
              ...INITIAL_FILE_EXPLORER_STATE,
              view: 'tenant',
              viewTenantId: 'default',
              expandedPaths: ['', 'customer', 'customer/invoices'],
            },
          },
        }),
        { provide: FilesService, useValue: service },
      ],
    });
    actions$ = TestBed.inject(Actions);
  });

  it('lists directories on success', (done) => {
    actions$ = of(listFileExplorerDirectory({ params: { path: '', view: 'tenant', viewTenantId: 'default' } }));
    service.listFolder.mockReturnValue(
      of({
        path: '',
        view: 'tenant',
        viewTenantId: 'default',
        entries: [{ name: 'invoices', path: 'invoices', type: 'directory' }],
      }),
    );

    listFileExplorerDirectory$(actions$, service as unknown as FilesService).subscribe((result) => {
      expect(result).toEqual(
        listFileExplorerDirectorySuccess({
          cacheKey: buildFileExplorerCacheKey('tenant', 'default', ''),
          path: '',
          view: 'tenant',
          viewTenantId: 'default',
          entries: [{ name: 'invoices', path: 'invoices', type: 'directory' }],
        }),
      );
      done();
    });
  });

  it('maps list failures', (done) => {
    actions$ = of(listFileExplorerDirectory({ params: { path: '' } }));
    service.listFolder.mockReturnValue(throwError(() => new Error('boom')));

    listFileExplorerDirectory$(actions$, service as unknown as FilesService).subscribe((result) => {
      expect(result).toEqual(listFileExplorerDirectoryFailure({ error: 'boom' }));
      done();
    });
  });

  it('relists expanded paths on refresh in depth order', (done) => {
    const store = TestBed.inject(MockStore);

    store.overrideSelector(selectFileExplorerState, {
      ...INITIAL_FILE_EXPLORER_STATE,
      view: 'tenant',
      viewTenantId: 'default',
      expandedPaths: ['customer/invoices', '', 'customer'],
    });
    store.refreshState();

    actions$ = of(refreshFileExplorer());

    refreshFileExplorer$(actions$, store)
      .pipe(toArray())
      .subscribe((results) => {
        expect(results).toEqual([
          listFileExplorerDirectory({ params: { path: '', view: 'tenant', viewTenantId: 'default' } }),
          listFileExplorerDirectory({ params: { path: 'customer', view: 'tenant', viewTenantId: 'default' } }),
          listFileExplorerDirectory({
            params: { path: 'customer/invoices', view: 'tenant', viewTenantId: 'default' },
          }),
        ]);
        done();
      });
  });

  describe('reload in the background', () => {
    const entries = [createTestFile('a.pdf')];
    const state = {
      ...INITIAL_FILE_EXPLORER_STATE,
      viewTenantId: 'acme',
      expandedPaths: ['', 'customer', 'supplier'],
      directoriesByPath: { 'tenant|acme|': [], 'tenant|acme|customer': [] },
    };
    const start = () => {
      const notices = new Subject<ReturnType<typeof reloadFileExplorer>>();
      const received: unknown[] = [];
      const store = { select: () => of(state) } as unknown as MockStore;

      reloadFileExplorer$(notices, service as unknown as FilesService, store).subscribe((action) =>
        received.push(action),
      );

      return { notices, received };
    };

    beforeEach(() => jest.useFakeTimers());
    afterEach(() => jest.useRealTimers());

    it('loads the open folders once for several notices', () => {
      service.listFolder.mockReturnValue(of({ path: '', view: 'tenant', entries }));
      const { notices, received } = start();

      for (let count = 0; count < 5; count++) notices.next(reloadFileExplorer());

      expect(service.listFolder).not.toHaveBeenCalled();
      jest.advanceTimersByTime(RELOAD_DELAY_MS);
      expect(service.listFolder.mock.calls.map(([{ path }]) => path)).toEqual(['', 'customer']);
      expect(received).toEqual([
        reloadFileExplorerDirectorySuccess({ cacheKey: 'tenant|acme|', entries }),
        reloadFileExplorerDirectorySuccess({ cacheKey: 'tenant|acme|customer', entries }),
      ]);
    });

    it('stays silent when a folder cannot be loaded, and tries again with the next notice', () => {
      service.listFolder.mockReturnValue(throwError(() => new Error('offline')));
      const { notices, received } = start();

      for (let count = 0; count < 2; count++) {
        notices.next(reloadFileExplorer());
        jest.advanceTimersByTime(RELOAD_DELAY_MS);
      }

      expect(service.listFolder).toHaveBeenCalledTimes(4);
      expect(received).toEqual([]);
    });
  });

  describe('downloads and checks', () => {
    const blob = new Blob(['pdf']);
    const file = new File([], 'a.pdf');
    const offline = () => throwError(() => new Error('offline'));
    const answer = (
      method: 'downloadFile' | 'downloadArchive' | 'downloadByDocumentId' | 'verifyFile',
      value: unknown,
    ) => ({ [method]: () => value }) as unknown as FilesService;

    beforeEach(() => jest.mocked(saveFile).mockClear());

    it('saves a file with its name', async () => {
      const action = downloadFileExplorerFile({ params: { path: 'customer/a.pdf' } });

      await expect(
        firstValueFrom(downloadFileExplorerFile$(of(action), answer('downloadFile', of(blob)))),
      ).resolves.toEqual(downloadFileExplorerFileSuccess());
      expect(saveFile).toHaveBeenCalledWith(blob, 'a.pdf');
      await expect(
        firstValueFrom(downloadFileExplorerFile$(of(action), answer('downloadFile', offline()))),
      ).resolves.toEqual(downloadFileExplorerFileFailure({ error: 'offline' }));
    });

    it('saves a folder as a zip file', async () => {
      const action = downloadFileExplorerArchive({ params: { path: 'customer/invoices' } });

      await expect(
        firstValueFrom(downloadFileExplorerArchive$(of(action), answer('downloadArchive', of(blob)))),
      ).resolves.toEqual(downloadFileExplorerArchiveSuccess());
      expect(saveFile).toHaveBeenCalledWith(blob, 'invoices.zip');
      await expect(
        firstValueFrom(downloadFileExplorerArchive$(of(action), answer('downloadArchive', offline()))),
      ).resolves.toEqual(downloadFileExplorerArchiveFailure({ error: 'offline' }));
    });

    it('saves the file of a document id with the name of the server', async () => {
      const action = downloadFileExplorerByDocumentId({ documentId: 'abcdef1' });
      const found = of({ blob, fileName: 'invoice.pdf' });

      await expect(
        firstValueFrom(downloadFileExplorerByDocumentId$(of(action), answer('downloadByDocumentId', found))),
      ).resolves.toEqual(downloadFileExplorerByDocumentIdSuccess());
      expect(saveFile).toHaveBeenCalledWith(blob, 'invoice.pdf');
      await expect(
        firstValueFrom(downloadFileExplorerByDocumentId$(of(action), answer('downloadByDocumentId', offline()))),
      ).resolves.toEqual(downloadFileExplorerByDocumentIdFailure({ error: 'offline' }));
    });

    it('checks a file', async () => {
      const result = { verdict: 'authentic' as const };
      const action = verifyFileExplorerFile({ file });

      await expect(
        firstValueFrom(verifyFileExplorerFile$(of(action), answer('verifyFile', of(result)))),
      ).resolves.toEqual(verifyFileExplorerFileSuccess({ result }));
      await expect(
        firstValueFrom(verifyFileExplorerFile$(of(action), answer('verifyFile', offline()))),
      ).resolves.toEqual(verifyFileExplorerFileFailure({ error: 'offline' }));
    });

    it('tells that a download has failed', () => {
      const notify = { error: jest.fn() };
      const actions = concat(
        of(downloadFileExplorerFileFailure({ error: 'one' })),
        of(downloadFileExplorerArchiveFailure({ error: 'two' })),
      );

      reportFileExplorerDownloadFailure$(actions as never, notify as never).subscribe();
      expect(notify.error.mock.calls).toEqual([['one'], ['two']]);
    });
  });
});
