/** What documents print about somebody. */
export interface DocumentPersonProfile {
  readonly firstName?: string | null;
  readonly lastName?: string | null;
  readonly company?: string | null;
  readonly email?: string | null;
  readonly addressLine1?: string | null;
  readonly addressLine2?: string | null;
  readonly postalCode?: string | null;
  readonly city?: string | null;
  readonly country?: string | null;
  /** Number of the customer or the employee. */
  readonly customerNumber?: string | null;
  readonly employeeNumber?: string | null;
}

/** Other ways to get a completed document to the customer. */
export interface DocumentDeliveryApi {
  /** Posts the document as well when the customer prefers letters. Never throws. */
  sendPreferredLetter(document: { id: string; number: string; customerUserId: string }): Promise<void>;
}
