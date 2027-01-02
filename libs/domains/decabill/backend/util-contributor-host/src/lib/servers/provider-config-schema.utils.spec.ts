import {
  applyProviderConfigFieldScopes,
  applyProviderFieldVisibility,
  getProductProviderConfigKeys,
  getProviderConfigFieldScope,
  getServerProviderConfigKeys,
  isProviderConfigPropertyVisible,
  splitProviderConfigPropertyKeys,
} from './provider-config-schema.utils';

describe('fields of a provider', () => {
  const schema = {
    region: {},
    domain: { scope: 'product' },
    email: { visible: false },
    scriptId: {},
  } as const;
  const keys = Object.keys(schema);

  it('belong to the server unless they say something else', () => {
    expect(keys.map((key) => getProviderConfigFieldScope(key, schema[key as keyof typeof schema]))).toEqual([
      'server',
      'product',
      'product',
      'internal',
    ]);
    expect(isProviderConfigPropertyVisible(undefined)).toBe(true);
    expect(isProviderConfigPropertyVisible({ visible: false })).toBe(false);
  });

  it('are split into visible and collapsed ones, without internal ones', () => {
    expect(splitProviderConfigPropertyKeys(schema, keys)).toEqual({
      visibleKeys: ['region'],
      collapsedKeys: ['domain', 'email'],
    });
    expect(getServerProviderConfigKeys(schema, keys)).toEqual(['region']);
    expect(getServerProviderConfigKeys(null, ['region'])).toEqual(['region']);
  });

  it('of a product are only those that the stacks read', () => {
    expect(getProductProviderConfigKeys(schema, keys, ['domain', 'region'])).toEqual(['domain']);
    expect(getProductProviderConfigKeys(schema, keys, [])).toEqual([]);
  });

  it('get their scope from the list of server fields', () => {
    const scoped = applyProviderConfigFieldScopes({ region: { type: 'string' }, domain: {}, scriptId: {} }, ['region']);

    expect(scoped).toEqual({
      region: { type: 'string', scope: 'server', visible: true },
      domain: { scope: 'product', visible: false },
      scriptId: { scope: 'internal', visible: false },
    });
    expect(applyProviderFieldVisibility({ region: {} }, [])).toEqual({ region: { scope: 'product', visible: false } });
  });
});
