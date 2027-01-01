/** Room of admins and managers (operations events). */
export const BILLING_STAFF_ADMINS_ROOM = 'staff:admins';

/** Room of admins and managers whose "customer events" preference is on (default off). */
export const BILLING_STAFF_CUSTOMER_EVENTS_ROOM = 'staff:customer-events';

/** Room of the accounts of one customer profile. */
export function billingProfileRoom(customerProfileId: string): string {
  return `profile:${customerProfileId}`;
}
