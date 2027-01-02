import { queryMock, tableMock } from '../../testing/table-mock.testing';

import { claimNames, hostnamesOf, insertNames, lockedEntry, lockServer, namesInUse } from './app-store-web-names.utils';

const bindings = (...fqdns: string[]) =>
  ({ http: Object.fromEntries(fqdns.map((fqdn) => [fqdn, { enabled: true, kind: 'custom', fqdn }])) }) as never;
const names = { itemId: 'item', fqdns: ['a.de'] };

describe('host names of applications', () => {
  it('are those of enabled web addresses, each once', () => {
    expect(hostnamesOf(bindings('a.de', 'b.de'))).toEqual(['a.de', 'b.de']);
    expect(hostnamesOf({ http: { web: { enabled: false, fqdn: 'a.de' } } } as never)).toEqual([]);
    expect(hostnamesOf(undefined)).toEqual([]);
  });

  it('include those it still answers to and those of an open change', async () => {
    const manager = tableMock({
      findOne: jest.fn(async () => ({ status: 'running', bindings: bindings('a.de'), routes: [{ fqdn: 'old.de' }] })),
      find: jest.fn(async () => [{ progress: { bindings: bindings('new.de') } }]),
    });

    await expect(namesInUse(manager as never, 'app')).resolves.toEqual(['a.de', 'old.de', 'new.de']);
    await expect(namesInUse(tableMock() as never, 'app')).resolves.toEqual([]);
  });

  it('are changed by one request per server at a time', async () => {
    const manager = tableMock();

    await lockedEntry(manager as never, 'swarm');
    await lockServer(manager as never, 'item');

    expect(manager.findOne.mock.calls[0][1].lock).toEqual({ mode: 'pessimistic_read' });
    expect(manager.query.mock.calls[0][1]).toEqual(['app-store-web-names:item']);
  });

  it('belong to the application that claimed them first', async () => {
    const query = queryMock();
    const setup = (more: Parameters<typeof tableMock>[0] = {}) =>
      tableMock({ createQueryBuilder: jest.fn(() => query), ...more }) as never;

    await claimNames(setup(), 'app', names);
    expect(query.values).toHaveBeenCalledWith([
      { itemId: 'item', fqdn: 'a.de', installationId: 'app', tenantId: 'default' },
    ]);
    await expect(
      claimNames(setup({ findOne: jest.fn(async () => ({ fqdn: 'a.de' })) }), 'app', names),
    ).rejects.toMatchObject({ reason: 'hostname_taken', fqdn: 'a.de' });
    // From before the names had a table.
    await expect(
      claimNames(setup({ find: jest.fn(async () => [{ bindings: bindings('a.de') }]) }), 'app', names),
    ).rejects.toMatchObject({ reason: 'hostname_taken' });
  });

  it('need nothing without a name', async () => {
    const manager = tableMock();

    await insertNames(manager as never, 'app', { itemId: 'item', fqdns: [] });
    await claimNames(manager as never, 'app', { itemId: 'item', fqdns: [] });
    expect(manager.query).not.toHaveBeenCalled();
  });
});
