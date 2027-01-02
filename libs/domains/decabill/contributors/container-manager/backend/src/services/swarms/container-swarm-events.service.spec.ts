import { ContainerSwarmEventsService } from './container-swarm-events.service';

describe('ContainerSwarmEventsService', () => {
  const swarm = { id: 's1', userId: 'user-1' } as never;
  const changes = { create: jest.fn() };
  const auditLog = { log: jest.fn() };
  const publisher = { publish: jest.fn() };
  const notice = Object.assign(jest.fn(), { resolve: jest.fn() });
  const notices = { forModule: jest.fn(() => notice) };
  const events = new ContainerSwarmEventsService(
    changes as never,
    auditLog as never,
    publisher as never,
    notices as never,
  );

  beforeEach(() => jest.clearAllMocks());

  it('writes requests to the history and the audit trail, and tells other systems', async () => {
    await events.requested(swarm, { asAdmin: true, actorUserId: 'admin' }, 'node', 'remove', 'n1', { node: 'a' });

    expect(changes.create).toHaveBeenCalledWith({
      swarmId: 's1',
      kind: 'node.remove',
      status: 'done',
      details: { node: 'a' },
      error: null,
      actorUserId: 'admin',
      asAdmin: true,
    });
    expect(auditLog.log).toHaveBeenCalledWith(
      expect.objectContaining({
        process: 'container_manager.swarm_node.remove',
        userId: 'user-1',
        correlationId: 'container-swarm:s1',
      }),
    );
    expect(publisher.publish).toHaveBeenCalledWith(
      'addon.action_performed',
      expect.objectContaining({ swarmId: 's1', action: 'remove', resourceType: 'swarm_node', resourceId: 'n1' }),
      'user-1',
    );
  });

  it('keeps no history of a swarm that is gone', async () => {
    await events.dissolved(swarm);

    expect(changes.create).not.toHaveBeenCalled();
    expect(auditLog.log).toHaveBeenCalledWith(
      expect.objectContaining({ process: 'container_manager.swarm_swarm.dissolve' }),
    );
  });

  it('only notes in the history what happened on servers', async () => {
    await events.happened(swarm, 'node.failed', { node: 'a' }, 'no space');
    await events.happened(swarm, 'node.joined');

    expect(changes.create.mock.calls.map(([change]) => [change.status, change.error])).toEqual([
      ['failed', 'no space'],
      ['done', null],
    ]);
    expect(publisher.publish).not.toHaveBeenCalled();
  });

  it('opens and closes notices of Containers for one service', () => {
    const target = { subscriptionId: 'sub-1', itemId: 'item-1' };
    const text = { en: 'Down', de: 'Aus' };

    events.notify(target, 'swarm.node', 'warning', { node: 'a' }, text);
    events.resolve(target, 'swarm.node');

    expect(notices.forModule).toHaveBeenCalledWith('container-manager', target);
    expect(notice).toHaveBeenCalledWith({
      code: 'swarm.node',
      severity: 'warning',
      params: { node: 'a' },
      defaultMessage: text,
    });
    expect(notice.resolve).toHaveBeenCalledWith({ code: 'swarm.node' });
  });
});
