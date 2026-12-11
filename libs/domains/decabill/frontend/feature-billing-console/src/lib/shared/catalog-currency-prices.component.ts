import { ChangeDetectionStrategy, Component, computed, inject, input, model } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import {
  AdminCatalogPricesService,
  RATE_PRICE_TARGET_TYPES,
  type CatalogCurrencyPrice,
  type CatalogPrice,
  type CatalogPricePreview,
  type CatalogPriceTargetType,
} from '@forepath/decabill/frontend/data-access-billing-console';
import {
  FpcBadgeComponent,
  FpcFormControlComponent,
  FpcListEditorComponent,
  FpcListEditorItemDirective,
} from '@forepath/shared/frontend/ui-components';
import { DEFAULT_CURRENCY, normalizeCurrency } from '@forepath/shared/shared/util-currency';
import { catchError, debounceTime, distinctUntilChanged, of, switchMap } from 'rxjs';

import { formatBillingMoney } from '../billing-format';

import { CurrencySelectComponent } from './currency-select.component';

/** One editor row: currency code and amount as typed (`fpc-form-control` emits strings). */
export interface CatalogPriceRow {
  currency: string;
  amount: string;
}

const UNIT_PRICE_TARGETS = new Set<CatalogPriceTargetType>([
  'meter',
  'service_plan_meter',
  'service_type_meter',
  'addon_meter',
  'project_travel_km',
]);

/** Editor rows of stored explicit prices. */
export function catalogPriceRows(prices: readonly CatalogPrice[] | null | undefined): CatalogPriceRow[] {
  return (prices ?? []).map((price) => ({ currency: price.currency, amount: String(price.amount) }));
}

/**
 * Explicit prices of the editor rows for a save payload: rows without a currency or amount are left out (those
 * currencies stay derived from the base price), the base currency (EUR by default) is never sent (the base price is
 * the item's own field), each currency once (the first row wins).
 */
export function catalogPricesPayload(
  rows: readonly CatalogPriceRow[] | null | undefined,
  baseCurrency: string = DEFAULT_CURRENCY,
): CatalogPrice[] {
  const out: CatalogPrice[] = [];
  const seen = new Set<string>();
  const base = normalizeCurrency(baseCurrency, DEFAULT_CURRENCY);

  for (const row of rows ?? []) {
    const currency = normalizeCurrency(row.currency, '');
    const text = String(row.amount ?? '')
      .trim()
      .replace(',', '.');
    const amount = Number(text);

    if (!currency || currency === base || seen.has(currency) || text === '' || !Number.isFinite(amount)) {
      continue;
    }

    seen.add(currency);
    out.push({ currency, amount });
  }

  return out;
}

/**
 * Editor rows of the currency prices of meter overrides (plan / service type / addon meters), per modal (`create` /
 * `edit`) and meter. Hands out the same array per key so the editor binding stays stable; `reset` after reloading
 * the attached meters takes the stored prices again.
 */
export class MeterOverridePriceRows {
  private readonly rows = new Map<string, CatalogPriceRow[]>();

  get(mode: string, meter: { meterId: string; prices?: readonly CatalogPrice[] | null }): CatalogPriceRow[] {
    const key = `${mode}:${meter.meterId}`;
    let rows = this.rows.get(key);

    if (!rows) {
      rows = catalogPriceRows(meter.prices);
      this.rows.set(key, rows);
    }

    return rows;
  }

  set(mode: string, meterId: string, rows: CatalogPriceRow[]): void {
    this.rows.set(`${mode}:${meterId}`, rows);
  }

  /** Forgets the rows of one modal (or all). */
  reset(mode?: string): void {
    for (const key of [...this.rows.keys()]) {
      if (!mode || key.startsWith(`${mode}:`)) {
        this.rows.delete(key);
      }
    }
  }

