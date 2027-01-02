import { AsyncPipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  model,
  output,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { CartFacade, ShopFacade, type ShopArticle } from '@forepath/decabill/frontend/data-access-billing-console';
import { formatBillingMoney } from '@forepath/decabill/frontend/ui-billing-format';
import {
  FpcAlertComponent,
  FpcBadgeComponent,
  FpcButtonComponent,
  FpcEmptyStateComponent,
  FpcFormControlComponent,
  FpcModalComponent,
  FpcModalFooterDirective,
  FpcSearchFieldComponent,
  FpcSpinnerComponent,
  FpcItemCardComponent,
} from '@forepath/shared/frontend/ui-components';
import { numberInputValue } from '@forepath/shared/frontend/util-number-input';
import { debounceTime, distinctUntilChanged } from 'rxjs';

import { inventoryUnitLabel } from '../../inventory/inventory-labels';
import { ShippingPreviewComponent } from '../shipping-preview/shipping-preview.component';
import { ShopArticleCoverComponent } from '../shop-article-cover/shop-article-cover.component';
import { ShopArticleInfoComponent } from '../shop-article-info/shop-article-info.component';
import { getShopStockStatusBadgeTone, getShopStockStatusLabel } from '../shop-labels';
import {
  shopAvailableLabel,
  shopExceedsStockAsBackorder,
  shopMinimumQuantity,
  shopQuantityError,
  shopQuantityStep,
} from '../shop-quantity.util';

type ArticleOrderStep = 'catalog' | 'detail';

const CATALOG_PAGE_SIZE = 24;

/**
 * Webshop-like article selection (Orders, Article orders tab): catalog with search and cards, then the article detail
 * with the quantity. "Add to cart" puts the article into the persisted cart and opens the cart sidebar; delivery,
 * legal acceptance and the order itself happen on the checkout page.
 */
@Component({
  selector: 'framework-article-order-modal',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ShippingPreviewComponent,
    AsyncPipe,
    FpcAlertComponent,
    FpcBadgeComponent,
    FpcButtonComponent,
    FpcEmptyStateComponent,
    FpcFormControlComponent,
    FpcItemCardComponent,
    FpcModalComponent,
    FpcModalFooterDirective,
    FpcSearchFieldComponent,
    FpcSpinnerComponent,
    ShopArticleCoverComponent,
    ShopArticleInfoComponent,
  ],
  styleUrl: './article-order-modal.component.scss',
  templateUrl: './article-order-modal.component.html',
})
export class ArticleOrderModalComponent {
  private readonly shopFacade = inject(ShopFacade);
  private readonly cartFacade = inject(CartFacade);
  private readonly destroyRef = inject(DestroyRef);

  readonly open = model(false);
  /** Closed by the user (close button, Escape, backdrop); not after adding to the cart. */
  readonly closed = output<void>();

  readonly articles = toSignal(this.shopFacade.articles$, { initialValue: [] as ShopArticle[] });
  readonly articlesTotal = toSignal(this.shopFacade.articlesTotal$, { initialValue: 0 });
  readonly articlesLoading = toSignal(this.shopFacade.articlesLoading$, { initialValue: false });
  readonly articlesError$ = this.shopFacade.articlesError$;
  private readonly cartItems = toSignal(this.cartFacade.items$, { initialValue: [] });

  readonly step = signal<ArticleOrderStep>('catalog');
  readonly search = signal('');
  readonly catalogPage = signal(1);
  readonly selectedArticle = signal<ShopArticle | null>(null);
  readonly detailQuantity = signal('1');
  /** The goods cannot be shipped to the delivery address (adding them would give an unavailable cart line). */
  readonly shippingBlocked = signal(false);
  /** "Add to cart" is in flight (the modal closes once the line is saved). */
  readonly adding = signal(false);
  readonly addError = signal<string | null>(null);

  readonly searchPlaceholder = $localize`:@@featureShop-searchArticles:Search articles`;

  readonly catalogPageCount = computed(() => Math.max(1, Math.ceil(this.articlesTotal() / CATALOG_PAGE_SIZE)));

  /** Stable title like the plan order modal. */
  readonly modalTitle = $localize`:@@featureShop-orderArticlesTitle:Order articles`;

