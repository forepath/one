import { NOTIFICATION_DELIVERY_SETTINGS } from './notification-delivery.settings';

describe('NOTIFICATION_DELIVERY_SETTINGS', () => {
  const before = { ...process.env };

  afterEach(() => {
    process.env = { ...before };
  });

  it('uses the defaults for values that make no sense', () => {
    Object.assign(process.env, {
      WEBHOOK_CHAT_THROTTLE_MS: '-1',
      WEBHOOK_DELIVERY_LOG_RETENTION_DAYS: '0',
      WEBHOOK_DELIVERY_LOG_MAX_ENTRIES: 'many',
      IN_APP_NOTIFICATION_RETENTION_DAYS: '',
      IN_APP_NOTIFICATION_MAX_PER_USER: '20',
    });
    expect(NOTIFICATION_DELIVERY_SETTINGS.values).toMatchObject({
      chatThrottleMs: 60_000,
      logRetentionDays: 30,
      logMaxEntries: 500,
      noticeRetentionDays: 30,
      noticesPerUser: 20,
      socketNamespace: 'socket/notifications',
    });
  });
});
