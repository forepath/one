import { sanitizeInAppNotificationDraft } from './in-app-draft.utils';

describe('sanitizeInAppNotificationDraft', () => {
  it('validates type and severity and sanitizes default messages', () => {
    expect(sanitizeInAppNotificationDraft({ type: 'Bad Type', severity: 'info' })).toBeNull();
    expect(sanitizeInAppNotificationDraft({ type: 'addon.notice', severity: 'fatal' as never })).toBeNull();

    const event = sanitizeInAppNotificationDraft({
      type: 'addon.notice',
      severity: 'warning',
      source: 'antivirus',
      params: { code: 'antivirus.signatures_outdated' },
      defaultMessage: { en: '<b>Signatures</b> outdated', de: '   ', fr: 'x' } as never,
    });

    expect(event).toMatchObject({
      type: 'addon.notice',
      severity: 'warning',
      source: 'antivirus',
      params: { code: 'antivirus.signatures_outdated' },
      // Plain text: markup is kept as text (the console never renders it as HTML).
      defaultMessage: { en: '<b>Signatures</b> outdated' },
    });
    expect(event?.id).toMatch(/^[0-9a-f-]{36}$/);
  });
});
