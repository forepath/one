/** The references of a document in a form. Nothing is an empty text. */
export interface CustomerReferencesForm {
  orderReference: string;
  orderDate: string;
  contractReference: string;
  projectReference: string;
  buyerReference: string;
}

/** Whose references a page shows: the own ones, or for staff those of a customer. */
export type CustomerReferenceScope = { kind: 'customer' } | { kind: 'admin'; userId: string };
