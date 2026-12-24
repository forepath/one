import type { AttachedMeterResponse } from '@forepath/decabill/frontend/data-access-billing-console';

import { MeterOverridePriceRows } from '../catalog-currency-prices/catalog-currency-prices.component';

import {
  applyMeterCustomerCloudIncludedUsageOverride,
  applyMeterCustomerCloudPrices,
  applyMeterCustomerCloudUnitPriceOverride,
  attachMeterPayload,
  cloneAttachedMeters,
  customerCloudEffectiveUnitPrice,
  meterAttachmentChanges,
  updateMeterPayload,
} from './meter-attachments';

function meter(overrides: Partial<AttachedMeterResponse> = {}): AttachedMeterResponse {
  return {
    attachmentId: 'link-1',
    meterId: 'm1',
    key: 'traffic',
    name: 'Traffic',
    aggregator: 'sum',
    defaultUnitPriceNet: 0.5,
    unitPriceNetOverride: null,
    effectiveUnitPriceNet: 0.5,
    defaultIncludedUsage: 10,
    includedUsageOverride: null,
    effectiveIncludedUsage: 10,
    isActive: true,
    source: 'manual',
    ...overrides,
  } as AttachedMeterResponse;
}

describe('meter attachments: customer cloud overrides', () => {
  it('derives the effective customer cloud unit price (provider meters are not charged)', () => {
    expect(customerCloudEffectiveUnitPrice(meter())).toBe(0.5);
    expect(customerCloudEffectiveUnitPrice(meter({ source: 'provider' }))).toBe(0);
    expect(customerCloudEffectiveUnitPrice(meter({ source: 'provider', customerCloudUnitPriceNetOverride: 0.2 }))).toBe(
      0.2,
    );
  });

  it('applies typed overrides to the working copy', () => {
    const row = meter();

    applyMeterCustomerCloudUnitPriceOverride(row, '0,3');
    applyMeterCustomerCloudIncludedUsageOverride(row, '5');
    applyMeterCustomerCloudPrices(row, [{ currency: 'USD', amount: '0.35' }]);

    expect(row.customerCloudUnitPriceNetOverride).toBe(0.3);
    expect(row.customerCloudEffectiveUnitPriceNet).toBe(0.3);
    expect(row.customerCloudIncludedUsageOverride).toBe(5);
    expect(row.customerCloudPrices).toEqual([{ currency: 'USD', amount: 0.35 }]);

    applyMeterCustomerCloudUnitPriceOverride(row, '');
    expect(row.customerCloudUnitPriceNetOverride).toBeNull();
  });

  it('sends customer cloud fields on attach only when set', () => {
    const prices = new MeterOverridePriceRows();
    const cloudPrices = new MeterOverridePriceRows();

    expect(attachMeterPayload(meter(), prices, 'create', cloudPrices)).toEqual({
      meterId: 'm1',
      unitPriceNet: undefined,
      includedUsage: undefined,
      prices: undefined,
    });

    const row = meter({ customerCloudUnitPriceNetOverride: 0.1, customerCloudIncludedUsageOverride: 3 });

    cloudPrices.set('create', 'm1', [{ currency: 'CHF', amount: '0.12' }]);

    expect(attachMeterPayload(row, prices, 'create', cloudPrices)).toEqual(
      expect.objectContaining({
        customerCloudUnitPriceNet: 0.1,
        customerCloudIncludedUsage: 3,
        customerCloudPrices: [{ currency: 'CHF', amount: 0.12 }],
      }),
    );
  });

  it('clears customer cloud overrides on update with null', () => {
    const prices = new MeterOverridePriceRows();
    const cloudPrices = new MeterOverridePriceRows();

    expect(updateMeterPayload(meter(), prices, 'edit', cloudPrices)).toEqual(
      expect.objectContaining({
        customerCloudUnitPriceNet: null,
        customerCloudIncludedUsage: null,
        customerCloudPrices: undefined,
      }),
    );
  });

  it('detects customer cloud changes as updates', () => {
    const snapshot = [meter()];
    const working = cloneAttachedMeters(snapshot);

    expect(meterAttachmentChanges(snapshot, working).update).toHaveLength(0);

    working[0].customerCloudUnitPriceNetOverride = 0.4;

    expect(meterAttachmentChanges(snapshot, working).update).toHaveLength(1);
  });
});
