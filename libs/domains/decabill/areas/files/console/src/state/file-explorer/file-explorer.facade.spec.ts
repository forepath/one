import { TestBed } from '@angular/core/testing';
import { MockStore, provideMockStore } from '@ngrx/store/testing';

import { createTestFile, createTestFolder } from '../../testing/file-explorer.testing';

import {
  clearFileExplorerDocumentIdLookup,
  clearFileExplorerVerifyResult,
  collapseFileExplorerPath,
  downloadFileExplorerArchive,
  downloadFileExplorerByDocumentId,
  downloadFileExplorerFile,
  expandFileExplorerPath,
  listFileExplorerDirectory,
  refreshFileExplorer,
  reloadFileExplorer,
  setFileExplorerView,
  verifyFileExplorerFile,
} from './file-explorer.actions';
import { FileExplorerFacade } from './file-explorer.facade';
import { type FileExplorerState, INITIAL_FILE_EXPLORER_STATE } from './file-explorer.reducer';

describe('FileExplorerFacade', () => {
  const create = (state: Partial<FileExplorerState> = {}) => {
    const fileExplorer = { ...INITIAL_FILE_EXPLORER_STATE, viewTenantId: 'acme', ...state };

    TestBed.configureTestingModule({
      providers: [FileExplorerFacade, provideMockStore({ initialState: { fileExplorer } })],
    });
    const dispatch = jest.spyOn(TestBed.inject(MockStore), 'dispatch');

    return {
      facade: TestBed.inject(FileExplorerFacade),
      listActions: (): unknown[] => dispatch.mock.calls.map(([action]) => action),
    };
  };

  it('shows the loaded folders as lines', () => {
    const entry = createTestFolder('customer');

    expect(create({ directoriesByPath: { 'tenant|acme|': [entry] } }).facade.nodes()).toEqual([
      { entry, depth: 0, isExpanded: false },
    ]);
  });

  it('opens the top folder of a tenant or of all tenants', () => {
    const { facade, listActions } = create();

    facade.openView('tenant', 'other');
    facade.openView('unified');
    expect(listActions()).toEqual([
      setFileExplorerView({ view: 'tenant', viewTenantId: 'other' }),
      listFileExplorerDirectory({ params: { path: '', view: 'tenant', viewTenantId: 'other' } }),
      setFileExplorerView({ view: 'unified', viewTenantId: undefined }),
      listFileExplorerDirectory({ params: { path: '', view: 'unified', viewTenantId: undefined } }),
    ]);
  });

  it('loads a folder when it is opened for the first time', () => {
    const { facade, listActions } = create();

    facade.toggleFolder('customer');
    expect(listActions()).toEqual([
      expandFileExplorerPath({ path: 'customer' }),
      listFileExplorerDirectory({ params: { path: 'customer', view: 'tenant', viewTenantId: 'acme' } }),
    ]);
  });

  it('opens a loaded folder without a request', () => {
    const { facade, listActions } = create({ directoriesByPath: { 'tenant|acme|customer': [] } });

    facade.toggleFolder('customer');
    expect(listActions()).toEqual([expandFileExplorerPath({ path: 'customer' })]);
  });

  it('closes an open folder', () => {
    const { facade, listActions } = create({ expandedPaths: ['', 'customer'] });

    facade.toggleFolder('customer');
    expect(listActions()).toEqual([collapseFileExplorerPath({ path: 'customer' })]);
  });

  it('downloads files, and folders as an archive', () => {
    const { facade, listActions } = create({ view: 'unified', viewTenantId: null });

    facade.download(createTestFile('acme/a.pdf'));
    facade.download(createTestFolder('acme'));
    expect(listActions()).toEqual([
      downloadFileExplorerFile({
        params: { path: 'acme/a.pdf', view: 'unified', viewTenantId: undefined },
        fileName: 'a.pdf',
      }),
      downloadFileExplorerArchive({ params: { path: 'acme', view: 'unified', viewTenantId: undefined } }),
    ]);
  });

  it('turns every other call into its action', () => {
    const { facade, listActions } = create();
    const file = new File([], 'a.pdf');

    facade.refresh();
    facade.reload();
    facade.verifyFile(file);
    facade.clearVerifyResult();
    facade.downloadByDocumentId('abcdef1');
    facade.clearDocumentIdLookup();
    expect(listActions()).toEqual([
      refreshFileExplorer(),
      reloadFileExplorer(),
      verifyFileExplorerFile({ file }),
      clearFileExplorerVerifyResult(),
      downloadFileExplorerByDocumentId({ documentId: 'abcdef1' }),
      clearFileExplorerDocumentIdLookup(),
    ]);
  });
});
