import { BadRequestException } from '@nestjs/common';

import { IntegratedStackRegistryService } from '../services/integrated-stack-registry.service';

import {
  applyIntegratedStackOrderHooks,
  canonicalizeOrderServiceInConfig,
  provisioningServiceAllowlist,
  withProvisioningServiceEnum,
} from './integrated-stack-order.utils';
import { resetIntegratedStackKeyAliases } from './scripts/integrated-provisioning-service';

describe('integrated-stack-order.utils', () => {
  let registry: IntegratedStackRegistryService;
  const prepareOrderConfig = jest.fn((config: Record<string, unknown>) => {
    config['prepared'] = true;
  });
  const assertOrderConfig = jest.fn((config: Record<string, unknown>) => {
    if (config['authenticationMethod'] === 'bad') {
      throw new BadRequestException('bad auth');
    }
  });

  beforeEach(() => {
    jest.clearAllMocks();
    registry = new IntegratedStackRegistryService();
    registry.register({
      key: 'agenstra-manager',
      displayName: 'Agenstra Manager',
      legacyKeys: ['manager'],
      prepareOrderConfig,
      assertOrderConfig,
      buildUserData: () => '#!/bin/bash',
    });
    registry.register({ key: 'tab-only', displayName: 'Tabs' }, { external: true });
  });

  afterAll(() => {
    resetIntegratedStackKeyAliases();
  });

  it('allows the registered stacks plus custom and none', () => {
    expect(provisioningServiceAllowlist(registry)).toEqual(['agenstra-manager', 'tab-only', 'custom', 'none']);
  });

  it('serves the live service enum on provider schemas that have a service field', () => {
    const provider = {
      id: 'hetzner',
      configSchema: {
        required: ['service'],
        properties: { service: { type: 'string' }, location: { type: 'string' } },
      },
    };
    const served = withProvisioningServiceEnum(provider, registry);

    expect((served.configSchema.properties as Record<string, { enum?: string[] }>).service.enum).toEqual([
      'agenstra-manager',
      'tab-only',
      'custom',
      'none',
    ]);
    expect(provider.configSchema.properties.service).toEqual({ type: 'string' });

    const manual = { id: 'manual', configSchema: { properties: { note: { type: 'string' } } } };

    expect(withProvisioningServiceEnum(manual, registry)).toBe(manual);
  });

  it('canonicalizes legacy aliases before validation and keeps missing services missing', () => {
    const config: Record<string, unknown> = { service: 'manager' };

    canonicalizeOrderServiceInConfig(config);
    expect(config['service']).toBe('agenstra-manager');

    const empty: Record<string, unknown> = {};

    canonicalizeOrderServiceInConfig(empty);
    expect(empty).toEqual({});
  });

  it('runs prepare and assert hooks of the selected stack', () => {
    const config: Record<string, unknown> = { service: 'manager', authenticationMethod: 'oidc' };

    expect(applyIntegratedStackOrderHooks(registry, config, { assert: true })?.key).toBe('agenstra-manager');
    expect(config).toEqual({ service: 'agenstra-manager', authenticationMethod: 'oidc', prepared: true });
    expect(assertOrderConfig).toHaveBeenCalledTimes(1);
  });

  it('skips the assert hook when asked (backorders) and propagates rejections otherwise', () => {
    const config = { service: 'agenstra-manager', authenticationMethod: 'bad' };

    expect(() => applyIntegratedStackOrderHooks(registry, { ...config }, { assert: false })).not.toThrow();
    expect(() => applyIntegratedStackOrderHooks(registry, { ...config }, { assert: true })).toThrow('bad auth');
  });

  it('ignores custom, none and missing services', () => {
    expect(applyIntegratedStackOrderHooks(registry, { service: 'custom' }, { assert: true })).toBeUndefined();
    expect(applyIntegratedStackOrderHooks(registry, { service: 'none' }, { assert: true })).toBeUndefined();
    expect(applyIntegratedStackOrderHooks(registry, {}, { assert: true })).toBeUndefined();
  });

  it('rejects unknown stacks and stacks that cannot provision', () => {
    expect(() => applyIntegratedStackOrderHooks(registry, { service: 'acme' }, { assert: true })).toThrow(
      'The selected provisioning option is not available',
    );
    expect(() => applyIntegratedStackOrderHooks(registry, { service: 'tab-only' }, { assert: true })).toThrow(
      'The selected provisioning option is not available',
    );
  });
});
