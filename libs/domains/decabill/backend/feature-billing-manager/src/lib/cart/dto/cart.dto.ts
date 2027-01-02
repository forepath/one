import type { ServiceKind } from '@forepath/decabill/backend/util-contributor-host';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  Equals,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  IsUrl,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
} from 'class-validator';

import {
  CustomerReferencesField,
  CustomerReferencesInputDto,
  type CustomerReferencesResponseDto,
} from '../../dto/customer-reference.dto';
import type { BillingIntervalType } from '../../entities/service-plan.entity';
import { ARTICLE_ORDER_MAX_QUANTITY_PER_LINE, type ShopStockStatus } from '../../shop/constants/shop.constants';
import {
  CART_CUSTOMER_NOTE_MAX_LENGTH,
  CartItemKind,
  type CheckoutComponentKind,
  type CheckoutComponentStatus,
} from '../constants/cart.constants';

function trimToNull({ value }: { value: unknown }): unknown {
  if (typeof value !== 'string') {
    return value;
  }

  const trimmed = value.trim();

  return trimmed === '' ? null : trimmed;
}

// ---- Requests ----

/**
 * Adds a line: a shop article (quantity; adding an article that is in the cart already adds to its quantity) or a
 * configured plan (validated like an order; every plan line becomes its own subscription).
 */
export class AddCartItemDto {
  @IsIn(Object.values(CartItemKind))
  kind!: CartItemKind;

  @ValidateIf((dto: AddCartItemDto) => dto.kind === CartItemKind.ARTICLE)
  @IsUUID('4')
  articleId?: string;

  @ValidateIf((dto: AddCartItemDto) => dto.kind === CartItemKind.ARTICLE)
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0.001)
  @Max(ARTICLE_ORDER_MAX_QUANTITY_PER_LINE)
  quantity?: number;

  @ValidateIf((dto: AddCartItemDto) => dto.kind === CartItemKind.PLAN)
  @IsUUID('4')
  planId?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @IsUUID('4', { each: true })
  addonIds?: string[];

  @IsOptional()
  @IsObject()
  addonConfigs?: Record<string, Record<string, string>>;

  @IsOptional()
  @IsObject()
  requestedConfig?: Record<string, unknown>;
}

/**
 * Changes a line: the quantity of an article line, or the configuration of a plan line (all three fields replace the
 * stored ones; secret values sent back as the placeholder keep the stored value).
 */
export class UpdateCartItemDto {
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0.001)
  @Max(ARTICLE_ORDER_MAX_QUANTITY_PER_LINE)
  quantity?: number;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @IsUUID('4', { each: true })
  addonIds?: string[];

  @IsOptional()
  @IsObject()
  addonConfigs?: Record<string, Record<string, string>>;

  @IsOptional()
  @IsObject()
  requestedConfig?: Record<string, unknown>;
}

/** Checkout details shared by every component of the cart. */
export class UpdateCartDto {
  /** Saved delivery address of the customer; null: the default delivery address. */
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsUUID('4')
  deliveryAddressId?: string | null;

  @IsOptional()
  @Transform(trimToNull)
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(CART_CUSTOMER_NOTE_MAX_LENGTH)
  customerNote?: string | null;

  /** The customer's references of the order (purchase order number, ...); replaced as a whole when given. */
  @CustomerReferencesField()
  customerReferences?: CustomerReferencesInputDto;
}

/**
 * Applies a promotion code to every line it is eligible for. Lines that carry another code are conflicts: without a
 * resolution nothing changes and the conflicts are returned; `keep_existing` applies the code to the free lines only,
 * `replace` also to the conflicting ones.
 */
export class ApplyCartPromotionCodeDto {
  @IsString()
  @MinLength(1)
  @MaxLength(64)
  code!: string;

  @IsOptional()
  @IsIn(['keep_existing', 'replace'])
  conflictResolution?: 'keep_existing' | 'replace';
}

export class CheckoutCartDto {
  /** Cart revision the customer saw; a cart that changed since is rejected (409). */
  @Type(() => Number)
  @IsInt()
  @Min(0)
  revision!: number;

  /** The customer accepted the terms and the privacy policy. */
  @IsBoolean()
  @Equals(true, { message: 'The terms and the privacy policy must be accepted' })
  acceptLegal!: boolean;

  /** Links of the documents as shown when ordering (recorded with the acceptance). */
  @IsOptional()
  @IsUrl({ require_tld: false, protocols: ['http', 'https'], require_protocol: true })
  @MaxLength(2048)
  termsUrl?: string;

  @IsOptional()
  @IsUrl({ require_tld: false, protocols: ['http', 'https'], require_protocol: true })
  @MaxLength(2048)
  privacyUrl?: string;

  /** Required when the cart holds a domain: registrations and transfers cannot be undone. */
  @IsOptional()
  @IsBoolean()
  confirmDomainOrder?: boolean;
}

// ---- Responses ----

/** Line status: orderable as is, orderable as a backorder, or blocked (must be changed or removed). */
export type CartItemState = 'ok' | 'backorder' | 'unavailable';

