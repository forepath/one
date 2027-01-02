import { type ScriptModule } from '@forepath/decabill/backend/util-contributor-host';

import { ScriptModuleRegistryService } from './script-module-registry.service';

describe('ScriptModuleRegistryService', () => {
  it('registers and retrieves modules by config key', () => {
    const registry = new ScriptModuleRegistryService();
    const module: ScriptModule = {
      key: 'my-app',
      displayName: 'My App',
      serviceTabs: [{ id: 'status', label: 'Status', order: 20 }],
    };

    registry.register(module);

    expect(registry.has('my-app')).toBe(true);
    expect(registry.get('my-app')).toBe(module);
    expect(registry.list()).toEqual([module]);
  });
});
