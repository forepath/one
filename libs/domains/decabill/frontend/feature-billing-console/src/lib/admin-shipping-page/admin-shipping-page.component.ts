import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import {
  AdminShippingZonesFacade,
  type ShippingRateInput,
  type ShippingZone,
  type ShippingZoneInput,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { formatBillingMoney } from '@forepath/decabill/frontend/ui-billing-format';
import { DB_DL_DELETE, DB_DL_EDIT, dbCopyIdItem } from '@forepath/decabill/frontend/ui-texts';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import {
  FpcAlertComponent,
  FpcBadgeComponent,
  FpcButtonComponent,
  FpcConfirmDialogComponent,
  fpcCopyText,
  FpcDataTableComponent,
  FpcEmptyStateComponent,
  FpcFormCheckComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcListEditorComponent,
  FpcListEditorItemDirective,
  FpcModalComponent,
  FpcModalFooterDirective,
  FpcMultiSelectComponent,
  FpcPageHeaderComponent,
  FpcSummaryBarComponent,
  FpcSummaryCardComponent,
  FpcTableCellDirective,
  type FpcMenuItem,
  type FpcMultiSelectOption,
  type FpcTableColumn,
  FpcItemCardComponent,
} from '@forepath/shared/frontend/ui-components';
import { hideModal, showModal } from '@forepath/shared/frontend/util-modal-flow';
import { numberInputValue } from '@forepath/shared/frontend/util-number-input';
import { DEFAULT_CURRENCY, normalizeCurrency } from '@forepath/shared/shared/util-currency';

import { BILLING_COUNTRY_OPTIONS, getCountryDisplayName } from '../billing-country-options';
import { BILLING_MULTI_SELECT_LABELS } from '../billing-multi-select';
import {
  CatalogCurrencyPricesComponent,
  catalogPriceRows,
  catalogPricesPayload,
  type CatalogPriceRow,
} from '../shared/catalog-currency-prices/catalog-currency-prices.component';
import { CurrencySelectComponent } from '../shared/currency-select/currency-select.component';
import { activeState } from '../shared/table-states';
import { ShipmentsNavComponent } from '../shipments/shipments-nav/shipments-nav.component';

/** Country badges shown in the table cell before the "+N" badge. */
export const SHIPPING_ZONE_VISIBLE_COUNTRIES = 4;
/** Rates per zone accepted by the API. */
export const SHIPPING_MAX_RATES_PER_ZONE = 50;

/** One weight bracket in the editor; numbers as typed (`fpc-form-control` emits strings). */
export interface ShippingRateRow {
  /** Stable key of the row (track); not sent. */
  key: number;
  /** Existing rate: kept (with its currency prices) on save. */
  id?: string;
  maxWeightKg: string;
  priceNet: string;
  prices: CatalogPriceRow[];
}

export interface ShippingZoneForm {
  name: string;
  countries: string[];
  currency: string;
  freeFromNet: string;
  /** Fixed thresholds in other currencies (only with a threshold). */
  freeFromPrices: CatalogPriceRow[];
  isActive: boolean;
  position: number;
  rates: ShippingRateRow[];
}

let nextRateRowKey = 0;

export function emptyShippingRateRow(): ShippingRateRow {
  return { key: nextRateRowKey++, maxWeightKg: '', priceNet: '', prices: [] };
}

/** Editor form of a stored zone (or an empty one). */
export function shippingZoneForm(zone?: ShippingZone | null): ShippingZoneForm {
  if (!zone) {
    return {
      name: '',
      countries: [],
      currency: DEFAULT_CURRENCY,
      freeFromNet: '',
      freeFromPrices: [],
      isActive: true,
      position: 0,
      rates: [emptyShippingRateRow()],
    };
  }

  return {
    name: zone.name,
    countries: [...zone.countries],
    currency: zone.currency,
    freeFromNet: zone.freeFromNet === null || zone.freeFromNet === undefined ? '' : String(zone.freeFromNet),
    freeFromPrices: catalogPriceRows(zone.freeFromPrices ?? []),
    isActive: zone.isActive,
    position: zone.position,
    rates: zone.rates.map((rate) => ({
      key: nextRateRowKey++,
      id: rate.id,
      maxWeightKg: rate.maxWeightKg === null || rate.maxWeightKg === undefined ? '' : String(rate.maxWeightKg),
      priceNet: String(rate.priceNet),
      prices: catalogPriceRows(rate.prices),
    })),
  };
}

/**
 * First client-side problem of the form (null: valid): name, at least one country, 1..50 rates with a price of at
 * least 0, positive weights, at most one rate without a weight, each weight once.
 */
export function shippingZoneFormError(form: ShippingZoneForm): string | null {
  if (!form.name.trim()) {
    return $localize`:@@featureShipping-errorName:Enter a name for the zone.`;
  }

  if (form.countries.length === 0) {
    return $localize`:@@featureShipping-errorCountries:Choose at least one country.`;
  }

  if (form.rates.length === 0) {
    return $localize`:@@featureShipping-errorRates:Add at least one rate.`;
  }

  if (form.rates.length > SHIPPING_MAX_RATES_PER_ZONE) {
    return $localize`:@@featureShipping-errorTooManyRates:A zone has at most ${SHIPPING_MAX_RATES_PER_ZONE}:max: rates.`;
  }

  const freeFrom = numberInputValue(form.freeFromNet);

  if (String(form.freeFromNet ?? '').trim() !== '' && (freeFrom === null || freeFrom < 0)) {
    return $localize`:@@featureShipping-errorFreeFrom:The free shipping threshold must be a number of at least 0.`;
  }

  const weights = new Set<number>();
  let withoutWeight = 0;

  for (const rate of form.rates) {
    const price = numberInputValue(rate.priceNet);

    if (price === null || price < 0) {
      return $localize`:@@featureShipping-errorPrice:Every rate needs a net price of at least 0.`;
    }

    if (String(rate.maxWeightKg ?? '').trim() === '') {
      withoutWeight++;
      continue;
    }

    const weight = numberInputValue(rate.maxWeightKg);

    if (weight === null || weight <= 0) {
      return $localize`:@@featureShipping-errorWeight:Maximum weights must be greater than 0 kg.`;
    }

    if (weights.has(weight)) {
      return $localize`:@@featureShipping-errorDuplicateWeight:Each maximum weight can be used once.`;
    }

    weights.add(weight);
  }

  if (withoutWeight > 1) {
    return $localize`:@@featureShipping-errorAnyWeight:Only one rate can apply to any weight (empty maximum weight).`;
  }

  return null;
}

/** Save payload (POST / PUT) of the form: numbers converted, kept rates with their id, empty weight = null. */
export function shippingZonePayload(form: ShippingZoneForm): ShippingZoneInput {
  const currency = normalizeCurrency(form.currency, DEFAULT_CURRENCY);

  return {
    name: form.name.trim(),
    countries: [...form.countries],
    currency,
    freeFromNet: numberInputValue(form.freeFromNet),
    // Without a threshold its currency amounts go too (the server removes them as well).
    freeFromPrices:
      numberInputValue(form.freeFromNet) === null ? [] : catalogPricesPayload(form.freeFromPrices, currency),
    isActive: form.isActive,
    position: form.position,
    rates: form.rates.map((rate): ShippingRateInput => {
      const out: ShippingRateInput = {
        maxWeightKg: numberInputValue(rate.maxWeightKg),
        priceNet: numberInputValue(rate.priceNet) ?? 0,
        prices: catalogPricesPayload(rate.prices, currency),
      };

      return rate.id ? { id: rate.id, ...out } : out;
    }),
  };
}

/** Payload of a stored zone with another active state (rates kept by id, their currency prices omitted = kept). */
export function shippingZoneActivePayload(zone: ShippingZone, isActive: boolean): ShippingZoneInput {
  return {
    name: zone.name,
    countries: [...zone.countries],
    currency: zone.currency,
    freeFromNet: zone.freeFromNet,
    isActive,
    position: zone.position,
    rates: zone.rates.map((rate) => ({ id: rate.id, maxWeightKg: rate.maxWeightKg, priceNet: rate.priceNet })),
  };
}

/** Country options of the multi-select; countries of another zone name that zone as hint. */
export function shippingCountryOptions(
  countries: readonly { code: string; name: string }[],
  zones: readonly ShippingZone[],
  editedZoneId: string | null,
): FpcMultiSelectOption[] {
  const zoneByCountry = new Map<string, string>();

  for (const zone of zones) {
    if (zone.id === editedZoneId) continue;

    for (const code of zone.countries) zoneByCountry.set(code, zone.name);
  }

  return countries.map((country) => {
    const zoneName = zoneByCountry.get(country.code);

    return {
      value: country.code,
      label: country.name,
      hint: zoneName ? $localize`:@@featureShipping-countryInZone:In ${zoneName}:zone:` : country.code,
    };
  });
}

/**
 * Shipping zones (admins and managers): countries with weight brackets, a currency, an optional free shipping
 * threshold. Without an active zone shipping is not charged; once zones exist, countries without a zone cannot
 * receive goods.
 */
@Component({
  selector: 'framework-admin-shipping-page',
  standalone: true,
  imports: [
    FpcItemCardComponent,
    ShipmentsNavComponent,
    CommonModule,
    FormsModule,
    FpcAlertComponent,
    FpcBadgeComponent,
    FpcButtonComponent,
    FpcConfirmDialogComponent,
    FpcDataTableComponent,
    FpcEmptyStateComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcModalComponent,
    FpcModalFooterDirective,
    FpcMultiSelectComponent,
    FpcPageHeaderComponent,
    FpcSummaryBarComponent,
    FpcSummaryCardComponent,
    FpcTableCellDirective,
    CatalogCurrencyPricesComponent,
    CurrencySelectComponent,
    FpcFormCheckComponent,
    FpcListEditorComponent,
    FpcListEditorItemDirective,
  ],
  templateUrl: './admin-shipping-page.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './admin-shipping-page.component.scss',
})
export class AdminShippingPageComponent implements OnInit {
  private readonly facade = inject(AdminShippingZonesFacade);
  private readonly notify = inject(NotifyService);
  private readonly destroyRef = inject(DestroyRef);

  // One section with the shipments page (tabs): same page title.
  readonly pageTitle = $localize`:@@featureShipmentsAdmin-title:Shipments`;
  readonly addZoneLabel = $localize`:@@featureShipping-addZone:Add zone`;
  readonly searchPlaceholder = $localize`:@@featureShipping-searchPlaceholder:Search zones or countries`;
  readonly summaryZonesLabel = $localize`:@@featureShipping-summaryZones:Zones`;
  readonly summaryActiveLabel = $localize`:@@featureShipping-summaryActive:Active zones`;
  readonly summaryCountriesLabel = $localize`:@@featureShipping-summaryCountries:Countries covered`;
  readonly activateLabel = $localize`:@@featureShipping-activate:Activate`;
  readonly deactivateLabel = $localize`:@@featureShipping-deactivate:Deactivate`;
  readonly deleteLabel = DB_DL_DELETE;
  readonly deleteTitle = $localize`:@@featureShipping-deleteTitle:Delete shipping zone?`;
  readonly createTitle = $localize`:@@featureShipping-createTitle:Add shipping zone`;
  readonly editTitle = $localize`:@@featureShipping-editTitle:Edit shipping zone`;
  readonly addRateLabel = $localize`:@@featureShipping-addRate:Add rate`;
  private readonly rateWord = $localize`:@@featureShipping-rateWord:Rate`;
  /** Accessible row name of the rate editor (remove button, announcements). */
  readonly rateItemLabel = (_rate: ShippingRateRow, index: number): string => `${this.rateWord} ${index + 1}`;
  readonly weightLabel = $localize`:@@featureShipping-rateWeight:Up to (kg)`;
  readonly priceLabel = $localize`:@@featureShipping-ratePrice:Price (net)`;
  readonly anyWeightPlaceholder = $localize`:@@featureShipping-anyWeight:Any weight`;
  readonly multiSelectSearchLabel = BILLING_MULTI_SELECT_LABELS.search;
  readonly multiSelectEmptyLabel = BILLING_MULTI_SELECT_LABELS.empty;
  readonly visibleCountries = SHIPPING_ZONE_VISIBLE_COUNTRIES;
  readonly maxRates = SHIPPING_MAX_RATES_PER_ZONE;

  readonly zones = toSignal(this.facade.zones$, { initialValue: [] as ShippingZone[] });
  readonly loading = toSignal(this.facade.loading$, { initialValue: false });
  readonly saving = toSignal(this.facade.saving$, { initialValue: false });
  readonly error = toSignal(this.facade.error$, { initialValue: null as string | null });

  readonly searchQuery = signal('');
  readonly filteredZones = computed(() => {
    const query = this.searchQuery().trim().toLowerCase();

    if (!query) return this.zones();

    return this.zones().filter(
      (zone) =>
        zone.name.toLowerCase().includes(query) ||
        zone.countries.some(
          (code) => code.toLowerCase() === query || getCountryDisplayName(code).toLowerCase().includes(query),
        ),
    );
  });

  readonly activeZones = computed(() => this.zones().filter((zone) => zone.isActive));
  readonly countriesCovered = computed(() => new Set(this.activeZones().flatMap((zone) => zone.countries)).size);

  readonly columns: FpcTableColumn<ShippingZone>[] = [
    {
      id: 'status',
      label: $localize`:@@featureShipping-colStatus:Status`,
      type: 'state',
      state: (zone) => activeState(zone.isActive),
    },
    {
      id: 'name',
      label: $localize`:@@featureShipping-colZone:Zone`,
      value: (zone) => zone.name,
      required: true,
      priority: 1,
    },
    {
      id: 'countries',
      label: $localize`:@@featureShipping-colCountries:Countries`,
      value: (zone) => zone.countries.join(', '),
      priority: 1,
    },
    {
      id: 'currency',
      label: $localize`:@@featureShipping-colCurrency:Currency`,
      value: (zone) => zone.currency,
      mono: true,
      priority: 2,
    },
    {
      id: 'freeFrom',
      label: $localize`:@@featureShipping-colFreeFrom:Free from`,
      value: (zone) => this.freeFromLabel(zone),
      align: 'end',
      priority: 2,
    },
    {
      id: 'rates',
      label: $localize`:@@featureShipping-colRates:Rates`,
      value: (zone) => zone.rates.length,
      align: 'end',
      priority: 3,
    },
  ];

  readonly rowMenu = (zone: ShippingZone): FpcMenuItem[] => [
    { id: 'edit', label: DB_DL_EDIT, icon: 'pencil' },
    zone.isActive
      ? { id: 'deactivate', label: this.deactivateLabel, icon: 'toggle-off' }
      : { id: 'activate', label: this.activateLabel, icon: 'toggle-on' },
    { id: 'delete', label: DB_DL_DELETE, icon: 'trash', danger: true, dividerBefore: true },
    dbCopyIdItem(),
  ];

  readonly modalOpen = signal(false);
  readonly deleteOpen = signal(false);
  /** Zone being edited (null: a new zone). */
  readonly editingId = signal<string | null>(null);
  readonly deleteTarget = signal<ShippingZone | null>(null);
  /** Client-side problem shown after a submit attempt. */
  readonly validationError = signal<string | null>(null);
  /** Error of the last save / delete (modal, confirm dialog). */
  readonly mutationError = signal<string | null>(null);

  readonly countryOptions = computed(() =>
    shippingCountryOptions(BILLING_COUNTRY_OPTIONS, this.zones(), this.editingId()),
  );
  readonly deleteMessage = computed(() => {
    const zone = this.deleteTarget();
    const name = zone?.name ?? '';

    return $localize`:@@featureShipping-deleteMessage:The zone ${name}:name: and its rates will be deleted. Its countries cannot receive goods until another zone covers them.`;
  });

  form: ShippingZoneForm = shippingZoneForm();

  /** Which modal a mutation belongs to: the editor, the delete confirm or the row menu (activate). */
  private pending: 'modal' | 'delete' | 'list' | null = null;
  /** Success text of the pending mutation (toast once it succeeded). */
  private pendingSuccess: string | null = null;

  ngOnInit(): void {
    this.facade.load();

    this.facade.mutated$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((result) => {
      const target = this.pending;
      const success = this.pendingSuccess;

      this.pending = null;
      this.pendingSuccess = null;

      if (result.ok && success) {
        this.notify.success(success);
      }

      if (target === 'modal') {
        if (result.ok) {
          hideModal(this.modalOpen);
        } else {
          this.mutationError.set(result.error ?? null);
        }
      } else if (target === 'delete') {
        if (result.ok) {
          hideModal(this.deleteOpen);
          this.deleteTarget.set(null);
        } else {
          this.mutationError.set(result.error ?? null);
        }
      } else if (target === 'list' && !result.ok) {
        this.notify.error(result.error ?? null);
      }
    });
  }

  onRefresh(): void {
    this.facade.load();
  }

  openCreateModal(): void {
    this.editingId.set(null);
    this.form = shippingZoneForm();
    this.validationError.set(null);
    this.mutationError.set(null);
    showModal(this.modalOpen);
  }

  openEditModal(zone: ShippingZone): void {
    this.editingId.set(zone.id);
    this.form = shippingZoneForm(zone);
    this.validationError.set(null);
    this.mutationError.set(null);
    showModal(this.modalOpen);
  }

  onRowAction(zone: ShippingZone, action: string): void {
    switch (action) {
      case 'edit':
        this.openEditModal(zone);
        break;
      case 'activate':
      case 'deactivate':
        this.pending = 'list';
        this.pendingSuccess =
          action === 'activate'
            ? $localize`:@@featureShipping-toastActivated:The shipping zone ${zone.name}:name: was activated.`
            : $localize`:@@featureShipping-toastDeactivated:The shipping zone ${zone.name}:name: was deactivated.`;
        this.facade.update(zone.id, shippingZoneActivePayload(zone, action === 'activate'));
        break;
      case 'delete':
        this.deleteTarget.set(zone);
        this.mutationError.set(null);
        showModal(this.deleteOpen);
        break;
      case 'copy-id':
        fpcCopyText(zone.id);
        break;
    }
  }

  confirmDelete(): void {
    const zone = this.deleteTarget();

    if (!zone) return;

    this.mutationError.set(null);
    this.pending = 'delete';
    this.pendingSuccess = $localize`:@@featureShipping-toastDeleted:The shipping zone ${zone.name}:name: was deleted.`;
    this.facade.delete(zone.id);
  }

  submit(): void {
    const problem = shippingZoneFormError(this.form);

    this.validationError.set(problem);

    if (problem) return;

    this.mutationError.set(null);
    this.pending = 'modal';
    this.pendingSuccess = $localize`:@@featureShipping-toastSaved:The shipping zone was saved.`;

    const payload = shippingZonePayload(this.form);
    const id = this.editingId();

    if (id) {
      this.facade.update(id, payload);
    } else {
      this.facade.create(payload);
    }
  }

  onCountriesChange(codes: readonly string[] | null): void {
    this.form.countries = [...(codes ?? [])];
  }

  addRate(): void {
    if (this.form.rates.length >= SHIPPING_MAX_RATES_PER_ZONE) return;

    this.form.rates = [...this.form.rates, emptyShippingRateRow()];
  }

  removeRate(index: number): void {
    this.form.rates = this.form.rates.filter((_, i) => i !== index);
  }

  setRatePrices(rate: ShippingRateRow, rows: CatalogPriceRow[]): void {
    rate.prices = rows;
  }

  setThresholdPrices(rows: CatalogPriceRow[]): void {
    this.form.freeFromPrices = rows;
  }

  /** A threshold is entered: its currency amounts can be set (like a price needs a base before its currencies). */
  hasThreshold(): boolean {
    return String(this.form.freeFromNet ?? '').trim() !== '';
  }

  freeFromLabel(zone: ShippingZone): string {
    return zone.freeFromNet === null || zone.freeFromNet === undefined
      ? '–'
      : formatBillingMoney(zone.freeFromNet, zone.currency);
  }

  countryName(code: string): string {
    return getCountryDisplayName(code);
  }

  hiddenCountriesLabel(zone: ShippingZone): string {
    return zone.countries
      .slice(SHIPPING_ZONE_VISIBLE_COUNTRIES)
      .map((code) => getCountryDisplayName(code))
      .join(', ');
  }
}
