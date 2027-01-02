import { toProviderDto, toProviderFromCatalog, toProviderSearchDocument } from './opencode-providers.utils';

describe('providers of models', () => {
  it('reads an entry of the catalog, with the models in the order of their names', () => {
    expect(
      toProviderFromCatalog({
        id: ' openai ',
        name: 'OpenAI',
        env: ['OPENAI_API_KEY', 1, ' '],
        npm: '@ai-sdk/openai',
        api: ' ',
        models: { b: { id: 'gpt-b', name: 'B' }, a: {}, old: { name: 'C', status: 'deprecated' } },
      }),
    ).toEqual({
      id: 'openai',
      name: 'OpenAI',
      env: ['OPENAI_API_KEY'],
      npm: '@ai-sdk/openai',
      models: [
        { id: 'a', name: 'a' },
        { id: 'gpt-b', name: 'B' },
        { id: 'old', name: 'C', status: 'deprecated' },
      ],
    });
    expect(toProviderFromCatalog({ name: 'without id' })).toBeNull();
    expect(toProviderFromCatalog({ id: 'x', models: [] })).toEqual({ id: 'x', name: 'x', env: [], models: [] });
  });

  it('skips broken models of a stored row', () => {
    const row = { id: 'x', name: 'X', env: null, npm: null, models: [null, { id: ' ' }, { id: 'm', name: '' }] };

    expect(toProviderDto(row as never)).toEqual({ id: 'x', name: 'X', env: [], models: [{ id: 'm', name: 'm' }] });
  });

  it('finds a provider by its models and variables', () => {
    const createdAt = new Date('2026-01-01T00:00:00.000Z');
    const row = { id: 'x', name: 'X', env: ['X_KEY'], models: [{ id: 'm-1', name: 'Model' }, null], createdAt };

    expect(toProviderSearchDocument(row as never)).toEqual({
      id: 'x',
      entityType: 'opencode-providers',
      instanceScoped: true,
      name: 'X',
      provider: null,
      label: null,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: null,
      searchableText: 'x X X_KEY m-1 Model',
    });
  });
});
