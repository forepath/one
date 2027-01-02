import { createTestKey } from '../testing/signing-keys.testing';

import { SIGNING_KEY_COLUMNS } from './signing-key-columns.constants';

describe('SIGNING_KEY_COLUMNS', () => {
  const findColumn = (id: string) => SIGNING_KEY_COLUMNS.find((column) => column.id === id);

  it('shows whether a key is still used', () => {
    const state = findColumn('status')?.state;

    expect(state?.(createTestKey())).toMatchObject({ label: 'Active', tone: 'success' });
    expect(state?.(createTestKey({ retiredAt: '2026-06-01T00:00:00Z' }))).toMatchObject({
      label: 'Retired',
      tone: 'neutral',
    });
  });

  it('names kind and owner', () => {
    expect(findColumn('kind')?.value?.(createTestKey())).toBe('Platform seal');
    expect(findColumn('owner')?.value?.(createTestKey())).toBe('Tenant');
    expect(findColumn('retiredAt')?.value?.(createTestKey())).toBe('');
  });
});
