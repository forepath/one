import type { ScriptResponse } from '../../types/billing.types';

import {
  clearSelectedScript,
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
import { scriptsReducer, initialScriptsState, type ScriptsState } from './scripts.reducer';

describe('scriptsReducer', () => {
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
  const mockConfig2: ScriptResponse = {
    ...mockConfig,
    id: 'cfg-2',
    key: 'other-app',
    name: 'Other App',
  };

  describe('initial state', () => {
    it('returns the initial state', () => {
      const action = { type: 'UNKNOWN' };

      expect(scriptsReducer(undefined, action as never)).toEqual(initialScriptsState);
    });
  });

  describe('loadScripts', () => {
    it('sets loading to true, clears entities and error', () => {
      const state: ScriptsState = {
        ...initialScriptsState,
        entities: [mockConfig],
        error: 'Previous error',
      };
      const newState = scriptsReducer(state, loadScripts({ params: {} }));

      expect(newState.loading).toBe(true);
      expect(newState.entities).toEqual([]);
      expect(newState.error).toBeNull();
    });
  });

  describe('loadScriptsBatch', () => {
    it('sets accumulated configs and keeps loading true', () => {
      const state: ScriptsState = { ...initialScriptsState, loading: true };
      const newState = scriptsReducer(
        state,
        loadScriptsBatch({ offset: 10, accumulatedScripts: [mockConfig, mockConfig2] }),
      );

      expect(newState.entities).toEqual([mockConfig, mockConfig2]);
      expect(newState.loading).toBe(true);
    });
  });

  describe('loadScriptsSuccess', () => {
    it('sets configs and loading to false', () => {
      const state: ScriptsState = { ...initialScriptsState, loading: true };
      const newState = scriptsReducer(state, loadScriptsSuccess({ scripts: [mockConfig, mockConfig2] }));

      expect(newState.entities).toEqual([mockConfig, mockConfig2]);
      expect(newState.loading).toBe(false);
    });
  });

  describe('loadScriptsFailure', () => {
    it('sets error and loading to false', () => {
      const state: ScriptsState = { ...initialScriptsState, loading: true };
      const newState = scriptsReducer(state, loadScriptsFailure({ error: 'Load failed' }));

      expect(newState.error).toBe('Load failed');
      expect(newState.loading).toBe(false);
    });
  });

  describe('loadScript', () => {
    it('sets loadingScript to true and clears error', () => {
      const state: ScriptsState = { ...initialScriptsState, error: 'Previous error' };
      const newState = scriptsReducer(state, loadScript({ id: 'cfg-1' }));

      expect(newState.loadingScript).toBe(true);
      expect(newState.error).toBeNull();
    });
  });

  describe('loadScriptSuccess', () => {
    it('updates existing config in list and sets selectedScript', () => {
      const state: ScriptsState = {
        ...initialScriptsState,
        entities: [mockConfig],
        loadingScript: true,
      };
      const updated = { ...mockConfig, name: 'Updated Name' };
      const newState = scriptsReducer(state, loadScriptSuccess({ script: updated }));

      expect(newState.entities[0]).toEqual(updated);
      expect(newState.selectedScript).toEqual(updated);
      expect(newState.loadingScript).toBe(false);
    });

    it('appends config when not in list', () => {
      const state: ScriptsState = {
        ...initialScriptsState,
        entities: [mockConfig],
        loadingScript: true,
      };
      const newState = scriptsReducer(state, loadScriptSuccess({ script: mockConfig2 }));

      expect(newState.entities).toEqual([mockConfig, mockConfig2]);
      expect(newState.selectedScript).toEqual(mockConfig2);
    });
  });

  describe('loadScriptFailure', () => {
    it('sets error and loadingScript to false', () => {
      const state: ScriptsState = { ...initialScriptsState, loadingScript: true };
      const newState = scriptsReducer(state, loadScriptFailure({ error: 'Load failed' }));

      expect(newState.error).toBe('Load failed');
      expect(newState.loadingScript).toBe(false);
    });
  });

  describe('createScript', () => {
    it('sets creating to true and clears error', () => {
      const state: ScriptsState = { ...initialScriptsState, mutationError: 'Previous error' };
      const newState = scriptsReducer(state, createScript({ script: {} as never }));

      expect(newState.creating).toBe(true);
      expect(newState.mutationError).toBeNull();
    });
  });

  describe('createScriptSuccess', () => {
    it('adds config and sets selectedScript', () => {
      const state: ScriptsState = {
        ...initialScriptsState,
        entities: [mockConfig],
        creating: true,
      };
      const newState = scriptsReducer(state, createScriptSuccess({ script: mockConfig2 }));

      expect(newState.entities).toContainEqual(mockConfig2);
      expect(newState.selectedScript).toEqual(mockConfig2);
      expect(newState.creating).toBe(false);
    });
  });

  describe('createScriptFailure', () => {
    it('sets error and creating to false', () => {
      const state: ScriptsState = { ...initialScriptsState, creating: true };
      const newState = scriptsReducer(state, createScriptFailure({ error: 'Create failed' }));

      expect(newState.mutationError).toBe('Create failed');
      expect(newState.creating).toBe(false);
    });
  });

  describe('updateScript', () => {
    it('sets updating to true and clears error', () => {
      const state: ScriptsState = { ...initialScriptsState, mutationError: 'Previous error' };
      const newState = scriptsReducer(state, updateScript({ id: 'cfg-1', script: {} }));

      expect(newState.updating).toBe(true);
      expect(newState.mutationError).toBeNull();
    });
  });

  describe('updateScriptSuccess', () => {
    it('updates config in list and selectedScript', () => {
      const state: ScriptsState = {
        ...initialScriptsState,
        entities: [mockConfig],
        selectedScript: mockConfig,
        updating: true,
      };
      const updated = { ...mockConfig, name: 'Updated Name' };
      const newState = scriptsReducer(state, updateScriptSuccess({ script: updated }));

      expect(newState.entities[0]).toEqual(updated);
      expect(newState.selectedScript).toEqual(updated);
      expect(newState.updating).toBe(false);
    });

    it('keeps selectedScript when updating a different config', () => {
      const state: ScriptsState = {
        ...initialScriptsState,
        entities: [mockConfig, mockConfig2],
        selectedScript: mockConfig,
        updating: true,
      };
      const updated = { ...mockConfig2, name: 'Updated Other' };
      const newState = scriptsReducer(state, updateScriptSuccess({ script: updated }));

      expect(newState.entities[1]).toEqual(updated);
      expect(newState.selectedScript).toEqual(mockConfig);
    });
  });

  describe('updateScriptFailure', () => {
    it('sets error and updating to false', () => {
      const state: ScriptsState = { ...initialScriptsState, updating: true };
      const newState = scriptsReducer(state, updateScriptFailure({ error: 'Update failed' }));

      expect(newState.mutationError).toBe('Update failed');
      expect(newState.updating).toBe(false);
    });
  });

  describe('deleteScript', () => {
    it('sets deleting to true and clears error', () => {
      const state: ScriptsState = { ...initialScriptsState, mutationError: 'Previous error' };
      const newState = scriptsReducer(state, deleteScript({ id: 'cfg-1' }));

      expect(newState.deleting).toBe(true);
      expect(newState.mutationError).toBeNull();
    });
  });

  describe('deleteScriptSuccess', () => {
    it('removes config and clears selected when matching', () => {
      const state: ScriptsState = {
        ...initialScriptsState,
        entities: [mockConfig, mockConfig2],
        selectedScript: mockConfig,
        deleting: true,
      };
      const newState = scriptsReducer(state, deleteScriptSuccess({ id: 'cfg-1' }));

      expect(newState.entities).not.toContainEqual(mockConfig);
      expect(newState.selectedScript).toBeNull();
      expect(newState.deleting).toBe(false);
    });

    it('keeps selectedScript when deleting a different config', () => {
      const state: ScriptsState = {
        ...initialScriptsState,
        entities: [mockConfig, mockConfig2],
        selectedScript: mockConfig,
        deleting: true,
      };
      const newState = scriptsReducer(state, deleteScriptSuccess({ id: 'cfg-2' }));

      expect(newState.entities).toEqual([mockConfig]);
      expect(newState.selectedScript).toEqual(mockConfig);
    });
  });

  describe('deleteScriptFailure', () => {
    it('sets error and deleting to false', () => {
      const state: ScriptsState = { ...initialScriptsState, deleting: true };
      const newState = scriptsReducer(state, deleteScriptFailure({ error: 'Delete failed' }));

      expect(newState.mutationError).toBe('Delete failed');
      expect(newState.deleting).toBe(false);
    });
  });

  describe('clearSelectedScript', () => {
    it('clears selectedScript', () => {
      const state: ScriptsState = {
        ...initialScriptsState,
        entities: [mockConfig],
        selectedScript: mockConfig,
      };
      const newState = scriptsReducer(state, clearSelectedScript());

      expect(newState.selectedScript).toBeNull();
    });
  });
});