export interface CartArticleLineDto {
  articleId: string;
  articleNumber: string;
  name: string;
  unit: string;
  quantity: number;
  /** First shop picture (`GET /shop/articles/{articleId}/images/{imageId}`), null without pictures. */
  imageId: string | null;
  unitPriceNet: number | null;
  stockStatus: ShopStockStatus;
  /** Quantity that can be bought from stock right now (as in the shop catalog). */
  availableQuantity: number;
  /** Quantities beyond `availableQuantity` become a backorder. */
  allowsBackorder: boolean;
  needsConfirmation: boolean;
}

export interface CartPlanLineDto {
  planId: string;
  planName: string;
  billingIntervalType: BillingIntervalType;
  billingIntervalValue: number;
  billInAdvance: boolean;
  addonIds: string[];
  addons: Array<{ id: string; name: string; periodPrice: number | null }>;
  /** Stored configuration; secret values are replaced by `CART_SECRET_PLACEHOLDER`. */
  requestedConfig: Record<string, unknown>;
  /** Add-on configurations; every value is replaced by the placeholder (they may hold secrets). */
  addonConfigs: Record<string, Record<string, string>>;
  needsConfirmation: boolean;
  /** Domain plans: the order needs `confirmDomainOrder`. */
  serviceKind: ServiceKind;
  /** The plan ships articles (needs the delivery address). */
  shipsGoods: boolean;
  stockStatus: ShopStockStatus;
  /** First period up to the next billing date, charged by the day; null when it costs the full period price. */
  firstPeriod: { endsAt: string; days: number; fullDays: number; totalNet: number } | null;
  /** Setup fees of the plan and its add-ons (net), charged once. */
  setupNet: number;
  /** Price per period (net) until `endsAt`, when it differs from the regular price afterwards. */
  firstRate: { totalNet: number; endsAt: string } | null;
  /**
   * Cover picture of the plan (`GET /service-plans/{planId}/images/{id}/content`; with `articleId` one of an included
   * article: `GET /shop/articles/{articleId}/images/{id}`), null without pictures.
   */
  image?: { id: string; articleId?: string } | null;
}

export interface CartPromotionAdvantageDto {
  advantageType: string;
  amountNet?: number;
  currency?: string;
  days?: number;
  periods?: number;
  percent?: number;
}

export interface CartItemResponseDto {
  id: string;
  kind: CartItemKind;
  position: number;
  promotionCode: string | null;
  currency: string;
  article?: CartArticleLineDto;
  plan?: CartPlanLineDto;
  /** Net charged with the order (articles: the line; plans: the first period if billed in advance / one time). */
  dueNowNet: number | null;
  /** Setup fees (net) of a plan line, due with the order on top of `dueNowNet` and never discounted. */
  setupNet: number;
  /** Plans: net per billing interval (incl. add-ons); null for articles and one-time plans. */
  recurringNet: number | null;
  /** Discount of the line's promotion code on `dueNowNet` (estimate; the invoice applies it). */
  discountNet: number;
  /** Plans: what the promotion gives (English text; clients localize from `promotion`). */
  promotionSummary: string | null;
  /** Plans: the advantage of the line's code as values (clients format money, percent and plurals). */
  promotion: CartPromotionAdvantageDto | null;
  taxRate: number;
  state: CartItemState;
  /** Why the line cannot be ordered (state `unavailable`) or will be backordered. */
  issue: string | null;
}

export interface CartTotalsDto {
  currency: string;
  subtotalNet: number;
  discountNet: number;
  /** Shipping charged with the order (article order and plans that ship goods; taxed like the goods). */
  shippingNet: number;
  /** Shipping is free (threshold reached) for every component that ships goods. */
  shippingFree: boolean;
  taxBreakdown: Array<{ taxRate: number; taxAmount: number }>;
  taxTotal: number;
  totalGross: number;
  /** Tax note the invoices will print (reverse charge, ...), null for domestic VAT. */
  taxNote: string | null;
}

export interface CartResponseDto {
  id: string | null;
  revision: number;
  /** Number of lines (top bar counter). */
  count: number;
  deliveryAddressId: string | null;
  customerNote: string | null;
  /** The customer's references carried to every order of the checkout; null when none. */
  customerReferences: CustomerReferencesResponseDto | null;
  /** A line ships goods: the checkout needs a delivery address. */
  requiresDeliveryAddress: boolean;
  items: CartItemResponseDto[];
  /** Due with the order, per currency. */
  totals: CartTotalsDto[];
  /** Every line is orderable (ok or backorder) and the cart is not empty. */
  canCheckout: boolean;
}

export interface CartSummaryDto {
  revision: number;
  count: number;
}

export interface ApplyCartPromotionCodeResponseDto {
  /** The code was assigned to at least one line. */
  applied: boolean;
  code: string;
  appliedItemIds: string[];
  /** Lines the code is eligible for that carry another code (returned without a resolution). */
  conflicts: Array<{ itemId: string; currentCode: string }>;
  /** Eligible lines left without the code because the promotion's usage limits do not allow more redemptions. */
  limitedItemIds: string[];
  cart: CartResponseDto;
}

export interface CheckoutComponentResultDto {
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

export interface CheckoutResponseDto {
  checkoutId: string;
  components: CheckoutComponentResultDto[];
  cart: CartResponseDto;
}
