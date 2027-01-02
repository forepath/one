import {
  createConfigurationServices,
  fakeAgentManager,
  fakeServerClient,
  TEST_AGENT as agent,
} from '../testing/opencode.testing';

describe('OpenCodeCatalogService', () => {
  const create = (client: unknown = {}, host = fakeAgentManager()) =>
    createConfigurationServices(host, fakeServerClient(client)).catalog;

  afterEach(() => jest.restoreAllMocks());

  it('lists the models of the configured providers', async () => {
    const providers = jest.fn().mockResolvedValue({
      data: {
        providers: [
          { id: 'openai', models: { 'gpt-5': { id: 'gpt-5', name: 'GPT-5' }, alias: { id: 'real' } } },
          { id: 'empty' },
        ],
      },
    });

    await expect(create({ config: { providers } }).listModels(agent.id, 'container-1')).resolves.toEqual({
      'openai/gpt-5': 'GPT-5',
      'openai/real': 'openai/real',
    });
  });

  it('falls back to the connected providers, then to all', async () => {
    const list = jest.fn().mockResolvedValue({ data: { connected: [], all: [{ id: 'a', models: { m: {} } }] } });

    await expect(create({ provider: { list } }).listModels(agent.id, 'container-1')).resolves.toEqual({ 'a/m': 'a/m' });
    await expect(create().listModels(agent.id, 'container-1')).resolves.toEqual({});
  });

  it('lists commands by name and leaves broken entries out', async () => {
    jest.spyOn(global, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => [{ name: 'ship', source: 'command', subtask: true }, null, { name: ' ' }, { name: 'init' }],
    } as Response);

    const { commands } = await create().listCommands(agent.id);

    expect(commands.map(({ name, source, subtask }) => ({ name, source, subtask }))).toEqual([
      { name: 'init', source: undefined, subtask: false },
      { name: 'ship', source: 'command', subtask: true },
    ]);
  });

  it('lists agents', async () => {
    const agents = jest.fn().mockResolvedValue({ data: [{ name: 'plan', mode: 'primary', builtIn: true, tools: {} }] });
    const result = await create({ app: { agents } }).listAgents(agent.id);

    expect(result.agents).toEqual([expect.objectContaining({ name: 'plan', mode: 'primary', builtIn: true })]);
    expect(result.agents[0]).not.toHaveProperty('tools');
    await expect(create().listAgents(agent.id)).resolves.toEqual({ agents: [] });
  });

  it('has nothing for stopped environments', async () => {
    const host = fakeAgentManager();

    host.records.findById.mockResolvedValue({ ...agent, containerId: undefined });
    await expect(create({}, host).listAgents(agent.id)).resolves.toEqual({ agents: [] });
    await expect(create({}, host).listCommands(agent.id)).resolves.toEqual({ commands: [] });
    host.records.findById.mockResolvedValue(null);
    await expect(create({}, host).listAgents(agent.id)).rejects.toThrow("Agent with ID 'agent-1' not found");
  });
});
