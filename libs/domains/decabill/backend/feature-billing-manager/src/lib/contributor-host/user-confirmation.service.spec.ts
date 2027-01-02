import { getAuthenticationMethod } from '@forepath/identity/backend';

import { UserConfirmationService } from './user-confirmation.service';

jest.mock('@forepath/identity/backend', () => ({
  ...jest.requireActual('@forepath/identity/backend'),
  getAuthenticationMethod: jest.fn(() => 'users'),
}));

describe('UserConfirmationService', () => {
  const users = { findByIdForTenant: jest.fn() };
  const auth = { assertStepUp: jest.fn() };
  const service = new UserConfirmationService(users as never, { get: () => auth } as never);
  const principal = { userId: 'u1', sid: 's1' };

  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(getAuthenticationMethod).mockReturnValue('users');
    users.findByIdForTenant.mockResolvedValue({ passwordHash: 'x' });
  });

  it('checks the password and the second factor', async () => {
    await service.assertConfirmed(principal, { currentPassword: 'secret', code: '123456', method: 'totp' });

    expect(auth.assertStepUp).toHaveBeenCalledWith(
      { id: 'u1', sid: 's1' },
      { currentPassword: 'secret', code: '123456', method: 'totp', webauthn: undefined },
    );
  });

  it('passes the refusal on', async () => {
    auth.assertStepUp.mockRejectedValueOnce(new Error('wrong password'));

    await expect(service.assertConfirmed(principal, {})).rejects.toThrow('wrong password');
  });

  it('asks nothing of accounts without a local password', async () => {
    users.findByIdForTenant.mockResolvedValueOnce({ passwordHash: null });
    await service.assertConfirmed(principal, {});
    jest.mocked(getAuthenticationMethod).mockReturnValue('oidc');
    await service.assertConfirmed(principal, {});

    expect(auth.assertStepUp).not.toHaveBeenCalled();
  });

  it('knows who has a password to confirm with', async () => {
    await expect(service.canConfirm('u1')).resolves.toBe(true);

    users.findByIdForTenant.mockResolvedValueOnce({ passwordHash: null });
    await expect(service.canConfirm('u1')).resolves.toBe(false);

    const withoutAccounts = new UserConfirmationService(
      users as never,
      {
        get: () => {
          throw new Error('not there');
        },
      } as never,
    );

    await expect(withoutAccounts.canConfirm('u1')).resolves.toBe(false);
    jest.mocked(getAuthenticationMethod).mockReturnValue('oidc');
    await expect(service.canConfirm('u1')).resolves.toBe(false);
  });
});