  constructor() {
    let wasOpen = false;

    effect(() => {
      const isOpen = this.open();

      untracked(() => {
        if (isOpen && !wasOpen) {
          this.onOpened();
        }

        wasOpen = isOpen;
      });
    });

    // Catalog search (debounced) and page → `GET /shop/articles?limit&offset&search`.
    toObservable(this.search)
      .pipe(debounceTime(300), distinctUntilChanged(), takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        if (this.catalogPage() !== 1) {
          this.catalogPage.set(1);
        }

        if (this.open()) {
          this.loadCatalog();
        }
      });

    this.cartFacade.addItemResult$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(({ error }) => {
      if (!this.adding()) {
        return;
      }

      this.adding.set(false);

      if (error) {
        this.addError.set(error);

        return;
      }

      this.open.set(false);
      this.cartFacade.open();
    });
  }

  // ---- Catalog ----

  goToCatalogPage(page: number): void {
    const next = Math.min(Math.max(1, page), this.catalogPageCount());

    if (next === this.catalogPage()) {
      return;
    }

    this.catalogPage.set(next);
    this.loadCatalog();
  }

  openArticle(article: ShopArticle): void {
    this.selectedArticle.set(article);
    this.detailQuantity.set(String(this.minimumQuantity(article)));
    this.addError.set(null);
    this.shippingBlocked.set(false);
    this.step.set('detail');
  }

  backToCatalog(): void {
    this.selectedArticle.set(null);
    this.addError.set(null);
    this.step.set('catalog');
  }

  stockLabel(article: ShopArticle): string {
    return getShopStockStatusLabel(article.stockStatus);
  }

  stockTone(article: ShopArticle): ReturnType<typeof getShopStockStatusBadgeTone> {
    return getShopStockStatusBadgeTone(article.stockStatus);
  }

  formatPrice(article: ShopArticle): string {
    return article.priceNet === null || article.priceNet === undefined
      ? '-'
      : formatBillingMoney(article.priceNet, article.currency);
  }

  perUnitLabel(article: ShopArticle): string {
    return $localize`:@@featureShop-pricePerUnitNet:net per ${inventoryUnitLabel(article.unit)}:unit:`;
  }

  isOrderable(article: ShopArticle): boolean {
    return article.stockStatus !== 'out_of_stock' && article.priceNet !== null && article.priceNet !== undefined;
  }

  quantityStep(article: ShopArticle): string {
    return shopQuantityStep(article.unit);
  }

  minimumQuantity(article: ShopArticle): number {
    return shopMinimumQuantity(article.unit);
  }

  /** Quantity of the article already in the cart (the per-order maximum covers the whole order). */
  cartQuantity(article: ShopArticle): number {
    return this.cartItems().find((item) => item.article?.articleId === article.id)?.article?.quantity ?? 0;
  }

  detailQuantityError(): string | null {
    const article = this.selectedArticle();

    return article
      ? shopQuantityError(
          article.unit,
          this.detailQuantity(),
          article.maxQuantityPerOrder,
          this.cartQuantity(article),
          article,
        )
      : null;
  }

  /** "12 pcs available" on the catalog cards (articles sold in the shop). */
  availableLabel(article: ShopArticle): string | null {
    return shopAvailableLabel(article, article.unit);
  }

  /** More than in stock of an article that allows backorders: the order becomes a backorder. */
  detailExceedsStock(): boolean {
    const article = this.selectedArticle();

    return (
      !!article &&
      article.stockStatus !== 'backorder' &&
      shopExceedsStockAsBackorder(article, this.detailQuantity(), this.cartQuantity(article))
    );
  }

  addSelectedToCart(): void {
    const article = this.selectedArticle();

    if (
      !article ||
      !this.isOrderable(article) ||
      this.detailQuantityError() !== null ||
      this.shippingBlocked() ||
      this.adding()
    ) {
      return;
    }

    this.addError.set(null);
    this.adding.set(true);
    this.cartFacade.addArticle(article.id, numberInputValue(this.detailQuantity()) ?? 0);
  }

  close(): void {
    this.open.set(false);
  }

  private onOpened(): void {
    this.step.set('catalog');
    this.selectedArticle.set(null);
    this.adding.set(false);
    this.addError.set(null);
    this.loadCatalog();
  }

  private loadCatalog(): void {
    const search = this.search().trim();

    this.shopFacade.loadArticles({
      limit: CATALOG_PAGE_SIZE,
      offset: (this.catalogPage() - 1) * CATALOG_PAGE_SIZE,
      search: search.length > 0 ? search : undefined,
    });
  }
}
