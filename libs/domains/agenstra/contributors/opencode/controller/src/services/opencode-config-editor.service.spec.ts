import { BadRequestException } from '@nestjs/common';

import { OpencodeConfigEditorService } from './opencode-config-editor.service';
import { OpencodeConfigService } from './opencode-config.service';

describe('OpencodeConfigEditorService', () => {
  const synced = { syncStatus: 'synced' };
  const setup = (
    rows: { global?: object; workspace?: object } = {},
    stored: object = { config: {}, overrides: {} },
  ) => {
    const globalConfigs = {
      findCurrent: jest.fn(async () => rows.global ?? null),
      create: jest.fn(() => ({})),
      save: jest.fn(async (row: object) => row),
    };
    const clientConfigs = {
      findByClientId: jest.fn(async () => rows.workspace ?? null),
      create: jest.fn((clientId: string) => ({ clientId })),
      save: jest.fn(async (row: object) => row),
    };
    const layers = new OpencodeConfigService(
      globalConfigs as never,
      clientConfigs as never,
      { listServersByNames: jest.fn(async () => []) } as never,
      { listProvidersByIds: jest.fn(async () => []) } as never,
    );
    const manager = {
      get: jest.fn(async () => stored),
      put: jest.fn(async (_clientId: string, _agentId: string, dto: object) => ({ ...stored, ...dto })),
    };
    const targets = {
      markAndProcessAll: jest.fn(async () => undefined),
      markAndProcessClient: jest.fn(async () => undefined),
      markAndProcessAgent: jest.fn(async () => synced),
      getSummaryForAgent: jest.fn(async () => null),
    };
    const notices = { publishAgentConfigUpdated: jest.fn() };
    const service = new OpencodeConfigEditorService(layers, manager as never, targets as never, notices as never);

    return { service, manager, targets, notices };
  };

  it('announces a change for all workspaces, and sends it in the background', async () => {
    const { service, targets, notices } = setup();

    targets.markAndProcessAll.mockRejectedValue(new Error('offline'));
    await expect(service.putGlobal({ config: { model: 'a/b' } }, 'user-1')).resolves.toMatchObject({
      config: { model: 'a/b' },
    });
    expect(notices.publishAgentConfigUpdated).toHaveBeenCalledWith(
      expect.objectContaining({
        layer: 'global',
        clientId: null,
        agentId: null,
        changedRoots: ['model'],
        updatedByUserId: 'user-1',
      }),
    );
    await expect(service.getGlobal()).resolves.toMatchObject({ config: {} });
  });

  it('announces nothing when a workspace is saved without a change', async () => {
    const { service, targets, notices } = setup({ workspace: { config: { model: 'a/b' }, overrides: {} } });

    await service.putWorkspace('c1', { config: { model: 'a/b' } }, undefined);

    expect(notices.publishAgentConfigUpdated).not.toHaveBeenCalled();
    expect(targets.markAndProcessClient).toHaveBeenCalledWith('c1');
    await expect(service.getWorkspace('c1')).resolves.toMatchObject({ config: { model: 'a/b' } });
  });

  it('shows an environment with everything it inherits', async () => {
    const { service } = setup(
      { global: { config: { egress: { mode: 'enforce' } } }, workspace: { config: { model: 'w/m' } } },
      { config: { username: 'env' }, secretKeys: ['A'] },
    );
    const response = await service.getEnvironment('c1', 'a1');

    expect(response).toMatchObject({
      config: { username: 'env' },
      overrides: {},
      locks: [],
      secretKeys: ['A'],
      effective: { username: 'env', model: 'w/m', egress: { mode: 'enforce' } },
      sync: null,
      unavailableModels: [],
    });
    expect(response.lockedPaths).toEqual(expect.arrayContaining(['/model', '/egress/mode']));
    expect(response.platformPolicy?.egress.mode).toBe('enforce');
  });

  it('saves an environment without locks and sends it right away', async () => {
    const { service, manager, notices } = setup();

    await expect(
      service.putEnvironment('c1', 'a1', { config: { model: 'a/b' }, locks: [] }, 'user-1'),
    ).resolves.toMatchObject({ config: { model: 'a/b' }, sync: synced });
    expect(manager.put).toHaveBeenCalledWith(
      'c1',
      'a1',
      expect.objectContaining({ config: { model: 'a/b' }, locks: undefined }),
    );
    expect(notices.publishAgentConfigUpdated).toHaveBeenCalledWith(
      expect.objectContaining({ layer: 'environment', clientId: 'c1', agentId: 'a1', changedRoots: ['model'] }),
    );
  });

  it.each([
    ['locks', { locks: ['/model'] }, 'Explicit locks are not supported on the Environment layer'],
    ['credentials', { config: { openai_api_key: 'sk' } }, 'openai_api_key'],
    ['locked values', { config: { model: 'a/b' } }, 'locked'],
  ])('refuses %s in an environment', async (_label, dto, message) => {
    const { service, manager } = setup({ global: { config: { model: 'g/m' } } });

    await expect(service.putEnvironment('c1', 'a1', dto, undefined)).rejects.toThrow(message);
    await expect(service.putEnvironment('c1', 'a1', dto, undefined)).rejects.toThrow(BadRequestException);
    expect(manager.put).not.toHaveBeenCalled();
  });
});
