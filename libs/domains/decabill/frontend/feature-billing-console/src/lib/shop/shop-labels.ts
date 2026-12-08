import type {
  ArticleOrderStatus,
  DeliveryAddressSnapshot,
  InventoryWithdrawalRequestKind,
  OrderHandling,
  ServicePlanArticleMode,
  ShopStockStatus,
} from '@forepath/decabill/frontend/data-access-billing-console';
import type { FpcBadgeTone } from '@forepath/shared/frontend/ui-components';

import { getCountryDisplayName } from '../billing-country-options';

/** Labels and badge tones of the shop (article orders, plan articles, stock status, delivery addresses). */

export function getArticleOrderStatusLabel(status: ArticleOrderStatus | string | null | undefined): string {
  switch (status) {
    case 'pending_confirmation':
      return $localize`:@@featureShop-orderStatusPendingConfirmation:Awaiting confirmation`;
    case 'backordered':
      return $localize`:@@featureShop-orderStatusBackordered:Backordered`;
    case 'confirmed':
      return $localize`:@@featureShop-orderStatusConfirmed:Confirmed`;
    case 'shipped':
      return $localize`:@@featureShop-orderStatusShipped:Shipped`;
    case 'partially_rejected':
      return $localize`:@@featureShop-orderStatusPartiallyRejected:Partially rejected`;
    case 'declined':
      return $localize`:@@featureShop-orderStatusDeclined:Declined`;
    case 'cancelled':
      return $localize`:@@featureShop-orderStatusCancelled:Cancelled`;
    default:
      return status ?? '';
  }
}

export function getArticleOrderStatusBadgeTone(status: ArticleOrderStatus | string | null | undefined): FpcBadgeTone {
  switch (status) {
    case 'pending_confirmation':
      return 'warning';
    case 'backordered':
      return 'primary';
    case 'confirmed':
      return 'info';
    case 'shipped':
      return 'success';
    case 'partially_rejected':
    case 'declined':
      return 'danger';
    default:
      return 'neutral';
  }
}

/** Article order line fulfilment `accepted`: the goods were taken out of stock and wait for a shipment. */
export function getArticleOrderLineWithdrawnLabel(): string {
  return $localize`:@@featureShop-fulfillmentWithdrawn:Withdrawn`;
}

/** Article order line fulfilment `shipped`: the line is in a dispatched shipment. */
export function getArticleOrderLineShippedLabel(): string {
  return $localize`:@@featureShop-fulfillmentShipped:Shipped`;
}

/**
 * Customers may cancel while nothing was invoiced: the order waits for confirmation or stock and has no invoice (a
 * confirmation that failed after invoicing leaves one; only an administrator resolves that).
 */
export function isArticleOrderCancellable(
  status: ArticleOrderStatus | string | null | undefined,
  invoiceId?: string | null,
): boolean {
  return (status === 'pending_confirmation' || status === 'backordered') && !invoiceId;
}

export function getShopStockStatusLabel(status: ShopStockStatus | string | null | undefined): string {
  switch (status) {
    case 'in_stock':
      return $localize`:@@featureShop-stockInStock:In stock`;
    case 'backorder':
      return $localize`:@@featureShop-stockBackorder:Available on backorder`;
    case 'out_of_stock':
      return $localize`:@@featureShop-stockOutOfStock:Out of stock`;
    default:
      return status ?? '';
  }
}

export function getShopStockStatusBadgeTone(status: ShopStockStatus | string | null | undefined): FpcBadgeTone {
  switch (status) {
    case 'in_stock':
      return 'success';
    case 'backorder':
      return 'warning';
    case 'out_of_stock':
      return 'danger';
    default:
      return 'neutral';
  }
}

export function getPlanArticleModeLabel(mode: ServicePlanArticleMode | string | null | undefined): string {
  switch (mode) {
    case 'once':
      return $localize`:@@featureShop-planArticleModeOnce:One time`;
    case 'lending':
      return $localize`:@@featureShop-planArticleModeLending:Lending`;
    default:
      return $localize`:@@featureShop-planArticleModePerPeriod:Per billing period`;
  }
}

/** Short explanation shown next to a plan article (customer order flow). */
export function getPlanArticleModeDescription(mode: ServicePlanArticleMode | string | null | undefined): string {
  switch (mode) {
    case 'once':
      return $localize`:@@featureShop-planArticleModeOnceDescription:Shipped once when the subscription starts.`;
    case 'lending':
      return $localize`:@@featureShop-planArticleModeLendingDescription:Lent for the duration of the subscription; return it when the subscription ends.`;
    default:
      return $localize`:@@featureShop-planArticleModePerPeriodDescription:Shipped with every billing period.`;
  }
}

export function getOrderHandlingLabel(handling: OrderHandling | string | null | undefined): string {
  return handling === 'confirmation'
    ? $localize`:@@featureShop-orderHandlingConfirmation:Confirmation by an administrator`
    : $localize`:@@featureShop-orderHandlingInstant:Instant`;
}

export function getWithdrawalRequestKindLabel(
  kind: InventoryWithdrawalRequestKind | string | null | undefined,
): string {
  return kind === 'lending'
    ? $localize`:@@featureShop-requestKindLending:Lending`
    : $localize`:@@featureShop-requestKindWithdrawal:Withdrawal`;
}

/** One display line of a delivery address: the title (company, else recipient) is bold, the phone set apart. */
export interface DeliveryAddressLine {
  text: string;
  kind: 'title' | 'line' | 'phone';
}

/**
 * Address lines for display (each line separately): company or recipient as title, postal code and city on one line,
 * state and country name on one line ("State, Country"), the phone last.
 */
export function deliveryAddressLines(address: DeliveryAddressSnapshot | null | undefined): DeliveryAddressLine[] {
  if (!address) {
    return [];
  }

  const company = address.company?.trim() || null;
  const lines: Array<[string | null | undefined, DeliveryAddressLine['kind']]> = [
    [company ?? address.recipientName, 'title'],
    [company ? address.recipientName : null, 'line'],
    [address.addressLine1, 'line'],
    [address.addressLine2, 'line'],
    [[address.postalCode, address.city].filter((part) => part?.trim()).join(' '), 'line'],
    [
      [address.state, address.country?.trim() ? getCountryDisplayName(address.country) : null]
        .filter((part) => part?.trim())
        .join(', '),
      'line',
    ],
    [address.phone, 'phone'],
  ];

  return lines.map(([text, kind]) => ({ text: (text ?? '').trim(), kind })).filter((line) => line.text.length > 0);
}
