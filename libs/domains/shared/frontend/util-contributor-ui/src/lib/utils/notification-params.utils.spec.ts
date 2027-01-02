import { notificationNumberParam, notificationParam } from './notification-params.utils';

describe('notification parameters', () => {
  const event = { params: { count: '3', name: 'server', empty: null } };

  it('are texts or numbers, and empty when they are missing', () => {
    expect(notificationParam(event, 'name')).toBe('server');
    expect(notificationParam(event, 'empty')).toBe('');
    expect(notificationParam(event, 'unknown')).toBe('');
    expect(notificationNumberParam(event, 'count')).toBe(3);
    expect(notificationNumberParam(event, 'name')).toBe(0);
  });
});
