import {
  buildProvisioningOptionsFromKeys,
  canonicalizeIntegratedProvisioningService,
  encodeProvisioningOptionKey,
  LEGACY_DEFAULT_INTEGRATED_STACK_KEY,
  NO_PROVISIONING_OPTION_KEY,
  parsePlanProvisioningOptions,
  parseProvisioningOptionKey,
  planProvisioningOptionKeysFromDefaults,
  provisioningOptionKeyFromConfig,
} from './plan-provisioning-options.utils';

describe('planProvisioningOptionsUtils', () => {
  it('accepts any syntactically valid stack key (first-party or externally loaded)', () => {
    expect(canonicalizeIntegratedProvisioningService('agenstra-controller')).toBe('agenstra-controller');
    expect(canonicalizeIntegratedProvisioningService(' acme-stack ')).toBe('acme-stack');
    expect(canonicalizeIntegratedProvisioningService('custom')).toBeNull();
    expect(canonicalizeIntegratedProvisioningService('none')).toBeNull();
    expect(canonicalizeIntegratedProvisioningService('Not Valid')).toBeNull();
    expect(canonicalizeIntegratedProvisioningService(undefined)).toBeNull();
  });

  it('encodes integrated and custom option keys', () => {
    expect(encodeProvisioningOptionKey({ type: 'integrated', service: 'agenstra-controller' })).toBe(
      'integrated:agenstra-controller',
    );
    expect(encodeProvisioningOptionKey({ type: 'custom', scriptId: 'cfg-1' })).toBe('custom:cfg-1');
  });

  it('parses plan defaults with provisioningOptions only', () => {
    expect(
      parsePlanProvisioningOptions({
        provisioningOptions: [
          { type: 'integrated', service: 'agenstra-manager' },
          { type: 'custom', scriptId: 'cfg-1' },
        ],
      }),
    ).toEqual([
      { type: 'integrated', service: 'agenstra-manager' },
      { type: 'custom', scriptId: 'cfg-1' },
    ]);
    expect(
      parsePlanProvisioningOptions({
        service: 'custom',
        scriptId: 'cfg-legacy',
      }),
    ).toEqual([]);
  });

  it('builds keys from defaults and round-trips selected keys', () => {
    const defaults = {
      provisioningOptions: [{ type: 'custom', scriptId: 'cfg-legacy' }],
    };

    expect(planProvisioningOptionKeysFromDefaults(defaults)).toEqual(['custom:cfg-legacy']);
    expect(buildProvisioningOptionsFromKeys(['integrated:agenstra-controller', 'custom:cfg-1'])).toEqual([
      { type: 'integrated', service: 'agenstra-controller' },
      { type: 'custom', scriptId: 'cfg-1' },
    ]);
  });

  it('infers legacy integrated service keys when provisioningOptions are absent', () => {
    expect(planProvisioningOptionKeysFromDefaults({ service: 'agenstra-manager' })).toEqual([
      'integrated:agenstra-manager',
    ]);
    expect(planProvisioningOptionKeysFromDefaults({ service: 'custom', scriptId: 'cfg-legacy' })).toEqual([
      'custom:cfg-legacy',
    ]);
    expect(planProvisioningOptionKeysFromDefaults({ region: 'fsn1' })).toEqual([
      `integrated:${LEGACY_DEFAULT_INTEGRATED_STACK_KEY}`,
    ]);
  });

  it('keeps externally loaded stack keys', () => {
    expect(parseProvisioningOptionKey('integrated:acme-stack')).toEqual({ type: 'integrated', service: 'acme-stack' });
    expect(
      parsePlanProvisioningOptions({ provisioningOptions: [{ type: 'integrated', service: 'acme-stack' }] }),
    ).toEqual([{ type: 'integrated', service: 'acme-stack' }]);
  });

  it('parses invalid provisioning option keys safely', () => {
    expect(parseProvisioningOptionKey('')).toBeNull();
    expect(parseProvisioningOptionKey('integrated:Not Valid')).toBeNull();
    expect(buildProvisioningOptionsFromKeys(['integrated:agenstra-controller', 'bad-key', 'custom:cfg-1'])).toEqual([
      { type: 'integrated', service: 'agenstra-controller' },
      { type: 'custom', scriptId: 'cfg-1' },
    ]);
  });

  it('round-trips the no-provisioning (bare server) option', () => {
    expect(NO_PROVISIONING_OPTION_KEY).toBe('none');
    expect(encodeProvisioningOptionKey({ type: 'none' })).toBe('none');
    expect(parseProvisioningOptionKey('none')).toEqual({ type: 'none' });
    expect(buildProvisioningOptionsFromKeys(['none', 'integrated:agenstra-controller'])).toEqual([
      { type: 'none' },
      { type: 'integrated', service: 'agenstra-controller' },
    ]);
  });

  it('reads none from plan defaults without falling back to agenstra-controller', () => {
    expect(parsePlanProvisioningOptions({ provisioningOptions: [{ type: 'none' }] })).toEqual([{ type: 'none' }]);
    expect(planProvisioningOptionKeysFromDefaults({ provisioningOptions: [{ type: 'none' }] })).toEqual(['none']);
    expect(planProvisioningOptionKeysFromDefaults({ service: 'none' })).toEqual(['none']);
  });
});

describe('provisioningOptionKeyFromConfig', () => {
  it('prefers an explicit option key', () => {
    expect(provisioningOptionKeyFromConfig({ provisioningOptionKey: 'custom:a', service: 'none' })).toBe('custom:a');
  });

  it('derives the key from the stored snapshot', () => {
    expect(provisioningOptionKeyFromConfig({ service: 'custom', scriptId: 'cfg-1' })).toBe('custom:cfg-1');
    expect(provisioningOptionKeyFromConfig({ service: 'none' })).toBe('none');
    expect(provisioningOptionKeyFromConfig({ service: 'agenstra-manager' })).toBe('integrated:agenstra-manager');
    expect(provisioningOptionKeyFromConfig({ service: 'acme-stack' })).toBe('integrated:acme-stack');
  });

  it('returns an empty key when nothing is known', () => {
    expect(provisioningOptionKeyFromConfig(undefined)).toBe('');
    expect(provisioningOptionKeyFromConfig({ service: 'custom' })).toBe('');
    expect(provisioningOptionKeyFromConfig({ service: 'Not A Key' })).toBe('');
  });
});
