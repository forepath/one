import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';

import type { TaxCategory } from '../../constants/tax-category.constants';
import {
  CustomerReferencesField,
  CustomerReferencesInputDto,
  type CustomerReferencesResponseDto,
} from '../../dto/customer-reference.dto';
import {
  ARTICLE_ORDER_MAX_LINES,
  ARTICLE_ORDER_MAX_QUANTITY_PER_LINE,
  ArticleOrderStatus,
  type DeliveryAddressSnapshot,
  type OrderHandling,
  type ServicePlanArticleMode,
  type ShopArticleHighlight,
  type ShopArticleSpecification,
  type ShopStockStatus,
  type ArticleOrderWithdrawalPhase,
} from '../constants/shop.constants';

const trimToNull = ({ value }: { value: unknown }) => {
  if (typeof value !== 'string') {
    return value;
  }

  const trimmed = value.trim();

  return trimmed.length > 0 ? trimmed : null;
};

// ---- Shop catalog (customer) ----

export interface ShopArticleImageDto {
  id: string;
  altText: string | null;
  contentType: string;
}

/** Customer view of an article: shop presentation, price, coarse stock status (never quantities or costs). */
export interface ShopArticleResponseDto {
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
  images: ShopArticleImageDto[];
  /** Net unit price (null for plan articles that are not sold separately). */
  priceNet: number | null;
  currency: string;
  taxCategory: TaxCategory;
  maxQuantityPerOrder: number | null;
  orderHandling: OrderHandling;
  stockStatus: ShopStockStatus;
  /** Quantity that can be bought from stock right now (available above the minimum stock; 0 when none). */
  availableQuantity: number;
  /** Quantities beyond `availableQuantity` are accepted as a backorder. */
  allowsBackorder: boolean;
  /** Sold separately in the shop (plan articles can be presented without being for sale). */
  shopEnabled: boolean;
}

/** Catalog listing query: validated so a repeated parameter (an array) is rejected instead of being used as text. */
export class ListShopArticlesQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  @Max(100)
  limit?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  offset?: number;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  search?: string;
}

export interface ShopArticlesPageDto {
  items: ShopArticleResponseDto[];
  total: number;
}

/** Articles a plan hands out, for the plan order flow. */
export interface ShopPlanArticleDto {
  mode: ServicePlanArticleMode;
  quantity: number;
  article: ShopArticleResponseDto;
}

export interface ShopPlanArticlesResponseDto {
  planId: string;
  /** The plan ships goods: ordering needs a default delivery address. */
  requiresDeliveryAddress: boolean;
  stockStatus: ShopStockStatus;
  orderHandling: OrderHandling;
  articles: ShopPlanArticleDto[];
}

// ---- Article orders ----

export class ArticleOrderLineInputDto {
  @IsUUID('4')
  articleId!: string;

  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0.001)
  @Max(ARTICLE_ORDER_MAX_QUANTITY_PER_LINE)
  quantity!: number;
}

export class CreateArticleOrderDto {
  @IsArray()
  @ArrayMinSize(1, { message: 'At least one article is required' })
  @ArrayMaxSize(ARTICLE_ORDER_MAX_LINES)
  @ValidateNested({ each: true })
  @Type(() => ArticleOrderLineInputDto)
  lines!: ArticleOrderLineInputDto[];

  /** Saved delivery address of the customer (default: the default delivery address). */
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsUUID('4')
  deliveryAddressId?: string | null;

  /** Short articles become a backorder instead of rejecting the order (articles must allow backorders). */
  @IsOptional()
  @IsBoolean()
  autoBackorder?: boolean;

  @IsOptional()
  @Transform(trimToNull)
  @IsString()
  @MaxLength(2000)
  customerNote?: string | null;

  /** The customer's references of the order (purchase order number, ...), carried to the order's invoice. */
  @CustomerReferencesField()
  customerReferences?: CustomerReferencesInputDto;
}

/** Cart lines to price (same rules as an order, nothing is stored). */
export class PreviewArticleOrderDto {
  @IsArray()
  @ArrayMinSize(1, { message: 'At least one article is required' })
  @ArrayMaxSize(ARTICLE_ORDER_MAX_LINES)
  @ValidateNested({ each: true })
  @Type(() => ArticleOrderLineInputDto)
  lines!: ArticleOrderLineInputDto[];
}

