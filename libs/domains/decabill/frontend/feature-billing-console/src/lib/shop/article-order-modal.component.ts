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
import { FormsModule } from '@angular/forms';
import {
  placeArticleOrderSuccess,
  ShopFacade,
  ShopService,
  type ArticleOrderPreview,
  type ArticleOrder,
  type ArticleOrderStatus,
  type CreateArticleOrderDto,
  type DeliveryAddress,
  type ShopArticle,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { ENVIRONMENT, type Environment } from '@forepath/decabill/frontend/util-configuration';
import {
  FpcAlertComponent,
  FpcBadgeComponent,
  FpcButtonComponent,
  FpcButtonGroupComponent,
  FpcEmptyStateComponent,
  FpcFormCheckComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcModalComponent,
  FpcModalFooterDirective,
  FpcSearchFieldComponent,
  FpcSpinnerComponent,
  FpcStepStripComponent,
  FpcStepStripDirective,
} from '@forepath/shared/frontend/ui-components';
import { catchError, debounceTime, distinctUntilChanged, finalize, map, of, switchMap, tap } from 'rxjs';

import { formatBillingMoney } from '../billing-format';
import { restoreUnderlyingBillingModal, swapToOverlayBillingModal, type BillingModalSwapState } from '../billing-modal';
import { formatInventoryQuantity, inventoryUnitLabel } from '../inventory/inventory-labels';
import { PricingTotalsSummaryComponent } from '../pricing-totals-summary/pricing-totals-summary.component';
import type { PricingTotalsLeadingRow, PricingTotalsSummary } from '../pricing-totals-summary/pricing-totals.util';

import { DeliveryAddressLinesComponent } from './delivery-address-lines.component';
import { DeliveryAddressesModalComponent } from './delivery-addresses-modal.component';
import { ShopArticleCoverComponent } from './shop-article-cover.component';
import { ShopArticleInfoComponent } from './shop-article-info.component';
import {
  getArticleOrderStatusBadgeTone,
  getArticleOrderStatusLabel,
  getShopStockStatusBadgeTone,
  getShopStockStatusLabel,
} from './shop-labels';

type ArticleOrderStep = 'catalog' | 'detail' | 'cart' | 'checkout' | 'success';

/** One cart line; the quantity stays the raw input text so a half-typed value does not jump. */
interface CartLine {
  article: ShopArticle;
  quantityInput: string;
}

/** Units counted in whole items (no fractions). */
const WHOLE_UNITS = new Set(['piece', 'pack', 'box', 'pallet', 'set']);
const CATALOG_PAGE_SIZE = 24;

function parseQuantity(value: string | number | null | undefined): number | null {
  const text = String(value ?? '')
    .trim()
    .replace(',', '.');

  if (!text) {
    return null;
  }

  const parsed = Number(text);

  return Number.isFinite(parsed) ? parsed : null;
}

/**
 * Webshop-like article order (Orders, Article orders tab): catalog with search and cards, article detail with
 * quantity, cart, checkout (delivery address, note, backorder consent, legal acceptance) and the success state with
 * the resulting order status. Emits `orderPlaced` after a successful order (the page reloads its lists).
 */
@Component({
  selector: 'framework-article-order-modal',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DeliveryAddressLinesComponent,
    AsyncPipe,
    FormsModule,
    DeliveryAddressesModalComponent,
    FpcAlertComponent,
    FpcBadgeComponent,
    FpcButtonComponent,
    FpcButtonGroupComponent,
    FpcEmptyStateComponent,
    FpcFormCheckComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcModalComponent,
    FpcModalFooterDirective,
    FpcSearchFieldComponent,
    FpcSpinnerComponent,
    FpcStepStripComponent,
    FpcStepStripDirective,
    PricingTotalsSummaryComponent,
    ShopArticleCoverComponent,
    ShopArticleInfoComponent,
  ],
  styleUrls: ['./article-order-modal.component.scss'],
  templateUrl: './article-order-modal.component.html',
})
export class ArticleOrderModalComponent {
  private readonly shopFacade = inject(ShopFacade);
  private readonly shopService = inject(ShopService);
  private readonly environment = inject<Environment>(ENVIRONMENT);
  private readonly destroyRef = inject(DestroyRef);

  readonly open = model(false);
  readonly orderPlaced = output<ArticleOrder>();

  readonly termsUrl = this.environment.cookieConsent.urls.terms;
  readonly privacyUrl = this.environment.cookieConsent.urls.privacyPolicy;

