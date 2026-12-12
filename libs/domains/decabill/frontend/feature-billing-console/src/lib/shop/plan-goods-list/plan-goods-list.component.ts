import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import type { ShopPlanArticle } from '@forepath/decabill/frontend/data-access-billing-console';
import { FpcBadgeComponent } from '@forepath/shared/frontend/ui-components';

import { CartArticleThumbnailComponent } from '../../cart/cart-article-thumbnail/cart-article-thumbnail.component';
import { formatInventoryQuantity } from '../../inventory/inventory-labels';
import {
  getPlanArticleModeDescription,
  getPlanArticleModeLabel,
  getShopStockStatusBadgeTone,
  getShopStockStatusLabel,
} from '../shop-labels';

/**
 * Goods included in a plan (plan order wizard): one flat row per article with its picture, title, how it is handed
 * out, the quantity and the stock status. No article price: the plan's price covers the goods.
 */
@Component({
  selector: 'framework-plan-goods-list',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CartArticleThumbnailComponent, FpcBadgeComponent],
  styleUrl: './plan-goods-list.component.scss',
  templateUrl: './plan-goods-list.component.html',
})
export class PlanGoodsListComponent {
  readonly articles = input.required<ShopPlanArticle[]>();

  modeLabel(entry: ShopPlanArticle): string {
    return getPlanArticleModeLabel(entry.mode);
  }

  modeDescription(entry: ShopPlanArticle): string {
    return getPlanArticleModeDescription(entry.mode);
  }

  quantityLabel(entry: ShopPlanArticle): string {
    return formatInventoryQuantity(entry.quantity, entry.article.unit);
  }

  stockLabel(entry: ShopPlanArticle): string {
    return getShopStockStatusLabel(entry.article.stockStatus);
  }

  stockTone(entry: ShopPlanArticle): ReturnType<typeof getShopStockStatusBadgeTone> {
    return getShopStockStatusBadgeTone(entry.article.stockStatus);
  }
}
