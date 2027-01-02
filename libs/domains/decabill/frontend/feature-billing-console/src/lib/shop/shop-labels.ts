import type {
  ArticleOrder,
  ArticleOrderStatus,
  ArticleOrderWithdrawResponse,
  DeliveryAddressSnapshot,
  InventoryWithdrawalRequestKind,
  OrderHandling,
  ServicePlanArticleMode,
  ShopStockStatus,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { formatBillingMoney } from '@forepath/decabill/frontend/ui-billing-format';
import type { FpcBadgeTone, FpcTableState } from '@forepath/shared/frontend/ui-components';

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
    case 'withdrawn':
      return $localize`:@@featureShop-orderStatusWithdrawn:Withdrawn`;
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
    case 'withdrawn':
    case 'cancelled':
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

/**
 * Statutory withdrawal is possible until fulfilment started (waiting for confirmation, backordered, or confirmed with
 * nothing taken from stock yet); the server decides and sends it as `withdrawalEligibility`.
 */
export function isArticleOrderWithdrawable(
  order: Pick<ArticleOrder, 'withdrawalEligibility'> | null | undefined,
): boolean {
  return order?.withdrawalEligibility?.canWithdraw === true;
}

/**
 * What a withdrawal did, as sentences for the success alert (customer and administrator views): the voided invoice, or
 * the credit note(s) of a paid invoice and the state of the automatic refund.
 */
export function formatArticleOrderWithdrawalResult(response: ArticleOrderWithdrawResponse): string {
  const number = response.orderNumber;
  const result = response.withdrawalResult;
  const sentences = [$localize`:@@featureShop-withdrawResultWithdrawn:Order ${number}:number: was withdrawn.`];

  if (result?.invoiceOutcome === 'voided') {
    sentences.push($localize`:@@featureShop-withdrawResultVoided:The open invoice was voided.`);
  }

  if (result?.invoiceOutcome === 'credited') {
    const creditNotes = (result.creditNoteNumbers ?? []).join(', ');
    const amount =
      result.refundGross !== undefined && result.refundGross !== null
        ? formatBillingMoney(result.refundGross, response.currency)
        : null;

    if (amount && creditNotes) {
      sentences.push(
        $localize`:@@featureShop-withdrawResultCreditedAmountNumbers:The paid amount of ${amount}:amount: was credited (credit note ${creditNotes}:creditNotes:).`,
      );
    } else if (amount) {
      sentences.push(
        $localize`:@@featureShop-withdrawResultCreditedAmount:The paid amount of ${amount}:amount: was credited.`,
      );
    } else if (creditNotes) {
      sentences.push(
        $localize`:@@featureShop-withdrawResultCreditedNumbers:The paid amount was credited (credit note ${creditNotes}:creditNotes:).`,
      );
    } else {
      sentences.push($localize`:@@featureShop-withdrawResultCredited:The paid amount was credited.`);
    }
  }

  switch (result?.paymentRefundStatus) {
    case 'pending':
      sentences.push(
        $localize`:@@featureShop-withdrawResultRefundPending:The refund to the original payment method is being processed.`,
      );
      break;
    case 'succeeded':
      sentences.push(
        $localize`:@@featureShop-withdrawResultRefundSucceeded:The amount was refunded to the original payment method.`,
      );
      break;
    case 'failed':
      sentences.push(
        $localize`:@@featureShop-withdrawResultRefundFailed:The automatic refund could not be completed: the credited amount stays on your customer account and is used for open invoices. Contact us to have it paid out instead.`,
      );
      break;
  }

  return sentences.join(' ');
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

const ARTICLE_ORDER_STATUS_ICONS: Record<ArticleOrderStatus, string> = {
  pending_confirmation: 'hourglass-split',
  backordered: 'clock-history',
  confirmed: 'check2',
  shipped: 'truck',
  partially_rejected: 'exclamation-triangle',
  declined: 'x-circle',
  cancelled: 'slash-circle',
  withdrawn: 'box-arrow-left',
};

export function articleOrderState(status: ArticleOrderStatus): FpcTableState {
  return {
    label: getArticleOrderStatusLabel(status),
    tone: getArticleOrderStatusBadgeTone(status),
    icon: ARTICLE_ORDER_STATUS_ICONS[status],
  };
}
