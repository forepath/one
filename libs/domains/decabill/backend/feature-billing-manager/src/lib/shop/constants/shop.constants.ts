/** How an order of a product (service plan or shop article) is accepted. */
export enum OrderHandling {
  /** The order is executed right away (subscription / invoice). */
  INSTANT = 'instant',
  /** An administrator confirms or declines the order first. */
  CONFIRMATION = 'confirmation',
}

export const ORDER_HANDLINGS: readonly OrderHandling[] = [OrderHandling.INSTANT, OrderHandling.CONFIRMATION];

/** How an article configured on a service plan is handed out. */
export enum ServicePlanArticleMode {
  /** One withdrawal request per issued period invoice (consumables). */
  PER_PERIOD = 'per_period',
  /** One withdrawal request when the subscription becomes active (hardware that is sold once). */
  ONCE = 'once',
  /** One lending request when the subscription becomes active (hardware that stays the tenant's property). */
  LENDING = 'lending',
}

export const SERVICE_PLAN_ARTICLE_MODES: readonly ServicePlanArticleMode[] = [
  ServicePlanArticleMode.PER_PERIOD,
  ServicePlanArticleMode.ONCE,
  ServicePlanArticleMode.LENDING,
];

export enum ArticleOrderStatus {
  /** Waits for an administrator (an article requires confirmation); its lines reserve stock. */
  PENDING_CONFIRMATION = 'pending_confirmation',
  /** Stock is short; the backorder job places the order again once the articles are available. */
  BACKORDERED = 'backordered',
  /** Invoiced; withdrawal requests are pending in the inventory. */
  CONFIRMED = 'confirmed',
  /** Every withdrawal request was accepted (goods left the warehouse). */
  SHIPPED = 'shipped',
  /** At least one withdrawal request was rejected; crediting is up to the administrator. */
  PARTIALLY_REJECTED = 'partially_rejected',
  DECLINED = 'declined',
  CANCELLED = 'cancelled',
  /** Statutory withdrawal by the customer before fulfilment started (invoice voided or credited and refunded). */
  WITHDRAWN = 'withdrawn',
}

/**
 * Statuses a statutory withdrawal is possible from, like an unprovisioned plan: as long as no goods were taken from
 * stock (confirmed orders additionally need every withdrawal request still pending).
 */
/** Goods orders that wait for dispatch (not all lines left in a dispatched shipment yet): "to ship" on the dashboards. */
export const ARTICLE_ORDER_AWAITING_DISPATCH_STATUSES: readonly ArticleOrderStatus[] = [
  ArticleOrderStatus.PENDING_CONFIRMATION,
  ArticleOrderStatus.BACKORDERED,
  ArticleOrderStatus.CONFIRMED,
];

export const ARTICLE_ORDER_WITHDRAWABLE_STATUSES: readonly ArticleOrderStatus[] = [
  ArticleOrderStatus.PENDING_CONFIRMATION,
  ArticleOrderStatus.BACKORDERED,
  ArticleOrderStatus.CONFIRMED,
];

/** Withdrawal phase of an article order (`unfulfilled`: withdrawable; the others say why not). */
export type ArticleOrderWithdrawalPhase = 'unfulfilled' | 'fulfillment_started' | 'not_eligible';

/** Statuses a customer may cancel from (nothing was invoiced yet). */
export const ARTICLE_ORDER_CANCELLABLE_STATUSES: readonly ArticleOrderStatus[] = [
  ArticleOrderStatus.PENDING_CONFIRMATION,
  ArticleOrderStatus.BACKORDERED,
];

/** Coarse stock status shown to customers (never quantities). */
export enum ShopStockStatus {
  IN_STOCK = 'in_stock',
  /** Short, but the article allows backorders. */
  BACKORDER = 'backorder',
  OUT_OF_STOCK = 'out_of_stock',
}

/** Article order number prefix (`ORD-{year}-{nnnnn}`, inventory number counters). */
export const ARTICLE_ORDER_NUMBER_PREFIX = 'ORD';

/** Upper bounds of one article order. */
export const ARTICLE_ORDER_MAX_LINES = 50;
export const ARTICLE_ORDER_MAX_QUANTITY_PER_LINE = 10_000;

/**
 * Unconfirmed orders (article orders and plan orders waiting for confirmation) one customer may have open: they reserve
 * stock, so the cap keeps a single customer from reserving everything.
 */
export const UNCONFIRMED_ORDERS_MAX_PER_USER = 5;

/** Saved delivery addresses per customer. */
export const DELIVERY_ADDRESSES_MAX_PER_USER = 20;

/** Shop pictures per article; accepted image types and size. */
export const SHOP_ARTICLE_IMAGES_MAX = 12;
export const SHOP_ARTICLE_IMAGE_MAX_BYTES = 5 * 1024 * 1024;
export const SHOP_ARTICLE_IMAGE_CONTENT_TYPES = ['image/png', 'image/jpeg', 'image/webp'] as const;

/** Shop presentation bounds (highlights: icon + text like plan ordering highlights; specifications: label + value). */
export const SHOP_ARTICLE_HIGHLIGHTS_MAX = 12;
export const SHOP_ARTICLE_SPECIFICATIONS_MAX = 40;

/** Postgres advisory lock namespace for stock reservations (serialises availability checks per tenant). */
export const SHOP_RESERVATION_LOCK_NAMESPACE = 'decabill.shop.reservation';

/** Delivery address snapshot stored on orders, subscriptions and withdrawal requests. */
export interface DeliveryAddressSnapshot {
  recipientName: string;
  company?: string | null;
  addressLine1: string;
  addressLine2?: string | null;
  postalCode: string;
  city: string;
  state?: string | null;
  country: string;
  phone?: string | null;
}

/** Shop highlight line (icon is an opaque client-defined key, as on plan ordering highlights). */
export interface ShopArticleHighlight {
  icon: string;
  text: string;
}

export interface ShopArticleSpecification {
  label: string;
  value: string;
}
