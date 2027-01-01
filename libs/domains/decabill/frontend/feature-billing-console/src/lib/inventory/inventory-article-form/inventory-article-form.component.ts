import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  effect,
  inject,
  input,
  model,
  output,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import {
  INVENTORY_ARTICLE_UNITS,
  InventoryFacade,
  type InventoryArticle,
  type InventoryArticleInput,
  type InventoryCompartment,
  type InventoryTaxCategory,
  type OrderHandling,
  type ShopArticleHighlight,
  type ShopArticleSpecification,
  type InventoryMutation,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import {
  FpcAlertComponent,
  FpcButtonComponent,
  FpcFormControlComponent,
  FpcFormCheckComponent,
  FpcFormCheckGroupComponent,
  FpcFormFieldComponent,
  FpcInputGroupComponent,
  FpcListEditorComponent,
  FpcListEditorItemDirective,
  FpcModalComponent,
  FpcModalFooterDirective,
  FpcItemCardComponent,
  fpcListMove,
} from '@forepath/shared/frontend/ui-components';
import { watchMutationModalClose } from '@forepath/shared/frontend/util-modal-flow';
import { isValidGtin, normalizeGtin } from '@forepath/shared/shared/util-barcode';
import { normalizeCurrency } from '@forepath/shared/shared/util-currency';

import { BillingAdminSupplierSelectComponent } from '../../billing-admin-supplier-select/billing-admin-supplier-select.component';
import {
  CatalogCurrencyPricesComponent,
  catalogPriceRows,
  catalogPricesPayload,
  type CatalogPriceRow,
} from '../../shared/catalog-currency-prices/catalog-currency-prices.component';
import { CurrencySelectComponent } from '../../shared/currency-select/currency-select.component';
import { getOrderHandlingLabel } from '../../shop/shop-labels';
import { InventoryBarcodeComponent } from '../inventory-barcode/inventory-barcode.component';
import { InventoryCompartmentSelectComponent } from '../inventory-compartment-select/inventory-compartment-select.component';
import { inventoryUnitLabel } from '../inventory-labels';
import { type InventoryMutationKind, watchInventoryModalSuccess } from '../inventory-mutation-feedback';
import {
  InventorySerialInputComponent,
  type InventorySerialSelection,
} from '../inventory-serial-input/inventory-serial-input.component';
import {
  areShopHighlightsValid,
  areShopSpecificationsValid,
  isShopQuantity,
  SHOP_HIGHLIGHT_ICONS,
  SHOP_HIGHLIGHT_TEXT_MAX,
  SHOP_HIGHLIGHTS_MAX,
  SHOP_SPECIFICATION_LABEL_MAX,
  SHOP_SPECIFICATION_VALUE_MAX,
  SHOP_SPECIFICATIONS_MAX,
  shopHighlightsForSubmit,
  shopSpecificationsForSubmit,
} from '../inventory-shop.util';

interface ArticleForm {
  name: string;
  description: string;
  ean: string;
  unit: string;
  manufacturer: string;
  manufacturerPartNumber: string;
  supplierId: string;
  supplierArticleNumber: string;
  purchasePriceNet: number | null;
  salesPriceNet: number | null;
  currency: string;
  /** Explicit sales prices in other currencies (rows as typed). */
  prices: CatalogPriceRow[];
  taxCategory: InventoryTaxCategory;
  reorderPoint: number | null;
  reorderQuantity: number | null;
  weightKg: number | null;
  lengthCm: number | null;
  widthCm: number | null;
  heightCm: number | null;
  hsCode: string;
  countryOfOrigin: string;
  isActive: boolean;
  serialTracking: boolean;
  minimumStock: number | null;
  allowBackorders: boolean;
  shopEnabled: boolean;
  shopTitle: string;
  shopDescription: string;
  shopHighlights: ShopArticleHighlight[];
  shopSpecifications: ShopArticleSpecification[];
  shopMaxQuantityPerOrder: number | null;
  orderHandling: OrderHandling;
}

interface PlacementRow {
  compartment: InventoryCompartment | null;
  quantity: number | null;
  /** Serial-tracked articles: the units put away (quantity = their count). */
  serialText: string;
  serials: InventorySerialSelection;
}

const NO_SERIALS: InventorySerialSelection = { serialNumbers: [], tokens: [], valid: true };

/**
 * Create / edit an article. Creating can map the article to locations right away: quantity 0 maps the location,
 * a quantity puts new goods away (putaway document). Existing articles manage their locations on the detail page.
 */
@Component({
  selector: 'framework-inventory-article-form',
  standalone: true,
  imports: [
    FpcItemCardComponent,
    FormsModule,
    BillingAdminSupplierSelectComponent,
    CatalogCurrencyPricesComponent,
    CurrencySelectComponent,
    FpcAlertComponent,
    FpcButtonComponent,
    FpcFormCheckComponent,
    FpcFormCheckGroupComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcInputGroupComponent,
    FpcListEditorComponent,
    FpcListEditorItemDirective,
    FpcModalComponent,
    FpcModalFooterDirective,
    InventoryBarcodeComponent,
    InventoryCompartmentSelectComponent,
    InventorySerialInputComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './inventory-article-form.component.html',
})
export class InventoryArticleFormComponent {
  readonly open = model(false);
  /** Null creates a new article. */
  readonly article = input<InventoryArticle | null>(null);
  /** Fixed supplier (e.g. supplier profile): new articles get it and the supplier picker is hidden. */
  readonly presetSupplierId = input<string | null>(null);
  /** Emitted after a save from this form succeeded (the moment the form closes). */
  readonly saved = output<void>();

  private readonly facade = inject(InventoryFacade);
  private readonly notify = inject(NotifyService);
  private readonly destroyRef = inject(DestroyRef);

  readonly units = INVENTORY_ARTICLE_UNITS;
  readonly unitLabel = inventoryUnitLabel;
  readonly mutating = signal(false);
  readonly error = signal<string | null>(null);
  readonly placements = signal<PlacementRow[]>([]);

  form: ArticleForm = this.empty();
  /** A save from this form is in flight (other forms share the facade). */
  private submitted = false;

  readonly createTitle = $localize`:@@featureInventoryArticleForm-createTitle:New article`;
  readonly editTitle = $localize`:@@featureInventoryArticleForm-editTitle:Edit article`;
  readonly eanError = $localize`:@@featureInventoryArticleForm-eanInvalid:Not a valid EAN / GTIN (check digit).`;
  readonly minimumStockError = $localize`:@@featureShopAdmin-minimumStockInvalid:Enter 0 or more with at most three decimals.`;
  readonly maxQuantityError = $localize`:@@featureShopAdmin-maxQuantityInvalid:Enter more than 0 with at most three decimals.`;
  readonly shopPriceError = $localize`:@@featureShopAdmin-shopNeedsSalesPrice:Articles in the shop need a sales price.`;
  readonly highlightsError = $localize`:@@featureShopAdmin-highlightsInvalid:Every highlight needs an icon and a text.`;
  readonly specificationsError = $localize`:@@featureShopAdmin-specificationsInvalid:Every specification needs a label and a value.`;
  readonly highlightIcons = SHOP_HIGHLIGHT_ICONS;
  readonly highlightsMax = SHOP_HIGHLIGHTS_MAX;
  readonly specificationsMax = SHOP_SPECIFICATIONS_MAX;
  readonly highlightTextMax = SHOP_HIGHLIGHT_TEXT_MAX;
  readonly specificationLabelMax = SHOP_SPECIFICATION_LABEL_MAX;
  readonly specificationValueMax = SHOP_SPECIFICATION_VALUE_MAX;
  readonly emptyHighlights = $localize`:@@featureShopAdmin-noHighlights:No highlights yet.`;
  readonly emptySpecifications = $localize`:@@featureShopAdmin-noSpecifications:No specifications yet.`;
  readonly emptyLocations = $localize`:@@featureInventoryArticleForm-noLocations:No locations yet.`;
  private readonly highlightWord = $localize`:@@featureShopAdmin-highlightItem:Highlight`;
  private readonly specificationWord = $localize`:@@featureShopAdmin-specificationItem:Specification`;
  private readonly locationWord = $localize`:@@featureInventoryArticleForm-locationItem:Location`;
  readonly highlightItemLabel = (_row: ShopArticleHighlight, index: number): string =>
    `${this.highlightWord} ${index + 1}`;
  readonly specificationItemLabel = (row: ShopArticleSpecification, index: number): string =>
    row.label.trim() || `${this.specificationWord} ${index + 1}`;
  readonly locationItemLabel = (row: PlacementRow, index: number): string =>
    row.compartment ? `${row.compartment.warehouseCode} ${row.compartment.code}` : `${this.locationWord} ${index + 1}`;
  readonly orderHandlingOptions: ReadonlyArray<{ value: OrderHandling; label: string }> = (
    ['instant', 'confirmation'] as const
  ).map((value) => ({ value, label: getOrderHandlingLabel(value) }));

  /** Serial tracking only switches while the article has no stock and nothing is on loan. */
  serialTrackingLocked(): boolean {
    const article = this.article();

    return Boolean(article && (article.totalQuantity > 0 || article.lentQuantity > 0));
  }

  /** The write this component started last (names its success toast). */
  private lastMutationKind: InventoryMutationKind | null = null;

  constructor() {
    watchInventoryModalSuccess({
      loading$: this.facade.mutating$,
      error$: this.facade.mutationError$,
      open: this.open,
      kind: () => this.lastMutationKind,
      notify: this.notify,
      destroyRef: this.destroyRef,
    });
    watchMutationModalClose({
      loading$: this.facade.mutating$,
      error$: this.facade.mutationError$,
      open: this.open,
      destroyRef: this.destroyRef,
      onSuccess: () => {
        if (!this.submitted) return;

        this.submitted = false;
        this.saved.emit();
      },
    });
    this.facade.mutating$.pipe(takeUntilDestroyed()).subscribe((value) => this.mutating.set(value));
    this.facade.mutationError$.pipe(takeUntilDestroyed()).subscribe((value) => this.error.set(value));

    effect(() => {
      if (!this.open()) return;

      const article = this.article();

      untracked(() => {
        this.facade.clearError();
        this.submitted = false;
        this.form = article ? this.fromArticle(article) : this.empty();

        const presetSupplierId = this.presetSupplierId();

        if (!article && presetSupplierId) this.form.supplierId = presetSupplierId;

        this.placements.set([]);
      });
    });
  }

  /** The supplier picker is hidden while the supplier is fixed by {@link presetSupplierId}. */
  supplierLocked(): boolean {
    const presetSupplierId = this.presetSupplierId();
    const article = this.article();

    return Boolean(presetSupplierId) && (!article || article.supplierId === presetSupplierId);
  }

  minimumStockValid(): boolean {
    return isShopQuantity(this.form.minimumStock, 0);
  }

  maxQuantityValid(): boolean {
    return isShopQuantity(this.form.shopMaxQuantityPerOrder, 0.001);
  }

  /** The shop sells at the sales price: switching the shop on needs one. */
  shopPriceMissing(): boolean {
    const price = this.form.salesPriceNet;

    return this.form.shopEnabled && (price === null || (price as unknown) === '' || !Number.isFinite(Number(price)));
  }

  highlightsValid(): boolean {
    return areShopHighlightsValid(this.form.shopHighlights);
  }

  specificationsValid(): boolean {
    return areShopSpecificationsValid(this.form.shopSpecifications);
  }

  addHighlight(): void {
    if (this.form.shopHighlights.length >= SHOP_HIGHLIGHTS_MAX) return;

    this.form.shopHighlights = [...this.form.shopHighlights, { icon: SHOP_HIGHLIGHT_ICONS[0], text: '' }];
  }

  removeHighlight(index: number): void {
    this.form.shopHighlights = this.form.shopHighlights.filter((_, i) => i !== index);
  }

  moveHighlight(move: { from: number; to: number }): void {
    this.form.shopHighlights = fpcListMove(this.form.shopHighlights, move.from, move.to);
  }

  addSpecification(): void {
    if (this.form.shopSpecifications.length >= SHOP_SPECIFICATIONS_MAX) return;

    this.form.shopSpecifications = [...this.form.shopSpecifications, { label: '', value: '' }];
  }

  removeSpecification(index: number): void {
    this.form.shopSpecifications = this.form.shopSpecifications.filter((_, i) => i !== index);
  }

  moveSpecification(move: { from: number; to: number }): void {
    this.form.shopSpecifications = fpcListMove(this.form.shopSpecifications, move.from, move.to);
  }

  /** Icon keys offered in a highlight row (keeps a stored key that is not in the curated list). */
  highlightIconOptions(current: string): readonly string[] {
    return current && !SHOP_HIGHLIGHT_ICONS.includes(current)
      ? [current, ...SHOP_HIGHLIGHT_ICONS]
      : SHOP_HIGHLIGHT_ICONS;
  }

  eanValid(): boolean {
    const ean = normalizeGtin(this.form.ean);

    return !ean || isValidGtin(ean);
  }

  normalizedEan(): string {
    return normalizeGtin(this.form.ean);
  }

  addPlacement(): void {
    this.placements.update((rows) => [
      ...rows,
      { compartment: null, quantity: null, serialText: '', serials: NO_SERIALS },
    ]);
  }

  removePlacement(index: number): void {
    this.placements.update((rows) => rows.filter((_, i) => i !== index));
  }

  setPlacementCompartment(index: number, compartment: InventoryCompartment | null): void {
    this.placements.update((rows) => rows.map((row, i) => (i === index ? { ...row, compartment } : row)));
  }

  setPlacementQuantity(index: number, quantity: number | null): void {
    this.placements.update((rows) => rows.map((row, i) => (i === index ? { ...row, quantity } : row)));
  }

  setPlacementSerialText(index: number, serialText: string): void {
    this.placements.update((rows) => rows.map((row, i) => (i === index ? { ...row, serialText } : row)));
  }

  setPlacementSerials(index: number, serials: InventorySerialSelection): void {
    this.placements.update((rows) => rows.map((row, i) => (i === index ? { ...row, serials } : row)));
  }

  /** Serial numbers entered in more than one placement row. */
  duplicateSerials(): string[] {
    const seen = new Set<string>();
    const duplicates = new Set<string>();

    for (const row of this.placements()) {
      for (const serial of row.serials.serialNumbers) {
        if (seen.has(serial)) duplicates.add(serial);

        seen.add(serial);
      }
    }

    return [...duplicates];
  }

  canSubmit(): boolean {
    const compartmentIds = this.placements().map((row) => row.compartment?.id);

    return (
      Boolean(this.form.name.trim()) &&
      this.eanValid() &&
      this.minimumStockValid() &&
      this.maxQuantityValid() &&
      !this.shopPriceMissing() &&
      this.highlightsValid() &&
      this.specificationsValid() &&
      compartmentIds.every(Boolean) &&
      new Set(compartmentIds).size === compartmentIds.length &&
      this.placements().every((row) => row.quantity === null || Number(row.quantity) >= 0) &&
      (!this.form.serialTracking ||
        (this.placements().every((row) => row.serials.valid) && this.duplicateSerials().length === 0))
    );
  }

  submit(): void {
    if (!this.canSubmit()) return;

    const nullable = (value: string) => (value.trim() ? value.trim() : null);
    const number = (value: number | null) => (value === null || (value as unknown) === '' ? null : Number(value));
    const dto: InventoryArticleInput = {
      name: this.form.name.trim(),
      description: nullable(this.form.description),
      ean: nullable(this.normalizedEan()),
      unit: this.form.unit,
      manufacturer: nullable(this.form.manufacturer),
      manufacturerPartNumber: nullable(this.form.manufacturerPartNumber),
      supplierId: this.form.supplierId || null,
      supplierArticleNumber: nullable(this.form.supplierArticleNumber),
      purchasePriceNet: number(this.form.purchasePriceNet),
      salesPriceNet: number(this.form.salesPriceNet),
      currency: normalizeCurrency(this.form.currency),
      prices: catalogPricesPayload(this.form.prices, normalizeCurrency(this.form.currency)),
      taxCategory: this.form.taxCategory,
      reorderPoint: number(this.form.reorderPoint),
      reorderQuantity: number(this.form.reorderQuantity),
      weightKg: number(this.form.weightKg),
      lengthCm: number(this.form.lengthCm),
      widthCm: number(this.form.widthCm),
      heightCm: number(this.form.heightCm),
      hsCode: nullable(this.form.hsCode),
      countryOfOrigin: nullable(this.form.countryOfOrigin.toUpperCase()),
      isActive: this.form.isActive,
      serialTracking: this.form.serialTracking,
      minimumStock: number(this.form.minimumStock),
      allowBackorders: this.form.allowBackorders,
      shopEnabled: this.form.shopEnabled,
      shopTitle: nullable(this.form.shopTitle),
      shopDescription: nullable(this.form.shopDescription),
      shopHighlights: shopHighlightsForSubmit(this.form.shopHighlights),
      shopSpecifications: shopSpecificationsForSubmit(this.form.shopSpecifications),
      shopMaxQuantityPerOrder: number(this.form.shopMaxQuantityPerOrder),
      orderHandling: this.form.orderHandling,
    };
    const article = this.article();

    this.submitted = true;

    if (article) {
      this.mutate({ kind: 'saveArticle', id: article.id, dto });
    } else {
      dto.placements = this.placements().map((row) =>
        this.form.serialTracking
          ? {
              compartmentId: row.compartment!.id,
              quantity: row.serials.serialNumbers.length,
              ...(row.serials.tokens.length > 0 ? { serialNumbers: row.serials.tokens } : {}),
            }
          : { compartmentId: row.compartment!.id, quantity: Number(row.quantity ?? 0) },
      );
      this.mutate({ kind: 'saveArticle', dto });
    }
  }

  private empty(): ArticleForm {
    return {
      name: '',
      description: '',
      ean: '',
      unit: 'piece',
      manufacturer: '',
      manufacturerPartNumber: '',
      supplierId: '',
      supplierArticleNumber: '',
      purchasePriceNet: null,
      salesPriceNet: null,
      currency: 'EUR',
      prices: [],
      taxCategory: 'standard',
      reorderPoint: null,
      reorderQuantity: null,
      weightKg: null,
      lengthCm: null,
      widthCm: null,
      heightCm: null,
      hsCode: '',
      countryOfOrigin: '',
      isActive: true,
      serialTracking: false,
      minimumStock: null,
      allowBackorders: false,
      shopEnabled: false,
      shopTitle: '',
      shopDescription: '',
      shopHighlights: [],
      shopSpecifications: [],
      shopMaxQuantityPerOrder: null,
      orderHandling: 'instant',
    };
  }

  private fromArticle(article: InventoryArticle): ArticleForm {
    return {
      name: article.name,
      description: article.description ?? '',
      ean: article.ean ?? '',
      unit: article.unit,
      manufacturer: article.manufacturer ?? '',
      manufacturerPartNumber: article.manufacturerPartNumber ?? '',
      supplierId: article.supplierId ?? '',
      supplierArticleNumber: article.supplierArticleNumber ?? '',
      purchasePriceNet: article.purchasePriceNet,
      salesPriceNet: article.salesPriceNet,
      currency: article.currency,
      prices: catalogPriceRows(article.prices),
      taxCategory: article.taxCategory,
      reorderPoint: article.reorderPoint,
      reorderQuantity: article.reorderQuantity,
      weightKg: article.weightKg,
      lengthCm: article.lengthCm,
      widthCm: article.widthCm,
      heightCm: article.heightCm,
      hsCode: article.hsCode ?? '',
      countryOfOrigin: article.countryOfOrigin ?? '',
      isActive: article.isActive,
      serialTracking: article.serialTracking,
      minimumStock: article.minimumStock ?? null,
      allowBackorders: article.allowBackorders === true,
      shopEnabled: article.shopEnabled === true,
      shopTitle: article.shopTitle ?? '',
      shopDescription: article.shopDescription ?? '',
      shopHighlights: (article.shopHighlights ?? []).map((row) => ({ icon: row.icon, text: row.text })),
      shopSpecifications: (article.shopSpecifications ?? []).map((row) => ({ label: row.label, value: row.value })),
      shopMaxQuantityPerOrder: article.shopMaxQuantityPerOrder ?? null,
      orderHandling: article.orderHandling ?? 'instant',
    };
  }

  private mutate(mutation: InventoryMutation): void {
    this.lastMutationKind = mutation.kind;
    this.facade.mutate(mutation);
  }
}
