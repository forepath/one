import { hasChanges, planContainerVariables } from './container-variables.utils';

const plan = (change: Partial<Parameters<typeof planContainerVariables>[0]>) =>
  planContainerVariables({ secrets: {}, variables: { managedKeys: [], values: {} }, policy: {}, ...change });

describe('planContainerVariables', () => {
  it('removes proxy and certificate that the configuration does not have', () => {
    expect(Object.entries(plan({}))).toEqual([
      ['HTTP_PROXY', undefined],
      ['HTTPS_PROXY', undefined],
      ['NO_PROXY', undefined],
      ['NODE_EXTRA_CA_CERTS', undefined],
    ]);
  });

  it('only takes names that a shell knows, and never changes the prototype', () => {
    const values = { TOKEN: 'a', 'PATH=/evil:': 'x', '1A': 'x' };
    const planned = plan({ variables: { managedKeys: ['REMOVED', '__proto__'], values } });

    expect(planned).toMatchObject({ TOKEN: 'a' });
    expect(Object.keys(planned)).toContain('REMOVED');
    expect(Object.keys(planned)).not.toEqual(expect.arrayContaining(['PATH=/evil:']));
    expect(Object.keys(planned)).not.toEqual(expect.arrayContaining(['1A']));
    expect(Object.getPrototypeOf(planned)).toBe(Object.prototype);
  });

  it('leads everything through the guard, whatever the configuration says', () => {
    const planned = plan({
      secrets: { HTTPS_PROXY: 'http://company:8080' },
      variables: { managedKeys: [], values: { HTTP_PROXY: 'http://own:8080' } },
      policy: { environment: { HTTP_PROXY: 'guard', HTTPS_PROXY: 'guard' } },
    });

    expect(planned).toMatchObject({ HTTP_PROXY: 'guard', HTTPS_PROXY: 'guard' });
  });
});

describe('hasChanges', () => {
  it.each([
    [{ A: '1' }, { A: '1', B: '2' }, false],
    [{ A: '2' }, { A: '1' }, true],
    [{ A: undefined }, { A: '1' }, true],
    [{ A: undefined }, {}, false],
  ])('compares %p with %p', (planned, current, expected) => {
    expect(hasChanges(planned, current)).toBe(expected);
  });
});
