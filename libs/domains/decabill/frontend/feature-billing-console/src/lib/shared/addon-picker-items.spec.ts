import { filterFpcCheckPickerItems } from '@forepath/shared/frontend/ui-components';

import { addonPickerItems, pickById } from './addon-picker-items';

describe('addon picker items', () => {
  const addons = [
    { id: 'a', name: 'Backups', key: 'backup', description: 'Nightly snapshots' },
    { id: 'b', name: 'Monitoring', key: 'monitoring' },
  ];

  it('maps add-ons and searches name, description and key', () => {
    const items = addonPickerItems(addons);

    expect(items[1]).toEqual({ id: 'b', label: 'Monitoring', hint: null, keywords: 'monitoring' });
    expect(filterFpcCheckPickerItems(items, 'snapshots').map((item) => item.id)).toEqual(['a']);
    expect(filterFpcCheckPickerItems(items, 'monitor').map((item) => item.id)).toEqual(['b']);
  });

  it('finds an entry by id', () => {
    expect(pickById(addons, 'b')?.name).toBe('Monitoring');
    expect(pickById(addons, 'x')).toBeUndefined();
  });
});
