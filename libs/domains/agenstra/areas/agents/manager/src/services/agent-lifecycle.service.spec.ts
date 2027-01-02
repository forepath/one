import { AGENT_LIFECYCLE_ORDER, type AgentLifecycleHook, type NewAgent } from '@agenstra/agents-api';

import { createHooks, createLifecycle, createStoredAgent, type Hooks } from '../testing/agent-hooks.testing';

import type { AgentLifecycleService } from './agent-lifecycle.service';

const agent = createStoredAgent();
const created: NewAgent = { id: 'agent-1', request: { name: 'New' } };

describe('AgentLifecycleService', () => {
  let hooks: Hooks;
  let lifecycle: AgentLifecycleService;
  let calls: string[];

  beforeEach(() => {
    hooks = createHooks();
    // Registered in another order than they are called in
    lifecycle = createLifecycle(Object.values(hooks).reverse());
    calls = [];
  });

  /** Writes down when a step starts and ends, so that a step that is not waited for is found, too. */
  const note = (name: string) => async (): Promise<void> => {
    calls.push(`${name} starts`);
    await new Promise((resolve) => setImmediate(resolve));
    calls.push(`${name} ends`);
  };

  describe('hooks', () => {
    it('can come from the application and from other areas', async () => {
      const { egress, ...others } = hooks;

      lifecycle = createLifecycle(Object.values(others), [egress]);
      await lifecycle.beforeStart(agent);

      expect(egress.beforeStart).toHaveBeenCalledWith(agent);
    });

    it.each(['egress', 'chat', 'files', 'graphs', 'versionControl', 'virtualDesktop'] as const)(
      'have to be there: nothing works without %s',
      async (missing) => {
        const { [missing]: _left, ...others } = hooks;

        lifecycle = createLifecycle(Object.values(others));

        expect(() => lifecycle.assertComplete()).toThrow(hooks[missing].key);
        await expect(lifecycle.beforeStart(agent)).rejects.toThrow('of environments needs');
      },
    );

    it.each(Object.keys(AGENT_LIFECYCLE_ORDER) as (keyof typeof AGENT_LIFECYCLE_ORDER)[])(
      'have to take part in the step %s when they are listed there',
      (step) => {
        for (const key of AGENT_LIFECYCLE_ORDER[step]) {
          const incomplete = Object.values(hooks).map((hook) =>
            hook.key === key ? { ...hook, [step]: undefined } : hook,
          );

          expect(() => createLifecycle(incomplete).assertComplete()).toThrow(`The step "${step}"`);
        }
      },
    );

    it('cannot take part in a step without being listed', () => {
      const stranger: AgentLifecycleHook = { key: 'stranger', beforeStart: jest.fn() };

      expect(() => createLifecycle([...Object.values(hooks), stranger]).assertComplete()).toThrow(
        'The step "beforeStart" of environments needs: egress. It has: egress, stranger',
      );
    });

    it('cannot be registered twice', () => {
      expect(() => createLifecycle([...Object.values(hooks), hooks.egress]).assertComplete()).toThrow('egress, egress');
    });
  });

  describe('a new environment', () => {
    it('gets what all areas add', async () => {
      hooks.versionControl.planCreation.mockReturnValue({
        getEnvironment: () => ({ A: 'git' }),
        record: { gitRepositoryUrl: 'https://example.com' },
        prepareWorkspace: note('version control'),
      });

      const parts = lifecycle.planCreation(created);

      expect(parts.getEnvironment()).toEqual({ A: 'git' });
      expect(parts.ports).toEqual([6080]);
      expect(parts.record).toEqual({ gitRepositoryUrl: 'https://example.com' });
      await parts.prepareWorkspace({ containerId: 'container-1', agentType: 'opencode', repositoryPath: '/app' });
      expect(calls).toEqual(['version control starts', 'version control ends']);
    });

    it('tells the areas one after the other', async () => {
      hooks.chat.created.mockImplementation(note('chat'));
      hooks.files.created.mockImplementation(note('files'));

      await lifecycle.created(agent, '/app');

      expect(calls).toEqual(['chat starts', 'chat ends', 'files starts', 'files ends']);
      expect(hooks.files.created).toHaveBeenCalledWith(agent, '/app');
    });

    it('stops at the first error', async () => {
      hooks.chat.created.mockRejectedValue(new Error('no chat'));

      await expect(lifecycle.created(agent, '/app')).rejects.toThrow('no chat');
      expect(hooks.files.created).not.toHaveBeenCalled();
    });
  });

  describe('the container of a new environment', () => {
    it('gets what was prepared, and everything can be taken back', async () => {
      const undo = jest.fn().mockResolvedValue(undefined);

      hooks.egress.prepareContainer.mockResolvedValue({
        environment: { HTTP_PROXY: 'guard' },
        sharedNetworkContainerId: 'guard-1',
        capDrop: ['NET_ADMIN'],
        getRecord: () => ({ egressGuardContainerId: 'guard-1' }),
        undo,
      });

      const prepared = await lifecycle.prepareContainer(created);

      expect(prepared).toMatchObject({
        environment: { HTTP_PROXY: 'guard' },
        sharedNetworkContainerId: 'guard-1',
        capDrop: ['NET_ADMIN'],
      });
      expect(prepared.getRecord()).toEqual({ egressGuardContainerId: 'guard-1' });
      await prepared.undo();
      expect(undo).toHaveBeenCalledTimes(1);
    });

    it('is not prepared when one area fails', async () => {
      hooks.egress.prepareContainer.mockRejectedValue(new Error('no guard'));

      await expect(lifecycle.prepareContainer(created)).rejects.toThrow('no guard');
    });
  });

  it.each([
    ['beforeStart', 'egress'],
    ['beforeRestart', 'egress'],
    ['afterStop', 'egress'],
    ['beforeRemove', 'files'],
    ['containerRemoved', 'egress'],
  ] as const)('waits for %s and lets its error through', async (step, area) => {
    const hook = hooks[area] as unknown as Record<string, jest.Mock>;

    hook[step].mockImplementation(note(step));
    await lifecycle[step](agent);
    expect(calls).toEqual([`${step} starts`, `${step} ends`]);
    expect(hook[step]).toHaveBeenCalledWith(agent);

    hook[step].mockRejectedValue(new Error('failed'));
    await expect(lifecycle[step](agent)).rejects.toThrow('failed');
  });

  it('knows the additional containers', () => {
    hooks.egress.listSidecars.mockReturnValue([{ containerId: 'guard-1', name: 'guard' }]);

    expect(lifecycle.listSidecars(agent)).toEqual([{ containerId: 'guard-1', name: 'guard' }]);
  });

  describe('descriptions', () => {
    beforeEach(() => {
      hooks.egress.describe.mockImplementation(async ({ id }) => ({ egress: id }));
    });

    it('come from all areas', async () => {
      await expect(lifecycle.describe(agent)).resolves.toEqual({
        chats: [expect.objectContaining({ id: 'chat-1' })],
        primaryChatId: 'chat-1',
        egress: 'agent-1',
      });
    });

    it('of a list are loaded once by the areas that can', async () => {
      const other = createStoredAgent({ id: 'agent-2' });

      hooks.chat.describeAll.mockResolvedValue(async ({ id }: { id: string }) => ({ primaryChatId: `chat of ${id}` }));

      await expect(lifecycle.describeAll([agent, other])).resolves.toEqual([
        { primaryChatId: 'chat of agent-1', egress: 'agent-1' },
        { primaryChatId: 'chat of agent-2', egress: 'agent-2' },
      ]);
      expect(hooks.chat.describeAll).toHaveBeenCalledTimes(1);
      expect(hooks.chat.describeAll).toHaveBeenCalledWith(['agent-1', 'agent-2']);
      expect(hooks.chat.describe).not.toHaveBeenCalled();
    });
  });

  it('applies a policy area by area, the messages before the network', async () => {
    const change = { agent, secrets: { TOKEN: 'secret' }, messageFilters: [], egress: {} };

    hooks.chat.applyPolicy.mockImplementation(async () => {
      await note('chat')();

      return {};
    });
    hooks.egress.applyPolicy.mockImplementation(async () => {
      await note('egress')();

      return {
        environment: { HTTP_PROXY: 'guard' },
        sharedNetworkContainerId: 'guard-1',
        capDrop: ['A'],
        problem: 'late',
      };
    });

    await expect(lifecycle.applyPolicy(change)).resolves.toEqual({
      environment: { HTTP_PROXY: 'guard' },
      sharedNetworkContainerId: 'guard-1',
      capDrop: ['A'],
      problem: 'late',
    });
    expect(hooks.egress.applyPolicy).toHaveBeenCalledWith(change);
    expect(calls).toEqual(['chat starts', 'chat ends', 'egress starts', 'egress ends']);
  });

  it('tells about an applied configuration, a new container and lost connections', async () => {
    const names = { instructions: [], skills: [], mcpServers: [], commands: [], agents: [], plugins: [] };

    lifecycle.configurationApplied('agent-1', names);
    await lifecycle.restoreCredentials('agent-1', 'container-2');
    await lifecycle.reattach('agent-1');

    expect(hooks.chat.configurationApplied).toHaveBeenCalledWith('agent-1', names);
    expect(hooks.graphs.configurationApplied).toHaveBeenCalledWith('agent-1', names);
    expect(hooks.chat.configurationApplied.mock.invocationCallOrder[0]).toBeLessThan(
      hooks.graphs.configurationApplied.mock.invocationCallOrder[0],
    );
    expect(hooks.versionControl.restoreCredentials).toHaveBeenCalledWith('agent-1', 'container-2');
    expect(hooks.files.reattach).toHaveBeenCalledWith('agent-1');
  });
});
