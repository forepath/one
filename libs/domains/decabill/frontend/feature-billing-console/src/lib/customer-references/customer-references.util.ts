import {
  CUSTOMER_REFERENCE_MAX_LENGTH,
  type CustomerReferenceKind,
  type CustomerReferences,
  type CustomerReferencesInput,
  type CustomerReferenceScope,
  type CustomerReferencesService,
  type ReferenceDocument,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { type Observable, switchMap } from 'rxjs';

/** Form model of the reference fields (empty strings instead of null for the inputs). */
export interface CustomerReferencesForm {
  orderReference: string;
  orderDate: string;
  contractReference: string;
  projectReference: string;
  buyerReference: string;
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export function emptyCustomerReferencesForm(): CustomerReferencesForm {
  return { orderReference: '', orderDate: '', contractReference: '', projectReference: '', buyerReference: '' };
}

/** Stored references → form (missing values become empty strings). */
export function customerReferencesToForm(references: CustomerReferences | null | undefined): CustomerReferencesForm {
  return {
    orderReference: references?.orderReference ?? '',
    orderDate: references?.orderDate ?? '',
    contractReference: references?.contractReference ?? '',
    projectReference: references?.projectReference ?? '',
    buyerReference: references?.buyerReference ?? '',
  };
}

function clean(value: string | null | undefined): string | null {
  const trimmed = value?.trim() ?? '';

  return trimmed ? trimmed : null;
}

/** Form → request (trimmed, blank = null; the order date only with an order reference). */
export function customerReferencesFormToInput(form: CustomerReferencesForm): CustomerReferencesInput {
  const orderReference = clean(form.orderReference);

  return {
    orderReference,
    orderDate: orderReference ? clean(form.orderDate) : null,
    contractReference: clean(form.contractReference),
    projectReference: clean(form.projectReference),
    buyerReference: clean(form.buyerReference),
  };
}

export function hasCustomerReferences(references: CustomerReferencesInput | null | undefined): boolean {
  return Boolean(
    references?.orderReference?.trim() ||
      references?.contractReference?.trim() ||
      references?.projectReference?.trim() ||
      references?.buyerReference?.trim(),
  );
}

/** Lengths fit the backend limit and the order date is a calendar date (blank values are always valid). */
export function isCustomerReferencesFormValid(form: CustomerReferencesForm, requireOrderReference = false): boolean {
  const values = [form.orderReference, form.contractReference, form.projectReference, form.buyerReference];

  if (values.some((value) => (value?.trim().length ?? 0) > CUSTOMER_REFERENCE_MAX_LENGTH)) return false;

  if (form.orderDate?.trim() && !ISO_DATE.test(form.orderDate.trim())) return false;

  return !requireOrderReference || Boolean(form.orderReference?.trim());
}

export function customerReferenceKindLabel(kind: CustomerReferenceKind): string {
  switch (kind) {
    case 'order':
      return $localize`:@@featureCustomerReferences-kindOrder:Purchase order`;
    case 'contract':
      return $localize`:@@featureCustomerReferences-kindContract:Contract`;
    case 'project':
      return $localize`:@@featureCustomerReferences-kindProject:Project`;
    default:
      return $localize`:@@featureCustomerReferences-kindBuyer:Buyer reference`;
  }
}

/** Server error text of a failed request (HttpErrorResponse body message, else the error message). */
export function referencesErrorMessage(error: unknown): string {
  const candidate = error as { error?: { message?: string | string[] }; message?: string } | null;
  const message = candidate?.error?.message ?? candidate?.message;

  if (Array.isArray(message)) return message.join(', ');

  return message || $localize`:@@featureCustomerReferences-genericError:The request failed. Please try again.`;
}

/**
 * Registers the order reference of `input` in the customer's registry and uploads `file` to it (e.g. the signed
 * purchase order given with an offer acceptance). Emits once the document is stored.
 */
export function uploadOrderReferenceDocument(
  service: CustomerReferencesService,
  scope: CustomerReferenceScope,
  input: CustomerReferencesInput,
  file: File,
): Observable<ReferenceDocument> {
  return service
    .create(scope, { kind: 'order', value: input.orderReference ?? '', issuedOn: input.orderDate ?? null })
    .pipe(switchMap((reference) => service.uploadDocument(scope, reference.id, file)));
}
