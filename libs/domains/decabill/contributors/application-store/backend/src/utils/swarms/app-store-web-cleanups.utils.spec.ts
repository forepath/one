import { tableMock } from '../../testing/table-mock.testing';

import { addCleanups, hasWebAddress, leftover } from './app-store-web-cleanups.utils';

describe('what is left of web addresses', () => {
  it('is written down once, always as a new row', async () => {
    const manager = tableMock();
    const cleanup = leftover('records', { id: 'app', swarmId: 'swarm' }, { itemId: 'item', subscriptionId: 'sub' });

    await addCleanups(manager as never, [cleanup]);

    expect(manager.delete.mock.calls[0][1]).toEqual({
      tenantId: 'default',
      swarmId: 'swarm',
      installationId: 'app',
      kind: 'records',
      itemId: 'item',
    });
    expect(manager.insert.mock.calls[0][1]).toEqual({ ...cleanup, tenantId: 'default' });
  });

  it('may have no server', () => {
    expect(leftover('gateway', { id: 'app', swarmId: 'swarm' })).toMatchObject({ itemId: null, subscriptionId: null });
  });

  it('exists only with a web address', () => {
    expect(hasWebAddress({ bindings: { http: { web: { enabled: true } } } as never })).toBe(true);
    expect(hasWebAddress({ bindings: { http: { web: { enabled: false } } } as never })).toBe(false);
  });
});
