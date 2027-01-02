/** Messages per customer and kind of event. Customers can cause some events themselves. */
export const CUSTOMER_EVENT_LIMIT = { events: 10, windowMs: 60_000 } as const;
/** Most accounts that one message is stored for. */
export const MAX_NOTICE_RECIPIENTS = 5_000;
