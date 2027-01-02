import { TestBed } from '@angular/core/testing';
import { lastValueFrom, of, throwError } from 'rxjs';

import { OpencodeLayerFilesService } from '../../services/opencode-layer-files.service';
import type { LayerFilesTarget } from '../../types/layer-files.types';

import { LayerFilesFacade } from './layer-files.facade';

const GLOBAL: LayerFilesTarget = { scope: 'global', clientId: null };
const NOWHERE: LayerFilesTarget = { scope: 'workspace', clientId: null };
const failure = throwError(() => new Error('Gone'));

describe('LayerFilesFacade', () => {
  const service = {
    listFiles: jest.fn(),
    createFile: jest.fn(),
    ensureFile: jest.fn(),
    getFile: jest.fn(),
    saveFile: jest.fn(),
    deleteFile: jest.fn(),
  };
  let facade: LayerFilesFacade;

  beforeEach(() => {
    jest.resetAllMocks();
    TestBed.configureTestingModule({
      providers: [LayerFilesFacade, { provide: OpencodeLayerFilesService, useValue: service }],
    });
    facade = TestBed.inject(LayerFilesFacade);
  });

  it('reads and changes files', async () => {
    service.listFiles.mockReturnValue(of({ path: '.', entries: [{ name: 'a' }] }));
    service.getFile.mockReturnValue(of({ path: 'a' }));
    service.ensureFile.mockReturnValue(of({ path: 'a' }));
    service.deleteFile.mockReturnValue(of({ ok: true }));

    expect(await facade.listEntries(GLOBAL, '.')).toEqual([{ name: 'a' }]);
    expect(await lastValueFrom(facade.findFile(GLOBAL, 'a'))).toEqual({ path: 'a' });
    expect(await lastValueFrom(facade.ensureFile(GLOBAL, 'a'))).toEqual({ path: 'a' });
    await facade.deleteFile(GLOBAL, 'a');
    facade.createFile(GLOBAL, 'b', 'file');
    facade.saveFile(GLOBAL, 'b', 'text');

    expect(service.deleteFile).toHaveBeenCalledWith(GLOBAL, 'a');
    expect(service.createFile).toHaveBeenCalledWith(GLOBAL, 'b', 'file', '');
    expect(service.saveFile).toHaveBeenCalledWith(GLOBAL, 'b', 'text');
  });

  it('answers nothing where something cannot be read', async () => {
    for (const method of ['listFiles', 'getFile', 'ensureFile', 'deleteFile'] as const) {
      service[method].mockReturnValue(failure);
    }

    expect(await facade.listEntries(GLOBAL, '.')).toEqual([]);
    expect(await lastValueFrom(facade.findFile(GLOBAL, 'a'))).toBeNull();
    expect(await lastValueFrom(facade.ensureFile(GLOBAL, 'a'))).toBeNull();
    await expect(facade.deleteFile(GLOBAL, 'a')).resolves.toBeUndefined();
  });

  it('asks for nothing without a workspace', async () => {
    expect(await facade.listEntries(NOWHERE, '.')).toEqual([]);
    expect(await lastValueFrom(facade.findFile(NOWHERE, 'a'))).toBeNull();
    expect(await lastValueFrom(facade.ensureFile(NOWHERE, 'a'))).toBeNull();
    await facade.deleteFile(NOWHERE, 'a');
    expect(() => facade.createFile(NOWHERE, 'a', 'file')).toThrow('clientId is required');
    expect(() => facade.saveFile(NOWHERE, 'a', '')).toThrow('clientId is required');

    for (const method of Object.values(service)) expect(method).not.toHaveBeenCalled();
  });
});
