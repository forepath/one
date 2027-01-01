import { getUserFromRequest, type RequestWithUser } from '@forepath/identity/backend/util-auth';

import type { UsersRepository } from '../repositories/users.repository';

/** How a log names whoever is signed in: the email address, or that it was the static key of the application. */
export async function readAdministratorName(
  request: RequestWithUser,
  users: Pick<UsersRepository, 'findById'>,
): Promise<string> {
  const { userId, isApiKeyAuth } = getUserFromRequest(request);

  if (!userId) return isApiKeyAuth ? 'Static API key' : 'Unknown';

  return (await users.findById(userId))?.email ?? userId;
}
