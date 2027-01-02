import { AppStoreSwarmStacksService } from './app-store-swarm-stacks.service';

describe('AppStoreSwarmStacksService', () => {
  const stack = (more: object = {}) => ({
    state: 'deployed',
    revision: 3,
    contentHash: 'hash',
    openVolumes: 0,
    ...more,
  });
  const setup = (known: object | null = stack(), swarm: object = { started: true, state: 'active' }) => {
    const swarms = {
      findOwnedStack: jest.fn(async () => known),
      hashFiles: () => 'hash',
      deployOwned: jest.fn(async () => ({ revision: 4 })),
      findRuntime: async () => new Map([['as-one', [{ tasks: ['t1'] }, { tasks: ['t2'] }]]]),
      execInService: jest.fn(async () => ({ code: 0, stdout: 'ok', stderr: '' })),
    };
    const progress = { save: jest.fn() };
    const work = {
      operation: { progress: { revision: 3, base: 2 } as Record<string, unknown>, actorUserId: 'user' },
      installation: { id: 'app', swarmId: 'swarm', project: 'as-one' },
      context: { swarm },
      log: [] as string[],
    };
    const stacks = new AppStoreSwarmStacksService(
      { owner: (ref: string) => ({ module: 'application-store', ref }) } as never,
      { swarms } as never,
      progress as never,
    );

    return { swarms, progress, work: work as never, log: work.log, operation: work.operation, stacks };
  };
  const files = { composeYaml: 'a', envFile: 'b' };

  it('hands a stack to Docker once', async () => {
    const { operation, stacks, swarms, work } = setup();

    await expect(stacks.deployOnce(work, files)).resolves.toBe(3);
    expect(swarms.deployOwned).not.toHaveBeenCalled();

    operation.progress['base'] = 3;
    await expect(stacks.deployOnce(work, files, [])).resolves.toBe(4);
    expect(swarms.deployOwned).toHaveBeenCalledWith(
      'swarm',
      { module: 'application-store', ref: 'app' },
      { name: 'as-one', composeYaml: 'a', env: 'b', volumes: [] },
      expect.objectContaining({ asAdmin: true, actorUserId: 'user' }),
    );
  });

  it.each([
    [stack(), undefined, { at: 'deployed' }],
    [stack({ revision: 2 }), undefined, { at: 'on_its_way' }],
    [stack({ state: 'deploying' }), { started: false, state: 'planned' }, { at: 'waiting', code: 'waiting_swarm' }],
    [stack({ state: 'deploying' }), { started: true, state: 'unreachable' }, { at: 'waiting', code: 'waiting_swarm' }],
    [stack({ state: 'blocked', openVolumes: 1, uncheckedServers: [] }), undefined, { at: 'waiting' }],
    [stack({ state: 'failed', error: 'no image' }), undefined, { at: 'failed', message: 'no image.' }],
    [null, undefined, { at: 'failed', message: 'The stack of the application was removed from the swarm.' }],
  ])('reads %j in the swarm %j', async (known, swarm, expected) => {
    const { stacks, work } = setup(known, swarm);

    await expect(stacks.stackState(work)).resolves.toMatchObject(expected);
  });

  it('knows the running containers', async () => {
    const { stacks } = setup();

    await expect(stacks.runningTasks({ swarmId: 'swarm', project: 'as-one' } as never)).resolves.toEqual(['t1', 't2']);
  });

  it('runs every step of an update once', async () => {
    const { log, operation, progress, stacks, swarms, work } = setup();
    const steps = ['dump', 'check'].map((name) => ({ name, phase: 'before', service: 'web', command: [name] }));

    operation.progress['steps'] = ['before:0:dump'];
    await stacks.runSteps(work, steps);

    expect(swarms.execInService).toHaveBeenCalledTimes(1);
    expect(progress.save).toHaveBeenLastCalledWith(operation, { steps: ['before:0:dump', 'before:1:check'] });
    expect(log).toEqual(['Update step: check', 'ok']);
  });

  it('stops at a step that fails', async () => {
    const { stacks, swarms, work } = setup();

    swarms.execInService.mockRejectedValue(new Error('gone'));

    await expect(
      stacks.runSteps(work, [{ name: 'dump', phase: 'before', service: 'web', command: [] }]),
    ).rejects.toMatchObject({ code: 'step_failed', message: 'The step "dump" failed: gone' });
  });
});
