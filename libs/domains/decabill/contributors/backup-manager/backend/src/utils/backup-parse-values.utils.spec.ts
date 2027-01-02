import { decodeField, parseJsonObject, readStoredCount, toCount, toStoredCount } from './backup-parse-values.utils';

describe('values from a server', () => {
  it('come as base64 after a colon', () => {
    expect(decodeField(`:${Buffer.from('ä').toString('base64')}`)).toBe('ä');
    expect(decodeField('plain')).toBe('');
    expect(decodeField(undefined)).toBe('');
  });

  it('are an object or nothing', () => {
    expect(parseJsonObject('{"a":1}')).toEqual({ a: 1 });
    expect(['x', 'null', '1'].map(parseJsonObject)).toEqual([{}, {}, {}]);
  });

  it('are whole numbers that fit', () => {
    expect([1.9, 1e300, -1, NaN, '5'].map(toCount)).toEqual([1, Number.MAX_SAFE_INTEGER, null, null, null]);
  });

  it('are stored as text', () => {
    expect([toStoredCount(5), toStoredCount(null)]).toEqual(['5', null]);
    expect([readStoredCount('5'), readStoredCount(null), readStoredCount(undefined)]).toEqual([5, null, null]);
  });
});
