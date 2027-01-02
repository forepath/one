import type { OpenCodeCatalogService } from '../services/opencode-catalog.service';
import type { OpenCodeConfigSyncService } from '../services/opencode-config-sync.service';
import type { OpenCodeConfigurationService } from '../services/opencode-configuration.service';

import { AgentsOpencodeConfigController } from './agents-opencode-config.controller';

describe('AgentsOpencodeConfigController', () => {
  const configuration = { get: jest.fn().mockResolvedValue('saved'), put: jest.fn().mockResolvedValue('changed') };
  const sync = { syncEffective: jest.fn().mockResolvedValue({ ok: true }) };
  const catalog = {
    listAgents: jest.fn().mockResolvedValue('agents'),
    listCommands: jest.fn().mockResolvedValue('cmds'),
  };
  const controller = new AgentsOpencodeConfigController(
    configuration as unknown as OpenCodeConfigurationService,
    sync as unknown as OpenCodeConfigSyncService,
    catalog as unknown as OpenCodeCatalogService,
  );

  it('reads and saves the configuration of the environment', async () => {
    await expect(controller.get('a1')).resolves.toBe('saved');
    await expect(controller.put('a1', { config: {} })).resolves.toBe('changed');
    expect(configuration.put).toHaveBeenCalledWith('a1', { config: {} });
  });

  it('applies a configuration, without secrets when there are none', async () => {
    await expect(controller.sync('a1', { config: { theme: 'x' } })).resolves.toEqual({ ok: true });
    expect(sync.syncEffective).toHaveBeenCalledWith('a1', { theme: 'x' }, {}, undefined);
  });

  it('lists agents and commands', async () => {
    await expect(controller.listAgents('a1')).resolves.toBe('agents');
    await expect(controller.listCommands('a1')).resolves.toBe('cmds');
  });
});
