import { DOCUMENTS_SETTINGS } from './documents.settings';

describe('DOCUMENTS_SETTINGS', () => {
  const { values } = DOCUMENTS_SETTINGS;
  const before = { ...process.env };

  afterEach(() => {
    process.env = { ...before };
  });

  it('have defaults', () => {
    expect([values.expiryDays, values.reminderFirstDays, values.reminderIntervalDays]).toEqual([30, 3, 5]);
    expect([values.allowPaper, values.codeTtlMinutes, values.referenceMaxBytes]).toEqual([false, 15, 15 * 1024 * 1024]);
  });

  it('only accept positive values, without the limits of the settings page', () => {
    process.env.DOCUMENT_DEFAULT_EXPIRY_DAYS = '500';
    process.env.DOCUMENT_REMINDER_FIRST_DAYS = '0';
    process.env.DOCUMENT_REMINDER_INTERVAL_DAYS = 'x';
    process.env.DOCUMENT_SIGNING_CODE_TTL_MINUTES = '2.5';
    process.env.BILLING_REFERENCE_DOCUMENT_MAX_BYTES = '10';
    process.env.DOCUMENT_ALLOW_PAPER_DEFAULT = ' TRUE ';

    expect([values.expiryDays, values.reminderFirstDays, values.reminderIntervalDays]).toEqual([500, 3, 5]);
    expect([values.allowPaper, values.codeTtlMinutes, values.referenceMaxBytes]).toEqual([true, 15, 10]);
  });

  it('only show on the settings page what was there before', () => {
    expect(DOCUMENTS_SETTINGS.definitions.map(({ key }) => key)).toEqual([
      'DOCUMENT_DEFAULT_EXPIRY_DAYS',
      'DOCUMENT_REMINDER_FIRST_DAYS',
      'DOCUMENT_REMINDER_INTERVAL_DAYS',
      'DOCUMENT_ALLOW_PAPER_DEFAULT',
      'DOCUMENT_SIGNING_CONSENT_TEXT',
      'DOCUMENT_SIGNING_CONSENT_TEXT_EN',
      'DOCUMENT_SIGNING_CONSENT_TEXT_DE',
      'DOCUMENT_SIGNING_CODE_TTL_MINUTES',
    ]);
  });
});
