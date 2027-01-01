import { runWithTenantId } from '@forepath/shared/backend';

import { AccountSecurityRepository } from './account-security.repository';

describe('AccountSecurityRepository', () => {
  const dataSource = { query: jest.fn() };
  const repository = new AccountSecurityRepository(dataSource as never);

  beforeEach(() => jest.resetAllMocks());

  it('returns null for accounts outside the current tenant', async () => {
    dataSource.query.mockResolvedValueOnce([]);

    await expect(runWithTenantId('t1', () => repository.findByUserId('u1'))).resolves.toBeNull();
    expect(dataSource.query).toHaveBeenCalledTimes(1);
    expect(dataSource.query.mock.calls[0][1]).toEqual(['u1', 't1']);
  });

  it('counts unused backup codes in the current tenant only', async () => {
    dataSource.query.mockResolvedValueOnce([{ count: '3' }]);

    await expect(runWithTenantId('t1', () => repository.countUnusedBackupCodes('u1'))).resolves.toBe(3);
    expect(dataSource.query.mock.calls[0]).toEqual([expect.stringContaining('u.tenant_id = $2'), ['u1', 't1']]);
  });

  it('summarises the security state without secrets', async () => {
    dataSource.query
      .mockResolvedValueOnce([
        {
          id: 'u1',
          email: 'a@example.com',
          role: 'user',
          created_at: '2026-01-01T00:00:00Z',
          email_confirmed_at: null,
          locked_at: '2026-12-01T00:00:00Z',
          external_provider: null,
          totp_enabled_at: null,
          email_2fa_enabled_at: null,
        },
      ])
      .mockResolvedValueOnce([{ count: '1' }])
      .mockResolvedValueOnce([{ active: '2', last_used_at: '2026-12-19T10:00:00Z' }])
      .mockResolvedValueOnce([{ failures: '6', locked_until: null }]);

    const summary = await runWithTenantId('t1', () => repository.findByUserId('u1'));

    expect(summary).toEqual(
      expect.objectContaining({
        userId: 'u1',
        lockedAt: new Date('2026-12-01T00:00:00Z'),
        twoFactorEnabled: true,
        webauthnCredentialCount: 1,
        activeSessionCount: 2,
        failedSignInCount: 6,
        failedSignInThreshold: 5,
      }),
    );
    expect(Object.keys(summary ?? {})).not.toEqual(expect.arrayContaining(['totpSecret', 'passwordHash']));
  });
});
