import { type IntegratedStackModule } from '@forepath/decabill/backend/util-contributor-host';

import { resetIntegratedStackKeyAliases } from '../utils/scripts/integrated-provisioning-service';

import { IntegratedStackRegistryService } from './integrated-stack-registry.service';

describe('IntegratedStackRegistryService', () => {
  afterEach(() => {
    resetIntegratedStackKeyAliases();
  });

  it('registers and retrieves modules by key', () => {
    const registry = new IntegratedStackRegistryService();
    const module: IntegratedStackModule = {
      key: 'agenstra-controller',
      displayName: 'Agenstra Controller',
      serviceTabs: [{ id: 'ops', label: 'Ops', order: 10 }],
    };

    registry.register(module);

    expect(registry.has('agenstra-controller')).toBe(true);
    expect(registry.get('agenstra-controller')).toBe(module);
    expect(registry.list()).toEqual([module]);
    expect(registry.keys()).toEqual(['agenstra-controller']);
  });

  it('resolves legacy aliases and labels by the declared display name', () => {
    const registry = new IntegratedStackRegistryService();

    registry.register({ key: 'agenstra-manager', displayName: 'Agenstra Manager', legacyKeys: ['manager'] });

    expect(registry.resolve('manager')?.key).toBe('agenstra-manager');
    expect(registry.resolve('agenstra-manager')?.key).toBe('agenstra-manager');
    expect(registry.resolve('unknown-stack')).toBeUndefined();
    expect(registry.resolve(undefined)).toBeUndefined();
    expect(registry.labelFor('manager')).toBe('Agenstra Manager');
    expect(registry.labelFor('unknown-stack')).toBe('unknown-stack');
  });

  it('tracks externally loaded stacks', () => {
    const registry = new IntegratedStackRegistryService();

    registry.register({ key: 'acme-stack', displayName: 'Acme' }, { external: true });

    expect(registry.isExternal('acme-stack')).toBe(true);

    registry.register({ key: 'acme-stack', displayName: 'Acme' });

    expect(registry.isExternal('acme-stack')).toBe(false);
  });

  it('rejects keys that are no valid stack keys', () => {
    const registry = new IntegratedStackRegistryService();

    expect(() => registry.register({ key: 'custom', displayName: 'Custom' })).toThrow('Invalid integrated stack key');
    expect(() => registry.register({ key: 'Bad Key', displayName: 'Bad' })).toThrow('Invalid integrated stack key');
  });

  it('makes child add-ons read-only when an external stack declares them', () => {
    const registry = new IntegratedStackRegistryService();
    const childAddons = [{ addonKey: 'dns', mandatory: true }];

    registry.register({ key: 'built-in', displayName: 'Built in', childAddons });
    registry.register({ key: 'external-stack', displayName: 'External', childAddons }, { external: true });
    registry.register({ key: 'tab-only', displayName: 'Tab only' }, { external: true });

    expect(registry.hasEditableChildAddons('built-in')).toBe(true);
    expect(registry.hasEditableChildAddons('external-stack')).toBe(false);
    expect(registry.hasEditableChildAddons('tab-only')).toBe(true);
  });
});
