import type { RequestWithUser } from '@forepath/identity/backend/util-auth';

import { readAdministratorName } from './administrator-name.utils';

describe('readAdministratorName', () => {
  const findById = jest.fn();
  const name = (request: object) => readAdministratorName(request as RequestWithUser, { findById });

  it('uses the email address, or the id of a user who is gone', async () => {
    findById.mockResolvedValueOnce({ email: 'jane@example.com' }).mockResolvedValueOnce(null);

    await expect(name({ user: { id: 'u1', roles: ['admin'] } })).resolves.toBe('jane@example.com');
    await expect(name({ user: { id: 'u1', roles: ['admin'] } })).resolves.toBe('u1');
  });

  it('says so if it was the static key', async () => {
    await expect(name({ apiKeyAuthenticated: true })).resolves.toBe('Static API key');
  });
});
