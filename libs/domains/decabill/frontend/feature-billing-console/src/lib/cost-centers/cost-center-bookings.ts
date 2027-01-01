import {
  billingTenantDisplayName,
  type CostCenterBooking,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { formatBillingDate } from '@forepath/decabill/frontend/ui-billing-format';
import type { FpcTableColumn, FpcTableState } from '@forepath/shared/frontend/ui-components';

import { accountingMoney } from '../accounting/accounting-ui';

import {
  costCenterDirectionLabel,
  costCenterLabel,
  costCenterOriginLabel,
  costCenterSourceLabel,
} from './cost-centers-ui';

/** Reversed / reversal rows are greyed out in the journal. */
export function costCenterBookingState(row: CostCenterBooking): FpcTableState | null {
  if (row.reversalOfGroupId) {
    return {
      label: $localize`:@@featureCostCenterBookings-stateReversal:Reversal`,
      tone: 'neutral',
      icon: 'arrow-counterclockwise',
    };
  }

  if (row.reversed) {
    return { label: $localize`:@@featureCostCenterBookings-stateReversed:Reversed`, tone: 'neutral', icon: 'x-circle' };
  }

  return row.direction === 'income'
    ? { label: costCenterDirectionLabel('income'), tone: 'success', icon: 'arrow-down-left' }
    : { label: costCenterDirectionLabel('expense'), tone: 'danger', icon: 'arrow-up-right' };
}

/** Columns of the cost center journal (also on the cost center detail page). */
export function costCenterBookingColumns(
  options: { showCostCenter?: boolean } = {},
): FpcTableColumn<CostCenterBooking>[] {
  return [
    {
      id: 'state',
      label: $localize`:@@featureCostCenterBookings-colState:Type`,
      type: 'state',
      state: costCenterBookingState,
    },
    {
      id: 'date',
      label: $localize`:@@featureCostCenterBookings-colDate:Date`,
      value: (row) => formatBillingDate(row.bookingDate),
      sortable: false,
      priority: 1,
    },
    ...(options.showCostCenter === false
      ? []
      : [
          {
            id: 'costCenter',
            label: $localize`:@@featureCostCenterBookings-colCostCenter:Cost center`,
            value: (row: CostCenterBooking) =>
              costCenterLabel({ number: row.costCenterNumber, name: row.costCenterName }),
            sortable: false,
            priority: 1 as const,
          },
        ]),
    {
      id: 'description',
      label: $localize`:@@featureCostCenterBookings-colDescription:Description`,
      value: (row) => row.description,
      required: true,
      sortable: false,
      priority: 1,
    },
    {
      id: 'document',
      label: $localize`:@@featureCostCenterBookings-colDocument:Document`,
      value: (row) => row.documentNumber ?? '',
      mono: true,
      sortable: false,
      priority: 2,
    },
    {
      id: 'source',
      label: $localize`:@@featureCostCenterBookings-colSource:Source`,
      value: (row) => costCenterSourceLabel(row.sourceType),
      sortable: false,
      priority: 2,
    },
    {
      id: 'origin',
      label: $localize`:@@featureCostCenterBookings-colOrigin:Assigned by`,
      value: (row) => costCenterOriginLabel(row.origin),
      sortable: false,
      priority: 3,
    },
    {
      id: 'amount',
      label: $localize`:@@featureCostCenterBookings-colAmount:Amount`,
      value: (row) => accountingMoney(row.amount, row.currency),
      align: 'end',
      sortable: false,
      priority: 1,
    },
    {
      id: 'original',
      label: $localize`:@@featureCostCenterBookings-colOriginal:Document amount`,
      // Foreign-currency documents: amount in the document currency and the rate used (units per 1 ledger currency).
      value: (row) =>
        row.originalAmount === null || !row.originalCurrency
          ? '-'
          : `${accountingMoney(row.originalAmount, row.originalCurrency)} (${costCenterRateLabel(row.fxRate, row.fxRateDate)})`,
      align: 'end',
      sortable: false,
      priority: 3,
    },
    {
      id: 'tenant',
      label: $localize`:@@featureCostCenterBookings-colTenant:Tenant`,
      value: (row) => billingTenantDisplayName(row.tenantId),
      sortable: false,
      priority: 3,
      hidden: true,
    },
  ];
}

/** `rate 1.0812 on Mar 6, 2026` for converted bookings. */
function costCenterRateLabel(rate: number | null, date: string | null): string {
  const value = rate === null ? '-' : String(rate);

  return date
    ? $localize`:@@featureCostCenterBookings-rateOn:rate ${value}:rate: on ${formatBillingDate(date)}:date:`
    : $localize`:@@featureCostCenterBookings-rate:rate ${value}:rate:`;
}
