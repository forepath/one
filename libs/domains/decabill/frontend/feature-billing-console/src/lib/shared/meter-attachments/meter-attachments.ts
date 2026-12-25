import type {
  AttachedMeterResponse,
  AttachMeterDto,
  CatalogPrice,
  MeterResponse,
  UpdateAttachedMeterDto,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { catchError, concat, defer, ignoreElements, Observable, tap, throwError } from 'rxjs';

import {
  catalogPricesPayload,
  type CatalogPriceRow,
  type MeterOverridePriceRows,
} from '../catalog-currency-prices/catalog-currency-prices.component';

/*
 * Usage meters of the add-on / service plan / service type modals (2026-12-18): the list editor edits a working copy
 * of the attached meters (compact rows, overrides behind the row's pencil); the modal's Save sends the difference to
 * the loaded snapshot (detach, attach, update).
 */

/** The draft row of a meter list editor (header "+"): only the meter select; picking one adds a pending row. */
export interface MeterDraftRow {
  draft: true;
}

export type MeterEditorRow = AttachedMeterResponse | MeterDraftRow;

export function isMeterDraftRow(row: MeterEditorRow): row is MeterDraftRow {
  return 'draft' in row;
}

/** A not yet saved attached meter (catalog defaults, optional overrides). */
export function toPendingAttachedMeter(
  meter: MeterResponse,
  unitPriceNetOverride: number | null,
  includedUsageOverride: number | null,
): AttachedMeterResponse {
  return {
    meterId: meter.id,
    key: meter.key,
    name: meter.name,
    description: meter.description ?? null,
    unitLabel: meter.unitLabel ?? null,
    aggregator: meter.aggregator,
    defaultUnitPriceNet: meter.defaultUnitPriceNet,
    unitPriceNetOverride,
    effectiveUnitPriceNet: unitPriceNetOverride != null ? unitPriceNetOverride : meter.defaultUnitPriceNet,
    defaultIncludedUsage: meter.defaultIncludedUsage ?? 0,
    includedUsageOverride,
    effectiveIncludedUsage: includedUsageOverride != null ? includedUsageOverride : (meter.defaultIncludedUsage ?? 0),
    isActive: meter.isActive,
    source: 'manual',
    required: false,
  };
}

/** Own (mutable) copies of loaded meters: the working copy the editor changes in place. */
export function cloneAttachedMeters(meters: readonly AttachedMeterResponse[]): AttachedMeterResponse[] {
  return meters.map((meter) => ({
    ...meter,
    prices: meter.prices ? [...meter.prices] : meter.prices,
    customerCloudPrices: meter.customerCloudPrices ? [...meter.customerCloudPrices] : meter.customerCloudPrices,
  }));
}

/** An override input as typed: empty / invalid = no override. */
export function meterOverrideValue(input: string | number | null | undefined): number | null {
  const text = String(input ?? '')
    .trim()
    .replace(',', '.');

  if (!text) return null;

  const value = Number(text);

  return Number.isFinite(value) ? value : null;
}

/** Sets the unit price override of a working-copy row (and its effective price). */
export function applyMeterUnitPriceOverride(meter: AttachedMeterResponse, input: string): void {
  const override = meterOverrideValue(input);

  meter.unitPriceNetOverride = override;
  meter.effectiveUnitPriceNet = override ?? meter.defaultUnitPriceNet;
}

/** Sets the included usage override of a working-copy row (and its effective included usage). */
export function applyMeterIncludedUsageOverride(meter: AttachedMeterResponse, input: string): void {
  const override = meterOverrideValue(input);

  meter.includedUsageOverride = override;
  meter.effectiveIncludedUsage = override ?? meter.defaultIncludedUsage;
}

/**
 * Effective unit price of a row on customer cloud subscriptions: the customer cloud override, else the standard
 * price; provider-sourced meters are not charged without an override (the customer pays the provider directly).
 */
export function customerCloudEffectiveUnitPrice(meter: AttachedMeterResponse): number {
  if (meter.customerCloudUnitPriceNetOverride != null) return meter.customerCloudUnitPriceNetOverride;

  return meter.source === 'provider' ? 0 : meter.effectiveUnitPriceNet;
}

/** Sets the customer cloud unit price override of a working-copy row (and its effective price). */
export function applyMeterCustomerCloudUnitPriceOverride(meter: AttachedMeterResponse, input: string): void {
  meter.customerCloudUnitPriceNetOverride = meterOverrideValue(input);
  meter.customerCloudEffectiveUnitPriceNet = customerCloudEffectiveUnitPrice(meter);
}

/** Sets the customer cloud included usage override of a working-copy row. */
export function applyMeterCustomerCloudIncludedUsageOverride(meter: AttachedMeterResponse, input: string): void {
  const override = meterOverrideValue(input);

  meter.customerCloudIncludedUsageOverride = override;
  meter.customerCloudEffectiveIncludedUsage = override ?? meter.effectiveIncludedUsage;
}

/** Sets the customer cloud currency prices of a working-copy row from the editor rows. */
export function applyMeterCustomerCloudPrices(meter: AttachedMeterResponse, rows: CatalogPriceRow[]): void {
  meter.customerCloudPrices = catalogPricesPayload(rows);
}

/** Editor rows of a row's customer cloud currency prices (stable per modal and meter). */
export function customerCloudPriceRows(
  rows: MeterOverridePriceRows,
  mode: string,
  meter: AttachedMeterResponse,
): CatalogPriceRow[] {
  return rows.get(mode, { meterId: meter.meterId, prices: meter.customerCloudPrices });
}

/** Override input of a row's customer cloud fields as stored (empty without an override). */
export function customerCloudOverrideInput(meter: AttachedMeterResponse, field: 'ccPrice' | 'ccIncluded'): string {
  const value =
    field === 'ccPrice' ? meter.customerCloudUnitPriceNetOverride : meter.customerCloudIncludedUsageOverride;

  return value == null ? '' : String(value);
}

/** Sets the override currency prices of a working-copy row from the editor rows. */
export function applyMeterOverridePrices(meter: AttachedMeterResponse, rows: CatalogPriceRow[]): void {
  meter.prices = catalogPricesPayload(rows);
}

/** Summary line: "12 included" (nothing without included usage). */
export function meterIncludedUsageText(meter: AttachedMeterResponse): string {
  const included = meter.effectiveIncludedUsage ?? 0;

  return included > 0 ? $localize`:@@featureMeterAttachments-includedUsage:${included}:count: included` : '';
}

/** Summary line: "+2 currencies" for explicit override prices in other currencies (nothing without). */
export function meterExtraCurrenciesText(meter: AttachedMeterResponse): string {
  const count = meter.unitPriceNetOverride != null ? (meter.prices?.length ?? 0) : 0;

  if (count === 0) return '';

  return count === 1
    ? $localize`:@@featureMeterAttachments-oneExtraCurrency:+1 currency`
    : $localize`:@@featureMeterAttachments-extraCurrencies:+${count}:count: currencies`;
}

/** Which meter rows show their override fields (per modal and meter; collapsed by default). */
export class MeterRowExpansion {
  private readonly open = new Set<string>();

  isOpen(mode: string, meterId: string): boolean {
    return this.open.has(`${mode}:${meterId}`);
  }

  toggle(mode: string, meterId: string): void {
    const key = `${mode}:${meterId}`;

    if (this.open.has(key)) this.open.delete(key);
    else this.open.add(key);
  }

  /** Collapses the rows of one modal (or all). */
  reset(mode?: string): void {
    for (const key of [...this.open]) {
      if (!mode || key.startsWith(`${mode}:`)) this.open.delete(key);
    }
  }
}

function pricesKey(prices: readonly CatalogPrice[] | null | undefined): string {
  return JSON.stringify(
    [...(prices ?? [])]
      .map((price) => ({ currency: price.currency, amount: Number(price.amount) }))
      .sort((a, b) => a.currency.localeCompare(b.currency)),
  );
}

function overridesChanged(before: AttachedMeterResponse, after: AttachedMeterResponse): boolean {
  const unitAfter = after.unitPriceNetOverride ?? null;
  const cloudUnitAfter = after.customerCloudUnitPriceNetOverride ?? null;

  return (
    (before.unitPriceNetOverride ?? null) !== unitAfter ||
    (before.includedUsageOverride ?? null) !== (after.includedUsageOverride ?? null) ||
    (unitAfter != null && pricesKey(before.prices) !== pricesKey(after.prices)) ||
    (before.customerCloudUnitPriceNetOverride ?? null) !== cloudUnitAfter ||
    (before.customerCloudIncludedUsageOverride ?? null) !== (after.customerCloudIncludedUsageOverride ?? null) ||
    (cloudUnitAfter != null && pricesKey(before.customerCloudPrices) !== pricesKey(after.customerCloudPrices))
  );
}

export interface MeterAttachmentChanges {
  detach: AttachedMeterResponse[];
  attach: AttachedMeterResponse[];
  update: AttachedMeterResponse[];
}

/** Difference of the working copy to the snapshot; inherited rows are never sent, required ones never detached. */
export function meterAttachmentChanges(
  snapshot: readonly AttachedMeterResponse[],
  working: readonly AttachedMeterResponse[],
): MeterAttachmentChanges {
  const own = (meter: AttachedMeterResponse) => meter.inherited !== true;
  const before = new Map(snapshot.filter(own).map((meter) => [meter.meterId, meter]));
  const after = new Map(working.filter(own).map((meter) => [meter.meterId, meter]));

  return {
    detach: [...before.values()].filter((meter) => !after.has(meter.meterId) && meter.required !== true),
    attach: [...after.values()].filter((meter) => !before.has(meter.meterId)),
    update: [...after.values()].filter((meter) => {
      const previous = before.get(meter.meterId);

      return previous !== undefined && overridesChanged(previous, meter);
    }),
  };
}

export function hasMeterAttachmentChanges(changes: MeterAttachmentChanges): boolean {
  return changes.detach.length + changes.attach.length + changes.update.length > 0;
}

/** Attach payload of a working-copy row (overrides and their currency prices). */
export function attachMeterPayload(
  meter: AttachedMeterResponse,
  overridePrices: MeterOverridePriceRows,
  mode: string,
  customerCloudPrices?: MeterOverridePriceRows,
): AttachMeterDto {
  const unitPrice = meter.unitPriceNetOverride ?? null;
  const cloudUnitPrice = meter.customerCloudUnitPriceNetOverride ?? null;

  return {
    meterId: meter.meterId,
    unitPriceNet: unitPrice ?? undefined,
    includedUsage: meter.includedUsageOverride ?? undefined,
    prices: unitPrice != null ? (overridePrices.payload(mode, meter.meterId, true) ?? meter.prices) : undefined,
    // Customer cloud price set: only sent when set (the API keeps the standard prices otherwise).
    ...(cloudUnitPrice != null ? { customerCloudUnitPriceNet: cloudUnitPrice } : {}),
    ...(meter.customerCloudIncludedUsageOverride != null
      ? { customerCloudIncludedUsage: meter.customerCloudIncludedUsageOverride }
      : {}),
    ...(cloudUnitPrice != null
      ? {
          customerCloudPrices:
            customerCloudPrices?.payload(mode, meter.meterId, true) ?? meter.customerCloudPrices ?? undefined,
        }
      : {}),
  };
}

/** Update payload of a working-copy row (without a unit price override the API drops the override prices). */
export function updateMeterPayload(
  meter: AttachedMeterResponse,
  overridePrices: MeterOverridePriceRows,
  mode: string,
  customerCloudPrices?: MeterOverridePriceRows,
): UpdateAttachedMeterDto {
  const unitPrice = meter.unitPriceNetOverride ?? null;
  const cloudUnitPrice = meter.customerCloudUnitPriceNetOverride ?? null;

  return {
    unitPriceNet: unitPrice,
    includedUsage: meter.includedUsageOverride ?? null,
    prices: overridePrices.payload(mode, meter.meterId, unitPrice != null),
    // null clears the customer cloud override (the API removes its currency prices with it).
    customerCloudUnitPriceNet: cloudUnitPrice,
    customerCloudIncludedUsage: meter.customerCloudIncludedUsageOverride ?? null,
    customerCloudPrices: customerCloudPrices?.payload(mode, meter.meterId, cloudUnitPrice != null),
  };
}

/** The meter endpoints of one owner (add-on, plan or service type). */
export interface MeterAttachmentApi {
  attach(dto: AttachMeterDto): Observable<unknown>;
  update(meterId: string, dto: UpdateAttachedMeterDto): Observable<unknown>;
  detach(meterId: string): Observable<unknown>;
}

/** A failed call of {@link saveMeterAttachments}: the HTTP error and the fallback text of that call. */
export class MeterAttachmentSaveError extends Error {
  constructor(
    readonly error: unknown,
    readonly fallback: string,
  ) {
    super(fallback);
  }
}

type SnapshotUpdate = (snapshot: AttachedMeterResponse[]) => AttachedMeterResponse[];

/**
 * Sends the changes one after another (detach, attach, update). Each successful call is applied to the snapshot via
 * `onApplied`, so a retry after an error only sends what is still missing. Errors are {@link MeterAttachmentSaveError}.
 */
export function saveMeterAttachments(
  changes: MeterAttachmentChanges,
  api: MeterAttachmentApi,
  overridePrices: MeterOverridePriceRows,
  mode: string,
  onApplied: (update: SnapshotUpdate) => void,
  customerCloudPrices?: MeterOverridePriceRows,
): Observable<never> {
  const step = (call: () => Observable<unknown>, fallback: string, update: SnapshotUpdate): Observable<never> =>
    defer(call).pipe(
      ignoreElements(),
      tap({ complete: () => onApplied(update) }),
      catchError((error: unknown) => throwError(() => new MeterAttachmentSaveError(error, fallback))),
    );
  const copy = (meter: AttachedMeterResponse): AttachedMeterResponse => cloneAttachedMeters([meter])[0];

  return concat(
    ...changes.detach.map((meter) =>
      step(
        () => api.detach(meter.meterId),
        'Failed to detach meter',
        (snapshot) => snapshot.filter((item) => item.meterId !== meter.meterId),
      ),
    ),
    ...changes.attach.map((meter) =>
      step(
        () => api.attach(attachMeterPayload(meter, overridePrices, mode, customerCloudPrices)),
        'Failed to attach meter',
        (snapshot) => [...snapshot, copy(meter)],
      ),
    ),
    ...changes.update.map((meter) =>
      step(
        () => api.update(meter.meterId, updateMeterPayload(meter, overridePrices, mode, customerCloudPrices)),
        'Failed to update meter price',
        (snapshot) => snapshot.map((item) => (item.meterId === meter.meterId ? copy(meter) : item)),
      ),
    ),
  );
}