export interface ArticleOrderPreviewDto {
  /** The caller's billing currency. */
  currency: string;
  lines: Array<{
    articleId: string;
    name: string;
    quantity: number;
    unitPriceNet: number;
    lineNet: number;
    taxRate: number;
    /** Stock status for the requested quantity (backorder: ordering needs `autoBackorder`). */
    stockStatus: ShopStockStatus;
  }>;
  subtotalNet: number;
  taxTotal: number;
  totalGross: number;
  taxBreakdown: Array<{ taxRate: number; taxAmount: number }>;
  /** Tax note the invoice will print (reverse charge, ...), null for domestic VAT. */
  taxNote: string | null;
}

export class DecideArticleOrderDto {
  @IsOptional()
  @Transform(trimToNull)
  @IsString()
  @MaxLength(2000)
  note?: string | null;
}

export const ARTICLE_ORDER_STATUS_VALUES = Object.values(ArticleOrderStatus);

export class ListArticleOrdersQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  @Max(100)
  limit?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  offset?: number;

  @IsOptional()
  @IsIn(ARTICLE_ORDER_STATUS_VALUES)
  status?: ArticleOrderStatus;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  search?: string;
}

/** Administration listing: additionally narrowed to one customer (the customer listing is always the caller's own). */
export class ListAdminArticleOrdersQueryDto extends ListArticleOrdersQueryDto {
  @IsOptional()
  @IsUUID('4')
  userId?: string;
}

export interface ArticleOrderLineResponseDto {
  id: string;
  position: number;
  articleId: string;
  articleNumber: string;
  name: string;
  unit: string;
  quantity: number;
  unitPriceNet: number;
  lineNet: number;
  taxCategory: TaxCategory;
  withdrawalRequestId: string | null;
  /** Line fulfilment: the withdrawal request status (pending / accepted = withdrawn / rejected / cancelled) or `shipped` once its shipment was dispatched. */
  fulfillmentStatus: string | null;
}

export interface ArticleOrderResponseDto {
  id: string;
  orderNumber: string;
  userId: string;
  customerEmail?: string | null;
  status: ArticleOrderStatus;
  deliveryAddress: DeliveryAddressSnapshot;
  currency: string;
  totalNet: number;
  /** Shipping charge (net) on the order's invoice; null: free or no shipping costs configured. */
  shippingNet: number | null;
  customerNote: string | null;
  /** The customer's references ("your reference"); null when none. */
  customerReferences: CustomerReferencesResponseDto | null;
  invoiceId: string | null;
  confirmedAt: string | null;
  decisionNote: string | null;
  backorderReason: string | null;
  closedAt: string | null;
  /** Statutory withdrawal (status `withdrawn`). */
  withdrawnAt: string | null;
  /** Whether the customer may withdraw now (before fulfilment started) and, if not, why. */
  withdrawalEligibility: ArticleOrderWithdrawalEligibilityDto;
  lines: ArticleOrderLineResponseDto[];
  createdAt: string;
  updatedAt: string;
}

export interface ArticleOrderWithdrawalEligibilityDto {
  canWithdraw: boolean;
  phase: ArticleOrderWithdrawalPhase;
  reason?: string;
}

/** What a withdrawal did with the order's invoice and payment. */
export interface ArticleOrderWithdrawalResultDto {
  /** `voided`: the unpaid invoice was voided; `credited`: credit note(s) issued (paid invoice); `none`: not invoiced. */
  invoiceOutcome: 'none' | 'discarded' | 'voided' | 'credited';
  refundGross?: number;
  creditNoteNumbers?: string[];
  paymentRefundStatus: 'not_applicable' | 'pending' | 'succeeded' | 'failed';
}

export interface ArticleOrderWithdrawResponseDto extends ArticleOrderResponseDto {
  withdrawalResult: ArticleOrderWithdrawalResultDto;
}

/** Administrator withdrawal on behalf of the customer (e.g. received by letter). */
export class WithdrawArticleOrderDto {
  @IsOptional()
  @Transform(trimToNull)
  @IsString()
  @MaxLength(2000)
  note?: string | null;
}

export interface ArticleOrdersPageDto {
  items: ArticleOrderResponseDto[];
  total: number;
}

export interface ArticleOrdersSummaryDto {
  total: number;
  open: number;
  pendingConfirmation: number;
  backordered: number;
}
