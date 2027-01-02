import { plainObjects, readPath, valuesEqual, withPath, withoutPath, writePath } from './config-path.utils';

describe('config path utils', () => {
  it('reads values below a path', () => {
    expect(readPath({ a: { b: 1 } }, 'a.b')).toBe(1);
    expect(readPath({ a: [1] as never }, 'a.0')).toBeUndefined();
  });

  it('changes a copy and leaves out what gets empty', () => {
    const root = { a: { b: 1 }, c: 2 };

    expect(withPath(root, 'a.b', undefined)).toEqual({ c: 2 });
    expect(withPath(root, 'd.e', 3)).toEqual({ a: { b: 1 }, c: 2, d: { e: 3 } });
    expect(withoutPath(root, 'a.b')).toEqual({ c: 2 });
    expect(withoutPath(root, 'x.y')).toBe(root);
    expect(root).toEqual({ a: { b: 1 }, c: 2 });
  });

  it('never reaches the prototype', () => {
    const root = {};

    expect(withPath(root, '__proto__.bad', 1)).toBe(root);
    writePath(root, 'constructor.prototype.bad', 1);
    expect(({} as Record<string, unknown>)['bad']).toBeUndefined();
  });

  it('compares and filters values', () => {
    expect(valuesEqual({ a: [1] }, { a: [1] })).toBe(true);
    expect(valuesEqual(undefined, null)).toBe(false);
    expect(plainObjects([{ a: 1 }, 2, null, []])).toEqual([{ a: 1 }]);
    expect(plainObjects('x')).toEqual([]);
  });
});
