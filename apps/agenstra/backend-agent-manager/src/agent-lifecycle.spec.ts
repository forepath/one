import { Logger } from '@nestjs/common';

import { RecordedApplication } from './testing/recorded-application.testing';

const ENVIRONMENT = {
  AUTHENTICATION_METHOD: 'api-key',
  STATIC_API_KEY: 'test',
  ENCRYPTION_KEY: Buffer.alloc(32, 1).toString('base64'),
  AGENT_CONTEXT_MCP_ENABLED: 'false',
  AGENT_GRAPH_STARTUP_REBUILD: 'false',
  GIT_REPOSITORY_URL: 'https://git.example.com/team/project.git',
  GIT_USERNAME: 'robot',
  GIT_TOKEN: 'workspace-token',
};
const ID = '11111111-1111-4111-8111-111111111111';
const OTHER_ID = '22222222-2222-4222-8222-222222222222';
const POLICY = { mode: 'enforce' };

/**
 * Exactly what happens to containers, tables and sockets, and in which order. The order is part of the protection: the
 * egress guard has to run before the container of an environment does. A difference in here is never just a detail.
 */
describe('life of an environment', () => {
  const before = { ...process.env };
  let application: RecordedApplication;
  /** An environment that already exists. */
  const addAgent = (fields: Record<string, unknown> = {}): void => {
    const guardId = fields['egressGuardContainerId'];
    const containerId = 'worker';

    if (guardId) application.containers.add({ id: guardId as string });

    application.containers.add({
      id: containerId,
      networkMode: guardId ? `container:${guardId}` : null,
      env: { GIT_REPOSITORY_URL: ENVIRONMENT.GIT_REPOSITORY_URL, GIT_USERNAME: 'robot', GIT_TOKEN: 'workspace-token' },
    });
    application.table('agents').rows.push({
      id: ID,
      name: 'One',
      agentType: 'opencode',
      hashedPassword: 'hash',
      containerId,
      environmentVariableBaseline: '{}',
      createdAt: new Date(),
      updatedAt: new Date(),
      ...fields,
    });
  };
  const create = (fields: Record<string, unknown> = {}): Promise<string> =>
    application.call('AgentsController', 'createAgent', { name: 'New', ...fields });
  /** The calls and the answer. The start of the application is left out. */
  const record = async (action: () => Promise<string>): Promise<string[]> => {
    await application.start();
    application.calls.take();

    const answer = await action();

    return [...application.calls.take(), answer];
  };

  beforeEach(() => {
    Object.assign(process.env, ENVIRONMENT);
    Logger.overrideLogger(false);
    application = new RecordedApplication();
  });

  afterEach(async () => {
    await application.stop();
    process.env = { ...before };
  });

  describe('creating', () => {
    it('works without a guard', async () => {
      expect(await record(() => create({ description: 'First', handoffProfile: ' Tests ' }))).toMatchSnapshot();
    });

    it('has a running guard before the container exists', async () => {
      process.env['AGENT_DOCKER_NETWORK'] = 'agents';

      const calls = await record(() => create({ egressPolicy: POLICY }));
      const positionOf = (text: string): number => calls.findIndex((call) => call.startsWith(text));

      expect(positionOf('createEgressGuardContainer')).toBeGreaterThan(-1);
      expect(positionOf('putFilesIntoContainer "container-1"')).toBeGreaterThan(
        positionOf('createEgressGuardContainer'),
      );
      expect(positionOf('createContainer')).toBeGreaterThan(positionOf('putFilesIntoContainer "container-1"'));
      expect(calls).toMatchSnapshot();
    });

    it('joins the network of the agent manager', async () => {
      process.env['AGENT_DOCKER_NETWORK'] = 'agents';
      expect(await record(() => create({ egressPolicy: { mode: 'off' } }))).toMatchSnapshot();
    });

    it('starts an empty repository', async () => {
      expect(await record(() => create({ gitRepositorySetupMode: 'empty' }))).toMatchSnapshot();
    });

    it('keeps the access data of the workspace away from other hosts', async () => {
      const calls = await record(() => create({ gitRepositoryUrl: 'https://elsewhere.example.org/a/b.git' }));

      expect(calls.join('\n')).not.toContain('workspace-token');
      expect(calls).toMatchSnapshot();
    });

    it.each([
      ['the name is taken', { name: 'One' }],
      [
        'an empty repository has an address',
        { gitRepositorySetupMode: 'empty', gitRepositoryUrl: 'https://a.example/b' },
      ],
      ['the address contains access data', { gitRepositoryUrl: 'https://user:secret@a.example/b' }],
      ['the isolation level is not available', { isolationLevel: 'sandboxed' }],
    ])('is refused when %s', async (_reason, fields) => {
      addAgent();
      expect(await record(() => create(fields))).toMatchSnapshot();
    });

    it('is refused without an address of a repository', async () => {
      delete process.env['GIT_REPOSITORY_URL'];
      expect(await record(() => create())).toMatchSnapshot();
    });

    it('is refused when it needs a guard and guards are switched off', async () => {
      process.env['AGENT_EGRESS_GUARD_ENABLED'] = 'false';

      const calls = await record(() => create({ egressPolicy: POLICY }));

      expect(calls.some((call) => call.startsWith('createContainer'))).toBe(false);
      expect(calls).toMatchSnapshot();
    });

    it('creates no container when the guard does not start', async () => {
      application.containers.failOn = (name, _id, command) =>
        name === 'sendCommandToContainer' && Array.isArray(command) && command.includes('apply')
          ? 'policy is broken'
          : undefined;

      const calls = await record(() => create({ egressPolicy: POLICY }));

      expect(calls.some((call) => call.startsWith('createContainer'))).toBe(false);
      expect(calls).toMatchSnapshot();
    });

    it.each(['standard', 'sandboxed'] as const)(
      'removes the guard when a %s container does not start',
      async (level) => {
        application.containers.capabilities.levels.sandboxed.state = 'ready';
        application.containers.failOn = (name) => (name === 'createContainer' ? 'no space' : undefined);
        expect(await record(() => create({ egressPolicy: POLICY, isolationLevel: level }))).toMatchSnapshot();
      },
    );

    it('cleans up when the repository cannot be cloned', async () => {
      application.containers.failOn = (name, _id, command) =>
        name === 'sendCommandToContainer' && Array.isArray(command) && command.includes('clone')
          ? 'not found'
          : undefined;
      expect(await record(() => create({ egressPolicy: POLICY }))).toMatchSnapshot();
    });

    it.each(['standard', 'sandboxed'] as const)(
      'cleans up when the assistant in a %s container gets not ready',
      async (level) => {
        application.containers.capabilities.levels.sandboxed.state = 'ready';
        application.healthProblem = 'no answer';
        application.containers.failOn = (name, id) =>
          name === 'deleteContainer' && id === 'container-2' ? 'busy' : undefined;
        expect(await record(() => create({ egressPolicy: POLICY, isolationLevel: level }))).toMatchSnapshot();
      },
    );
  });

  describe.each([
    ['starting', 'startAgent'],
    ['stopping', 'stopAgent'],
    ['restarting', 'restartAgent'],
    ['removing', 'deleteAgent'],
  ])('%s', (_name, method) => {
    const act = (): Promise<string> => application.call('AgentsController', method, ID);

    it('works without a guard', async () => {
      addAgent();
      expect(await record(act)).toMatchSnapshot();
    });

    it('takes the guard into account', async () => {
      addAgent({ egressGuardContainerId: 'guard', egressPolicy: POLICY, egressStatus: 'active' });
      expect(
        await record(async () => {
          Object.assign(application.containers.containers.get('guard') ?? {}, { running: false });

          return await act();
        }),
      ).toMatchSnapshot();
    });

    it('never starts the container when the guard is missing', async () => {
      addAgent({ egressGuardContainerId: 'guard', egressPolicy: POLICY, egressStatus: 'active' });

      const calls = await record(async () => {
        application.containers.containers.delete('guard');

        return await act();
      });

      expect(calls).not.toContain('startContainer "worker"');
      expect(calls).not.toContain('restartContainer "worker"');
      expect(calls).toMatchSnapshot();
    });

    it('never starts the container when the policy asks for a guard that was never created', async () => {
      addAgent({ egressPolicy: POLICY });

      const calls = await record(act);

      expect(calls).not.toContain('startContainer "worker"');
      expect(calls).not.toContain('restartContainer "worker"');
      expect(calls).toMatchSnapshot();
    });

    it('works without a container', async () => {
      addAgent({ containerId: null });
      expect(await record(act)).toMatchSnapshot();
    });

    it('copes with errors', async () => {
      addAgent({ egressGuardContainerId: 'guard', egressPolicy: POLICY, egressStatus: 'active' });
      application.healthProblem = 'no answer';
      expect(
        await record(async () => {
          application.containers.failOn = (name, id) =>
            id === 'worker' || (id === 'guard' && /stop|delete/.test(name)) ? `${name} failed` : undefined;

          return await act();
        }),
      ).toMatchSnapshot();
    });
  });

  it('warns when the assistant is not ready after a start, and after a restart', async () => {
    addAgent();
    application.healthProblem = 'no answer';
    expect(await record(() => application.call('AgentsController', 'startAgent', ID))).toMatchSnapshot();
    expect(await application.call('AgentsController', 'restartAgent', ID)).toMatchSnapshot();
  });

  it('restarts all containers at the start, also when one fails', async () => {
    addAgent({ egressGuardContainerId: 'guard', egressPolicy: POLICY });
    application.containers.add({ id: 'worker-2' });
    application
      .table('agents')
      .rows.push({ id: OTHER_ID, name: 'Two', agentType: 'opencode', containerId: 'worker-2' });
    application.containers.add({ id: 'worker-3' });
    application
      .table('agents')
      .rows.push({ name: 'Three', agentType: 'opencode', containerId: 'worker-3', egressPolicy: POLICY });
    application.containers.failOn = (name, id) => (name === 'restartContainer' && id === 'worker' ? 'gone' : undefined);
    await application.start();

    const calls = application.calls.take();

    expect(calls).not.toContain('restartContainer "worker-3"');
    expect(calls).toMatchSnapshot();
  });

  describe('reading', () => {
    it('asks for all chats of a list at once', async () => {
      addAgent();
      application
        .table('agents')
        .rows.push({ id: OTHER_ID, name: 'Two', agentType: 'opencode', isolationLevel: 'sandboxed' });
      application
        .table('agent_chat_sessions')
        .rows.push({ id: 'chat', agentId: OTHER_ID, kind: 'primary', title: 'Chat' });
      expect(await record(() => application.call('AgentsController', 'getAgents'))).toMatchSnapshot();
    });

    it('creates the first chat when it is missing', async () => {
      addAgent({ gitRepositoryUrl: 'https://git.example.com/a.git', egressPolicy: POLICY, egressStatus: 'failed' });
      expect(await record(() => application.call('AgentsController', 'getAgent', ID))).toMatchSnapshot();
      expect(await application.call('AgentsController', 'getAgent', ID)).toMatchSnapshot();
    });

    it('lists no models without a container, and says what environments can have', async () => {
      addAgent({ containerId: null });
      expect(await record(() => application.call('AgentsController', 'listAgentModels', ID))).toMatchSnapshot();
      expect(await application.call('ConfigController', 'getConfig')).toMatchSnapshot();
    });
  });

  it('changes name, description, type and profile', async () => {
    addAgent();
    expect(
      await record(() =>
        application.call('AgentsController', 'updateAgent', ID, { name: 'Renamed', handoffProfile: ' ' }),
      ),
    ).toMatchSnapshot();
  });

  describe('a changed configuration', () => {
    const NAMES = { instructions: ['a'], skills: [], mcpServers: [], commands: [], agents: [], plugins: [] };
    const CHANGE = {
      secrets: { HTTPS_PROXY: 'http://proxy.example:3128' },
      variables: { managedKeys: ['KEY'], values: { KEY: 'value' } },
    };
    const apply = async (change: object): Promise<string> => {
      const run = application.configurationChanges.begin(ID);
      const answer = await application.answer(run.applyEnvironment(change as typeof CHANGE));

      if (answer.includes('"ok":true')) run.complete(NAMES);
      else run.fail(new Error('not applied'));

      await application.answer(Promise.resolve());

      return answer;
    };

    it('restarts the container for new variables', async () => {
      addAgent();
      expect(await record(() => apply(CHANGE))).toMatchSnapshot();
    });

    it('replaces the container and brings access data and watcher back', async () => {
      addAgent();
      application.containers.strategy = 'recreate';
      expect(await record(() => apply(CHANGE))).toMatchSnapshot();
    });

    it('moves the container into the network of a new guard, after the rules for messages', async () => {
      addAgent();
      expect(
        await record(() => apply({ ...CHANGE, platformPolicy: { egress: POLICY, messageFilters: [] } })),
      ).toMatchSnapshot();
    });

    it('reports a guard that cannot be created, and stops the container', async () => {
      addAgent();
      expect(
        await record(async () => {
          application.containers.failOn = (name) =>
            name === 'createEgressGuardContainer' ? 'image is missing' : undefined;

          return await apply({ ...CHANGE, platformPolicy: { egress: POLICY } });
        }),
      ).toMatchSnapshot();
    });

    it('uses the existing guard', async () => {
      addAgent({ egressGuardContainerId: 'guard', egressPolicy: POLICY, egressStatus: 'active' });
      expect(await record(() => apply(CHANGE))).toMatchSnapshot();
    });

    it('fails when the container does not change, or the assistant does not get ready', async () => {
      addAgent();
      application.containers.failOn = (name) => (name === 'updateContainer' ? 'busy' : undefined);
      expect(await record(() => apply(CHANGE))).toMatchSnapshot();
      application.containers.failOn = () => undefined;
      application.healthProblem = 'no answer';
      expect(await apply(CHANGE)).toMatchSnapshot();
      expect(application.calls.take()).toMatchSnapshot();
    });

    it('waits while there is no container', async () => {
      addAgent({ containerId: null });
      expect(await record(() => apply(CHANGE))).toMatchSnapshot();
    });
  });

  it('leads one environment through its whole life', async () => {
    application.containers.strategy = 'recreate';
    expect(await record(() => create({ egressPolicy: POLICY }))).not.toHaveLength(0);

    const id = application.table('agents').rows[0]['id'] as string;
    const run = application.configurationChanges.begin(id);

    await application.answer(
      run.applyEnvironment({ secrets: {}, variables: { managedKeys: ['KEY'], values: { KEY: 'value' } } }),
    );

    for (const method of ['stopAgent', 'startAgent', 'restartAgent', 'deleteAgent']) {
      application.calls.record(`--- ${method}`);
      await application.call('AgentsController', method, id);
    }

    expect(application.calls.take()).toMatchSnapshot();
    expect(application.containers.containers.size).toBe(0);
    expect(application.table('agents').rows).toHaveLength(0);
  });

  it.each(['restart', 'recreate'] as const)(
    'brings everything back after a %s for other variables',
    async (strategy) => {
      addAgent();
      application.containers.strategy = strategy;
      expect(
        await record(() =>
          application.call('AgentsEnvironmentVariablesController', 'createEnvironmentVariable', ID, {
            variable: 'GIT_TOKEN',
            content: 'other-token',
          }),
        ),
      ).toMatchSnapshot();
    },
  );
});
