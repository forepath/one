import { ContainerSwarmNodeStateService } from './container-swarm-node-state.service';

describe('ContainerSwarmNodeStateService', () => {
  const swarm = { id: 's1', name: 'shop' } as never;
  const nodes = { patch: jest.fn() };
  const events = { notify: jest.fn(), resolve: jest.fn(), happened: jest.fn() };
  const service = new ContainerSwarmNodeStateService(nodes as never, events as never);
  const nodeOf = (overrides: object = {}) =>
    ({
      id: 'n1',
      subscriptionId: 'sub-1',
      itemId: 'item-1',
      state: 'ready',
      reason: null,
      error: null,
      ...overrides,
    }) as never as { state: string; reason: string | null; dockerNodeId?: string };

  beforeEach(() => jest.clearAllMocks());

  it('saves only what differs', async () => {
    const node = nodeOf();

    await service.change(node as never, { state: 'ready' });
    expect(nodes.patch).not.toHaveBeenCalled();
    await service.change(node as never, { state: 'unreachable' });
    expect(nodes.patch).toHaveBeenCalledWith('n1', { state: 'unreachable' });
    expect(node.state).toBe('unreachable');
  });

  it('keeps a server leaving, as the table does', async () => {
    const node = nodeOf({ state: 'leaving' });

    await service.change(node as never, { state: 'ready' });
    expect(node.state).toBe('leaving');
  });

  it('tells about a failure once, although it is tried again with every job', async () => {
    const entry = { node: nodeOf(), server: { name: 'a', item: {} } } as never;

    await service.failNode(swarm, entry, 'join_failed', 'no route');
    await service.failNode(swarm, entry, 'join_failed', 'no route');

    expect(events.happened).toHaveBeenCalledTimes(1);
    expect(events.notify).toHaveBeenCalledTimes(1);
  });

  it('notes who joined and closes the notice', async () => {
    const node = nodeOf({ state: 'joining', role: 'worker' });

    await service.markJoined({ node, member: { address: '10.0.0.2' } } as never, 'docker-1');

    expect(node).toMatchObject({ state: 'ready', dockerNodeId: 'docker-1', address: '10.0.0.2', actualRole: 'worker' });
    expect(events.resolve).toHaveBeenCalledWith({ subscriptionId: 'sub-1', itemId: 'item-1' }, expect.any(String));
  });

  it('closes every notice of every server', () => {
    service.resolveFor([nodeOf(), nodeOf()] as never, 'a', 'b');
    expect(events.resolve).toHaveBeenCalledTimes(4);
  });
});
