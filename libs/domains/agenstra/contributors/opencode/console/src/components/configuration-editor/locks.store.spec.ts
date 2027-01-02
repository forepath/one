import { TestBed } from '@angular/core/testing';

import { createEditor } from '../../testing/editor.testing';

import { LocksStore } from './locks.store';
import { RawJsonStore } from './raw-json.store';
import { SecretsStore } from './secrets.store';

const open = (options: Parameters<typeof createEditor>[0]) => ({
  ...createEditor(options),
  locks: TestBed.inject(LocksStore),
});

describe('LocksStore', () => {
  it('forgets the own value when it locks a setting', () => {
    const { locks, draft, config } = open({ config: { shell: 'bash', username: 'me' } });

    locks.toggleDraftLock('/shell');

    expect(draft.locks()).toEqual(['/shell']);
    expect(config()).toEqual({ username: 'me' });
    expect(JSON.parse(TestBed.inject(RawJsonStore).rawJson())).toEqual({ username: 'me' });

    locks.toggleDraftLock('/shell');
    expect(draft.locks()).toEqual([]);
  });

  it('locks a whole tab with everything in it', () => {
    const { locks, draft, config } = open({ config: { agents: { a: {} }, shell: 'bash' } });

    locks.toggleTabLock('agents');

    expect(config()).toEqual({ shell: 'bash' });
    expect(draft.isLocked('/agents')).toBe(true);
    expect([locks.tabLockActionPressed('agents'), locks.tabLockActionIcon('agents')]).toEqual([true, 'lock-fill']);
    expect(locks.tabLockActionLabel('agents')).toBe('Unlock entire tab for lower layers');
    expect(locks.tabLockActionIcon('general')).toBe('unlock');
    expect(locks.tabLockActionLabel('general')).toBe('Lock entire tab for lower layers');
  });

  it('removes overrides and secrets that get locked', () => {
    const { locks, draft } = open({ overrides: { username: 'me' }, secretKeys: ['HTTP_PROXY'] });
    const secrets = TestBed.inject(SecretsStore);

    secrets.setSecretDraft('HTTP_PROXY', 'new');
    locks.setDraftLock('/overrides', true);
    locks.setDraftLock('/secrets/HTTP_PROXY', true);

    expect(draft.overrides()).toEqual({});
    expect(secrets.secretDrafts()).toEqual({});
    expect([...secrets.clearSecretKeys()]).toEqual(['HTTP_PROXY']);
  });

  it('cannot change the lock of a level above', () => {
    const { locks, draft } = open({ layer: 'workspace', lockedPaths: ['/shell'] });

    locks.toggleDraftLock('/shell');

    expect(draft.locks()).toEqual([]);
    expect(locks.canToggleLock('/shell')).toBe(false);
    expect(locks.listLockIconLocked('/shell')).toBe(true);
    expect(locks.listLockAria('/shell')).toBe('Locked by a higher layer');
    expect(locks.listLockAria('/commands')).toBe('Lock list for lower layers');
  });

  it('has nothing to lock in an environment', () => {
    const { locks, draft } = open({ layer: 'agent' });

    locks.setDraftLock('/shell', true);

    expect(draft.locks()).toEqual([]);
    expect(locks.listLockAria('/commands')).toBe('Not locked by a higher layer');
    expect(locks.tabLockActionLabel('general')).toBe('Not locked by a higher layer');
  });
});
