/** Shop and orders: shop articles, article orders, delivery addresses (customer and admin). */

import type { CustomerReferences, CustomerReferencesInput } from './customer-references.types';
import type { InventoryTaxCategory } from './inventory.types';

/** `confirmation`: orders wait for an administrator. */
export type OrderHandling = 'instant' | 'confirmation';

/** How a plan hands out an article: every period invoice, once on activation, or lent on activation. */
export type ServicePlanArticleMode = 'per_period' | 'once' | 'lending';

/** Coarse stock status shown to customers (never quantities). */
export type ShopStockStatus = 'in_stock' | 'backorder' | 'out_of_stock';

export type ArticleOrderStatus =
  | 'pending_confirmation'
  | 'backordered'
  | 'confirmed'
  | 'shipped'
  | 'partially_rejected'
  | 'declined'
  | 'cancelled'
  /** Statutory withdrawal by the customer before fulfilment started (terminal). */
  | 'withdrawn';

/** Withdrawal phase of an article order (`unfulfilled`: withdrawable; the others say why not). */
export type ArticleOrderWithdrawalPhase = 'unfulfilled' | 'fulfillment_started' | 'not_eligible';

/** Whether the customer may withdraw an article order now (until fulfilment started) and, if not, why. */
export interface ArticleOrderWithdrawalEligibility {
  canWithdraw: boolean;
  phase: ArticleOrderWithdrawalPhase;
  reason?: string;
}

/** What a withdrawal did with the order's invoice and payment. */
export interface ArticleOrderWithdrawalResult {
  /** `voided`: the unpaid invoice was voided; `credited`: credit note(s) issued (paid invoice); `none`: not invoiced. */
  invoiceOutcome: 'none' | 'discarded' | 'voided' | 'credited';
  refundGross?: number;
  creditNoteNumbers?: string[];
  paymentRefundStatus: 'not_applicable' | 'pending' | 'succeeded' | 'failed';
}

/** Fulfilment of an article order line (`accepted`: withdrawn, not shipped yet). */
export type ArticleOrderLineFulfillmentStatus = 'pending' | 'accepted' | 'shipped' | 'rejected' | 'cancelled';

export interface ShopArticleHighlight {
  icon: string;
  text: string;
}

export interface ShopArticleSpecification {
  label: string;
  value: string;
}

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

