import { ForbiddenException } from '@nestjs/common';

import { UserNotificationPreferencesController } from './user-notification-preferences.controller';

describe('UserNotificationPreferencesController', () => {
  function setup() {
    const preferences = {
      get: jest.fn().mockResolvedValue({ customerEvents: true }),
      update: jest.fn().mockResolvedValue({ customerEvents: false }),
    };
    const controller = new UserNotificationPreferencesController(preferences as never);

    return { controller, preferences };
  }

  const req = { user: { id: 'u-1', roles: ['admin'] } } as never;

  it('reads and updates the own preferences', async () => {
    const { controller, preferences } = setup();

    expect(await controller.get(req)).toEqual({ customerEvents: true });
    expect(await controller.update({ customerEvents: false }, req)).toEqual({ customerEvents: false });
    expect(preferences.update).toHaveBeenCalledWith('u-1', { customerEvents: false });
  });

  it('rejects the static credential', async () => {
    const { controller } = setup();

    await expect(controller.get({ apiKeyAuthenticated: true } as never)).rejects.toBeInstanceOf(ForbiddenException);
  });
});
