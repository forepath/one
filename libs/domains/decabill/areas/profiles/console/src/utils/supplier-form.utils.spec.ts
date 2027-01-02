import type { AdminSupplierProfileDetail } from '@decabill/profiles-api';

import { emptySupplierForm, toSupplierForm, toSupplierRequest } from './supplier-form.utils';

describe('form of a supplier', () => {
  const stored = {
    id: 's1',
    supplierNumber: 'SUP-1',
    company: 'ACME',
    country: 'DE',
    vatIdValidationStatus: 'valid',
    defaultExpenseAccountNumber: '4930',
  } as unknown as AdminSupplierProfileDetail;

  it('sends nothing that only the server sets', () => {
    const request = toSupplierRequest(toSupplierForm(stored), true);

    expect(request).toMatchObject({ company: 'ACME', ourCustomerNumber: null, defaultExpenseAccountNumber: '4930' });

    for (const field of ['id', 'supplierNumber', 'vatIdValidationStatus']) expect(request).not.toHaveProperty(field);
  });

  it('leaves the account for expenses alone without accounting', () => {
    expect(toSupplierRequest(emptySupplierForm(), false)).not.toHaveProperty('defaultExpenseAccountNumber');
    expect(toSupplierRequest(emptySupplierForm(), true)).toMatchObject({ defaultExpenseAccountNumber: null });
  });
});
