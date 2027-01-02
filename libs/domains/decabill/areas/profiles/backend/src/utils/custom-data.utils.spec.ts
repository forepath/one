import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';

import {
  assertCustomDataKey,
  normalizeCustomData,
  withChangedCustomData,
  withCustomData,
  withoutCustomData,
} from './custom-data.utils';

describe('custom data', () => {
  it.each(['', 'bad key!', 'x'.repeat(65), '__proto__', 'constructor', 'prototype'])('refuses the name "%s"', (key) => {
    expect(() => assertCustomDataKey(key)).toThrow(BadRequestException);
  });

  it('accepts letters, digits, dots, hyphens and underscores', () => {
    expect(() => assertCustomDataKey('erp.id_1-a')).not.toThrow();
  });

  it('reads stored values as texts', () => {
    const stored = JSON.parse('{"a":1,"b":null,"constructor":"x"}');

    expect(normalizeCustomData(stored)).toEqual({ a: '1', constructor: 'x' });
    expect(normalizeCustomData(stored, { skipReserved: true })).toEqual({ a: '1' });
    expect(normalizeCustomData(null)).toEqual({});
    expect(normalizeCustomData([] as never)).toEqual({});
  });

  it('adds, changes and removes an entry without touching the stored object', () => {
    const stored = { a: '1' };

    expect(withCustomData(stored, 'b', '2')).toEqual({ a: '1', b: '2' });
    expect(withChangedCustomData(stored, 'a', '2')).toEqual({ a: '2' });
    expect(withoutCustomData(stored, 'a')).toEqual({});
    expect(stored).toEqual({ a: '1' });
  });

  it('refuses to add a known entry or to change an unknown one', () => {
    expect(() => withCustomData({ a: '1' }, 'a', '2')).toThrow(ConflictException);
    expect(() => withChangedCustomData({}, 'toString', '2')).toThrow(NotFoundException);
    expect(() => withoutCustomData({}, 'a')).toThrow(NotFoundException);
  });
});
