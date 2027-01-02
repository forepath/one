import { ForbiddenException } from '@nestjs/common';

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
    expect(service.findUserId(request('x', 'user'))).toBe('x');
    expect(service.findUserId({ apiKeyAuthenticated: true })).toBeUndefined();
    expect(service.findUserId(undefined)).toBeUndefined();
  });
});
