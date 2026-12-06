import { offeredModelRefs, unofferedWhitelistedModels, whitelistedModelRefs } from './opencode-offered-models';

describe('opencode-offered-models', () => {
  // Shapes as observed on OpenCode 1.19.5 (global config wire + GET /config/providers).
  const wire = {
    enabled_providers: ['azure', 'opencode'],
    provider: {
      azure: { env: ['AZURE_RESOURCE_NAME', 'AZURE_API_KEY'], whitelist: ['gpt-5.5'] },
      opencode: { whitelist: ['deepseek-v4.1-flash-free', 'glm-5-free', 'glm-5-free'] },
      custom: { options: { baseURL: 'http://example.invalid' } },
    },
  };
  const providersResponse = {
    providers: [
      { id: 'azure', models: { 'gpt-5.5': { id: 'gpt-5.5', name: 'GPT-5.5' } } },
      { id: 'opencode', models: { 'deepseek-v4.1-flash-free': { id: 'deepseek-v4.1-flash-free' } } },
    ],
    default: { azure: 'gpt-5.5', opencode: 'deepseek-v4.1-flash-free' },
  };

  it('collects whitelisted refs once, skipping providers without a whitelist', () => {
    expect(whitelistedModelRefs(wire)).toEqual([
      'azure/gpt-5.5',
      'opencode/deepseek-v4.1-flash-free',
      'opencode/glm-5-free',
    ]);
    expect(whitelistedModelRefs({})).toEqual([]);
    expect(whitelistedModelRefs(null)).toEqual([]);
  });

  it('reads offered refs by model key and model id', () => {
    const offered = offeredModelRefs({ providers: [{ id: 'p', models: { alias: { id: 'real' } } }] });

    expect([...offered].sort()).toEqual(['p/alias', 'p/real']);
    expect(offeredModelRefs(undefined).size).toBe(0);
  });

  it('reports whitelisted models OpenCode dropped (e.g. deprecated glm-5-free)', () => {
    expect(unofferedWhitelistedModels(wire, providersResponse)).toEqual(['opencode/glm-5-free']);
  });

  it('reports every whitelisted model of a provider OpenCode does not offer at all', () => {
    expect(unofferedWhitelistedModels(wire, { providers: [providersResponse.providers[1]] })).toEqual([
      'azure/gpt-5.5',
      'opencode/glm-5-free',
    ]);
  });
});
