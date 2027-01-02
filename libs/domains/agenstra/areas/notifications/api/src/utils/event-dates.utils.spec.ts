import { toEventDate } from './event-dates.utils';

describe('toEventDate', () => {
  it('writes dates as text and keeps texts', () => {
    expect(toEventDate(new Date('2026-08-01T10:20:30Z'))).toBe('2026-08-01T10:20:30.000Z');
    expect(toEventDate('2026-08-01')).toBe('2026-08-01');
  });

  it('has nothing for a missing time', () => {
    expect([toEventDate(undefined), toEventDate(null)]).toEqual([null, null]);
  });
});
