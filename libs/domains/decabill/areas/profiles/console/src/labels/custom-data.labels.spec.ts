import { customDataTexts, toCustomDataConflictRow } from './custom-data.labels';

describe('customDataTexts', () => {
  it('names the owner of the data', () => {
    expect((['customer', 'supplier', 'employee'] as const).map((kind) => customDataTexts(kind).owner)).toEqual([
      'Customer',
      'Supplier',
      'Employee',
    ]);
  });
});

describe('toCustomDataConflictRow', () => {
  it('shows a removed entry', () => {
    expect(toCustomDataConflictRow({ field: 'crm', mine: null, current: '1', isMine: true })).toEqual({
      field: 'crm',
      label: 'crm',
      mine: '-',
      current: '1',
      isMine: true,
    });
  });
});
