import { runWithTenantId } from '@forepath/shared/backend/util-http-context';

import { UserNotificationPreferencesRepository } from './user-notification-preferences.repository';

describe('UserNotificationPreferencesRepository', () => {
  const orm = { findOne: jest.fn(), create: jest.fn((row: object) => row), save: jest.fn(async (row: object) => row) };
  const repository = new UserNotificationPreferencesRepository(orm as never);

  it('leaves customer events off until the user turns them on, and keeps a stored choice', async () => {
    orm.findOne.mockResolvedValue(null);
    expect(await runWithTenantId('t', () => repository.getForUser('u'))).toEqual({ customerEvents: false });
    expect(await runWithTenantId('t', () => repository.save('u', {}))).toEqual({ customerEvents: false });
    expect(await runWithTenantId('t', () => repository.save('u', { customerEvents: true }))).toEqual({
      customerEvents: true,
    });

    orm.findOne.mockResolvedValue({ customerEvents: true });
    expect(await runWithTenantId('t', () => repository.getForUser('u'))).toEqual({ customerEvents: true });
  });
});
