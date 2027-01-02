import { DAY_MS } from '../constants/domain-manager.constants';

import { isContractedAfter, isPaidByNextPeriod, isRenewal, later } from './domain-dates.utils';

const EXPIRY = new Date('2028-01-10T00:00:00Z');
const daysFrom = (days: number, from = EXPIRY): Date => new Date(from.getTime() + days * DAY_MS);

describe('dates of domains', () => {
  it.each([
    [{ running: true, endsAt: null }, true],
    [{ running: false, endsAt: null }, false],
    [{ running: true, endsAt: daysFrom(2) }, false],
    [{ running: true, endsAt: daysFrom(4) }, true],
  ])('a contract %j goes on after the expiry: %s', (contract, expected) => {
    expect(isContractedAfter(contract, EXPIRY)).toBe(expected);
  });

  it('counts a renewal for the next period only when it extended a term that ends with the running one', () => {
    const renewedUntil = new Date('2029-01-10T00:00:00Z');

    expect(isPaidByNextPeriod(renewedUntil, daysFrom(2))).toBe(true);
    expect(isPaidByNextPeriod(renewedUntil, daysFrom(4))).toBe(false);
    expect(isPaidByNextPeriod(null, EXPIRY)).toBe(false);
    expect(isPaidByNextPeriod(renewedUntil, undefined)).toBe(false);
  });

  it('takes only an added year for a renewal', () => {
    expect(isRenewal(EXPIRY, daysFrom(365))).toBe(true);
    expect(isRenewal(EXPIRY, daysFrom(1))).toBe(false);
    expect(isRenewal(null, EXPIRY)).toBe(false);
  });

  it('adds to the current time', () => {
    jest.useFakeTimers({ now: EXPIRY });
    expect(later(DAY_MS)).toEqual(daysFrom(1));
    jest.useRealTimers();
  });
});
