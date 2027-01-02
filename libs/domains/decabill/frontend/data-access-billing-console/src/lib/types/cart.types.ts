/** Persisted cart and unified checkout (customer). Mirrors the billing API's cart DTOs. */

import { STORED_SECRET_PLACEHOLDER } from '@forepath/decabill/frontend/util-contributor-host';

import type { BillingIntervalType, ServiceKind } from './billing.types';
import type { CustomerReferences, CustomerReferencesInput } from './customer-references.types';
import type { ShopStockStatus } from './shop.types';

/** Kind of a cart line: a shop article (quantity) or a configured plan (one subscription per line). */
export type CartItemKind = 'article' | 'plan';

/** Line status: orderable as is, orderable as a backorder, or blocked (must be changed or removed). */
export type CartItemState = 'ok' | 'backorder' | 'unavailable';

/** Outcome of one component (the article order, or one subscription) of a checkout. */
export type CheckoutComponentStatus = 'placed' | 'awaiting_confirmation' | 'backordered' | 'failed';

export type CheckoutComponentKind = 'article_order' | 'subscription';

/** How lines that already carry another promotion code are treated when a new code is applied. */
export type CartPromotionConflictResolution = 'keep_existing' | 'replace';

/**
 * Placeholder of a secret value of a plan line's configuration in API responses. Sent back unchanged on an update,
 * the stored value is kept.
 */
export const CART_SECRET_PLACEHOLDER = STORED_SECRET_PLACEHOLDER;

/** Upper bounds of one cart (all lines / plan lines among them). */
export const CART_MAX_LINES = 50;
export const CART_MAX_PLAN_LINES = 10;

/** Upper bound of the customer note. */
export const CART_CUSTOMER_NOTE_MAX_LENGTH = 2000;

// ---- Requests ----

export interface AddCartArticleItemDto {
  kind: 'article';
  articleId: string;
  quantity: number;
}

export interface AddCartPlanItemDto {
  kind: 'plan';
  planId: string;
  addonIds?: string[];
  addonConfigs?: Record<string, Record<string, string>>;
  requestedConfig?: Record<string, unknown>;
}

export type AddCartItemDto = AddCartArticleItemDto | AddCartPlanItemDto;

/** Article lines: `quantity`; plan lines: the configuration (all three replace the stored ones). */
export interface UpdateCartItemDto {
  quantity?: number;
  addonIds?: string[];
  addonConfigs?: Record<string, Record<string, string>>;
  requestedConfig?: Record<string, unknown>;
}

/** Checkout details shared by every component of the cart. */
export interface UpdateCartDto {
  /** Saved delivery address; null: the default delivery address. */
  deliveryAddressId?: string | null;
  customerNote?: string | null;
  /** The customer's references of the checkout; replaces the stored set when given. */
  customerReferences?: CustomerReferencesInput;
}

export interface ApplyCartPromotionCodeDto {
  code: string;
  conflictResolution?: CartPromotionConflictResolution;
}

export interface CheckoutCartDto {
  revision: number;
  acceptLegal: true;
  termsUrl?: string;
  privacyUrl?: string;
  /** Required when the cart holds a domain: registrations and transfers cannot be undone. */
  confirmDomainOrder?: boolean;
}

// ---- Responses ----

export interface CartArticleLine {
  articleId: string;
  articleNumber: string;
  name: string;
  unit: string;
  quantity: number;
  /** First shop picture (`GET /shop/articles/{articleId}/images/{imageId}`), null without pictures. */
  imageId: string | null;
  unitPriceNet: number | null;
  stockStatus: ShopStockStatus;
  /** Quantity that can be bought from stock right now. */
  availableQuantity?: number;
  /** Quantities beyond `availableQuantity` become a backorder. */
  allowsBackorder?: boolean;
  needsConfirmation: boolean;
}

