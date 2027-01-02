import type { Observable } from 'rxjs';

import type {
  CustomerReferenceFile,
  CustomerReferenceList,
  CustomerReferencesPayload,
} from './customer-reference.types';
import type { CustomerReferenceScope } from './customer-references-form.types';
import type {
  AdminCustomerProfileListItem,
  AdminEmployeeProfileListItem,
  AdminSupplierProfileListItem,
  CustomerProfileResponse,
  ProfilePage,
} from './profile-responses.types';

export interface ProfileListQuery {
  search?: string;
  limit?: number;
  offset?: number;
}

/** The own profile of the person who is signed in. All pages share it. */
export interface OwnCustomerApi {
  readonly profile$: Observable<CustomerProfileResponse | null>;
  readonly loading$: Observable<boolean>;
  readonly isUpdating$: Observable<boolean>;
  /** Everything is there that an order needs. */
  readonly isComplete$: Observable<boolean>;
  load(): void;
  clear(): void;
}

/** The own employee profile of staff. */
export interface OwnEmployeeApi {
  readonly employeeNumber$: Observable<string | null>;
  load(): void;
  clear(): void;
}

/** Finds people and companies for a field or a link. Only for staff. */
export interface ProfileDirectoryApi {
  listCustomers(query: ProfileListQuery): Observable<ProfilePage<AdminCustomerProfileListItem>>;
  listSuppliers(query: ProfileListQuery): Observable<ProfilePage<AdminSupplierProfileListItem>>;
  listEmployees(query: ProfileListQuery): Observable<ProfilePage<AdminEmployeeProfileListItem>>;
}

/** The references of customers, for pages with documents. */
export interface ReferenceRegistryApi {
  list(scope: CustomerReferenceScope, query?: ProfileListQuery): Observable<CustomerReferenceList>;
  /** Stores the signed order with the order reference of a document. */
  storeOrder(
    scope: CustomerReferenceScope,
    references: CustomerReferencesPayload,
    file: File,
  ): Observable<CustomerReferenceFile>;
}
