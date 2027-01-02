import notifications from './notifications.area-ui';

describe('notifications', () => {
  it('has the key of its controller part, and words for the notices of providers', () => {
    expect(notifications).toMatchObject({ key: 'notifications', kind: 'area' });
    expect(notifications.displayName()).toBe('Notifications');
    expect(Object.keys(notifications.notices?.(undefined).events ?? {})).toEqual(['provider.notice']);
  });
});
