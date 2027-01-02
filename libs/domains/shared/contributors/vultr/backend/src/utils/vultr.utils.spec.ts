import { mapStatus } from './vultr.utils';

describe('mapStatus', () => {
  it.each([
    [{ status: 'pending', power_status: 'running' }, 'initializing'],
    [{ status: 'active', server_status: 'installingbooting', power_status: 'running' }, 'initializing'],
    [{ status: 'active', server_status: 'locked', power_status: 'running' }, 'migrating'],
    [{ status: 'active', server_status: 'ok', power_status: 'running' }, 'running'],
    [{ status: 'active', server_status: 'ok', power_status: 'stopped' }, 'off'],
    [{ status: 'active', power_status: 'starting' }, 'unknown'],
    [{}, 'unknown'],
  ])('maps %j to %s', (instance, expected) => {
    expect(mapStatus({ id: '1', ...instance })).toBe(expected);
  });
});
