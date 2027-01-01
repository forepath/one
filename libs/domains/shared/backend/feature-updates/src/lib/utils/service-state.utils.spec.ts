import type { StoredServiceInstance } from '../interfaces/updates.interfaces';

import { isRunning, withServiceState } from './service-state.utils';

const NOW = Date.parse('2027-01-01T12:00:00.000Z');
const ago = (minutes: number): string => new Date(NOW - minutes * 60_000).toISOString();

describe('withServiceState', () => {
  const service: StoredServiceInstance = {
    instanceId: 'a',
    serviceName: 'billing-manager',
    role: 'worker',
    hostname: 'a',
    installedVersion: '1.0.0',
    updateState: 'up_to_date',
    lastHeartbeatAt: ago(1),
    dependencies: { redis: 'healthy', queue: 'healthy', database: 'healthy', opensearch: 'not_applicable' },
  };
  const stateOf = (change: Partial<StoredServiceInstance>) => withServiceState({ ...service, ...change }, NOW).state;

  it('follows the signs of life of a service that reports by itself', () => {
    expect(stateOf({})).toBe('online');
    expect(stateOf({ dependencies: { ...service.dependencies, database: 'degraded' } })).toBe('limited');
    expect(stateOf({ lastHeartbeatAt: ago(2.9) })).toBe('online');
    expect(withServiceState({ ...service, lastHeartbeatAt: ago(4) }, NOW)).toMatchObject({
      state: 'unreachable',
      unreachableSince: ago(4),
    });
  });

  it('gives a service that we ask three chances', () => {
    expect(stateOf({ missedChecks: 2, lastHeartbeatAt: ago(3) })).toBe('online');
    expect(withServiceState({ ...service, missedChecks: 3, missedSince: ago(2) }, NOW)).toMatchObject({
      state: 'unreachable',
      unreachableSince: ago(2),
    });
  });

  it('says so when the state is not known', () => {
    expect(stateOf({ missedChecks: 1, lastHeartbeatAt: '' })).toBe('unknown');
    expect(stateOf({ missedChecks: 0, reportsState: false })).toBe('unknown');
    expect(stateOf({ missedChecks: 0, problem: 'It refuses the sign-in (HTTP 401)' })).toBe('limited');
  });

  it('does not count stopped services as part of the installation', () => {
    expect(isRunning({ state: 'unreachable' })).toBe(false);
    expect(isRunning({ state: 'limited' })).toBe(true);
  });
});
