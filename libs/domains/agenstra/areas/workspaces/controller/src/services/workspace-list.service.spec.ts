import type { WorkspaceHostConfiguration } from '@agenstra/workspaces-api';
import { type ClientEntity, ClientUserRole, UserRole } from '@forepath/identity/backend';
import { ForbiddenException } from '@nestjs/common';

import { API_KEY_CLIENT, useSignInWithAccounts, WorkspaceServicesFixture } from '../testing/workspace-services.testing';

describe('WorkspaceListService', () => {
  let fixture: WorkspaceServicesFixture;

  useSignInWithAccounts(process.env);

  beforeEach(() => {
    jest.clearAllMocks();
    fixture = new WorkspaceServicesFixture();
  });

  describe('findAll', () => {
    it('should return array of clients with config and isAutoProvisioned set correctly', async () => {
      const clients = [API_KEY_CLIENT];
      const mockConfig: WorkspaceHostConfiguration = {
        gitRepositoryUrl: 'https://github.com/user/repo.git',
        agentTypes: [
          {
            type: 'opencode',
            displayName: 'Cursor',
            capabilities: {
              transport: 'opencode-http',
              supportsChat: true,
              supportsStreaming: true,
              supportsToolEvents: true,
              supportsQuestions: true,
            },
          },
        ],
      };

      fixture.repository.listPage.mockResolvedValue(clients);
      fixture.host.getConfiguration.mockResolvedValue(mockConfig);
      fixture.hooks.describeWorkspace.mockResolvedValue({ isAutoProvisioned: true });

      const result = await fixture.findAll(10, 0, undefined, undefined, true);

      expect(result).toHaveLength(1);
      expect(result[0].id).toBe(API_KEY_CLIENT.id);
      expect(result[0]).not.toHaveProperty('apiKey');
      expect(result[0].config).toEqual(mockConfig);
      expect(result[0].isAutoProvisioned).toBe(true);
      expect(fixture.repository.listPage).toHaveBeenCalledWith(10, 0);
      expect(fixture.host.getConfiguration).toHaveBeenCalledWith(API_KEY_CLIENT.id);
      expect(fixture.hooks.describeWorkspace).toHaveBeenCalledWith(API_KEY_CLIENT.id);
    });

    it('should set isAutoProvisioned to false when no provisioning reference exists', async () => {
      const clients = [API_KEY_CLIENT];

      fixture.repository.listPage.mockResolvedValue(clients);
      fixture.host.getConfiguration.mockResolvedValue(undefined);
      fixture.hooks.describeWorkspace.mockResolvedValue({ isAutoProvisioned: false });

      const result = await fixture.findAll(10, 0, undefined, undefined, true);

      expect(result).toHaveLength(1);
      expect(result[0].isAutoProvisioned).toBe(false);
      expect(fixture.hooks.describeWorkspace).toHaveBeenCalledWith(API_KEY_CLIENT.id);
    });

    it('should return clients without config if fetch fails', async () => {
      const clients = [API_KEY_CLIENT];

      fixture.repository.listPage.mockResolvedValue(clients);
      fixture.host.getConfiguration.mockResolvedValue(undefined);
      fixture.hooks.describeWorkspace.mockResolvedValue({ isAutoProvisioned: false });

      const result = await fixture.findAll(10, 0, undefined, undefined, true);

      expect(result).toHaveLength(1);
      expect(result[0].id).toBe(API_KEY_CLIENT.id);
      expect(result[0].config).toBeUndefined();
      expect(result[0].isAutoProvisioned).toBe(false);
      expect(fixture.repository.listPage).toHaveBeenCalledWith(10, 0);
    });

    it('should use default pagination values', async () => {
      const clients = [API_KEY_CLIENT];

      fixture.repository.listPage.mockResolvedValue(clients);
      fixture.host.getConfiguration.mockResolvedValue(undefined);
      fixture.hooks.describeWorkspace.mockResolvedValue({ isAutoProvisioned: false });

      await fixture.findAll(10, 0, undefined, undefined, true);

      expect(fixture.repository.listPage).toHaveBeenCalledWith(10, 0);
    });

    it('should set canManageWorkspaceConfiguration to false for plain client_users user', async () => {
      const clientForList: ClientEntity = { ...API_KEY_CLIENT, userId: 'other-creator' };

      fixture.repository.listPage.mockResolvedValue([clientForList]);
      fixture.repository.findById.mockResolvedValue(clientForList);
      fixture.members.findByUserId.mockResolvedValue([
        { clientId: clientForList.id, userId: 'member-1', role: ClientUserRole.USER } as any,
      ]);
      fixture.members.findUserClientAccess.mockResolvedValue({
        userId: 'member-1',
        clientId: clientForList.id,
        role: ClientUserRole.USER,
      } as any);
      fixture.host.getConfiguration.mockResolvedValue(undefined);
      fixture.hooks.describeWorkspace.mockResolvedValue({ isAutoProvisioned: false });

      const result = await fixture.findAll(10, 0, 'member-1', UserRole.USER, false);

      expect(result).toHaveLength(1);
      expect(result[0].canManageWorkspaceConfiguration).toBe(false);
    });
  });

  describe('findOne', () => {
    it('fails closed when neither API key authentication nor a user principal is present', async () => {
      fixture.repository.getById.mockResolvedValue(API_KEY_CLIENT);
      fixture.repository.findById.mockResolvedValue(API_KEY_CLIENT);

      await expect(fixture.findOne('test-uuid')).rejects.toThrow(ForbiddenException);
      await expect(fixture.findOne('test-uuid', 'user-1')).rejects.toThrow(ForbiddenException);
      await expect(fixture.update('test-uuid', { name: 'Renamed' })).rejects.toThrow(ForbiddenException);
      await expect(fixture.remove('test-uuid')).rejects.toThrow(ForbiddenException);
      expect(fixture.repository.update).not.toHaveBeenCalled();
      expect(fixture.repository.delete).not.toHaveBeenCalled();
    });

    it('should return client by id with config and isAutoProvisioned set correctly', async () => {
      const mockConfig: WorkspaceHostConfiguration = {
        gitRepositoryUrl: 'https://github.com/user/repo.git',
        agentTypes: [
          {
            type: 'opencode',
            displayName: 'Cursor',
            capabilities: {
              transport: 'opencode-http',
              supportsChat: true,
              supportsStreaming: true,
              supportsToolEvents: true,
              supportsQuestions: true,
            },
          },
        ],
      };

      fixture.repository.getById.mockResolvedValue(API_KEY_CLIENT);
      fixture.host.getConfiguration.mockResolvedValue(mockConfig);
      fixture.hooks.describeWorkspace.mockResolvedValue({ isAutoProvisioned: true });

      const result = await fixture.findOne('test-uuid', undefined, undefined, true);

      expect(result.id).toBe(API_KEY_CLIENT.id);
      expect(result).not.toHaveProperty('apiKey');
      expect(result.config).toEqual(mockConfig);
      expect(result.isAutoProvisioned).toBe(true);
      expect(fixture.repository.getById).toHaveBeenCalledWith('test-uuid');
      expect(fixture.host.getConfiguration).toHaveBeenCalledWith('test-uuid');
      expect(fixture.hooks.describeWorkspace).toHaveBeenCalledWith('test-uuid');
    });

    it('should set isAutoProvisioned to false when no provisioning reference exists', async () => {
      fixture.repository.getById.mockResolvedValue(API_KEY_CLIENT);
      fixture.host.getConfiguration.mockResolvedValue(undefined);
      fixture.hooks.describeWorkspace.mockResolvedValue({ isAutoProvisioned: false });

      const result = await fixture.findOne('test-uuid', undefined, undefined, true);

      expect(result.id).toBe(API_KEY_CLIENT.id);
      expect(result.config).toBeUndefined();
      expect(result.isAutoProvisioned).toBe(false);
      expect(fixture.repository.getById).toHaveBeenCalledWith('test-uuid');
      expect(fixture.hooks.describeWorkspace).toHaveBeenCalledWith('test-uuid');
    });
  });

  describe('search', () => {
    const second: ClientEntity = { ...API_KEY_CLIENT, id: 'second', name: 'Second', endpoint: 'https://two.test' };
    const everything = { isApiKeyAuth: true };
    const member = { userId: 'u1', userRole: UserRole.USER, isApiKeyAuth: false };

    beforeEach(() => {
      fixture.repository.listIds.mockResolvedValue(['test-uuid', 'second']);
      fixture.repository.listPage.mockResolvedValue([API_KEY_CLIENT, { ...second, userId: 'u1' }]);
      fixture.repository.findById.mockResolvedValue({ ...second, userId: 'u1' });
      fixture.members.findByUserId.mockResolvedValue([]);
    });

    it('asks the index, and keeps its order', async () => {
      fixture.searchIndex.isEnabled.mockReturnValue(true);
      fixture.searchIndex.searchIds.mockResolvedValue({ ids: ['second', 'test-uuid'], total: 2 });
      fixture.repository.listByIds.mockResolvedValue([API_KEY_CLIENT, second]);

      const found = await fixture.list.list({ limit: 10, offset: 0, search: ' x ' }, everything);

      expect(found.map(({ id }) => id)).toEqual(['second', 'test-uuid']);
      expect(fixture.searchIndex.searchIds).toHaveBeenCalledWith(
        expect.objectContaining({ query: 'x', clientIds: ['test-uuid', 'second'] }),
      );
    });

    it('asks the database without the index', async () => {
      fixture.repository.listFiltered.mockResolvedValue([second]);

      await expect(fixture.list.list({ limit: 5, offset: 1, search: 'sec' }, everything)).resolves.toHaveLength(1);
      expect(fixture.repository.listFiltered).toHaveBeenCalledWith(5, 1, {
        search: 'sec',
        clientIds: ['test-uuid', 'second'],
      });
    });

    it('only searches in the workspaces of the user', async () => {
      await expect(fixture.list.list({ limit: 10, offset: 0, search: 'TEST' }, member)).resolves.toEqual([
        expect.objectContaining({ id: 'second' }),
      ]);

      fixture.searchIndex.isEnabled.mockReturnValue(true);
      fixture.searchIndex.searchIds.mockResolvedValue({ ids: [], total: 0 });
      await fixture.list.list({ limit: 10, offset: 0, search: 'x' }, member);

      expect(fixture.searchIndex.searchIds).toHaveBeenCalledWith(expect.objectContaining({ clientIds: ['second'] }));
    });
  });
});
