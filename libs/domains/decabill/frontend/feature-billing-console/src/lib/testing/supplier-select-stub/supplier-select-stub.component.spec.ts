import { TestBed } from '@angular/core/testing';

import { SupplierSelectStubComponent } from './supplier-select-stub.component';

it('forgets the supplier like the real field', () => {
  const field = TestBed.createComponent(SupplierSelectStubComponent).componentInstance;

  field.selectedSupplierId.set('s1');
  field.reset();

  expect(field.selectedSupplierId()).toBeNull();
});
