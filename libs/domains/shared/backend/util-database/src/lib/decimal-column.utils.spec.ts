import { decimalTransformer, nullableDecimalTransformer } from './decimal-column.utils';

describe('decimal columns', () => {
  it('reads the text of PostgreSQL as a number', () => {
    expect(decimalTransformer.from('12.50')).toBe(12.5);
    expect(nullableDecimalTransformer.from('12.50')).toBe(12.5);
  });

  it('reads an empty value as 0, or as null if the column allows it', () => {
    expect(decimalTransformer.from(null)).toBe(0);
    expect(nullableDecimalTransformer.from(null)).toBeNull();
  });

  it('writes the value as it is', () => {
    expect(decimalTransformer.to(12.5)).toBe(12.5);
    expect(nullableDecimalTransformer.to(null)).toBeNull();
  });
});
