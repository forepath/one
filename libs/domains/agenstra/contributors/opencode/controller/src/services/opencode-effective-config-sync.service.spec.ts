import { Test } from '@nestjs/testing';

import { OpencodeConfigService } from './opencode-config.service';
import { OpencodeEffectiveConfigSyncService } from './opencode-effective-config-sync.service';
import { OpencodeManagerClientService } from './opencode-manager-client.service';

describe('OpencodeEffectiveConfigSyncService', () => {
  const clientId = '11111111-1111-4111-8111-111111111111';
  const agentId = '22222222-2222-4222-8222-222222222222';
  const createService = async () => {
    const opencodeConfigService = {
      getLayerConfigs: jest.fn().mockResolvedValue({ global: { a: 1 }, workspace: { b: 2 } }),
      getLayerSecrets: jest.fn().mockResolvedValue({ global: { G: 'g' }, workspace: { W: 'w' } }),
      mergeEffectiveForSync: jest.fn().mockResolvedValue({ a: 1, b: 2, c: 3, d: 4 }),
      mergeSecrets: jest.fn().mockReturnValue({ G: 'g', W: 'w' }),
    };
    const managerClient = {
      get: jest.fn().mockResolvedValue({ config: { c: 3 }, overrides: { d: 4 } }),
      syncEffective: jest.fn().mockResolvedValue({ ok: true }),
    };
    const moduleRef = await Test.createTestingModule({
      providers: [
        OpencodeEffectiveConfigSyncService,
        { provide: OpencodeConfigService, useValue: opencodeConfigService },
        { provide: OpencodeManagerClientService, useValue: managerClient },
      ],
    }).compile();

    return {
      svc: moduleRef.get(OpencodeEffectiveConfigSyncService),
      opencodeConfigService,
      managerClient,
    };
  };

  it('syncAgent merges layers and calls syncEffective', async () => {
    const { svc, managerClient, opencodeConfigService } = await createService();
    const result = await svc.syncAgent(clientId, agentId);

    expect(result).toEqual({ ok: true, platformPolicy: expect.objectContaining({ messageFilters: [] }) });
    expect(opencodeConfigService.mergeEffectiveForSync).toHaveBeenCalledWith({ c: 3, d: 4 }, { b: 2 }, { a: 1 });
    expect(managerClient.syncEffective).toHaveBeenCalledWith(
      clientId,
      agentId,
      { a: 1, b: 2, c: 3, d: 4 },
      {
        G: 'g',
        W: 'w',
      },
      expect.objectContaining({ egress: expect.objectContaining({ mode: 'off' }), messageFilters: [] }),
    );
  });

  it('resolves the platform security policy with layer provenance', async () => {
    const { svc, opencodeConfigService, managerClient } = await createService();

    opencodeConfigService.getLayerConfigs.mockResolvedValue({
      global: { egress: { mode: 'enforce', deny_hosts: ['bad.example'] } },
      workspace: { message_filters: [{ name: 'W', pattern: 'w', action: 'drop' }] },
    });
    managerClient.get.mockResolvedValue({
      config: { egress: { mode: 'off' } },
      overrides: { egress: { mode: 'off', allow_hosts: ['ok.example'] } },
    });

    const payload = await svc.buildEffectivePayload(clientId, agentId);

    expect(payload.platformPolicy.egress.mode).toBe('enforce');
    expect(payload.platformPolicy.egress.scalarSources.mode).toBe('global');
    expect(payload.platformPolicy.egress.allowHosts).toEqual([{ value: 'ok.example', source: 'environment' }]);
    expect(payload.platformPolicy.messageFilters).toEqual([
      expect.objectContaining({ name: 'W', source: 'workspace' }),
    ]);
    expect(managerClient.get).toHaveBeenCalledWith(clientId, agentId);

    const creation = await svc.buildCreationPlatformPolicy(clientId);

    expect(creation.egress.allowHosts).toEqual([]);
    expect(creation.egress.denyHosts).toEqual([{ value: 'bad.example', source: 'global' }]);
  });

  it('resolves the same policy without the configuration and the secrets', async () => {
    const { svc, opencodeConfigService, managerClient } = await createService();

    opencodeConfigService.getLayerConfigs.mockResolvedValue({ global: { egress: { mode: 'enforce' } }, workspace: {} });
    managerClient.get.mockResolvedValue({ config: { egress: { allow_hosts: ['ok.example'] } } });

    const policy = await svc.buildPlatformPolicy(clientId, agentId);

    expect(policy).toEqual((await svc.buildEffectivePayload(clientId, agentId)).platformPolicy);
    expect(policy.egress.allowHosts).toEqual([{ value: 'ok.example', source: 'environment' }]);
  });
});
