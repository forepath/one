import { ConsoleSessionsService } from './console-sessions.service';

const CONNECTION = { authorization: 'Bearer t', tenantId: 'default', transport: {} };
const SESSION = { userId: 'u-1', userRole: 'user', isApiKeyAuth: false, amr: ['pwd'] };

describe('ConsoleSessionsService', () => {
  const validateAndGetUser = jest.fn();
  const findByIdForTenant = jest.fn();
  const service = new ConsoleSessionsService(
    { get: () => ({ validateAndGetUser }) } as never,
    { findByIdForTenant } as never,
  );

  it.each([
    ['user', false],
    ['manager', true],
    ['admin', true],
  ])('uses the role %s that the account has now', async (role, isStaff) => {
    validateAndGetUser.mockResolvedValue(SESSION);
    findByIdForTenant.mockResolvedValue({ id: 'u-1', role, lockedAt: null });

    await expect(service.find(CONNECTION)).resolves.toEqual({ userId: 'u-1', isStaff });
    expect(validateAndGetUser).toHaveBeenCalledWith('Bearer t', 'default', { transportSocket: {} });
    expect(findByIdForTenant).toHaveBeenCalledWith('u-1', 'default');
  });

  it.each([
    ['invalid tokens', null, { role: 'user', lockedAt: null }],
    ['the static credential', { isApiKeyAuth: true }, { role: 'admin', lockedAt: null }],
    ['personal access tokens', { ...SESSION, amr: ['pat'] }, { role: 'admin', lockedAt: null }],
    ['locked users', SESSION, { role: 'user', lockedAt: new Date() }],
    ['users of another tenant', SESSION, null],
  ])('refuses %s', async (_label, session, user) => {
    validateAndGetUser.mockResolvedValue(session);
    findByIdForTenant.mockResolvedValue(user);

    await expect(service.find(CONNECTION)).resolves.toBeNull();
  });
});
