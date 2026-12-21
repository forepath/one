import { initialScriptsState } from './scripts.reducer';
import {
  selectActiveScripts,
  selectScriptById,
  selectScriptLoading,
  selectScriptsCreating,
  selectScriptsDeleting,
  selectScriptsEntities,
  selectScriptsError,
  selectScriptsMutationError,
  selectScriptsLoading,
  selectScriptsLoadingAny,
  selectScriptsUpdating,
  selectSelectedScript,
} from './scripts.selectors';

describe('scriptsSelectors', () => {
  const state = {
    scripts: {
      ...initialScriptsState,
      entities: [
        {
          id: '1',
          key: 'a',
          name: 'Active',
          provisioningMode: 'simple' as const,
          dockerImage: 'img',
          containerPort: 8080,
          hostPort: 80,
          workDir: '/opt/custom-app',
          environmentVariables: [],
          isActive: true,
          createdAt: '',
          updatedAt: '',
        },
        {
          id: '2',
          key: 'b',
          name: 'Inactive',
          provisioningMode: 'simple' as const,
          dockerImage: 'img',
          containerPort: 8080,
          hostPort: 80,
          workDir: '/opt/custom-app',
          environmentVariables: [],
          isActive: false,
          createdAt: '',
          updatedAt: '',
        },
      ],
      selectedScript: {
        id: '1',
        key: 'a',
        name: 'Active',
        provisioningMode: 'simple' as const,
        dockerImage: 'img',
        containerPort: 8080,
        hostPort: 80,
        workDir: '/opt/custom-app',
        environmentVariables: [],
        isActive: true,
        createdAt: '',
        updatedAt: '',
      },
      loading: true,
      loadingScript: false,
      creating: false,
      updating: false,
      deleting: false,
      error: 'Load failed',
      mutationError: 'Save failed',
    },
  };

  it('selects all entities', () => {
    expect(selectScriptsEntities(state)).toHaveLength(2);
  });

  it('selects active configs only', () => {
    expect(selectActiveScripts(state)).toHaveLength(1);
  });

  it('selects selected config', () => {
    expect(selectSelectedScript(state)?.id).toBe('1');
  });

  it('selects loading flags', () => {
    expect(selectScriptsLoading(state)).toBe(true);
    expect(selectScriptLoading(state)).toBe(false);
    expect(selectScriptsCreating(state)).toBe(false);
    expect(selectScriptsUpdating(state)).toBe(false);
    expect(selectScriptsDeleting(state)).toBe(false);
  });

  it('selects loading any', () => {
    expect(selectScriptsLoadingAny(state)).toBe(true);
  });

  it('selects error', () => {
    expect(selectScriptsError(state)).toBe('Load failed');
  });

  it('selects the mutation error', () => {
    expect(selectScriptsMutationError(state)).toBe('Save failed');
  });

  it('selects config by id', () => {
    expect(selectScriptById('2')(state)?.name).toBe('Inactive');
  });
});
