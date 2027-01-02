import { CUSTOMER_REFERENCE_MAX_LENGTH } from '../constants/customer-reference.constants';
import type { CustomerReferencesPayload } from '../types/customer-reference.types';
import type { CustomerReferencesForm } from '../types/customer-references-form.types';

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const clean = (value: string | null | undefined): string | null => value?.trim() || null;

export function emptyCustomerReferencesForm(): CustomerReferencesForm {
  return { orderReference: '', orderDate: '', contractReference: '', projectReference: '', buyerReference: '' };
}

export function customerReferencesToForm(
  references: CustomerReferencesPayload | null | undefined,
): CustomerReferencesForm {
  return {
    orderReference: references?.orderReference ?? '',
    orderDate: references?.orderDate ?? '',
    contractReference: references?.contractReference ?? '',
    projectReference: references?.projectReference ?? '',
    buyerReference: references?.buyerReference ?? '',
  };
}

/** The date belongs to its order, so it is dropped without one. */
export function customerReferencesFormToInput(form: CustomerReferencesForm): Required<CustomerReferencesPayload> {
  const orderReference = clean(form.orderReference);

  return {
    orderReference,
    orderDate: orderReference ? clean(form.orderDate) : null,
    contractReference: clean(form.contractReference),
    projectReference: clean(form.projectReference),
    buyerReference: clean(form.buyerReference),
  };
}

export function hasReferencesInput(references: CustomerReferencesPayload | null | undefined): boolean {
  return Boolean(
    references?.orderReference?.trim() ||
      references?.contractReference?.trim() ||
      references?.projectReference?.trim() ||
      references?.buyerReference?.trim(),
  );
}

export function isCustomerReferencesFormValid(form: CustomerReferencesForm, requireOrderReference = false): boolean {
  const values = [form.orderReference, form.contractReference, form.projectReference, form.buyerReference];

  if (values.some((value) => (value?.trim().length ?? 0) > CUSTOMER_REFERENCE_MAX_LENGTH)) return false;

  if (form.orderDate?.trim() && !ISO_DATE.test(form.orderDate.trim())) return false;

  return !requireOrderReference || Boolean(form.orderReference?.trim());
}
