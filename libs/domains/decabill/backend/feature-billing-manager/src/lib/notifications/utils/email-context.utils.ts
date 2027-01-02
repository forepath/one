import { type CustomerReferenceSnapshot, normalizeCustomerReference } from '@decabill/profiles-api';

/** The line "Your reference" of an email about a document. */
export function customerReferenceContext(document: CustomerReferenceSnapshot): { customerReference?: string } {
  const customerReference = normalizeCustomerReference(document.customerOrderReference);

  return customerReference ? { customerReference } : {};
}
