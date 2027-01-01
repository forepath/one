import { CommonModule } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  OnInit,
  computed,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import {
  AdminExchangeRatesService,
  type ExchangeRate,
  type ExchangeRateListParams,
  type ExchangeRatesOverview,
  type ExchangeRatesPage,
  normalizeAccountingError,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { billingLocale, formatBillingDate } from '@forepath/decabill/frontend/ui-billing-format';
import { dbCopyIdItem } from '@forepath/decabill/frontend/ui-texts';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import {
  FpcAlertComponent,
  FpcBadgeComponent,
  FpcButtonComponent,
  fpcCopyText,
  FpcDataTableComponent,
  FpcEmptyStateComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcModalComponent,
  FpcModalFooterDirective,
  FpcPageHeaderComponent,
  FpcSummaryBarComponent,
  FpcSummaryCardComponent,
  FpcTableCellDirective,
  type FpcMenuItem,
  type FpcTableColumn,
  FpcItemCardComponent,
} from '@forepath/shared/frontend/ui-components';
import { hideModal, showModal } from '@forepath/shared/frontend/util-modal-flow';
import { isKnownCurrency, normalizeCurrency } from '@forepath/shared/shared/util-currency';
import type { Subscription } from 'rxjs';

import { accountingToday } from '../accounting/accounting-ui';
import { knownCurrencyOptions } from '../shared/currency-options';
import { CurrencySelectComponent } from '../shared/currency-select/currency-select.component';
import { dbServerPaging } from '../shared/server-paging';

interface RateFilters {
  currency?: string;
  from?: string;
  to?: string;
}

export interface ExchangeRateForm {
  currency: string;
  rateDate: string;
  rate: number | string | null;
}

/**
 * Search of the rate list: the text itself (code, source, date) plus the codes whose localized currency name contains
 * it ("dollar" also finds USD, AUD, CAD …).
 */
export function exchangeRateSearch(search: string | undefined): { search?: string; searchCodes?: string[] } {
  const term = search?.trim();

  if (!term) return {};

  const lower = term.toLocaleLowerCase();
  const searchCodes =
    term.length >= 3
      ? knownCurrencyOptions()
          .filter((option) => option.name.toLocaleLowerCase().includes(lower))
          .map((option) => option.code)
          .slice(0, 60)
      : [];

  return searchCodes.length > 0 ? { search: term, searchCodes } : { search: term };
}

/** Rate per 1 EUR with up to six decimals (ECB rates have at most four significant decimals). */
export function formatExchangeRate(value: number | string | null | undefined): string {
  const n = typeof value === 'string' ? Number(value) : value;

  if (n === null || n === undefined || !Number.isFinite(n)) return '-';

  return new Intl.NumberFormat(billingLocale(), { minimumFractionDigits: 4, maximumFractionDigits: 6 }).format(n);
}

/** Valid manual rate: known currency other than EUR, a date and a positive rate. */
export function exchangeRateFormValid(form: ExchangeRateForm): boolean {
  const currency = normalizeCurrency(form.currency, '');

  return isKnownCurrency(currency) && currency !== 'EUR' && !!form.rateDate && Number(form.rate) > 0;
}

/**
 * Exchange rates without accounting: currency status of the tenant (functional currency, currencies in use, missing
 * current rates, latest ECB date) above the server-paged, installation-wide rate table. Setting a manual rate and
 * fetching ECB rates are offered only when the overview says the tenant may change rates (`canEdit`).
 */
@Component({
  selector: 'framework-exchange-rates-page',
  standalone: true,
  imports: [
    CommonModule,
    CurrencySelectComponent,
    FormsModule,
    FpcAlertComponent,
    FpcBadgeComponent,
    FpcButtonComponent,
    FpcDataTableComponent,
    FpcEmptyStateComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcItemCardComponent,
    FpcModalComponent,
    FpcModalFooterDirective,
    FpcPageHeaderComponent,
    FpcSummaryBarComponent,
    FpcSummaryCardComponent,
    FpcTableCellDirective,
  ],
  templateUrl: './exchange-rates-page.component.html',
  styleUrl: './exchange-rates-page.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ExchangeRatesPageComponent implements OnInit {
  private readonly service = inject(AdminExchangeRatesService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly notify = inject(NotifyService);

  readonly pageTitle = $localize`:@@featureExchangeRates-title:Exchange rates`;
  readonly searchPlaceholder = $localize`:@@featureExchangeRates-searchPlaceholder:Search currency, source or date`;
  readonly functionalLabel = $localize`:@@featureExchangeRates-summaryFunctional:Functional currency`;
  readonly inUseLabel = $localize`:@@featureExchangeRates-summaryInUse:Foreign currencies in use`;
  readonly missingLabel = $localize`:@@featureExchangeRates-summaryMissing:Without current rate`;
  readonly latestEcbLabel = $localize`:@@featureExchangeRates-summaryLatestEcb:Latest ECB rate`;
  readonly setRateLabel = $localize`:@@featureExchangeRates-setRate:Set rate`;
  readonly fetchLabel = $localize`:@@featureExchangeRates-fetchEcb:Fetch ECB rates`;
  readonly manualLabel = $localize`:@@featureExchangeRates-sourceManual:Manual`;

  // ---- Overview ----

  readonly overview = signal<ExchangeRatesOverview | null>(null);
  readonly overviewError = signal<string | null>(null);
  readonly canEdit = computed(() => this.overview()?.canEdit === true);
  readonly functionalCurrency = computed(() => this.overview()?.functionalCurrency ?? '-');
  readonly inUseCount = computed(() => {
    const o = this.overview();

    return o ? String(o.currencies.length) : '-';
  });
  readonly missingCount = computed(() => {
    const o = this.overview();

    return o ? String(o.missingCurrencies.length) : '-';
  });
  readonly latestEcb = computed(() => {
    const o = this.overview();

    return o ? formatBillingDate(o.latestEcbRateDate) : '-';
  });
  readonly missingMessage = computed(() => {
    const missing = this.overview()?.missingCurrencies ?? [];

    if (missing.length === 0) return null;

    const currencies = missing.join(', ');

    return $localize`:@@featureExchangeRates-missingWarning:No current exchange rate (at most 14 days old) for ${currencies}:currencies:. Amounts in these currencies are left out of converted totals until a rate exists.`;
  });

  // ---- Rates (server-paged) ----

  readonly filters = signal<RateFilters>({});
  readonly filtersOpen = signal(false);
  readonly filtersActive = computed(() => Object.values(this.filters()).filter((v) => !!v).length);
  draft: Required<Record<keyof RateFilters, string>> = { currency: '', from: '', to: '' };

  readonly rates = signal<{ data: ExchangeRatesPage | null; loading: boolean; error: string | null }>({
    data: null,
    loading: false,
    error: null,
  });
  private ratesRequest?: Subscription;

  readonly paging = dbServerPaging(
    (query) =>
      this.loadRates({
        ...untracked(this.filters),
        ...exchangeRateSearch(query.search),
        limit: query.pageSize,
        offset: (query.page - 1) * query.pageSize,
      }),
    { url: 'fx-', filters: () => this.filters() },
  );

  readonly columns: FpcTableColumn<ExchangeRate>[] = [
    {
      id: 'date',
      label: $localize`:@@featureExchangeRates-colDate:Date`,
      value: (r) => formatBillingDate(r.rateDate),
      required: true,
    },
    {
      id: 'currency',
      label: $localize`:@@featureExchangeRates-colCurrency:Currency`,
      value: (r) => r.currency,
      mono: true,
      required: true,
    },
    {
      id: 'rate',
      label: $localize`:@@featureExchangeRates-colRate:Rate per 1 EUR`,
      value: (r) => formatExchangeRate(r.rate),
      align: 'end',
      mono: true,
    },
    {
      id: 'source',
      label: $localize`:@@featureExchangeRates-colSource:Source`,
      value: (r) => (r.source === 'ecb' ? 'ECB' : this.manualLabel),
      priority: 1,
    },
  ];

  readonly rowMenu = (): FpcMenuItem[] => [dbCopyIdItem()];

  // ---- Writes ----

  readonly mutating = signal(false);
  readonly mutationError = signal<string | null>(null);
  readonly rateModalOpen = signal(false);
  rateForm: ExchangeRateForm = { currency: '', rateDate: accountingToday(), rate: null };

  ngOnInit(): void {
    this.loadOverview();
  }

  loadOverview(): void {
    this.service
      .overview()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (overview) => {
          this.overview.set(overview);
          this.overviewError.set(null);
        },
        error: (error: unknown) => this.overviewError.set(normalizeAccountingError(error)),
      });
  }

  private loadRates(params: ExchangeRateListParams): void {
    this.ratesRequest?.unsubscribe();
    this.rates.update((s) => ({ ...s, loading: true, error: null }));
    this.ratesRequest = this.service
      .list(params)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (data) => this.rates.set({ data, loading: false, error: null }),
        error: (error: unknown) =>
          this.rates.update((s) => ({ ...s, loading: false, error: normalizeAccountingError(error) })),
      });
  }

  reload(): void {
    this.loadOverview();
    this.paging.reload();
  }

  applyFilters(): void {
    const d = this.draft;

    this.filters.set({
      currency: normalizeCurrency(d.currency, '') || undefined,
      from: d.from || undefined,
      to: d.to || undefined,
    });
    this.filtersOpen.set(false);
  }

  clearFilters(): void {
    this.draft = { currency: '', from: '', to: '' };
    this.filters.set({});
  }

  onRowAction(row: ExchangeRate, action: string): void {
    if (action === 'copy-id') fpcCopyText(row.id);
  }

  sourceLabel(row: ExchangeRate): string {
    return row.source === 'ecb' ? 'ECB' : this.manualLabel;
  }

  openRateModal(): void {
    this.mutationError.set(null);
    this.rateForm = { currency: '', rateDate: accountingToday(), rate: null };
    showModal(this.rateModalOpen);
  }

  rateFormValid(): boolean {
    return exchangeRateFormValid(this.rateForm);
  }

  submitRate(): void {
    if (!this.rateFormValid() || this.mutating()) return;

    const input = {
      currency: normalizeCurrency(this.rateForm.currency, ''),
      rateDate: this.rateForm.rateDate,
      rate: Number(this.rateForm.rate),
    };

    this.mutating.set(true);
    this.mutationError.set(null);
    this.service
      .setRate(input)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.mutating.set(false);
          hideModal(this.rateModalOpen);

          const currency = input.currency;
          const date = formatBillingDate(input.rateDate);

          this.notify.success(
            $localize`:@@featureExchangeRates-rateSaved:Rate for ${currency}:currency: on ${date}:date: saved.`,
          );
          this.reload();
        },
        error: (error: unknown) => {
          this.mutating.set(false);
          this.mutationError.set(normalizeAccountingError(error));
        },
      });
  }

  fetchEcb(): void {
    if (this.mutating()) return;

    this.mutating.set(true);
    this.mutationError.set(null);
    this.service
      .fetchEcb()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (result) => {
          this.mutating.set(false);
          const count = result.stored;

          this.notify.success(
            $localize`:@@featureExchangeRates-ecbStored:ECB reference rates fetched: ${count}:count: rates stored.`,
          );
          this.reload();
        },
        error: (error: unknown) => {
          this.mutating.set(false);
          // Started from the page (no dialog): the failure is a toast.
          this.notify.error(normalizeAccountingError(error));
        },
      });
  }
}
