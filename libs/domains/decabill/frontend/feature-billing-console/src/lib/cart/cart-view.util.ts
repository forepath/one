import type {
  CartItem,
  CartTotals,
  CheckoutComponentResult,
  CheckoutComponentStatus,
  ProviderDetail,
} from '@forepath/decabill/frontend/data-access-billing-console';
import type { FpcBadgeTone } from '@forepath/shared/frontend/ui-components';

import { formatBillingMoney } from '../billing-format';
import { getBillingIntervalLabel, getPromotionAdvantageText } from '../billing-status-labels';
import { formatInventoryQuantity } from '../inventory/inventory-labels';
import type { PricingTotalsLeadingRow, PricingTotalsSummary } from '../pricing-totals-summary/pricing-totals.util';

/** Shared view helpers of the cart sidebar and the checkout page. */

export interface CartBadge {
  label: string;
  tone: FpcBadgeTone;
}

export function cartLineTitle(item: CartItem): string {
  return item.article?.name ?? item.plan?.planName ?? '';
}

/** Article lines: "2 pieces"; plan lines: the billing interval ("Monthly", "One time"). */
export function cartLineSubtitle(item: CartItem): string {
  if (item.article) {
    return formatInventoryQuantity(item.article.quantity, item.article.unit);
  }

  if (item.plan) {
    return getBillingIntervalLabel(item.plan.billingIntervalValue, item.plan.billingIntervalType);
  }

  return '';
}

function configString(config: Record<string, unknown>, key: string): string | null {
  const value = config[key];

  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

/** Short configuration summary of a plan line (provider, region or location, server type); one entry per fact. */
export function cartPlanConfigFacts(item: CartItem, providers: ProviderDetail[] | null | undefined): string[] {
  const config = item.plan?.requestedConfig ?? {};
  const facts: string[] = [];
  const provider = configString(config, 'provider');

  if (provider) {
    facts.push(providers?.find((entry) => entry.id === provider)?.displayName?.trim() || provider);
  }

  const geography = configString(config, 'location') ?? configString(config, 'region');

  if (geography) {
    facts.push(geography);
  }

  const serverType = configString(config, 'serverType');

  if (serverType) {
    facts.push(serverType);
  }

  return facts;
}

/** State badges of a line: backorder, unavailable, needs confirmation. */
export function cartLineBadges(item: CartItem): CartBadge[] {
  const badges: CartBadge[] = [];

  if (item.state === 'unavailable') {
    badges.push({ label: $localize`:@@featureCart-stateUnavailable:Unavailable`, tone: 'danger' });
  } else if (item.state === 'backorder') {
    badges.push({ label: $localize`:@@featureCart-stateBackorder:Backorder`, tone: 'primary' });
  }

  if (item.article?.needsConfirmation || item.plan?.needsConfirmation) {
    badges.push({ label: $localize`:@@featureCart-stateNeedsConfirmation:Needs confirmation`, tone: 'warning' });
  }

  return badges;
}

export function formatCartAmount(amount: number | null | undefined, currency: string): string {
  return formatBillingMoney(amount ?? null, currency);
}

/** Recurring price of a plan line ("12.00 EUR / Monthly"); null for articles and one-time plans. */
export function cartRecurringLabel(item: CartItem): string | null {
  if (!item.plan || item.recurringNet === null || item.plan.billingIntervalType === 'once') {
    return null;
  }

  return `${formatBillingMoney(item.recurringNet, item.currency)} / ${getBillingIntervalLabel(
    item.plan.billingIntervalValue,
    item.plan.billingIntervalType,
  )}`;
}

export function cartTotalsSummary(totals: CartTotals): PricingTotalsSummary {
  return {
    // The invoices tax the discounted amounts plus shipping: the subtotal is after the discount, with shipping.
    subtotalNet: Math.round((totals.subtotalNet - totals.discountNet + (totals.shippingNet ?? 0)) * 100) / 100,
    taxRows: totals.taxBreakdown.map((row) => ({ taxRate: row.taxRate, taxAmount: row.taxAmount })),
    totalGross: totals.totalGross,
  };
}

/**
 * With a discount or shipping: the products, the discount and the shipping (amount, or "Free" once the threshold is
 * reached), above the subtotal they add up to.
 */
export function cartTotalsLeadingRows(totals: CartTotals): PricingTotalsLeadingRow[] {
  const shipping = totals.shippingNet ?? 0;
  const showShipping = shipping > 0 || totals.shippingFree === true;

  if (totals.discountNet <= 0 && !showShipping) {
    return [];
  }

  const rows: PricingTotalsLeadingRow[] = [
    { label: $localize`:@@featureSubscriptions-productBase:Product total (net)`, amount: totals.subtotalNet },
  ];

  if (totals.discountNet > 0) {
    rows.push({ label: $localize`:@@featureCart-discount:Discount`, amount: -totals.discountNet });
  }

  if (showShipping) {
    rows.push({
      label: $localize`:@@featureCart-shipping:Shipping (net)`,
      amount: shipping,
      ...(shipping > 0 ? {} : { text: $localize`:@@featureCart-shippingFree:Free` }),
    });
  }

  rows[rows.length - 1]!.borderBottom = true;

  return rows;
}

export function checkoutStatusBadge(status: CheckoutComponentStatus): CartBadge {
  switch (status) {
    case 'placed':
      return { label: $localize`:@@featureCart-resultPlaced:Placed`, tone: 'success' };
    case 'awaiting_confirmation':
      return { label: $localize`:@@featureCart-resultAwaitingConfirmation:Awaiting confirmation`, tone: 'warning' };
    case 'backordered':
      return { label: $localize`:@@featureCart-resultBackordered:Backordered`, tone: 'primary' };
    default:
      return { label: $localize`:@@featureCart-resultFailed:Not placed`, tone: 'danger' };
  }
}

/** Title of a checkout component: the article order or the subscription (with its number once placed). */
export function checkoutComponentTitle(component: CheckoutComponentResult): string {
  if (component.kind === 'article_order') {
    return component.articleOrderNumber
      ? $localize`:@@featureCart-resultArticleOrderNumbered:Article order ${component.articleOrderNumber}:number:`
      : $localize`:@@featureCart-resultArticleOrder:Article order`;
  }

  return component.subscriptionNumber
    ? $localize`:@@featureCart-resultSubscriptionNumbered:Subscription ${component.subscriptionNumber}:number:`
    : $localize`:@@featureCart-resultSubscription:Subscription`;
}

/** What a plan line's code gives, in the console language (the server's summary is English). */
export function cartPromotionText(item: Pick<CartItem, 'promotion' | 'promotionSummary'>): string {
  return item.promotion
    ? getPromotionAdvantageText({ ...item.promotion, advantageSummary: item.promotionSummary })
    : (item.promotionSummary ?? '');
}
