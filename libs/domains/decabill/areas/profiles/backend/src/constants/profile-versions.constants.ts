import { version } from '@forepath/shared/backend/util-versions';

import { CustomerProfileEntity } from '../entities/customer-profile.entity';
import { CustomerReferenceEntity } from '../entities/customer-reference.entity';
import { EmployeeProfileEntity } from '../entities/employee-profile.entity';
import { SupplierProfileEntity } from '../entities/supplier-profile.entity';

/** What the customer and staff can edit. The result of the VAT ID check and the trust score are only calculated. */
export const CUSTOMER_PROFILE_VERSION = version(CustomerProfileEntity, [
  'firstName',
  'lastName',
  'addressLine1',
  'addressLine2',
  'postalCode',
  'city',
  'state',
  'country',
  'email',
  'phone',
  'company',
  'customerType',
  'vatId',
  'notificationRouting',
  'language',
  'preferredDeliveryChannel',
  'einvoiceFormat',
  'buyerReference',
  'einvoiceEndpoint',
  'standingOrderReference',
  'orderReferenceRequired',
  'billingCurrency',
]);

/** On its own: customers do not see it, so a change must not disturb them. */
export const CUSTOMER_DATA_VERSION = version(CustomerProfileEntity, ['customData']);

export const SUPPLIER_PROFILE_VERSION = version(SupplierProfileEntity, [
  'firstName',
  'lastName',
  'addressLine1',
  'addressLine2',
  'postalCode',
  'city',
  'state',
  'country',
  'email',
  'phone',
  'company',
  'customerType',
  'vatId',
  'defaultExpenseAccountNumber',
  'ourCustomerNumber',
]);

export const SUPPLIER_DATA_VERSION = version(SupplierProfileEntity, ['customData']);

export const EMPLOYEE_PROFILE_VERSION = version(EmployeeProfileEntity, [
  'firstName',
  'lastName',
  'addressLine1',
  'addressLine2',
  'postalCode',
  'city',
  'state',
  'country',
  'email',
  'phone',
  'language',
  'hourlyCostRateNet',
  'hourlyCostRateCurrency',
]);

export const EMPLOYEE_DATA_VERSION = version(EmployeeProfileEntity, ['customData']);

export const CUSTOMER_REFERENCE_VERSION = version(CustomerReferenceEntity, [
  'kind',
  'value',
  'issuedOn',
  'validUntil',
  'label',
  'notificationRoute',
]);
