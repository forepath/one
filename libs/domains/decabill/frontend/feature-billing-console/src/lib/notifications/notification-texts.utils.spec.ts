import type { ServerNotificationEvent } from '@forepath/shared/frontend/data-access-notification-center';

import { addonNameOf, moneyOf, numberOf, periodOf, toLink } from './notification-texts.utils';

describe('texts of notices', () => {
  const event = (params: ServerNotificationEvent['params']) => ({ params }) as ServerNotificationEvent;
  const format = { money: (value: unknown, currency: string) => `${value} ${currency}` } as never;

  it('prefer the number to a short id', () => {
    expect(numberOf(event({ invoiceNumber: 'R-1', invoiceId: '12345678-90' }), 'invoiceNumber', 'invoiceId')).toBe(
      'R-1',
    );
    expect(numberOf(event({ invoiceId: '12345678-90' }), 'invoiceNumber', 'invoiceId')).toBe('12345678');
    expect(numberOf(event({}), 'invoiceNumber')).toBe('');
  });

  it('write amounts in the currency of the notice, else in euro', () => {
    expect(moneyOf(event({ totalGross: 5, currency: 'CHF' }), format)).toBe('5 CHF');
    expect(moneyOf(event({ fee: 2 }), format, 'fee')).toBe('2 EUR');
  });

  it('name months and years', () => {
    expect(periodOf(event({ periodYear: 2027, periodMonth: 1 }))).toBe('01/2027');
    expect(periodOf(event({ periodYear: 2027 }))).toBe('2027');
  });

  it('name add-ons', () => {
    expect(addonNameOf(event({ addonName: 'Backups', addonKey: 'backup' }))).toBe('Backups');
    expect(addonNameOf(event({ addonKey: 'backup' }))).toBe('backup');
  });

  it('leave out an empty search', () => {
    expect(toLink(['/a'])).toEqual({ commands: ['/a'] });
    expect(toLink(['/a'], { q: '1' })).toEqual({ commands: ['/a'], queryParams: { q: '1' } });
  });
});
