import {
  formatOsImageLabel,
  type CartItem,
  type CartTotals,
  type CheckoutComponentResult,
  type CheckoutComponentStatus,
  type ProviderDetail,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { formatBillingDate, formatBillingMoney } from '@forepath/decabill/frontend/ui-billing-format';
import type { FpcBadgeTone } from '@forepath/shared/frontend/ui-components';

import { getBillingIntervalLabel, getPromotionAdvantageText } from '../billing-status-labels';
import { isDomainPlan } from '../domain-plan.util';
import { formatInventoryQuantity } from '../inventory/inventory-labels';
import type {
  PricingTotalsLeadingRow,
  PricingTotalsSummary,
  PricingTotalsTrailingGroup,
} from '../pricing-totals-summary/pricing-totals.util';

/** Shared view helpers of the cart sidebar and the checkout page. */

export interface CartBadge {
  label: string;
  tone: FpcBadgeTone;
}

/** Name of a line; a domain is known by its name, not by its plan. */
export function cartLineTitle(item: CartItem): string {
  const domain = isDomainPlan(item.plan) ? configString(item.plan?.requestedConfig ?? {}, 'domain') : null;

  return domain ?? item.article?.name ?? item.plan?.planName ?? '';
}

/** Article lines: "2 pieces"; plan lines: the billing interval ("Monthly", "One time"). */
export function cartLineSubtitle(item: CartItem): string {
  if (item.article) {
    return formatInventoryQuantity(item.article.quantity, item.article.unit);
  }

  if (item.plan) {
    const interval = getBillingIntervalLabel(item.plan.billingIntervalValue, item.plan.billingIntervalType);

    return isDomainPlan(item.plan) ? `${item.plan.planName}, ${interval}` : interval;
  }

  return '';
}

function configString(config: Record<string, unknown>, key: string): string | null {
  const value = config[key];

  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

/** Short configuration summary of a plan line (provider, region or location, server type, OS); one entry per fact. */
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

  const osImage = configString(config, 'osImage');

  if (osImage) {
    facts.push(formatOsImageLabel(osImage));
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

/**
 * Label of a plan line's recurring price, next to "Now (net)": "Monthly (net)", "Every 3 months (net)" ("Monatlich
 * (netto)"); null for articles and one-time plans.
 */
export function cartRecurringDueLabel(item: CartItem): string | null {
  if (!item.plan || item.recurringNet === null || item.plan.billingIntervalType === 'once') {
    return null;
  }

  const interval = getBillingIntervalLabel(item.plan.billingIntervalValue, item.plan.billingIntervalType);

  return $localize`:@@featureCart-intervalNet:${interval}:interval: (net)`;
}

/** Label of a plan line's first period when it is charged by the day; null when it costs the full period price. */
export function cartFirstPeriodLabel(item: CartItem): string | null {
  const first = item.plan?.firstPeriod;

  if (!first) {
    return null;
  }

  return $localize`:@@featureCart-firstPeriodNet:Until ${formatBillingDate(first.endsAt, '-')}:date: (${first.days}:days: of ${first.fullDays}:fullDays: days, net)`;
}

/** What a line costs with the order (net, before its discount): the first charge plus setup fees. */
export function cartLineNowNet(item: CartItem): number | null {
  return item.dueNowNet == null ? null : Math.round((item.dueNowNet + (item.setupNet ?? 0)) * 100) / 100;
}

/** Price rows of a plan line that differ from its regular price: setup fee and first rate (net). */
export function cartStartPriceRows(item: CartItem): Array<{ key: string; label: string; amount: number }> {
  const rows: Array<{ key: string; label: string; amount: number }> = [];
  const setupNet = item.setupNet ?? 0;
  const firstRate = item.plan?.firstRate;

  if (setupNet > 0) {
    rows.push({ key: 'setup', label: $localize`:@@featureCart-setupNet:Setup fee, once (net)`, amount: setupNet });
  }

  if (firstRate) {
    rows.push({
      key: 'first',
      label: $localize`:@@featureCart-firstRateNet:Price until ${formatBillingDate(firstRate.endsAt, '-')}:date: (net)`,
      amount: firstRate.totalNet,
    });
  }

  return rows;
}

export function cartTotalsSummary(totals: CartTotals): PricingTotalsSummary {
  return {
    // The invoices tax the discounted amounts plus shipping: the subtotal is after the discount, with shipping.
    subtotalNet: Math.round((totals.subtotalNet - totals.discountNet + (totals.shippingNet ?? 0)) * 100) / 100,
    taxRows: totals.taxBreakdown.map((row) => ({ taxRate: row.taxRate, taxAmount: row.taxAmount })),
    totalGross: totals.totalGross,
  };
}

/** Title of the card with what is due with the order (the recurring cards are titled by interval: "Monthly", ...). */
export function cartTotalDueNowLabel(): string {
  return $localize`:@@featureCart-totalNow:Now`;
}

/**
 * Recurring plan prices of a currency after the order, per billing interval ("Monthly", "Every 3 months", in the order
 * the intervals first appear): net, taxes per rate (the lines' rates) and gross. One-time plans and articles have none.
 */
export function cartRecurringGroups(items: CartItem[], currency: string): PricingTotalsTrailingGroup[] {
  const groups = new Map<string, { title: string; net: number; taxByRate: Map<number, number> }>();

  for (const item of items) {
    if (
      !item.plan ||
      item.currency !== currency ||
      item.recurringNet === null ||
      item.recurringNet === undefined ||
      item.plan.billingIntervalType === 'once'
    ) {
      continue;
    }

    const key = `${item.plan.billingIntervalValue}:${item.plan.billingIntervalType}`;
    const group = groups.get(key) ?? {
      title: getBillingIntervalLabel(item.plan.billingIntervalValue, item.plan.billingIntervalType),
      net: 0,
      taxByRate: new Map<number, number>(),
    };
    const rate = Number(item.taxRate) || 0;

    group.net += item.recurringNet;
    group.taxByRate.set(rate, (group.taxByRate.get(rate) ?? 0) + (item.recurringNet * rate) / 100);
    groups.set(key, group);
  }

  return [...groups.values()].map((group) => {
    const taxRows = [...group.taxByRate.entries()]
      .map(([taxRate, taxAmount]) => ({ taxRate, taxAmount: roundCents(taxAmount) }))
      .sort((a, b) => a.taxRate - b.taxRate);
    const subtotalNet = roundCents(group.net);

    return {
      title: group.title,
      summary: {
        subtotalNet,
        taxRows,
        totalGross: roundCents(subtotalNet + taxRows.reduce((sum, row) => sum + row.taxAmount, 0)),
      },
    };
  });
}

function roundCents(value: number): number {
  return Math.round(value * 100) / 100;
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
