import { Type } from 'class-transformer';
import { IsIn, IsNumber, IsOptional, IsString, IsUUID, Max, MaxLength, Min } from 'class-validator';

/** Kinds of backorders the admin list combines. */
export const ADMIN_BACKORDER_KINDS = ['plan', 'article'] as const;
export type AdminBackorderKind = (typeof ADMIN_BACKORDER_KINDS)[number];

/** Open statuses: plan backorders (pending / retrying / fulfilling / failed) and backordered article orders. */
export const ADMIN_BACKORDER_STATUSES = ['pending', 'retrying', 'fulfilling', 'failed', 'backordered'] as const;
export type AdminBackorderStatus = (typeof ADMIN_BACKORDER_STATUSES)[number];

/** Listing query: validated so a repeated parameter (an array) is rejected instead of being used as text. */
export class ListAdminBackordersQueryDto {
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
  @IsIn(ADMIN_BACKORDER_KINDS)
  kind?: AdminBackorderKind;

  @IsOptional()
  @IsIn(ADMIN_BACKORDER_STATUSES)
  status?: AdminBackorderStatus;

  /** Only the backorders of this customer (user id). */
  @IsOptional()
  @IsUUID('4')
  userId?: string;

  /** Customer e-mail or name, plan name, article order number or article name. */
  @IsOptional()
  @IsString()
  @MaxLength(200)
  search?: string;
}

/** One open backorder: a plan backorder or a backordered article order. */
export interface AdminBackorderRowDto {
  kind: AdminBackorderKind;
  /** Backorder id (plan) or article order id (article). */
  id: string;
  /** Article order number (`ORD-…`); null for plan backorders. */
  number: string | null;
  userId: string;
  customerEmail: string | null;
  customerName: string | null;
  /** Plan name, or the first article of the order. */
  title: string;
  /** Articles in the order (1 for plan backorders). */
  itemCount: number;
  status: AdminBackorderStatus;
  /** Why it is still waiting (last failure / shortage); null when unknown. */
  reason: string | null;
  planId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AdminBackordersPageDto {
  items: AdminBackorderRowDto[];
  total: number;
}

export interface AdminBackordersSummaryDto {
  /** Plan backorders waiting (pending or being fulfilled). */
  planWaiting: number;
  /** Plan backorders whose last attempt could not fulfil them (retrying). */
  planRetrying: number;
  /** Plan backorders that failed for good. */
  planFailed: number;
  /** Article orders waiting for stock. */
  articleBackordered: number;
}