  readonly articles = toSignal(this.shopFacade.articles$, { initialValue: [] as ShopArticle[] });
  readonly articlesTotal = toSignal(this.shopFacade.articlesTotal$, { initialValue: 0 });
  readonly articlesLoading = toSignal(this.shopFacade.articlesLoading$, { initialValue: false });
  readonly articlesError$ = this.shopFacade.articlesError$;
  readonly placing = toSignal(this.shopFacade.placing$, { initialValue: false });
  readonly placeError$ = this.shopFacade.placeError$;
  readonly deliveryAddresses = toSignal(this.shopFacade.deliveryAddresses$, {
    initialValue: [] as DeliveryAddress[],
  });
  readonly deliveryAddressesComplete = toSignal(this.shopFacade.deliveryAddressesComplete$, { initialValue: false });

  readonly step = signal<ArticleOrderStep>('catalog');
  readonly search = signal('');
  readonly catalogPage = signal(1);
  readonly selectedArticle = signal<ShopArticle | null>(null);
  readonly detailQuantity = signal('1');
  readonly cart = signal<CartLine[]>([]);
  readonly placedOrder = signal<ArticleOrder | null>(null);
  readonly deliveryAddressesModalOpen = signal(false);

  readonly deliveryAddressId = signal('');
  customerNote = '';
  autoBackorder = true;
  acceptLegal = false;

  private readonly swapState: BillingModalSwapState = { suspended: false };
  private restoringFromSwap = false;

  readonly searchPlaceholder = $localize`:@@featureShop-searchArticles:Search articles`;

  readonly catalogPageCount = computed(() => Math.max(1, Math.ceil(this.articlesTotal() / CATALOG_PAGE_SIZE)));
  readonly cartCount = computed(() => this.cart().length);
  readonly cartCurrency = computed(() => this.cart()[0]?.article.currency ?? 'EUR');
  readonly cartTotalNet = computed(() =>
    this.cart().reduce((sum, line) => sum + (line.article.priceNet ?? 0) * (parseQuantity(line.quantityInput) ?? 0), 0),
  );
  readonly cartValid = computed(
    () => this.cart().length > 0 && this.cart().every((line) => this.lineQuantityError(line) === null),
  );
  /** Stock status per cart line: the preview's (for the requested quantity) when known, else the catalog's (one unit). */
  private readonly lineStockStatus = (line: CartLine) =>
    this.preview()?.lines.find((previewLine) => previewLine.articleId === line.article.id)?.stockStatus ??
    line.article.stockStatus;
  readonly cartHasBackorderArticles = computed(() =>
    this.cart().some((line) => this.lineStockStatus(line) === 'backorder'),
  );
  readonly cartHasOutOfStockArticles = computed(() =>
    this.cart().some((line) => this.lineStockStatus(line) === 'out_of_stock'),
  );
  readonly cartNeedsConfirmation = computed(() =>
    this.cart().some((line) => line.article.orderHandling === 'confirmation'),
  );
  /** Wizard steps (the article detail belongs to the first step; the success view has no stepper). */
  readonly wizardSteps = [
    { id: 'articles', label: $localize`:@@featureShop-stepArticles:Articles` },
    { id: 'cart', label: $localize`:@@featureShop-stepCart:Cart` },
    { id: 'checkout', label: $localize`:@@featureShop-stepCheckout:Delivery and checkout` },
  ] as const;
  readonly activeStepIndex = computed(() => {
    switch (this.step()) {
      case 'cart':
        return 1;
      case 'checkout':
        return 2;
      default:
        return 0;
    }
  });

  /** Price breakdown of the cart from `POST /article-orders/preview` (the taxes of the future invoice). */
  readonly preview = signal<ArticleOrderPreview | null>(null);
  readonly previewLoading = signal(false);
  readonly previewError = signal<string | null>(null);
  readonly previewTaxNote = computed(() => this.preview()?.taxNote ?? null);
  readonly pricingCurrency = computed(() => this.preview()?.currency ?? this.cartCurrency());
  readonly pricingSummary = computed<PricingTotalsSummary | null>(() => {
    const preview = this.preview();

    return preview && this.cartCount() > 0
      ? {
          subtotalNet: preview.subtotalNet,
          taxRows: preview.taxBreakdown.map((row) => ({ taxRate: row.taxRate, taxAmount: row.taxAmount })),
          totalGross: preview.totalGross,
        }
      : null;
  });
  /** The price column is shown only once the cart could be priced (hidden for an empty cart or a failed preview). */
  readonly showPricing = computed(() => this.pricingSummary() !== null && this.previewError() === null);
  readonly pricingLeadingRows = computed<PricingTotalsLeadingRow[]>(() =>
    (this.preview()?.lines ?? []).map((line, index, all) => ({
      label: `${formatInventoryQuantity(line.quantity)} x ${line.name}`,
      amount: line.lineNet,
      borderBottom: index === all.length - 1,
    })),
  );

  /** Stable title like the plan order modal (the stepper shows where the customer is). */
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

