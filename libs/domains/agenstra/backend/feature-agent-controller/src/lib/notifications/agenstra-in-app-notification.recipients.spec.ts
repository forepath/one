import { UserRole } from '@forepath/identity/backend';
import { INSTANCE_SCOPE_KEY } from '@forepath/notification-delivery-api';
import { In, IsNull } from 'typeorm';

import {
  AGENSTRA_IN_APP_MAX_RECIPIENTS,
  AgenstraInAppNotificationRecipientResolver,
} from './agenstra-in-app-notification.recipients';

const U1 = '11111111-1111-4111-8111-111111111111';
const U2 = '22222222-2222-4222-8222-222222222222';
const U3 = '33333333-3333-4333-8333-333333333333';
const C1 = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const C2 = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';

describe('AgenstraInAppNotificationRecipientResolver', () => {
  const users = { find: jest.fn() };
  const clientUsers = { find: jest.fn() };
  const clients = { find: jest.fn() };
  let resolver: AgenstraInAppNotificationRecipientResolver;

  beforeEach(() => {
    jest.resetAllMocks();
    users.find.mockImplementation(async () => []);
    clientUsers.find.mockResolvedValue([]);
    clients.find.mockResolvedValue([]);
    resolver = new AgenstraInAppNotificationRecipientResolver(users as never, clientUsers as never, clients as never);
  });

  it('resolves user rooms to existing, unlocked users', async () => {
    users.find.mockResolvedValue([{ id: U1 }]);

    await expect(resolver.resolveUserIds(INSTANCE_SCOPE_KEY, [`user:${U1}`, `user:${U2}`])).resolves.toEqual([U1]);
    expect(clientUsers.find).not.toHaveBeenCalled();
    expect(users.find).toHaveBeenCalledWith({
      select: { id: true },
      where: [{ id: In([U1, U2]), lockedAt: IsNull() }],
      take: AGENSTRA_IN_APP_MAX_RECIPIENTS,
    });
  });

  it('resolves workspace rooms to members and creators (one query each)', async () => {
    clientUsers.find.mockResolvedValue([{ userId: U1 }, { userId: U2 }]);
    clients.find.mockResolvedValue([
      { id: C1, userId: U3 },
      { id: C2, userId: null },
    ]);
    users.find.mockResolvedValue([{ id: U1 }, { id: U2 }, { id: U3 }]);

    await expect(resolver.resolveUserIds(INSTANCE_SCOPE_KEY, [`client:${C1}`, `client:${C2}`])).resolves.toEqual([
      U1,
      U2,
      U3,
    ]);
    expect(clientUsers.find).toHaveBeenCalledWith({ select: { userId: true }, where: { clientId: In([C1, C2]) } });
    expect(clients.find).toHaveBeenCalledWith({ select: { id: true, userId: true }, where: { id: In([C1, C2]) } });
    expect(users.find).toHaveBeenCalledTimes(1);
    expect(users.find.mock.calls[0][0].where).toEqual([{ id: In([U1, U2, U3]), lockedAt: IsNull() }]);
  });

  it('resolves the staff room to unlocked admins and managers and dedupes', async () => {
    clientUsers.find.mockResolvedValue([{ userId: U1 }]);
    users.find.mockResolvedValue([{ id: U1 }, { id: U2 }, { id: U1 }]);

    await expect(resolver.resolveUserIds(INSTANCE_SCOPE_KEY, [`client:${C1}`, 'staff:admins'])).resolves.toEqual([
      U1,
      U2,
    ]);
    expect(users.find.mock.calls[0][0].where).toEqual([
      { id: In([U1]), lockedAt: IsNull() },
      { role: In([UserRole.ADMIN, UserRole.MANAGER]), lockedAt: IsNull() },
    ]);
  });

  it('ignores other scopes, unknown rooms and malformed ids without querying', async () => {
    await expect(resolver.resolveUserIds('tenant-x', [`user:${U1}`])).resolves.toEqual([]);
    await expect(
      resolver.resolveUserIds(INSTANCE_SCOPE_KEY, [
        'user:not-a-uuid',
        "client:1' OR 1=1",
        'profile:abc',
        'staff:other',
      ]),
    ).resolves.toEqual([]);
    expect(users.find).not.toHaveBeenCalled();
    expect(clientUsers.find).not.toHaveBeenCalled();
    expect(clients.find).not.toHaveBeenCalled();
  });

  it('caps the result', async () => {
    users.find.mockResolvedValue(
      Array.from({ length: AGENSTRA_IN_APP_MAX_RECIPIENTS + 10 }, (_, index) => ({ id: `id-${index}` })),
    );

    const result = await resolver.resolveUserIds(INSTANCE_SCOPE_KEY, ['staff:admins']);

    expect(result).toHaveLength(AGENSTRA_IN_APP_MAX_RECIPIENTS);
  });
});
