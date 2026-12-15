import { TestBed } from '@angular/core/testing';
import { Actions } from '@ngrx/effects';
import { provideMockActions } from '@ngrx/effects/testing';
import { of, throwError } from 'rxjs';

import { ScriptsService } from '../../services/scripts.service';
import type { ScriptResponse } from '../../types/billing.types';

import {
  createScript,
  createScriptFailure,
  createScriptSuccess,
  deleteScript,
  deleteScriptFailure,
  deleteScriptSuccess,
  loadScript,
  loadScriptFailure,
  loadScripts,
  loadScriptsBatch,
  loadScriptsFailure,
  loadScriptsSuccess,
  loadScriptSuccess,
  updateScript,
  updateScriptFailure,
  updateScriptSuccess,
} from './scripts.actions';
import {
  createScript$,
  deleteScript$,
  loadScript$,
  loadScripts$,
  loadScriptsBatch$,
  updateScript$,
} from './scripts.effects';

describe('scriptsEffects', () => {
  let actions$: Actions;
  let scriptsService: jest.Mocked<ScriptsService>;
  const mockConfig: ScriptResponse = {
    id: 'cfg-1',
    key: 'my-app',
    name: 'My App',
    provisioningMode: 'simple',
    dockerImage: 'nginx:alpine',
    containerPort: 8080,
    hostPort: 80,
    workDir: '/opt/custom-app',
    environmentVariables: [],
    isActive: true,
    createdAt: '2024-01-01T00:00:00Z',
    updatedAt: '2024-01-01T00:00:00Z',
  };

  beforeEach(() => {
    scriptsService = {
      listScripts: jest.fn(),
      getScript: jest.fn(),
      createScript: jest.fn(),
      updateScript: jest.fn(),
      deleteScript: jest.fn(),
    } as never;

    TestBed.configureTestingModule({
      providers: [provideMockActions(() => actions$), { provide: ScriptsService, useValue: scriptsService }],
    });

    actions$ = TestBed.inject(Actions);
  });

  describe('loadScripts$', () => {
    it('returns loadScriptsSuccess when batch is incomplete', (done) => {
      actions$ = of(loadScripts({ params: {} }));
      scriptsService.listScripts.mockReturnValue(of([mockConfig]));

      loadScripts$(actions$, scriptsService).subscribe((result) => {
        expect(result).toEqual(loadScriptsSuccess({ scripts: [mockConfig] }));
        done();
      });
    });

    it('returns loadScriptsBatch when batch is full', (done) => {
      const fullBatch = Array.from({ length: 10 }, (_, index) => ({
        ...mockConfig,
        id: `cfg-${index}`,
      }));

      actions$ = of(loadScripts({ params: {} }));
      scriptsService.listScripts.mockReturnValue(of(fullBatch));

      loadScripts$(actions$, scriptsService).subscribe((result) => {
        expect(result).toEqual(loadScriptsBatch({ offset: 10, accumulatedScripts: fullBatch, params: {} }));
        done();
      });
    });

    it('returns loadScriptsFailure on error', (done) => {
      actions$ = of(loadScripts({ params: {} }));
      scriptsService.listScripts.mockReturnValue(throwError(() => new Error('Load failed')));

      loadScripts$(actions$, scriptsService).subscribe((result) => {
        expect(result).toEqual(loadScriptsFailure({ error: 'Load failed' }));
        done();
      });
    });

    it('normalizes non-Error failures', (done) => {
      actions$ = of(loadScripts({ params: {} }));
      scriptsService.listScripts.mockReturnValue(throwError(() => 'string error'));

      loadScripts$(actions$, scriptsService).subscribe((result) => {
        expect(result).toEqual(loadScriptsFailure({ error: 'string error' }));
        done();
      });
    });
  });

  describe('loadScriptsBatch$', () => {
    it('returns loadScriptsSuccess when batch is incomplete', (done) => {
      const accumulated = [mockConfig];

      actions$ = of(loadScriptsBatch({ offset: 10, accumulatedScripts: accumulated }));
      scriptsService.listScripts.mockReturnValue(of([]));

      loadScriptsBatch$(actions$, scriptsService).subscribe((result) => {
        expect(result).toEqual(loadScriptsSuccess({ scripts: accumulated }));
        done();
      });
    });

    it('returns next batch when batch is full', (done) => {
      const accumulated = [mockConfig];
      const nextBatch = Array.from({ length: 10 }, (_, index) => ({
        ...mockConfig,
        id: `cfg-next-${index}`,
      }));

      actions$ = of(loadScriptsBatch({ offset: 10, accumulatedScripts: accumulated }));
      scriptsService.listScripts.mockReturnValue(of(nextBatch));

      loadScriptsBatch$(actions$, scriptsService).subscribe((result) => {
        expect(result).toEqual(
          loadScriptsBatch({
            offset: 20,
            accumulatedScripts: [...accumulated, ...nextBatch],
            params: undefined,
          }),
        );
        done();
      });
    });

    it('returns loadScriptsFailure on error', (done) => {
      actions$ = of(loadScriptsBatch({ offset: 10, accumulatedScripts: [mockConfig] }));
      scriptsService.listScripts.mockReturnValue(throwError(() => ({ message: 'Batch failed' })));

      loadScriptsBatch$(actions$, scriptsService).subscribe((result) => {
        expect(result).toEqual(loadScriptsFailure({ error: 'Batch failed' }));
        done();
      });
    });
  });

  describe('loadScript$', () => {
    it('returns loadScriptSuccess on success', (done) => {
      actions$ = of(loadScript({ id: 'cfg-1' }));
      scriptsService.getScript.mockReturnValue(of(mockConfig));

      loadScript$(actions$, scriptsService).subscribe((result) => {
        expect(result).toEqual(loadScriptSuccess({ script: mockConfig }));
        done();
      });
    });

    it('returns loadScriptFailure on error', (done) => {
      actions$ = of(loadScript({ id: 'cfg-1' }));
      scriptsService.getScript.mockReturnValue(throwError(() => new Error('Load failed')));

      loadScript$(actions$, scriptsService).subscribe((result) => {
        expect(result).toEqual(loadScriptFailure({ error: 'Load failed' }));
        done();
      });
    });
  });

  describe('createScript$', () => {
    it('returns createScriptSuccess on success', (done) => {
      actions$ = of(createScript({ script: {} as never }));
      scriptsService.createScript.mockReturnValue(of(mockConfig));

      createScript$(actions$, scriptsService).subscribe((result) => {
        expect(result).toEqual(createScriptSuccess({ script: mockConfig }));
        done();
      });
    });

    it('returns createScriptFailure on error', (done) => {
      actions$ = of(createScript({ script: {} as never }));
      scriptsService.createScript.mockReturnValue(throwError(() => new Error('Create failed')));

      createScript$(actions$, scriptsService).subscribe((result) => {
        expect(result).toEqual(createScriptFailure({ error: 'Create failed' }));
        done();
      });
    });
  });

  describe('updateScript$', () => {
    it('returns updateScriptSuccess on success', (done) => {
      const updated = { ...mockConfig, name: 'Updated' };

      actions$ = of(updateScript({ id: 'cfg-1', script: { name: 'Updated' } }));
      scriptsService.updateScript.mockReturnValue(of(updated));

      updateScript$(actions$, scriptsService).subscribe((result) => {
        expect(result).toEqual(updateScriptSuccess({ script: updated }));
        done();
      });
    });

    it('returns updateScriptFailure on error', (done) => {
      actions$ = of(updateScript({ id: 'cfg-1', script: {} }));
      scriptsService.updateScript.mockReturnValue(throwError(() => new Error('Update failed')));

      updateScript$(actions$, scriptsService).subscribe((result) => {
        expect(result).toEqual(updateScriptFailure({ error: 'Update failed' }));
        done();
      });
    });
  });

  describe('deleteScript$', () => {
    it('returns deleteScriptSuccess on success', (done) => {
      actions$ = of(deleteScript({ id: 'cfg-1' }));
      scriptsService.deleteScript.mockReturnValue(of(undefined));

      deleteScript$(actions$, scriptsService).subscribe((result) => {
        expect(result).toEqual(deleteScriptSuccess({ id: 'cfg-1' }));
        done();
      });
    });

    it('returns deleteScriptFailure on error', (done) => {
      actions$ = of(deleteScript({ id: 'cfg-1' }));
      scriptsService.deleteScript.mockReturnValue(throwError(() => new Error('Delete failed')));

      deleteScript$(actions$, scriptsService).subscribe((result) => {
        expect(result).toEqual(deleteScriptFailure({ error: 'Delete failed' }));
        done();
      });
    });
  });
});
