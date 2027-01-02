import {
  type AddonNavigationEntryDefinition,
  isValidAddonNavigationEntry,
  sortResolvedNavigationEntries,
} from './addon-navigation.utils';

describe('navigation entries of add-ons', () => {
  const entry: AddonNavigationEntryDefinition = {
    id: 'networks',
    area: 'customer',
    label: 'Networks',
    icon: 'diagram-3',
    order: 10,
  };

  it('accepts a complete entry', () => {
    expect(isValidAddonNavigationEntry(entry)).toBe(true);
  });

  it.each([
    null,
    { ...entry, area: 'staff' },
    { ...entry, id: 'Networks' },
    { ...entry, id: '../admin' },
    { ...entry, icon: 'bi bi-x' },
    { ...entry, label: '  ' },
    { ...entry, label: 'x'.repeat(101) },
    { ...entry, order: Number.NaN },
  ])('rejects %j', (wrong) => {
    expect(isValidAddonNavigationEntry(wrong as AddonNavigationEntryDefinition | null)).toBe(false);
  });

  it('sorts by order, then by id, without changing the list', () => {
    const of = (id: string, order: number) => ({
      id,
      order,
      label: id,
      icon: 'x',
      moduleKey: 'sample',
      moduleName: 'Sample',
    });
    const entries = [of('b', 2), of('c', 1), of('a', 2)];

    expect(sortResolvedNavigationEntries(entries).map(({ id }) => id)).toEqual(['c', 'a', 'b']);
    expect(entries[0].id).toBe('b');
  });
});
