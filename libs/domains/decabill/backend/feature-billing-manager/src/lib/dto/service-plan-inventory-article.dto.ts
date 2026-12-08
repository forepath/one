import { Type } from 'class-transformer';
import { IsIn, IsNumber, IsOptional, IsUUID, Max, Min } from 'class-validator';

import { INVENTORY_QUANTITY_MAX } from '../inventory/constants/inventory.constants';
import { SERVICE_PLAN_ARTICLE_MODES, ServicePlanArticleMode } from '../shop/constants/shop.constants';

/**
 * An article handed out with a plan: `per_period` (default) raises a withdrawal request per period invoice, `once` one
 * withdrawal request and `lending` one lending request when the subscription becomes active.
 */
export class ServicePlanInventoryArticleDto {
  @IsUUID('4', { message: 'articleId must be a valid UUID' })
  articleId!: string;

  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 3 }, { message: 'quantity must be a number with at most 3 decimals' })
  @Min(0.001, { message: 'quantity must be greater than zero' })
  @Max(INVENTORY_QUANTITY_MAX)
  quantity!: number;

  @IsOptional()
  @IsIn(SERVICE_PLAN_ARTICLE_MODES, { message: 'mode must be per_period, once or lending' })
  mode?: ServicePlanArticleMode;
}
