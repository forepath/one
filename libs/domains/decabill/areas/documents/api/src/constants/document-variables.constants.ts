/**
 * Variables documents may use. Values are resolved from the document's links, parties and the issuer; unknown
 * variables are rejected on save, unresolved ones block sending.
 */
export const DOCUMENT_VARIABLES = [
  'document.number',
  'document.title',
  'document.date',
  'issuer.name',
  'issuer.address',
  'issuer.vatId',
  'issuer.email',
  'customer.name',
  'customer.company',
  'customer.number',
  'customer.address',
  'customer.email',
  'customer.vatId',
  'offer.number',
  'offer.date',
  'offer.total',
  'subscription.number',
  'subscription.plan',
  'subscription.startDate',
  'order.number',
  'order.date',
  'project.name',
  'project.number',
  'invoice.number',
  'invoice.date',
  'invoice.total',
  'supplier.name',
  'supplier.number',
  'employee.name',
  'employee.number',
  'vehicle.licensePlate',
  'reference.value',
] as const;

export type DocumentVariable = (typeof DOCUMENT_VARIABLES)[number];
