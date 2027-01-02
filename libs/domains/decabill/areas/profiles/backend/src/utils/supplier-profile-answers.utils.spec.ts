import { toSupplierDetail, toSupplierListItem } from './supplier-profile-answers.utils';

describe('answers about suppliers', () => {
  const profile = { id: 's1', supplierNumber: 'SUP-1', numberScope: '__shared__', customData: { a: '1' } } as never;

  it('keep the list short', () => {
    const item = toSupplierListItem(profile);

    expect(item).toMatchObject({ id: 's1', supplierNumber: 'SUP-1', isComplete: false, trustScore: null });
    expect(item).not.toHaveProperty('customData');
  });

  it('add the number in the accounting software', () => {
    expect(toSupplierDetail(profile, 70001)).toMatchObject({
      datevCreditorNumber: 70001,
      numberScope: '__shared__',
      ourCustomerNumber: null,
      customData: { a: '1' },
    });
  });
});
