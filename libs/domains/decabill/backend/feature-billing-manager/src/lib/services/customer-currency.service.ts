import { DEFAULT_CURRENCY, isKnownCurrency, normalizeCurrency } from '@forepath/shared/shared/util-currency';
import { BadRequestException, ConflictException, Injectable, NotFoundException, Optional } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';

import { BillingNotificationPublisher } from '../notifications/billing-notification.publisher';
import { CustomerProfilesRepository } from '../repositories/customer-profiles.repository';

/** Tenant setting with the billing currency of customers without their own (default EUR). */
export const BILLING_DEFAULT_CURRENCY_ENV = 'BILLING_DEFAULT_CURRENCY';

/** Kinds of open business that keep a customer's billing currency fixed. */
export type CustomerCurrencyBlocker =
  /** A subscription that has not ended (any status but `canceled`). */
  | 'subscriptions'
  /** An open position that is not billed yet. */
  | 'open_positions'
  /** An issued invoice (not draft/void) with a balance due other than 0 (incl. customer credit). */
  | 'invoices'
  /** A sent offer awaiting the answer, or an accepted offer with lines not fulfilled yet. */
  | 'offers'
  /** An active promotion redemption with a remaining fixed amount. */
  | 'promotions';

export interface CustomerCurrencyBlockerCount {
  reason: CustomerCurrencyBlocker;
  count: number;
}

/**
 * Thrown (409) when the billing currency of a customer cannot change because something is still open. The response
 * body carries `blockers` ({ reason, count }[]) so clients can say what has to be closed first.
 */
export class CustomerCurrencyChangeBlockedException extends ConflictException {
  constructor(readonly blockers: CustomerCurrencyBlockerCount[]) {
    super({
      statusCode: 409,
      error: 'Conflict',
      message: `The billing currency can only be changed while nothing is open (${blockers
        .map((b) => `${b.count} ${b.reason.replace('_', ' ')}`)
        .join(', ')})`,
      blockers,
    });
  }
}

/**
 * Tenant default billing currency (`BILLING_DEFAULT_CURRENCY`; EUR when unset or not a known code). Read it inside the
 * tenant context (`process.env` is tenant-aware). New billing profiles store it at creation.
 */
export function resolveTenantDefaultCurrency(): string {
  const code = normalizeCurrency(process.env[BILLING_DEFAULT_CURRENCY_ENV]);

  return isKnownCurrency(code) ? code : DEFAULT_CURRENCY;
}

const OPEN_ITEMS_SQL = `SELECT
  (SELECT COUNT(*) FROM billing_subscriptions WHERE user_id = $1 AND status <> 'canceled')::int AS subscriptions,
  (SELECT COUNT(*) FROM billing_open_positions WHERE user_id = $1 AND invoice_ref_id IS NULL)::int AS open_positions,
  (SELECT COUNT(*) FROM billing_invoices
    WHERE user_id = $1 AND status NOT IN ('draft', 'void') AND balance_due <> 0)::int AS invoices,
  (SELECT COUNT(*) FROM billing_offers o
    WHERE o.user_id = $1 AND (o.status = 'archived' OR (o.status = 'accepted' AND EXISTS (
      SELECT 1 FROM billing_offer_line_items li WHERE li.offer_id = o.id AND li.fulfillment_status <> 'completed'))))::int
    AS offers,
  (SELECT COUNT(*) FROM billing_promotion_redemptions
    WHERE user_id = $1 AND status = 'active' AND COALESCE(remaining_amount_net, 0) > 0)::int AS promotions`;
const BLOCKERS: CustomerCurrencyBlocker[] = ['subscriptions', 'open_positions', 'invoices', 'offers', 'promotions'];

/**
 * Billing currency of customers: the profile's `billing_currency` (stored on every profile; existing profiles EUR, new
 * ones the tenant default at creation, so changing the tenant default never moves existing customers), otherwise
 * (safety net for NULL) the tenant default
 * (`BILLING_DEFAULT_CURRENCY`), otherwise EUR. It can only change while nothing is open (see
 * `CustomerCurrencyBlocker`). Read the tenant setting inside the tenant context (`process.env` is tenant-aware).
 */
