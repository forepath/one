import { installation, withEntry } from '../testing/application-store.testing';
import type { AppStoreEntryProblem } from '../types/application-store.types';

import { appStoreErrorMessage } from './app-store-errors.labels';
import { entryServerState, hostnameChangeText, settlingEntryText, swarmPlanned } from './app-store-swarms.labels';

describe('application store swarm labels', () => {
  it('shows the state of the entry server', () => {
    const state = (value: 'ready' | 'pending' | 'problem', problem: AppStoreEntryProblem | null = null) =>
      entryServerState({ state: value, problem, error: null });

    expect(state('ready').tone).toBe('success');
    expect(state('pending').icon).toBe('hourglass-split');
    expect(state('problem', 'unreachable')).toMatchObject({ label: 'Unreachable', tone: 'danger' });
    expect(state('problem', 'drained')).toMatchObject({ label: 'takes no containers', tone: 'warning' });
    expect(
      appStoreErrorMessage({ error: { code: 'APP_STORE_SWARM_ENTRY_INVALID', problem: 'unreachable' } }),
    ).toContain('switched off or not connected');
  });

  it('names the applications that start again with another entry server', () => {
    const overview = withEntry({
      installations: [
        installation({ pendingOperation: { id: 'op', kind: 'install', status: 'running', settling: true } }),
      ],
    });

    expect(settlingEntryText(overview)).toBeNull();
    overview.webEntry.hostnames = [
      { installationId: 'inst-1', installationName: 'docs', endpoint: 'web', kind: 'dns', fqdn: 'docs.example.com' },
    ];
    expect(settlingEntryText(overview)).toContain('Still starting: docs');
  });

  it('says what happens to a web address', () => {
    expect(hostnameChangeText({ kind: 'service' })).toContain('hostname of the new server');
    expect(hostnameChangeText({ kind: 'random' })).toContain('Stays the same');
  });

  it('knows swarms that have not started', () => {
    expect((['planned', 'starting', 'active'] as const).map(swarmPlanned)).toEqual([true, true, false]);
  });
});
