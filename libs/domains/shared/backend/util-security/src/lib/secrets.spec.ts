import { assertStrongSigningSecret, MIN_SIGNING_SECRET_LENGTH } from './secrets';

describe('assertStrongSigningSecret', () => {
  it('accepts secrets of at least the minimum length', () => {
    expect(() => assertStrongSigningSecret('JWT_SECRET', 'a'.repeat(MIN_SIGNING_SECRET_LENGTH))).not.toThrow();
  });

  it('rejects missing, blank and short secrets with the variable name', () => {
    expect(() => assertStrongSigningSecret('JWT_SECRET', undefined)).toThrow(/JWT_SECRET must be at least 32/);
    expect(() => assertStrongSigningSecret('JWT_SECRET', '   ')).toThrow(/JWT_SECRET/);
    expect(() => assertStrongSigningSecret('JWT_SECRET', 'short')).toThrow(/JWT_SECRET/);
  });

  it('ignores surrounding whitespace when measuring', () => {
    expect(() => assertStrongSigningSecret('X', ` ${'a'.repeat(31)} `)).toThrow();
  });

  it('supports a custom minimum', () => {
    expect(() => assertStrongSigningSecret('X', 'abcd', 4)).not.toThrow();
    expect(() => assertStrongSigningSecret('X', 'abc', 4)).toThrow(/at least 4/);
  });
});
