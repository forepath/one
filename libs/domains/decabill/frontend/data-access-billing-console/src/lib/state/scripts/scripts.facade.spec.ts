import { TestBed } from '@angular/core/testing';
import { Store } from '@ngrx/store';
import { of } from 'rxjs';

import type { ScriptResponse, CreateScriptDto, ListParams, UpdateScriptDto } from '../../types/billing.types';

import {
  clearSelectedScript,
  createScript,
  deleteScript,
  loadScript,
  loadScripts,
  updateScript,
} from './scripts.actions';
import { ScriptsFacade } from './scripts.facade';

describe('ScriptsFacade', () => {
  let facade: ScriptsFacade;
  let store: jest.Mocked<Store>;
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
    store = { select: jest.fn(), dispatch: jest.fn() } as never;

    TestBed.configureTestingModule({
      providers: [ScriptsFacade, { provide: Store, useValue: store }],
    });

    facade = TestBed.inject(ScriptsFacade);
  });

  describe('State Observables', () => {
    it('returns cloud init configs observable', (done) => {
      store.select.mockReturnValue(of([mockConfig]));
      facade.getScripts$().subscribe((result) => {
        expect(result).toEqual([mockConfig]);
        done();
      });
    });

    it('returns active cloud init configs observable', (done) => {
      store.select.mockReturnValue(of([mockConfig]));
      facade.getActiveScripts$().subscribe((result) => {
        expect(result).toEqual([mockConfig]);
        done();
      });
    });

    it('returns selected cloud init config observable', (done) => {
      store.select.mockReturnValue(of(mockConfig));
      facade.getSelectedScript$().subscribe((result) => {
        expect(result).toEqual(mockConfig);
        done();
      });
    });

    it('returns loading observables', (done) => {
      store.select.mockReturnValue(of(true));
      facade.getScriptsLoading$().subscribe((result) => {
        expect(result).toBe(true);
        done();
      });
    });

    it('returns config loading observable', (done) => {
      store.select.mockReturnValue(of(true));
      facade.getScriptLoading$().subscribe((result) => {
        expect(result).toBe(true);
        done();
      });
    });

    it('returns creating observable', (done) => {
      store.select.mockReturnValue(of(true));
      facade.getScriptsCreating$().subscribe((result) => {
        expect(result).toBe(true);
        done();
      });
    });

    it('returns updating observable', (done) => {
      store.select.mockReturnValue(of(true));
      facade.getScriptsUpdating$().subscribe((result) => {
        expect(result).toBe(true);
        done();
      });
    });

    it('returns deleting observable', (done) => {
      store.select.mockReturnValue(of(true));
      facade.getScriptsDeleting$().subscribe((result) => {
        expect(result).toBe(true);
        done();
      });
    });

    it('returns loading any observable', (done) => {
      store.select.mockReturnValue(of(true));
      facade.getScriptsLoadingAny$().subscribe((result) => {
        expect(result).toBe(true);
        done();
      });
    });

    it('returns error observable', (done) => {
      store.select.mockReturnValue(of('Load failed'));
      facade.getScriptsError$().subscribe((result) => {
        expect(result).toBe('Load failed');
        done();
      });
    });
  });

  describe('Action Methods', () => {
    it('dispatches loadScripts', () => {
      const params: ListParams = { limit: 10 };

      facade.loadScripts(params);
      expect(store.dispatch).toHaveBeenCalledWith(loadScripts({ params }));
    });

    it('dispatches loadScript', () => {
      facade.loadScript('cfg-1');
      expect(store.dispatch).toHaveBeenCalledWith(loadScript({ id: 'cfg-1' }));
    });

    it('dispatches createScript', () => {
      const dto: CreateScriptDto = {
        key: 'new-app',
        name: 'New App',
      };

      facade.createScript(dto);
      expect(store.dispatch).toHaveBeenCalledWith(createScript({ script: dto }));
    });

    it('dispatches updateScript', () => {
      const dto: UpdateScriptDto = { name: 'Updated' };

      facade.updateScript('cfg-1', dto);
      expect(store.dispatch).toHaveBeenCalledWith(updateScript({ id: 'cfg-1', script: dto }));
    });

    it('dispatches deleteScript', () => {
      facade.deleteScript('cfg-1');
      expect(store.dispatch).toHaveBeenCalledWith(deleteScript({ id: 'cfg-1' }));
    });

    it('dispatches clearSelectedScript', () => {
      facade.clearSelectedScript();
      expect(store.dispatch).toHaveBeenCalledWith(clearSelectedScript());
    });
  });
});
