import {
  formatBillingClockRange,
  formatBillingDate,
  formatBillingDateRange,
  formatBillingDateTime,
  formatBillingMoney,
} from './billing-format.utils';

describe('billing formats (DB-03 / DB-05)', () => {
  it('formats money with grouping, symbol and 2 decimals', () => {
    expect(formatBillingMoney(65059.45)).toBe('€65,059.45');
    expect(formatBillingMoney(5)).toBe('€5.00');
    expect(formatBillingMoney(null)).toBe('-');
  });

  it('keeps unit-price precision below one cent', () => {
    expect(formatBillingMoney(0.004, 'EUR', { unitPrice: true })).toBe('€0.004');
    expect(formatBillingMoney(250, 'EUR', { unitPrice: true })).toBe('€250.00');
  });

  it('formats dates and date-times without seconds', () => {
    const at = new Date(2026, 9, 29, 10, 5, 33);

    expect(formatBillingDate(at)).toBe('Oct 29, 2026');
    expect(formatBillingDateTime(at)).not.toContain(':33');
    expect(formatBillingDate(null)).toBe('-');
  });

  it('formats open-ended ranges as "from …"', () => {
    expect(formatBillingDateRange(new Date(2026, 9, 29), null)).toBe('from Oct 29, 2026');
  });
});

describe('time-entry clock range (DB-05)', () => {
  it('shows times only on one day and date-times across days, never seconds', () => {
    const sameDay = formatBillingClockRange(new Date(2026, 9, 29, 10, 5), new Date(2026, 9, 29, 11, 30));

    expect(sameDay).toBe('10:05 AM – 11:30 AM');
    expect(formatBillingClockRange(new Date(2026, 9, 29, 22, 0), new Date(2026, 9, 30, 1, 0))).toBe(
      'Oct 29, 2026, 10:00 PM – Oct 30, 2026, 1:00 AM',
    );
    expect(formatBillingClockRange('x', null)).toBe('-');
  });
});
