import {
  createConfigurationServices,
  fakeAgentManager,
  fakeServerClient,
  TEST_AGENT,
} from '../testing/opencode.testing';

describe('OpenCodeConfigurationService', () => {
  const agent = TEST_AGENT;
  let host: ReturnType<typeof fakeAgentManager>;
  let service: ReturnType<typeof createConfigurationServices>['configuration'];

  beforeEach(() => {
    host = fakeAgentManager();
    host.egress.describeAgent.mockResolvedValue({ status: 'active', mode: 'enforce' });
    service = createConfigurationServices(host, fakeServerClient()).configuration;
  });

  it('includes the egress status in the environment layer config response', async () => {
    await expect(service.get(agent.id)).resolves.toEqual(
      expect.objectContaining({ egress: { status: 'active', mode: 'enforce' } }),
    );
  });

  it('rejects invalid platform security config on environment PUT', async () => {
    await expect(service.put(agent.id, { config: { egress: { mode: 'nope' } } })).rejects.toThrow(/mode/);
    await expect(
      service.put(agent.id, { config: { message_filters: [{ name: 'x', pattern: '(a+)+', action: 'drop' }] } }),
    ).rejects.toThrow(/nested quantifiers/);
    expect(host.records.update).not.toHaveBeenCalled();
  });

  it('never returns the values of secrets', async () => {
    const saved = await service.put(agent.id, { secrets: { OPENAI_API_KEY: 'sk-1' } });

    expect(host.records.update).toHaveBeenCalledWith(
      agent.id,
      expect.objectContaining({ assistantUserSecrets: JSON.stringify({ OPENAI_API_KEY: 'sk-1' }) }),
    );
    expect(saved.secretKeys).toEqual(['OPENAI_API_KEY']);
    expect(JSON.stringify(saved)).not.toContain('sk-1');
  });

  it('reports environments that do not exist', async () => {
    host.records.findById.mockResolvedValue(null);

    await expect(service.get(agent.id)).rejects.toThrow("Agent with ID 'agent-1' not found");
    await expect(service.put(agent.id, {})).rejects.toThrow("Agent with ID 'agent-1' not found");
  });
});
