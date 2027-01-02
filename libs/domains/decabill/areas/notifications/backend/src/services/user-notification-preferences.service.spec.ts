import { UserNotificationPreferencesService } from './user-notification-preferences.service';

describe('UserNotificationPreferencesService', () => {
  const preferences = {
    getForUser: jest.fn().mockResolvedValue({ customerEvents: true }),
    save: jest.fn().mockResolvedValue({ customerEvents: false }),
  };
  const notices = { refreshUser: jest.fn() };
  const service = new UserNotificationPreferencesService(preferences as never, notices as never);

  it('reads the preferences of the user', async () => {
    await expect(service.get('u-1')).resolves.toEqual({ customerEvents: true });
    expect(preferences.getForUser).toHaveBeenCalledWith('u-1');
  });

  it('saves them and refreshes the sockets of the user', async () => {
    await expect(service.update('u-1', { customerEvents: false })).resolves.toEqual({ customerEvents: false });
    expect(preferences.save).toHaveBeenCalledWith('u-1', { customerEvents: false });
    expect(notices.refreshUser).toHaveBeenCalledWith('default', 'u-1');
  });
});