  /**
   * Prices for the save payload: only with an own unit price (without one the API removes the override prices);
   * `undefined` keeps the stored prices when the rows were never shown.
   */
  payload(mode: string, meterId: string, hasOverride: boolean): CatalogPrice[] | undefined {
    const rows = this.rows.get(`${mode}:${meterId}`);

    if (!hasOverride || !rows) {
      return undefined;
    }

    return catalogPricesPayload(rows);
  }
}

interface PreviewRequest {
  targetType: CatalogPriceTargetType;
  eurAmount: number | null;
  currencies: string[];
}

/**
 * "Prices in other currencies" of a catalog item (plan customer price, addon base price, meter unit price, meter
 * override, fixed promotion amount): rows of currency + amount with add / remove (`[(rows)]`). Currencies without an
 * explicit price are derived from the EUR price at today's ECB rate; the component shows that derived price as a
 * read-only hint for rows without an amount and for the currencies in use by the tenant (customer currencies). The
 * base currency (`baseCurrency`, EUR by default) is the item's own price and cannot be chosen; every currency once.
 * With a base other than EUR the derived preview is skipped (it converts from EUR only).
 */
@Component({
  selector: 'framework-catalog-currency-prices',
  standalone: true,
  imports: [
    CurrencySelectComponent,
    FpcBadgeComponent,
    FpcFormControlComponent,
    FpcListEditorComponent,
    FpcListEditorItemDirective,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <fpc-list-editor
      layout="inline"
      [reorderable]="false"
      [disabled]="disabled()"
      [label]="isRate() ? rateLabel : label"
      [hint]="hint()"
      [addLabel]="addLabel"
      [emptyText]="emptyText()"
      [labels]="editorLabels"
      [itemLabel]="rowLabel"
      [newItem]="newRow"
      [items]="rows()"
      (itemsChange)="rows.set(asRows($event))"
      data-testid="catalog-currency-prices"
    >
      <ng-template fpcListEditorItem let-index="index">
        @let row = rowAt(index);
        <div class="d-flex flex-column flex-grow-1 gap-1">
          <div class="d-flex flex-wrap gap-2">
            <framework-currency-select
              class="flex-grow-1"
              [inputId]="idPrefix() + 'Currency' + index"
              [currency]="row.currency"
              (currencyChange)="setCurrency(index, $event)"
              [excludeCodes]="excludedFor(index)"
              [disabled]="disabled()"
              [ariaLabel]="currencyLabel"
            />
            <fpc-form-control
              class="catalog-currency-prices__amount"
              inputType="number"
              min="0"
              [step]="step()"
              [controlId]="idPrefix() + 'Amount' + index"
              [name]="idPrefix() + 'Amount' + index"
              [value]="row.amount"
              (valueChange)="setAmount(index, $event)"
              [disabled]="disabled()"
              [ariaLabel]="amountLabel"
              [placeholder]="derivedPlaceholder(row.currency)"
              data-testid="catalog-currency-price-amount"
            />
          </div>
          @if (rowHint(row); as text) {
            <span class="form-text mt-0" data-testid="catalog-currency-price-derived">{{ text }}</span>
          }
        </div>
      </ng-template>
    </fpc-list-editor>
    @if (derivedOnly().length > 0) {
      <div class="mt-2" data-testid="catalog-currency-prices-derived-list">
        <span class="form-text d-block mt-0 mb-1" i18n="@@featureCatalogPrices-derivedList"
          >Derived from EUR at today's ECB rate:</span
        >
        <div class="d-flex flex-wrap gap-1">
          @for (price of derivedOnly(); track price.currency) {
            <fpc-badge
              [tone]="price.amount === null ? 'warning' : 'neutral'"
              data-testid="catalog-currency-price-badge"
              >{{ badgeText(price) }}</fpc-badge
            >
          }
        </div>
      </div>
    }
  `,
  styles: [
    `
      .catalog-currency-prices__amount {
        max-width: 12rem;
      }
    `,
  ],
})
export class CatalogCurrencyPricesComponent {
  private readonly service = inject(AdminCatalogPricesService);

  /** Explicit prices being edited (two-way). */
  readonly rows = model<CatalogPriceRow[]>([]);
  readonly targetType = input.required<CatalogPriceTargetType>();
  /** Current EUR price of the item (as typed); no derived prices without one. */
  readonly eurAmount = input<number | string | null | undefined>(null);
  readonly idPrefix = input('catalogPrices');
  readonly disabled = input(false);
  /** Currency of the item's own price; excluded from the rows. Not EUR: no derived preview (it converts from EUR). */
  readonly baseCurrency = input<string | null | undefined>(DEFAULT_CURRENCY);

  readonly base = computed(() => normalizeCurrency(this.baseCurrency() ?? '', DEFAULT_CURRENCY));
  private readonly baseIsEur = computed(() => this.base() === DEFAULT_CURRENCY);

  /** Project and employee rates: rate wording, no catalog preview (rates are converted at the day of use). */
  readonly isRate = computed(() => RATE_PRICE_TARGET_TYPES.has(this.targetType()));

  readonly label = $localize`:@@featureCatalogPrices-label:Prices in other currencies`;
  readonly rateLabel = $localize`:@@featureCatalogPrices-rateLabel:Rates in other currencies`;
  readonly hint = computed(() => {
    const base = this.base();

    if (this.isRate()) {
      return $localize`:@@featureCatalogPrices-rateHint:Optional. Currencies without a rate here are converted from the ${base}:base: rate at the ECB rate of the day it applies.`;
    }

    return this.baseIsEur()
      ? $localize`:@@featureCatalogPrices-hint:Optional. Currencies without a price here are derived from the EUR price at today's ECB rate.`
      : $localize`:@@featureCatalogPrices-hintBase:Optional. Currencies without a price here are converted from the ${base}:base: price at today's ECB rate.`;
  });
  readonly addLabel = $localize`:@@featureCatalogPrices-add:Add currency`;
  readonly emptyText = computed(() => {
    const base = this.base();

    if (this.isRate()) {
      return $localize`:@@featureCatalogPrices-rateEmpty:No rates in other currencies: all currencies are converted from ${base}:base:.`;
    }

    return this.baseIsEur()
      ? $localize`:@@featureCatalogPrices-empty:No prices in other currencies: all currencies are derived from EUR.`
      : $localize`:@@featureCatalogPrices-emptyBase:No prices in other currencies: all currencies are converted from ${base}:base:.`;
  });
  readonly currencyLabel = $localize`:@@featureCatalogPrices-currency:Currency`;
  readonly amountLabel = $localize`:@@featureCatalogPrices-amount:Amount (net)`;
  readonly editorLabels = {
    remove: $localize`:@@featureCatalogPrices-remove:Remove {label}`,
    added: $localize`:@@featureCatalogPrices-added:{label} added`,
    removed: $localize`:@@featureCatalogPrices-removed:{label} removed`,
  };

  readonly newRow = (): CatalogPriceRow => ({ currency: '', amount: '' });
  readonly rowLabel = (row: CatalogPriceRow, index: number): string =>
    normalizeCurrency(row.currency, '') || `#${index + 1}`;

  readonly isUnitPrice = computed(() => UNIT_PRICE_TARGETS.has(this.targetType()));
  readonly step = computed(() => (this.isUnitPrice() ? '0.0001' : '0.01'));

  /** EUR amount for the preview; null (no preview, no derived hints) without one or with a base other than EUR. */
  private readonly numericEurAmount = computed(() => {
    if (!this.baseIsEur() || this.isRate()) {
      return null;
    }

    const raw = this.eurAmount();
    const text = raw === null || raw === undefined ? '' : String(raw).trim();
    const value = Number(text);

    return text !== '' && Number.isFinite(value) && value >= 0 ? value : null;
  });

  private readonly request = computed<PreviewRequest>(() => ({
    targetType: this.targetType(),
    eurAmount: this.numericEurAmount(),
    currencies: [
      ...new Set(
        this.rows()
          .map((row) => normalizeCurrency(row.currency, ''))
          .filter(Boolean),
      ),
    ].sort(),
  }));

  private readonly preview = toSignal(
    toObservable(this.request).pipe(
      debounceTime(300),
      distinctUntilChanged((a, b) => JSON.stringify(a) === JSON.stringify(b)),
      switchMap((request) =>
        request.eurAmount === null
          ? of(null)
          : this.service
              .preview({
                targetType: request.targetType,
                eurAmount: request.eurAmount,
                currencies: request.currencies,
              })
              .pipe(catchError(() => of<CatalogPricePreview | null>(null))),
      ),
    ),
    { initialValue: null },
  );

  /** Derived (or unavailable) price per currency: the preview has no target, so nothing in it is explicit. */
  private readonly derivedByCurrency = computed(() => {
    const out = new Map<string, CatalogCurrencyPrice>();

    if (!this.baseIsEur()) {
      return out;
    }

    for (const item of this.preview()?.items ?? []) {
      if (item.source !== 'explicit') {
        out.set(item.currency, item);
      }
    }

    return out;
  });

  /** Currencies in use without an editor row: shown as read-only derived prices. */
  readonly derivedOnly = computed(() => {
    const listed = new Set(this.rows().map((row) => normalizeCurrency(row.currency, '')));

    return [...this.derivedByCurrency().values()].filter((price) => !listed.has(price.currency));
  });

  asRows(items: readonly CatalogPriceRow[]): CatalogPriceRow[] {
    return [...items];
  }

  rowAt(index: number): CatalogPriceRow {
    return this.rows()[index] ?? { currency: '', amount: '' };
  }

  setCurrency(index: number, currency: string): void {
    this.rows.update((rows) => rows.map((row, i) => (i === index ? { ...row, currency } : row)));
  }

  setAmount(index: number, amount: string): void {
    this.rows.update((rows) => rows.map((row, i) => (i === index ? { ...row, amount } : row)));
  }

  /** The base currency and the currencies of the other rows cannot be chosen. */
  excludedFor(index: number): string[] {
    return [
      this.base(),
      ...this.rows()
        .filter((_, i) => i !== index)
        .map((row) => normalizeCurrency(row.currency, ''))
        .filter(Boolean),
    ];
  }

  private money(amount: number, currency: string): string {
    return formatBillingMoney(amount, currency, { unitPrice: this.isUnitPrice() });
  }

  /** Amount placeholder: the derived price, so an empty field shows what applies. */
  derivedPlaceholder(currency: string): string | null {
    const derived = this.derivedByCurrency().get(normalizeCurrency(currency, ''));

    return derived?.amount !== null && derived?.amount !== undefined ? String(derived.amount) : null;
  }

  /** Read-only hint for a row without an amount: the derived price, or that no exchange rate exists yet. */
  rowHint(row: CatalogPriceRow): string | null {
    const currency = normalizeCurrency(row.currency, '');

    if (!currency || String(row.amount ?? '').trim() !== '' || this.numericEurAmount() === null) {
      return null;
    }

    const derived = this.derivedByCurrency().get(currency);

    if (!derived) {
      return null;
    }

    if (derived.amount === null) {
      return $localize`:@@featureCatalogPrices-noRate:No exchange rate for ${currency}:currency: yet: enter a price or wait for the next ECB rate.`;
    }

    return $localize`:@@featureCatalogPrices-derivedRow:Without a price here: ${this.money(derived.amount, currency)}:amount: (derived from EUR at today's ECB rate)`;
  }

  badgeText(price: CatalogCurrencyPrice): string {
    if (price.amount === null) {
      return $localize`:@@featureCatalogPrices-badgeNoRate:${price.currency}:currency: no exchange rate`;
    }

    return this.money(price.amount, price.currency);
  }
}
