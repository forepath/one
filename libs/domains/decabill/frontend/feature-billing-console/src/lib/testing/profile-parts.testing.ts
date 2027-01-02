import type { Provider } from '@angular/core';
import {
  REFERENCE_FIELDS,
  REFERENCE_ORDER_FIELDS,
  REFERENCE_SUMMARY,
  SUPPLIER_SELECT,
} from '@forepath/decabill/frontend/util-contributor-host';

import { ReferencePartStubComponent } from './reference-part-stub/reference-part-stub.component';
import { SupplierSelectStubComponent } from './supplier-select-stub/supplier-select-stub.component';

/** For specs of pages that show parts of the area `profiles`. */
export const PROFILE_PART_STUBS: Provider[] = [
  ...[REFERENCE_FIELDS, REFERENCE_ORDER_FIELDS, REFERENCE_SUMMARY].map((provide) => ({
    provide,
    useValue: ReferencePartStubComponent,
  })),
  { provide: SUPPLIER_SELECT, useValue: SupplierSelectStubComponent },
];
