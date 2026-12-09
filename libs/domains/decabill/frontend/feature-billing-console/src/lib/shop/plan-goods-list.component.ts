import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import type { ShopPlanArticle } from '@forepath/decabill/frontend/data-access-billing-console';
import { FpcBadgeComponent } from '@forepath/shared/frontend/ui-components';

import { CartArticleThumbnailComponent } from '../cart/cart-article-thumbnail.component';
import { formatInventoryQuantity } from '../inventory/inventory-labels';

import {
  getPlanArticleModeDescription,
  getPlanArticleModeLabel,
  getShopStockStatusBadgeTone,
  getShopStockStatusLabel,
} from './shop-labels';

/**
 * Goods included in a plan (plan order wizard): one flat row per article with its picture, title, how it is handed
 * out, the quantity and the stock status. No article price: the plan's price covers the goods.
 */
@Component({
  selector: 'framework-plan-goods-list',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CartArticleThumbnailComponent, FpcBadgeComponent],
  styles: [
    ':host { display: block; }',
    '.plan-goods-list__row + .plan-goods-list__row { border-top: var(--bs-border-width) solid var(--bs-border-color); }',
    '.plan-goods-list__badges { display: inline-flex; flex-wrap: wrap; align-items: center; gap: 0.25rem; }',
  ],
  template: `
    <ul class="list-unstyled mb-0" data-testid="plan-goods-list">
      @for (entry of articles(); track entry.article.id) {
        <li class="plan-goods-list__row d-flex align-items-center gap-3 py-2" data-testid="plan-goods-row">
          <framework-cart-article-thumbnail
            [articleId]="entry.article.id"
            [imageId]="entry.article.images[0]?.id ?? null"
            [alt]="entry.article.title"
          />
          <div class="min-w-0 flex-grow-1 d-flex flex-column gap-1">
            <div class="fw-semibold text-truncate">{{ entry.article.title }}</div>
            <div class="plan-goods-list__badges">
              <fpc-badge tone="info" [title]="modeDescription(entry)">{{ modeLabel(entry) }}</fpc-badge>
              <fpc-badge tone="neutral">{{ quantityLabel(entry) }}</fpc-badge>
            </div>
          </div>
          <fpc-badge class="flex-shrink-0" [tone]="stockTone(entry)">{{ stockLabel(entry) }}</fpc-badge>
        </li>
      }
    </ul>
  `,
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