export interface DeliveryAddress extends DeliveryAddressSnapshot {
  id: string;
  label: string | null;
  isDefault: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface DeliveryAddressInput extends DeliveryAddressSnapshot {
  label?: string | null;
  isDefault?: boolean;
}

export interface DeliveryAddressesResponse {
  items: DeliveryAddress[];
  /** A default delivery address exists (required to order goods). */
  isComplete: boolean;
}

export interface ShopArticleImage {
  id: string;
  altText: string | null;
  contentType: string;
}

export interface ShopArticle {
  id: string;
  articleNumber: string;
  title: string;
  description: string | null;
  unit: string;
  ean: string | null;
  manufacturer: string | null;
  manufacturerPartNumber: string | null;
  weightKg: number | null;
  lengthCm: number | null;
  widthCm: number | null;
  heightCm: number | null;
  highlights: ShopArticleHighlight[];
  specifications: ShopArticleSpecification[];
  images: ShopArticleImage[];
  /** Net unit price (null for plan articles that are not sold separately). */
  priceNet: number | null;
  currency: string;
  taxCategory: InventoryTaxCategory;
  maxQuantityPerOrder: number | null;
  orderHandling: OrderHandling;
  stockStatus: ShopStockStatus;
  /** Quantity that can be bought from stock right now (available above the minimum stock). */
  availableQuantity?: number;
  /** Quantities beyond `availableQuantity` are accepted as a backorder. */
  allowsBackorder?: boolean;
  shopEnabled: boolean;
}

export interface ShopArticlesPage {
  items: ShopArticle[];
  total: number;
}

export interface ShopArticlesListParams {
  limit?: number;
  offset?: number;
  search?: string;
}

export interface ShopPlanArticle {
  mode: ServicePlanArticleMode;
  quantity: number;
  article: ShopArticle;
}

export interface ShopPlanArticles {
  planId: string;
  requiresDeliveryAddress: boolean;
  stockStatus: ShopStockStatus;
  orderHandling: OrderHandling;
  articles: ShopPlanArticle[];
}

export interface ArticleOrderLine {
  id: string;
  position: number;
  articleId: string;
  articleNumber: string;
  name: string;
  unit: string;
  quantity: number;
  unitPriceNet: number;
  lineNet: number;
  taxCategory: InventoryTaxCategory;
  withdrawalRequestId: string | null;
  /**
   * Fulfilment of the line: its withdrawal request (pending / accepted = withdrawn, not shipped yet / rejected /
   * cancelled) or `shipped` once the request is in a dispatched shipment.
   */
  fulfillmentStatus: ArticleOrderLineFulfillmentStatus | null;
}

export interface ArticleOrder {
  id: string;
  orderNumber: string;
  userId: string;
  /** Admin views only. */
  customerEmail?: string | null;
  status: ArticleOrderStatus;
  deliveryAddress: DeliveryAddressSnapshot;
  currency: string;
  totalNet: number;
  /** Shipping charge (net) on the order's invoice; null: free or no shipping costs configured. */
  shippingNet?: number | null;
  customerNote: string | null;
  /** The customer's references ("your reference"); null when none. */
  customerReferences?: CustomerReferences | null;
  invoiceId: string | null;
  confirmedAt: string | null;
  decisionNote: string | null;
  backorderReason: string | null;
  closedAt: string | null;
  /** Statutory withdrawal (status `withdrawn`). */
  withdrawnAt?: string | null;
  /** Missing on responses of older APIs: treated as not withdrawable. */
  withdrawalEligibility?: ArticleOrderWithdrawalEligibility | null;
  lines: ArticleOrderLine[];
  createdAt: string;
  updatedAt: string;
}

/** Response of a withdrawal (customer or administrator): the withdrawn order and what happened to its invoice. */
export interface ArticleOrderWithdrawResponse extends ArticleOrder {
  withdrawalResult: ArticleOrderWithdrawalResult;
}

export interface ArticleOrdersPage {
  items: ArticleOrder[];
  total: number;
}

export interface ArticleOrdersSummary {
  total: number;
  open: number;
  pendingConfirmation: number;
  backordered: number;
}

export interface ArticleOrdersListParams {
  limit?: number;
  offset?: number;
  status?: ArticleOrderStatus;
  search?: string;
}

/** Administration listing: optionally narrowed to one customer. */
export interface AdminArticleOrdersListParams extends ArticleOrdersListParams {
  /** Customer user id (UUID v4). */
  userId?: string;
}

export interface CreateArticleOrderDto {
  lines: Array<{ articleId: string; quantity: number }>;
  deliveryAddressId?: string | null;
  /** Short articles become a backorder (articles must allow backorders). */
  autoBackorder?: boolean;
  customerNote?: string | null;
  /** The customer's references (purchase order number, ...). */
  customerReferences?: CustomerReferencesInput;
}

/** Price breakdown of a cart (`POST /article-orders/preview`): the taxes the invoice will carry. */
export interface ArticleOrderPreview {
  currency: string;
  lines: Array<{
    articleId: string;
    name: string;
    quantity: number;
    unitPriceNet: number;
    lineNet: number;
    taxRate: number;
    /** Stock status for the requested quantity (backorder: the order needs the backorder option). */
    stockStatus: ShopStockStatus;
  }>;
  subtotalNet: number;
  taxTotal: number;
  totalGross: number;
  taxBreakdown: Array<{ taxRate: number; taxAmount: number }>;
  /** Tax note printed on the invoice (reverse charge, ...); null for domestic VAT. */
  taxNote: string | null;
}
