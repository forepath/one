import { ScriptEntity } from '../entities/script.entity';
import {
  ProvisioningServiceType,
  resetIntegratedStackKeyAliases,
} from '../utils/scripts/integrated-provisioning-service';

import { IntegratedStackRegistryService } from './integrated-stack-registry.service';
import { ScriptDispatchService } from './script-dispatch.service';

jest.mock('../utils/scripts/custom-configuration.utils', () => ({
  buildCustomConfigurationScriptFromRequest: jest.fn().mockReturnValue({ app: {} }),
  buildCustomConfigurationProvisioningScript: jest.fn().mockReturnValue('custom-user-data'),
}));

describe('ScriptDispatchService', () => {
  afterEach(() => {
    resetIntegratedStackKeyAliases();
  });

  const baseParams = {
    effectiveConfig: { service: 'agenstra-controller' },
    hostname: 'host1',
    baseDomain: 'spirde.com',
  };

  function createService(registry: IntegratedStackRegistryService): ScriptDispatchService {
    return new ScriptDispatchService(registry);
  }

  it('builds custom user data when template and env are provided', () => {
    const dispatch = createService(new IntegratedStackRegistryService());
    const template = { id: 't1' } as ScriptEntity;

    expect(
      dispatch.buildUserData({
        ...baseParams,
        service: ProvisioningServiceType.Custom,
        customTemplate: template,
        resolvedCustomEnv: { FOO: 'bar' },
      }),
    ).toBe('custom-user-data');
  });

  it('throws when custom service lacks template or env', () => {
    const dispatch = createService(new IntegratedStackRegistryService());

    expect(() => dispatch.buildUserData({ ...baseParams, service: ProvisioningServiceType.Custom })).toThrow(
      'Custom script provisioning requires template and resolved environment variables',
    );
  });

  it('uses the registered stack buildUserData for each first-party key', () => {
    const registry = new IntegratedStackRegistryService();

    registry.register({
      key: 'agenstra-controller',
      displayName: 'Agenstra Controller',
      buildUserData: () => 'controller-user-data',
    });
    registry.register({
      key: 'agenstra-manager',
      displayName: 'Agenstra Manager',
      buildUserData: () => 'manager-user-data',
    });
    registry.register({
      key: 'decabill-billing',
      displayName: 'Decabill Billing',
      buildUserData: () => 'decabill-user-data',
    });
    const dispatch = createService(registry);

    expect(dispatch.buildUserData({ ...baseParams, service: 'agenstra-controller' })).toBe('controller-user-data');
    expect(dispatch.buildUserData({ ...baseParams, service: 'agenstra-manager' })).toBe('manager-user-data');
    expect(dispatch.buildUserData({ ...baseParams, service: 'decabill-billing' })).toBe('decabill-user-data');
  });

  it('maps the legacy aliases the stacks declare to registered stacks', () => {
    const registry = new IntegratedStackRegistryService();

    registry.register({
      key: 'agenstra-controller',
      displayName: 'Agenstra Controller',
      legacyKeys: ['controller'],
      buildUserData: () => 'controller-user-data',
    });
    registry.register({
      key: 'agenstra-manager',
      displayName: 'Agenstra Manager',
      legacyKeys: ['manager'],
      buildUserData: () => 'manager-user-data',
    });
    const dispatch = createService(registry);

    expect(dispatch.buildUserData({ ...baseParams, service: 'controller' })).toBe('controller-user-data');
    expect(dispatch.buildUserData({ ...baseParams, service: 'manager' })).toBe('manager-user-data');
  });

  it('provisions externally loaded stacks like first-party ones', () => {
    const registry = new IntegratedStackRegistryService();

    registry.register(
      { key: 'acme-stack', displayName: 'Acme', buildUserData: ({ hostname }) => `acme:${hostname}` },
      { external: true },
    );

    expect(createService(registry).buildUserData({ ...baseParams, service: 'acme-stack' })).toBe('acme:host1');
  });

  it('hands the contact for certificates over', () => {
    const registry = new IntegratedStackRegistryService();
    const before = process.env.LETS_ENCRYPT_EMAIL;

    registry.register({
      key: 'acme-stack',
      displayName: 'Acme',
      buildUserData: ({ letsEncryptEmail }) => `contact:${letsEncryptEmail}`,
    });
    process.env.LETS_ENCRYPT_EMAIL = 'ops@example.com';

    expect(createService(registry).buildUserData({ ...baseParams, service: 'acme-stack' })).toBe(
      'contact:ops@example.com',
    );

    if (before === undefined) delete process.env.LETS_ENCRYPT_EMAIL;
    else process.env.LETS_ENCRYPT_EMAIL = before;
  });

  it('throws for unknown integrated keys instead of falling back to controller', () => {
    const registry = new IntegratedStackRegistryService();

    registry.register({
      key: 'agenstra-controller',
      displayName: 'Agenstra Controller',
      buildUserData: () => 'controller-user-data',
    });
    const dispatch = createService(registry);

    expect(() => dispatch.buildUserData({ ...baseParams, service: 'other' })).toThrow(
      'Unknown integrated script stack',
    );
    expect(() => dispatch.buildUserData({ ...baseParams, service: undefined })).toThrow(
      'Unknown integrated script stack',
    );
  });

  it('throws when the stack is registered without buildUserData', () => {
    const registry = new IntegratedStackRegistryService();

    registry.register({
      key: 'agenstra-manager',
      displayName: 'Agenstra Manager',
    });
    const dispatch = createService(registry);

    expect(() => dispatch.buildUserData({ ...baseParams, service: 'agenstra-manager' })).toThrow(
      'Integrated script stack is not provisionable: agenstra-manager',
    );
  });

  it('builds bare server user data with only the SSH access baseline for service none', () => {
    const dispatch = createService(new IntegratedStackRegistryService());
    const userData = dispatch.buildUserData({
      ...baseParams,
      service: ProvisioningServiceType.None,
      effectiveConfig: { service: 'none', sshPublicKey: 'ssh-ed25519 AAAATEST decabill' },
    });
    const script = Buffer.from(userData, 'base64').toString('utf8');

    expect(script.startsWith('#!/bin/bash')).toBe(true);
    expect(script).toContain(`printf '%s\\n' 'ssh-ed25519 AAAATEST decabill' > /root/.ssh/authorized_keys`);
    expect(script).toContain('PasswordAuthentication no');
    expect(script).not.toContain('docker');
  });

  it('fails closed for service none without an SSH public key', () => {
    const dispatch = createService(new IntegratedStackRegistryService());

    expect(() =>
      dispatch.buildUserData({
        ...baseParams,
        service: ProvisioningServiceType.None,
        effectiveConfig: { service: 'none' },
      }),
    ).toThrow('Bare server provisioning requires an SSH public key');
  });
});