@Injectable()
export class CustomerCurrencyService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly customerProfiles: CustomerProfilesRepository,
    @Optional() private readonly notifications?: BillingNotificationPublisher,
  ) {}

  /** Tenant default billing currency (`BILLING_DEFAULT_CURRENCY`; EUR when unset or not a known code). */
  tenantDefaultCurrency(): string {
    return resolveTenantDefaultCurrency();
  }

  /** Effective billing currency of a customer (profile value ?? tenant default ?? EUR). */
  async resolve(userId: string, manager?: EntityManager): Promise<string> {
    return (await this.resolveMany([userId], manager)).get(userId) ?? this.tenantDefaultCurrency();
  }

  /** Effective billing currencies of several customers (one query; every given user id is in the map). */
  async resolveMany(userIds: string[], manager?: EntityManager): Promise<Map<string, string>> {
    const fallback = this.tenantDefaultCurrency();
    const out = new Map<string, string>(userIds.map((id) => [id, fallback]));

    if (userIds.length === 0) {
      return out;
    }

    // Profiles are unique per user; no tenant filter so background jobs without a request tenant resolve them too.
    const rows: Array<{ user_id: string; billing_currency: string | null }> = await (
      manager ?? this.dataSource.manager
    ).query(
      `SELECT user_id, billing_currency FROM billing_customer_profiles
       WHERE user_id = ANY($1::uuid[]) AND billing_currency IS NOT NULL`,
      [[...new Set(userIds)]],
    );

    for (const row of rows) {
      out.set(row.user_id, normalizeCurrency(row.billing_currency, fallback));
    }

    return out;
  }

  /** Open business per kind (only kinds with a count above 0); empty when the currency may change. */
  async openItems(userId: string, manager?: EntityManager): Promise<CustomerCurrencyBlockerCount[]> {
    const [row] = await (manager ?? this.dataSource.manager).query(OPEN_ITEMS_SQL, [userId]);

    return BLOCKERS.map((reason) => ({ reason, count: Number(row?.[reason] ?? 0) })).filter((b) => b.count > 0);
  }

  /** Whether the customer's billing currency may change now. */
  async isChangeable(userId: string, manager?: EntityManager): Promise<boolean> {
    return (await this.openItems(userId, manager)).length === 0;
  }

  /** @throws CustomerCurrencyChangeBlockedException (409) while anything is open. */
  async assertChangeable(userId: string, manager?: EntityManager): Promise<void> {
    const blockers = await this.openItems(userId, manager);

    if (blockers.length > 0) {
      throw new CustomerCurrencyChangeBlockedException(blockers);
    }
  }

  /**
   * Sets the billing currency on the customer's profile (current tenant); `null` stores the current tenant default
   * code (profiles always keep an explicit code, so a later tenant default change does not move them). No-op when the
   * stored code stays the same. Returns the effective currency afterwards.
   *
   * @throws BadRequestException for an unknown currency code.
   * @throws NotFoundException when the customer has no billing profile in the current tenant.
   * @throws CustomerCurrencyChangeBlockedException (409) while anything is open.
   */
  async change(userId: string, currency: string | null): Promise<string> {
    let next: string | null = null;

    if (currency !== null && currency !== undefined && String(currency).trim() !== '') {
      next = normalizeCurrency(currency);

      if (!isKnownCurrency(next)) {
        throw new BadRequestException(`Unknown currency ${next}`);
      }
    }

    const profile = await this.customerProfiles.findByUserId(userId);

    if (!profile) {
      throw new NotFoundException('Billing profile not found');
    }

    const fallback = this.tenantDefaultCurrency();
    const current = normalizeCurrency(profile.billingCurrency, fallback);
    const effective = next ?? fallback;

    if ((profile.billingCurrency ?? null) === effective) {
      return current;
    }

    if (effective !== current) {
      await this.assertChangeable(userId);
    }

    await this.customerProfiles.update(profile.id, { billingCurrency: effective });
    this.notifications?.publishCustomerProfile('customer_profile.updated', profile, ['currency']);

    return effective;
  }
}
