import { UserRole } from '@forepath/identity/backend';
import { ForbiddenException } from '@nestjs/common';

import { useSignInWithAccounts, WorkspaceServicesFixture } from '../testing/workspace-services.testing';

import { WorkspaceAccessService } from './workspace-access.service';

describe('WorkspaceAccessService', () => {
  const clients = { findById: jest.fn(async () => ({ id: 'c', userId: 'owner' })) };
  const members = { findUserClientAccess: jest.fn(async () => null) };
  const service = new WorkspaceAccessService(clients as never, members as never);
  const request = (id: string, role: string) => ({ user: { id, roles: [role] } });

  it('lets administrators and the owner change the configuration of a workspace', async () => {
    await expect(service.ensureManagementAccess('c', request('x', 'admin'))).resolves.toBeUndefined();
    await expect(service.ensureManagementAccess('c', request('owner', 'user'))).resolves.toBeUndefined();
    await expect(service.ensureManagementAccess('c', { apiKeyAuthenticated: true })).resolves.toBeUndefined();
  });

  it('refuses everybody else', async () => {
    await expect(service.ensureManagementAccess('c', request('x', 'user'))).rejects.toThrow(ForbiddenException);
    await expect(service.ensureManagementAccess('c', undefined)).rejects.toThrow(ForbiddenException);
  });

  it.each([request('x', 'admin'), request('x', 'manager'), { apiKeyAuthenticated: true }])(
    'takes %j as an administrator',
    (allowed) => {
      expect(() => service.ensureAdministrator(allowed)).not.toThrow();
    },
  );

  it.each([request('x', 'user'), {}, undefined])('does not take %j as an administrator', (refused) => {
    expect(() => service.ensureAdministrator(refused)).toThrow('Admin only');
  });

  it('tells who sent the request', () => {
    expect(service.getUserId(request('x', 'user'))).toBe('x');
    expect(service.getUserId({ apiKeyAuthenticated: true })).toBeUndefined();
    expect(service.getUserId(undefined)).toBeUndefined();
  });

  describe('getAccessibleClientIds', () => {
    let fixture: WorkspaceServicesFixture;

    useSignInWithAccounts(process.env);

    beforeEach(() => {
      fixture = new WorkspaceServicesFixture();
    });

    it('should return all client IDs when API key auth', async () => {
      fixture.repository.listIds.mockResolvedValue(['c1', 'c2', 'c3']);

      const result = await fixture.access.getAccessibleClientIds(undefined, undefined, true);

      expect(result).toEqual(['c1', 'c2', 'c3']);
      expect(fixture.repository.listIds).toHaveBeenCalled();
      expect(fixture.members.findByUserId).not.toHaveBeenCalled();
      expect(fixture.repository.listIdsByCreatorId).not.toHaveBeenCalled();
    });

    it('should return all client IDs when user is admin', async () => {
      fixture.repository.listIds.mockResolvedValue(['c1', 'c2']);

      const result = await fixture.access.getAccessibleClientIds('user-1', UserRole.ADMIN, false);

      expect(result).toEqual(['c1', 'c2']);
      expect(fixture.repository.listIds).toHaveBeenCalled();
    });

    it('should return all client IDs when user is manager', async () => {
      fixture.repository.listIds.mockResolvedValue(['c1', 'c2']);

      await expect(fixture.access.getAccessibleClientIds('user-1', UserRole.MANAGER, false)).resolves.toEqual([
        'c1',
        'c2',
      ]);
    });

    it('should not give manager PAT sessions the all-clients bypass', async () => {
      fixture.repository.listIds.mockClear();
      fixture.members.findByUserId.mockResolvedValue([]);
      fixture.repository.listIdsByCreatorId.mockResolvedValue([]);

      await expect(
        fixture.access.getAccessibleClientIds('user-1', UserRole.MANAGER, false, { amr: ['pat'] }),
      ).resolves.toEqual([]);
      expect(fixture.repository.listIds).not.toHaveBeenCalled();
    });

    it('should return union of client_users and creator clients for regular user', async () => {
      fixture.members.findByUserId.mockResolvedValue([{ clientId: 'c1' } as never, { clientId: 'c2' } as never]);
      fixture.repository.listIdsByCreatorId.mockResolvedValue(['c2', 'c3']);

      const result = await fixture.access.getAccessibleClientIds('user-1', UserRole.USER, false);

      expect(result).toContain('c1');
      expect(result).toContain('c2');
      expect(result).toContain('c3');
      expect(result).toHaveLength(3);
      expect(fixture.members.findByUserId).toHaveBeenCalledWith('user-1');
      expect(fixture.repository.listIdsByCreatorId).toHaveBeenCalledWith('user-1');
    });

    it('should return empty array when no userId or userRole', async () => {
      const result = await fixture.access.getAccessibleClientIds(undefined, undefined, false);

      expect(result).toEqual([]);
      expect(fixture.repository.listIds).not.toHaveBeenCalled();
      expect(fixture.members.findByUserId).not.toHaveBeenCalled();
    });
  });
});
