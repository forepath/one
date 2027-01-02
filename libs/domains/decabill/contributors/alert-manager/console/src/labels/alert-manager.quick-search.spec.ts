import { alertQuickSearch } from './alert-manager.quick-search';

describe('alertQuickSearch', () => {
  it('opens channels and presets on their pages', () => {
    const kinds = alertQuickSearch();

    expect(Object.keys(kinds)).toEqual(['alert-manager.channel', 'alert-manager.preset']);
    expect(Object.values(kinds).every((kind) => !!kind.label)).toBe(true);
  });
});
