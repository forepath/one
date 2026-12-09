/** Kind of a cart line: a shop article (quantity) or a configured plan (one subscription per line). */
export enum CartItemKind {
  ARTICLE = 'article',
  PLAN = 'plan',
}

/** Upper bounds of one cart (all lines / plan lines among them). */
export const CART_MAX_LINES = 50;
export const CART_MAX_PLAN_LINES = 10;

/** Upper bound of the customer note (same as article orders). */
export const CART_CUSTOMER_NOTE_MAX_LENGTH = 2000;

/**
 * Placeholder for a secret value of a plan line's configuration in API responses (client secrets, passwords, API
 * tokens, private keys, custom environment values). Sent back unchanged on an update, the stored value is kept.
 */
export const CART_SECRET_PLACEHOLDER = '__decabill_secret_unchanged__';

/** Outcome of one component (the article order, or one subscription) of a checkout. */
export enum CheckoutComponentStatus {
  /** Placed and active (article order confirmed, subscription active / provisioning). */
  PLACED = 'placed',
  /** Placed, waits for an administrator to confirm. */
  AWAITING_CONFIRMATION = 'awaiting_confirmation',
  /** Short on stock or capacity: placed as a backorder (retried by the backorder jobs). */
  BACKORDERED = 'backordered',
  /** Not placed: the lines stay in the cart with the error. */
  FAILED = 'failed',
}

export enum CheckoutComponentKind {
  ARTICLE_ORDER = 'article_order',
  SUBSCRIPTION = 'subscription',
}

/** A checkout claim older than this is treated as left behind by a crashed process (claimable again). */
export const CART_CHECKOUT_CLAIM_TTL_MINUTES = 10;