export interface CartPlanLine {
  planId: string;
  planName: string;
  billingIntervalType: BillingIntervalType;
  billingIntervalValue: number;
  billInAdvance: boolean;
  addonIds: string[];
  addons: Array<{ id: string; name: string; periodPrice: number | null }>;
  /** Stored configuration; secret values are replaced by `CART_SECRET_PLACEHOLDER`. */
  requestedConfig: Record<string, unknown>;
  /** Add-on configurations; every value is the placeholder. */
  addonConfigs: Record<string, Record<string, string>>;
  needsConfirmation: boolean;
  /** The plan ships articles (needs the delivery address). */
  shipsGoods: boolean;
  stockStatus: ShopStockStatus;
  /** First period up to the next billing date, charged by the day; null when it costs the full period price. */
  firstPeriod?: { endsAt: string; days: number; fullDays: number; totalNet: number } | null;
  /** Cover picture of the plan (`articleId`: one of an included article), null without pictures. */
  image?: { id: string; articleId?: string } | null;
  /** Domain plans: the order needs `confirmDomainOrder`. */
  serviceKind?: ServiceKind;
  /** Setup fees of the plan and its add-ons (net), charged once. */
  setupNet?: number;
  /** Price per period (net) until `endsAt`, when it differs from the regular price afterwards. */
  firstRate?: { totalNet: number; endsAt: string } | null;
}

export interface CartItem {
  id: string;
  kind: CartItemKind;
  position: number;
  promotionCode: string | null;
  currency: string;
  article?: CartArticleLine;
  plan?: CartPlanLine;
  /** Net charged with the order (articles: the line; plans: the first period if billed in advance / one time). */
  dueNowNet: number | null;
  /** Setup fees (net) of a plan line, due with the order on top of `dueNowNet` and never discounted. */
  setupNet?: number;
  /** Plans: net per billing interval (incl. add-ons); null for articles and one-time plans. */
  recurringNet: number | null;
  /** Discount of the line's promotion code on `dueNowNet` (estimate). */
  discountNet: number;
  /** Plans: what the promotion gives on later periods, for display. */
  promotionSummary: string | null;
  /** Plans: the advantage of the line's code as values (localized by the console). */
  promotion?: {
    advantageType: string;
    amountNet?: number;
    currency?: string;
    days?: number;
    periods?: number;
    percent?: number;
  } | null;
  taxRate: number;
  state: CartItemState;
  /** Why the line cannot be ordered (state `unavailable`) or will be backordered. */
  issue: string | null;
}

export interface CartTotals {
  currency: string;
  subtotalNet: number;
  /** Setup fees in `subtotalNet`. */
  setupNet?: number;
  discountNet: number;
  /** Shipping charged with the order (taxed like the goods); 0 when free or not configured. */
  shippingNet?: number;
  /** Shipping is free (threshold reached) for every component that ships goods. */
  shippingFree?: boolean;
  taxBreakdown: Array<{ taxRate: number; taxAmount: number }>;
  taxTotal: number;
  totalGross: number;
  /** Tax note the invoices will print (reverse charge, ...), null for domestic VAT. */
  taxNote: string | null;
}

export interface Cart {
  id: string | null;
  revision: number;
  /** Number of lines (top bar counter). */
  count: number;
  deliveryAddressId: string | null;
  customerNote: string | null;
  /** The customer's references carried to every order of the checkout. */
  customerReferences?: CustomerReferences | null;
  /** A line ships goods: the checkout needs a delivery address. */
  requiresDeliveryAddress: boolean;
  items: CartItem[];
  /** Due with the order, per currency. */
  totals: CartTotals[];
  /** Every line is orderable (ok or backorder) and the cart is not empty. */
  canCheckout: boolean;
}

export interface CartSummary {
  revision: number;
  count: number;
}

export interface CartPromotionConflict {
  itemId: string;
  currentCode: string;
}

export interface ApplyCartPromotionCodeResponse {
  /** The code was assigned to at least one line. */
  applied: boolean;
  code: string;
  appliedItemIds: string[];
  /** Lines the code is eligible for that carry another code (returned without a resolution). */
  conflicts: CartPromotionConflict[];
  /** Eligible lines left without the code because the promotion's usage limits do not allow more redemptions. */
  limitedItemIds: string[];
  cart: Cart;
}

export interface CheckoutComponentResult {
  kind: CheckoutComponentKind;
  status: CheckoutComponentStatus;
  cartItemIds: string[];
  articleOrderId: string | null;
  articleOrderNumber: string | null;
  subscriptionId: string | null;
  subscriptionNumber: string | null;
  promotionCode: string | null;
  promotionLost: boolean;
  error: string | null;
}

export interface CheckoutResponse {
  checkoutId: string;
  components: CheckoutComponentResult[];
  cart: Cart;
}

/** Socket push `cartUpdated` (same user, every tab and device). */
export interface CartUpdatedPayload {
  revision: number;
  count: number;
}
