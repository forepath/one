import {
  normalizeAllowedServerTypeIds,
  normalizeProviderServerTypes,
  selectableServerTypes,
} from './server-type-list.utils';

describe('server-type-list.utils', () => {
  it('normalizeProviderServerTypes passes through arrays', () => {
    const result = normalizeProviderServerTypes([
      { id: 'cpx11', name: 'CPX11', cores: 2, memory: 4, disk: 80, priceMonthly: 4.51 },
    ]);

    expect(result).toHaveLength(1);
    expect(result[0]?.id).toBe('cpx11');
    expect(result[0]?.name).toBe('CPX11');
  });

  it('normalizeProviderServerTypes unwraps numeric-keyed objects', () => {
    const result = normalizeProviderServerTypes({
      '0': { id: 'cpx11', name: 'CPX11', cores: 2, memory: 4, disk: 80 },
      '1': { id: 'cax21', name: 'CAX21', cores: 4, memory: 8, disk: 160 },
    });

    expect(result.map((st) => st.id)).toEqual(['cpx11', 'cax21']);
  });

  it('normalizeProviderServerTypes keeps the customer price currency and the unavailable flag', () => {
    const [priced, unavailable, plain] = normalizeProviderServerTypes([
      { id: 'a', name: 'A', customerPrice: 14.3, currency: 'USD' },
      { id: 'b', name: 'B', currency: 'USD', priceUnavailable: true },
      { id: 'c', name: 'C', customerPrice: 13 },
    ]);

    expect(priced).toEqual(expect.objectContaining({ customerPrice: 14.3, currency: 'USD' }));
    expect(unavailable).toEqual(expect.objectContaining({ currency: 'USD', priceUnavailable: true }));
    expect(plain).not.toHaveProperty('currency');
    expect(plain).not.toHaveProperty('priceUnavailable');
  });

  it('normalizeProviderServerTypes keeps the architecture when sent', () => {
    const [arm, plain] = normalizeProviderServerTypes([
      { id: 'cax11', name: 'CAX11', architecture: 'arm' },
      { id: 'cx22', name: 'CX22' },
    ]);

    expect(arm?.architecture).toBe('arm');
    expect(plain).not.toHaveProperty('architecture');
  });

  it('normalizeAllowedServerTypeIds unwraps numeric-keyed id objects', () => {
    expect(normalizeAllowedServerTypeIds({ '0': 'cpx11', '1': 'cax21' })).toEqual(['cpx11', 'cax21']);
  });

  it('selectableServerTypes keeps the allow-list and offers everything from small to large without one', () => {
    const type = (id: string, cores: number) => ({ id, name: id, cores, memory: 4, disk: 40 });
    const types = [type('big', 8), type('small', 1)];

    expect(selectableServerTypes(types, ['big']).map(({ id }) => id)).toEqual(['big']);
    expect(selectableServerTypes(types, []).map(({ id }) => id)).toEqual(['small', 'big']);
  });
});
