import { createEditor } from '../../testing/editor.testing';

describe('DraftStore', () => {
  it('changes values and leaves out what is empty', () => {
    const { draft, config } = createEditor({ config: { shell: 'bash', mcp: { timeout: { startup: 5 } } } });

    draft.patchPath('mcp.timeout.startup', undefined);
    draft.patchPath('worktree.directory', 'trees');

    expect(config()).toEqual({ shell: 'bash', worktree: { directory: 'trees' } });
    expect(draft.isConfigPathDirty('worktree.directory')).toBe(true);
    expect(draft.isConfigPathDirty('shell')).toBe(false);
  });

  it('forgets a path in the configuration and in the overrides', () => {
    const { draft, config } = createEditor({ config: { shell: 'bash' }, overrides: { shell: 'zsh', username: 'me' } });

    draft.clearPath('shell');

    expect(config()).toEqual({});
    expect(draft.overrides()).toEqual({ username: 'me' });
    expect(draft.isOverridesDirty()).toBe(true);
  });

  it('shows the value of a level above only where that locks it', () => {
    const { draft } = createEditor({
      layer: 'workspace',
      effective: { shell: 'zsh', username: 'above' },
      lockedPaths: ['/shell'],
    });

    expect(draft.stringValue('shell')).toBe('zsh');
    expect(draft.stringValue('username')).toBe('');
    expect(draft.isParentLocked('/shell')).toBe(true);
    expect(draft.isPathMutationLocked('shell')).toBe(true);
    expect(draft.isFullyLocked()).toBe(true);
  });

  it('locks what this level locks, but not in an environment', () => {
    const workspace = createEditor({ layer: 'workspace', locks: ['/shell'] }).draft;

    expect(workspace.isDraftLocked('/shell')).toBe(true);
    expect(workspace.isLocked('/shell')).toBe(true);
    expect(workspace.isParentLocked('/shell')).toBe(false);
  });

  it('cannot lock anything in an environment', () => {
    const { draft } = createEditor({ layer: 'agent', locks: ['/shell'] });

    expect(draft.canManageLocks()).toBe(false);
    expect(draft.isLocked('/shell')).toBe(false);
  });

  it('reads values by their type', () => {
    const { draft } = createEditor({
      config: { a: 3, b: true, c: ['x', 1, 'y'], permissions: [{ action: 'bash' }, 'no'], d: 'text' },
    });

    expect([draft.stringValue('a'), draft.numberValue('a'), draft.numberValue('d')]).toEqual(['3', 3, null]);
    expect([draft.booleanValue('b'), draft.booleanValue('a')]).toEqual([true, false]);
    expect(draft.stringListValue('c')).toBe('x\ny');
    expect(draft.objectArray('permissions')).toEqual([{ action: 'bash' }]);
    expect(draft.displayObjectArray('missing')).toEqual([]);
  });

  it('completes an inherited entry with what this level says about it', () => {
    const { draft } = createEditor({
      layer: 'workspace',
      config: { commands: { review: { hidden: true }, own: { template: 'x' } } },
      effective: { commands: { review: { template: 'Review' }, far: { template: 'y' } } },
      inheritedAdditive: [{ path: '/commands', keys: ['review'], items: [1] }],
    });

    expect(draft.isMapKeyInherited('commands', 'review')).toBe(true);
    expect(draft.mapEntryObject('commands', 'review')).toEqual({ template: 'Review', hidden: true });
    expect(draft.mapEntryObject('commands', 'own')).toEqual({ template: 'x' });
    expect(draft.mapEntryObject('commands', 'far')).toEqual({ template: 'y' });
    expect(draft.mapEntryObject('commands', 'none')).toEqual({});
    expect(draft.inheritedItems('commands')).toEqual([1]);
    expect(draft.getEffectiveMap('missing')).toBeNull();
  });

  it('knows no changes before the configuration is there', () => {
    const { draft } = createEditor({ unloaded: true });

    draft.patchPath('shell', 'bash');

    expect(draft.loading()).toBe(true);
    expect([draft.isConfigPathDirty('shell'), draft.isOverridesDirty()]).toEqual([false, false]);
  });
});
