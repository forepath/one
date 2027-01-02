import { ForbiddenException } from '@nestjs/common';

import { assertNotificationAdmin, notificationUserIdOf } from './notification-access.utils';

const request = (user: object, isApiKeyAuth = false) => ({ user, apiKeyAuthenticated: isApiKeyAuth }) as never;

describe('access to webhooks', () => {
  it('is for administrators and managers', () => {
    for (const role of ['admin', 'manager'])
      expect(() => assertNotificationAdmin(request({ id: 'u-1', roles: [role] }))).not.toThrow();

    expect(() => assertNotificationAdmin(request({ id: 'u-1', roles: ['user'] }))).toThrow(ForbiddenException);
  });
});

describe('notificationUserIdOf', () => {
  it('knows the account of a person, but the static credential has none', () => {
    expect(notificationUserIdOf(request({ id: 'u-1', roles: ['user'] }))).toBe('u-1');
    expect(notificationUserIdOf(request({}, true))).toBeUndefined();
  });
});
