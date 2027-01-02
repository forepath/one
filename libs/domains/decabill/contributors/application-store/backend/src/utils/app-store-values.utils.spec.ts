import { assertReadable, invalidValues, sanitizeValues } from './app-store-values.utils';

describe('values of a request', () => {
  it('become texts', () => {
    expect(sanitizeValues({ A: 1, B_2: true, C: 'x' })).toEqual({ A: '1', B_2: 'true', C: 'x' });
    expect(sanitizeValues(undefined)).toEqual({});
  });

  it('are refused when they have another shape', () => {
    expect(() => sanitizeValues({ 'a-b': 'x' })).toThrow('Invalid value key a-b');
    expect(() => sanitizeValues({ A: {} })).toThrow('A must be a text value');
    expect(() => sanitizeValues(Object.fromEntries(Array.from({ length: 201 }, (_, i) => [`A${i}`, 'x'])))).toThrow(
      'Too many values',
    );
  });

  it('must be read as they were typed', () => {
    expect(() => assertReadable("A='x'\n", [['A', 'x']])).not.toThrow();
    expect(() => assertReadable("A='y'\n", [['A', 'x']])).toThrow('A: a value must not end with a backslash');
  });

  it('name every problem', () => {
    const issues = [{ key: 'A', message: 'missing' }];

    expect(invalidValues('Wrong', issues).getResponse()).toMatchObject({ message: 'Wrong', issues });
  });
});