    // Addresses arrive after the modal opened (or change in the manager): keep a valid selection.
    effect(() => {
      this.deliveryAddresses();
      untracked(() => this.ensureDeliveryAddressSelection());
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

    // Cart changes (debounced) → price breakdown; invalid carts (quantities being typed) keep the last breakdown.
    toObservable(this.cart)
      .pipe(
        map((cart) =>
          cart.map((line) => ({ articleId: line.article.id, quantity: parseQuantity(line.quantityInput) ?? 0 })),
        ),
        debounceTime(300),
        distinctUntilChanged((a, b) => JSON.stringify(a) === JSON.stringify(b)),
        switchMap((lines) => {
          if (lines.length === 0) {
            this.preview.set(null);
            this.previewError.set(null);

            return of(null);
          }

          if (!this.cartValid()) {
            return of(null);
          }

          this.previewLoading.set(true);

          return this.shopService.previewArticleOrder({ lines }).pipe(
            tap((preview) => {
              this.preview.set(preview);
              this.previewError.set(null);
            }),
            catchError((error: { error?: { message?: string | string[] } }) => {
              const message = error?.error?.message;

              this.previewError.set(
                Array.isArray(message)
                  ? message.join(', ')
                  : (message ?? $localize`:@@featureShop-previewFailed:The price could not be calculated.`),
              );

              return of(null);
            }),
            // Also when switchMap drops this request for a newer cart state (no stuck spinner).
            finalize(() => this.previewLoading.set(false)),
          );
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe();

    this.shopFacade.orderPlaced$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((action) => {
      if (action.type !== placeArticleOrderSuccess.type || !this.open()) {
        return;
      }

      const order = (action as ReturnType<typeof placeArticleOrderSuccess>).order;

      this.placedOrder.set(order);
      this.cart.set([]);
      this.step.set('success');
      this.orderPlaced.emit(order);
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
    this.step.set('detail');
  }

  backToCatalog(): void {
    this.selectedArticle.set(null);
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

  isWholeUnit(article: ShopArticle): boolean {
    return WHOLE_UNITS.has(article.unit);
  }

  quantityStep(article: ShopArticle): string {
    return this.isWholeUnit(article) ? '1' : '0.001';
  }

  minimumQuantity(article: ShopArticle): number {
    return this.isWholeUnit(article) ? 1 : 0.001;
  }

  /** Quantity of the article already in the cart (the per-order maximum covers the whole order). */
  cartQuantity(article: ShopArticle): number {
    const line = this.cart().find((entry) => entry.article.id === article.id);

    return line ? (parseQuantity(line.quantityInput) ?? 0) : 0;
  }

  quantityError(article: ShopArticle, value: string, alreadyInCart = 0): string | null {
    const quantity = parseQuantity(value);

    if (quantity === null || quantity <= 0) {
      return $localize`:@@featureShop-quantityInvalid:Enter a quantity greater than zero.`;
    }

    if (this.isWholeUnit(article) && !Number.isInteger(quantity)) {
      return $localize`:@@featureShop-quantityWholeUnits:Enter whole units.`;
    }

    if (article.maxQuantityPerOrder !== null && article.maxQuantityPerOrder !== undefined) {
      if (quantity + alreadyInCart > article.maxQuantityPerOrder) {
        return $localize`:@@featureShop-quantityMax:At most ${formatInventoryQuantity(article.maxQuantityPerOrder, article.unit)}:quantity: per order.`;
      }
    }

    return null;
  }

  detailQuantityError(): string | null {
    const article = this.selectedArticle();

    return article ? this.quantityError(article, this.detailQuantity(), this.cartQuantity(article)) : null;
  }

  addSelectedToCart(): void {
    const article = this.selectedArticle();

    if (!article || !this.isOrderable(article) || this.detailQuantityError() !== null) {
      return;
    }

    const quantity = parseQuantity(this.detailQuantity()) ?? 0;

    this.cart.update((lines) => {
      const existing = lines.find((line) => line.article.id === article.id);

      if (existing) {
        const total = (parseQuantity(existing.quantityInput) ?? 0) + quantity;

        return lines.map((line) =>
          line.article.id === article.id ? { article, quantityInput: this.formatQuantityInput(total) } : line,
        );
      }

      return [...lines, { article, quantityInput: this.formatQuantityInput(quantity) }];
    });
    this.goToCart();
  }

  // ---- Cart ----

  goToCart(): void {
    this.step.set('cart');
  }

  setLineQuantity(articleId: string, value: string): void {
    this.cart.update((lines) =>
      lines.map((line) => (line.article.id === articleId ? { ...line, quantityInput: value } : line)),
    );
  }

  removeLine(articleId: string): void {
    this.cart.update((lines) => lines.filter((line) => line.article.id !== articleId));

    // An emptied cart goes back to the catalog so the customer can choose articles again.
    if (this.cart().length === 0 && this.step() === 'cart') {
      this.step.set('catalog');
    }
  }

  lineQuantityError(line: CartLine): string | null {
    return this.quantityError(line.article, line.quantityInput);
  }

  lineTotal(line: CartLine): string {
    return formatBillingMoney(
      (line.article.priceNet ?? 0) * (parseQuantity(line.quantityInput) ?? 0),
      line.article.currency,
    );
  }

  formatMoney(amount: number, currency: string): string {
    return formatBillingMoney(amount, currency);
  }

  goToCheckout(): void {
    if (!this.cartValid()) {
      return;
    }

    this.ensureDeliveryAddressSelection();
    this.step.set('checkout');
  }

  // ---- Checkout ----

  addressOptionLabel(address: DeliveryAddress): string {
    const title = address.label?.trim() || address.recipientName;
    const place = [address.postalCode, address.city].filter((part) => part?.trim()).join(' ');

    return place ? `${title} (${place})` : title;
  }

  selectedDeliveryAddress(): DeliveryAddress | null {
    return this.deliveryAddresses().find((address) => address.id === this.deliveryAddressId()) ?? null;
  }

  canPlaceOrder(): boolean {
    return (
      this.cartValid() &&
      !this.cartHasOutOfStockArticles() &&
      this.deliveryAddressesComplete() &&
      Boolean(this.deliveryAddressId()) &&
      this.acceptLegal &&
      !this.placing()
    );
  }

  placeOrder(): void {
    if (!this.canPlaceOrder()) {
      return;
    }

    const note = this.customerNote.trim();
    const dto: CreateArticleOrderDto = {
      lines: this.cart().map((line) => ({
        articleId: line.article.id,
        quantity: parseQuantity(line.quantityInput) ?? 0,
      })),
      deliveryAddressId: this.deliveryAddressId() || null,
      autoBackorder: this.cartHasBackorderArticles() ? this.autoBackorder : false,
      customerNote: note.length > 0 ? note : null,
    };

    this.shopFacade.placeOrder(dto);
  }

  openDeliveryAddresses(): void {
    swapToOverlayBillingModal({
      underlyingOpen: this.open,
      overlayOpen: this.deliveryAddressesModalOpen,
      swapState: this.swapState,
    });
  }

  onDeliveryAddressesClosed(): void {
    if (this.swapState.suspended) {
      this.restoringFromSwap = true;
    }

    restoreUnderlyingBillingModal({ underlyingOpen: this.open, swapState: this.swapState });
    this.ensureDeliveryAddressSelection();
  }

  // ---- Success ----

  placedOrderStatusLabel(status: ArticleOrderStatus): string {
    return getArticleOrderStatusLabel(status);
  }

  placedOrderStatusTone(status: ArticleOrderStatus): ReturnType<typeof getArticleOrderStatusBadgeTone> {
    return getArticleOrderStatusBadgeTone(status);
  }

  placedOrderMessage(status: ArticleOrderStatus): string {
    switch (status) {
      case 'pending_confirmation':
        return $localize`:@@featureShop-orderPlacedPendingConfirmation:The order awaits confirmation by the provider. The invoice follows once it is confirmed.`;
      case 'backordered':
        return $localize`:@@featureShop-orderPlacedBackordered:Some articles are not available right now. The order is backordered and placed automatically as soon as stock is available.`;
      default:
        return $localize`:@@featureShop-orderPlacedConfirmed:The order is confirmed. The invoice is issued and the articles are prepared for shipping.`;
    }
  }

  close(): void {
    this.open.set(false);
  }

  private onOpened(): void {
    if (this.restoringFromSwap) {
      this.restoringFromSwap = false;

      return;
    }

    this.shopFacade.clearPlacedOrder();
    this.shopFacade.loadDeliveryAddresses();

    if (this.step() === 'success') {
      this.placedOrder.set(null);
    }

    this.step.set('catalog');
    this.selectedArticle.set(null);
    this.acceptLegal = false;
    this.customerNote = '';
    this.autoBackorder = true;
    this.deliveryAddressId.set('');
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

  /** Keeps a valid selection: the default address (or the first) when nothing valid is chosen. */
  private ensureDeliveryAddressSelection(): void {
    const addresses = this.deliveryAddresses();

    if (addresses.some((address) => address.id === this.deliveryAddressId())) {
      return;
    }

    this.deliveryAddressId.set((addresses.find((address) => address.isDefault) ?? addresses[0])?.id ?? '');
  }

  private formatQuantityInput(quantity: number): string {
    return String(Math.round(quantity * 1000) / 1000);
  }
}
