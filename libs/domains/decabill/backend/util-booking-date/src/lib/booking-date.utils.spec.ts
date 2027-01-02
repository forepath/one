import { isoToday, resolveAccountingTimezone, toBookingDate } from './booking-date.utils';

describe('booking date', () => {
  const { BILLING_ACCOUNTING_TIMEZONE, BILLING_DATEV_EXPORT_TIMEZONE } = process.env;

  beforeEach(() => {
    delete process.env.BILLING_ACCOUNTING_TIMEZONE;
    delete process.env.BILLING_DATEV_EXPORT_TIMEZONE;
  });

  afterEach(() => {
    Object.assign(process.env, { BILLING_ACCOUNTING_TIMEZONE, BILLING_DATEV_EXPORT_TIMEZONE });

    if (BILLING_ACCOUNTING_TIMEZONE === undefined) delete process.env.BILLING_ACCOUNTING_TIMEZONE;

    if (BILLING_DATEV_EXPORT_TIMEZONE === undefined) delete process.env.BILLING_DATEV_EXPORT_TIMEZONE;

    jest.useRealTimers();
  });

  it('uses the time zone of the accounting, then the one of the DATEV export', () => {
    expect(resolveAccountingTimezone()).toBe('Europe/Berlin');
    process.env.BILLING_DATEV_EXPORT_TIMEZONE = 'Europe/London';
    expect(resolveAccountingTimezone()).toBe('Europe/London');
    process.env.BILLING_ACCOUNTING_TIMEZONE = 'America/New_York';
    expect(resolveAccountingTimezone()).toBe('America/New_York');
  });

  it('falls back to Berlin if the time zone does not exist', () => {
    process.env.BILLING_ACCOUNTING_TIMEZONE = 'Mars/Base';
    expect(resolveAccountingTimezone()).toBe('Europe/Berlin');
  });

  it('takes the day in the time zone', () => {
    // 23:30 UTC on 31 Dec is already 1 Jan in Berlin
    expect(toBookingDate(new Date('2026-12-31T23:30:00Z'), 'Europe/Berlin')).toBe('2027-01-01');
    expect(toBookingDate('2026-12-31T23:30:00Z', 'Europe/London')).toBe('2026-12-31');
  });

  it('leaves a day as it is', () => {
    expect(toBookingDate('2026-05-05', 'Europe/Berlin')).toBe('2026-05-05');
  });

  it('takes today if there is no valid value', () => {
    jest.useFakeTimers().setSystemTime(new Date('2027-01-15T12:00:00Z'));
    expect(toBookingDate(null)).toBe('2027-01-15');
    expect(toBookingDate('yesterday')).toBe('2027-01-15');
    expect(isoToday('Asia/Tokyo')).toBe('2027-01-15');
  });
});
