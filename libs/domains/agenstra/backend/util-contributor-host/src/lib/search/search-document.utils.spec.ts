import { joinSearchable, toSearchDate } from './search-document.utils';

describe('joinSearchable', () => {
  it('leaves out what is empty', () => {
    expect(joinSearchable([' a ', null, undefined, '', 0, 'b'])).toBe('a 0 b');
  });
});

describe('toSearchDate', () => {
  it('writes dates in one format and keeps texts', () => {
    expect(toSearchDate(new Date('2026-01-02T03:04:05Z'))).toBe('2026-01-02T03:04:05.000Z');
    expect(toSearchDate('2026-01-02')).toBe('2026-01-02');
    expect(toSearchDate(null)).toBeNull();
  });
});
