import { AppStoreSwarmRemovalService } from './app-store-swarm-removal.service';

describe('AppStoreSwarmRemovalService', () => {
  const installation = { id: 'app', swarmId: 'swarm', project: 'as-one', webServer: { itemId: 'item' } };
  const setup = (stack: object | null = null) => {
    const order: string[] = [];
    const installations = {
      listInSwarms: async () => [installation, { ...installation, id: 'b', swarmId: 'gone' }],
    };
    const changes = { forget: jest.fn(async (id: string) => void order.push(`forget ${id}`)) };
    const webEntry = { sync: jest.fn(async (id: string) => (order.push(`entry ${id}`), true)) };
    const events = { installation: jest.fn() };
    const reports = { audit: jest.fn() };
    const swarms = {
      listOwnedVolumes: async () => ['v1'],
      removeOwned: jest.fn(async () => void order.push('stack')),
      deleteReleasedVolume: jest.fn(async () => void order.push('data')),
      listByIds: async () => [{ id: 'swarm' }],
    };
    const status = { forgetState: jest.fn() };
    const progress = {
      enter: jest.fn(async (operation: { progress: object }, phase: string, change: object = {}) =>
        Object.assign(operation.progress, { phase, since: new Date().toISOString() }, change),
      ),
      save: jest.fn(async (operation: { progress: object }, change: object) =>
        Object.assign(operation.progress, change),
      ),
      wait: jest.fn(async () => 'wait'),
    };
    const removal = new AppStoreSwarmRemovalService(
      installations as never,
      changes as never,
      { owner: (ref: string) => ({ ref }) } as never,
      webEntry as never,
      { leftovers: async () => [] } as never,
      events as never,
      reports as never,
      { swarms } as never,
      status as never,
      { ownStack: async () => stack } as never,
      progress as never,
    );
    const work = (params: object = {}) =>
      ({
        operation: { kind: 'uninstall', params, progress: {}, actorUserId: 'user' },
        installation,
        context: { swarm: { state: 'active' } },
        log: [],
      }) as never;

    return { order, webEntry, events, reports, swarms, status, progress, removal, work };
  };

  it('takes visitors away first, then the stack, its data and the application', async () => {
    const { events, order, removal, work } = setup();

    await expect(removal.uninstall(work({ deleteData: true }))).resolves.toBe('done');

    expect(order).toEqual(['entry swarm', 'stack', 'data', 'forget app', 'entry swarm']);
    expect(events.installation).toHaveBeenCalledWith('app_installation.uninstalled', installation, {
      operation: 'uninstall',
    });
  });

  it('keeps the data unless its deletion was asked for', async () => {
    const { removal, swarms, work } = setup();

    await removal.uninstall(work());
    expect(swarms.deleteReleasedVolume).not.toHaveBeenCalled();
  });

  it('waits for the stack and for the entry server', async () => {
    const busy = setup({ state: 'removing', error: null });
    const stuck = setup({ state: 'removing', error: 'network in use' });
    const entry = setup();

    entry.webEntry.sync.mockResolvedValue(false);

    await expect(busy.removal.uninstall(busy.work())).resolves.toBe('again');
    await expect(stuck.removal.uninstall(stuck.work())).resolves.toBe('wait');
    await expect(entry.removal.uninstall(entry.work())).resolves.toBe('again');
    expect(entry.swarms.removeOwned).not.toHaveBeenCalled();
  });

  it('repeats the deletion of data while the swarm is busy', async () => {
    const { removal, reports, swarms, work } = setup();

    swarms.deleteReleasedVolume.mockRejectedValue(new Error('in use'));

    await expect(removal.uninstall(work({ deleteData: true }))).resolves.toBe('again');
    expect(reports.audit).not.toHaveBeenCalled();
  });

  it('forgets the applications of swarms that are gone', async () => {
    const { order, removal, status } = setup();

    await removal.forgetDissolved();

    expect(order).toEqual(['forget b', 'entry gone']);
    expect(status.forgetState).toHaveBeenCalledWith('gone');
  });
});
