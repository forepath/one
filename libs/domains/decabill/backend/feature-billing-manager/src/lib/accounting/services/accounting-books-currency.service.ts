import { TENANTS, type TenantsApi } from '@decabill/platform-api';
import { runWithTenantId } from '@forepath/shared/backend';
import {
  getEnvironmentSettingValue,
  getTenantSettingOverride,
  resolveSettingValue,
  type SettingsLevel,
} from '@forepath/shared/backend/util-settings-overrides';
import {
  Inject,
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  OnApplicationBootstrap,
} from '@nestjs/common';

import { AccountingConfigService } from './accounting-config.service';

export const FUNCTIONAL_CURRENCY_SETTING = 'BILLING_ACCOUNTING_FUNCTIONAL_CURRENCY';
export const ACCOUNTING_ENABLED_SETTING = 'BILLING_ACCOUNTING_ENABLED';

/**
 * Issuer settings accounting needs before a tenant books (AccountingConfigService prerequisites): completing them
 * brings a tenant into the shared books, clearing one takes it out.
 */
export const ACCOUNTING_ISSUER_PREREQUISITE_SETTINGS = [
  'BILLING_ISSUER_NAME',
  'BILLING_ISSUER_ADDRESS_LINE1',
  'BILLING_ISSUER_POSTAL_CODE',
  'BILLING_ISSUER_CITY',
  'BILLING_ISSUER_COUNTRY',
] as const;

/** Every setting whose change can change which tenants share the books or their functional currency. */
export const BOOKS_CURRENCY_RELEVANT_SETTINGS: ReadonlySet<string> = new Set([
  FUNCTIONAL_CURRENCY_SETTING,
  ACCOUNTING_ENABLED_SETTING,
  ...ACCOUNTING_ISSUER_PREREQUISITE_SETTINGS,
]);

/** Tenants of the books grouped by their functional currency (sorted by currency, tenants sorted). */
export interface BooksCurrencyGroup {
  currency: string;
  tenantIds: string[];
}

export interface BooksCurrencyState {
  /** All tenants sharing the books use one functional currency (always true for zero or one tenant). */
  consistent: boolean;
  groups: BooksCurrencyGroup[];
}

/** A pending settings write (`value` null = reset of the override). `key` defaults to the functional currency. */
export interface FunctionalCurrencyChange {
  key?: string;
  level: SettingsLevel;
  tenantId?: string;
  value: string | null;
}

/** Same rule as `parseBooleanEnv(BILLING_ACCOUNTING_ENABLED, false)`: only `true` / `1` enable accounting. */
function isTrue(value: string | null | undefined): boolean {
  return ['true', '1'].includes((value ?? '').trim().toLowerCase());
}

function normalizeCurrency(value: string | null | undefined): string {
  return (value ?? 'EUR').trim().toUpperCase() || 'EUR';
}

function groupByCurrency(entries: Array<{ tenantId: string; currency: string }>): BooksCurrencyGroup[] {
  const groups = new Map<string, string[]>();

  for (const entry of entries) {
    groups.set(entry.currency, [...(groups.get(entry.currency) ?? []), entry.tenantId]);
  }

  return [...groups.entries()]
    .map(([currency, tenantIds]) => ({ currency, tenantIds: [...tenantIds].sort() }))
    .sort((a, b) => a.currency.localeCompare(b.currency));
}

/** `EUR: default, acme; USD: beta` */
export function describeBooksCurrencyGroups(groups: BooksCurrencyGroup[]): string {
  return groups.map((g) => `${g.currency}: ${g.tenantIds.join(', ')}`).join('; ');
}

/**
 * One set of books per deployment: every tenant with accounting enabled (complete prerequisites) books into the same
 * journal, so all of them must keep it in the same functional currency (`BILLING_ACCOUNTING_FUNCTIONAL_CURRENCY`, a
 * tenant-scoped setting). Settings writes that would split the currency are rejected; a mismatch that exists anyway
 * (environment drift) is logged at startup, shown in the action center and blocks postings until it is fixed.
 * Single-tenant installations are always consistent.
 */
@Injectable()
export class AccountingBooksCurrencyService implements OnApplicationBootstrap {
  private readonly logger = new Logger(AccountingBooksCurrencyService.name);

  constructor(
    private readonly config: AccountingConfigService,
    @Inject(TENANTS) private readonly tenants: TenantsApi,
  ) {}

  onApplicationBootstrap(): void {
    try {
      const state = this.state();

      if (!state.consistent) {
        this.logger.error(
          `Tenants sharing the books use different functional currencies (${describeBooksCurrencyGroups(state.groups)}); postings are blocked until ${FUNCTIONAL_CURRENCY_SETTING} is the same for all of them`,
        );
      }
    } catch (error) {
      this.logger.warn(`Could not check the functional currency of the books: ${(error as Error).message}`);
    }
  }

  /** Tenants with accounting enabled (they share the books). */
  booksTenants(): string[] {
    return this.tenants
      .getConfiguredTenants()
      .filter((tenantId) => runWithTenantId(tenantId, () => this.config.isEnabled()));
  }

  /** Functional currency per tenant sharing the books. */
  state(): BooksCurrencyState {
    const entries = this.booksTenants().map((tenantId) => ({
      tenantId,
      currency: runWithTenantId(tenantId, () => normalizeCurrency(this.config.getConfig().functionalCurrency)),
    }));
    const groups = groupByCurrency(entries);

    return { consistent: groups.length <= 1, groups };
  }

  /** Posting guard: refuses to book while the tenants of the books disagree on the functional currency. */
  assertConsistent(): void {
    if (this.tenants.getConfiguredTenants().length <= 1) {
      return;
    }

    const state = this.state();

    if (!state.consistent) {
      throw new ConflictException(
        `Posting is blocked: the tenants sharing the books use different functional currencies (${describeBooksCurrencyGroups(state.groups)}). Set ${FUNCTIONAL_CURRENCY_SETTING} to the same currency for all of them.`,
      );
    }
  }

  /**
   * Settings validation for every setting that decides who shares the books or in which currency
   * (`BOOKS_CURRENCY_RELEVANT_SETTINGS`: the functional currency, enabling accounting, the issuer prerequisites):
   * the effective state of every tenant after the write / reset is simulated and the change is rejected (400) when the
   * tenants sharing the books would then use different functional currencies. Changes that affect no tenant's
   * membership or currency, and changes that reduce an existing split (step-by-step repair), are allowed.
   */
  assertSettingChange(change: FunctionalCurrencyChange): void {
    const key = change.key ?? FUNCTIONAL_CURRENCY_SETTING;

    if (!BOOKS_CURRENCY_RELEVANT_SETTINGS.has(key) || this.tenants.getConfiguredTenants().length <= 1) {
      return;
    }

    let value = change.value === null ? null : String(change.value);

    if (key === FUNCTIONAL_CURRENCY_SETTING && value !== null) {
      value = value.trim().toUpperCase();

      // Malformed values are left to the setting's own validation.
      if (!/^[A-Z]{3}$/.test(value)) {
        return;
      }
    }

    const pending = { ...change, key, value };
    const before = this.simulate(null);
    const after = this.simulate(pending);

    if (JSON.stringify(before) === JSON.stringify(after)) {
      return;
    }

    const beforeGroups = groupByCurrency(before);
    const afterGroups = groupByCurrency(after);

    if (afterGroups.length > 1 && afterGroups.length >= beforeGroups.length) {
      throw new BadRequestException(
        `${FUNCTIONAL_CURRENCY_SETTING} must be the same for all tenants sharing the books; this change to ${key} would leave ${describeBooksCurrencyGroups(afterGroups)}`,
      );
    }
  }

  /** Tenants that would share the books (accounting enabled + issuer prerequisites) with their functional currency. */
  private simulate(
    change: (FunctionalCurrencyChange & { key: string }) | null,
  ): Array<{ tenantId: string; currency: string }> {
    const value = (key: string, tenantId: string) => this.valueAfter(key, tenantId, change);

    return this.tenants
      .getConfiguredTenants()
      .filter(
        (tenantId) =>
          isTrue(value(ACCOUNTING_ENABLED_SETTING, tenantId)) &&
          ACCOUNTING_ISSUER_PREREQUISITE_SETTINGS.every((key) => (value(key, tenantId) ?? '').trim() !== ''),
      )
      .map((tenantId) => ({ tenantId, currency: normalizeCurrency(value(FUNCTIONAL_CURRENCY_SETTING, tenantId)) }))
      .sort((a, b) => a.tenantId.localeCompare(b.tenantId));
  }

  /** Effective value of `key` for a tenant, after the pending change when it concerns this key. */
  private valueAfter(
    key: string,
    tenantId: string,
    change: (FunctionalCurrencyChange & { key: string }) | null,
  ): string | undefined {
    if (!change || change.key !== key) {
      return resolveSettingValue(key, tenantId);
    }

    if (change.level === 'tenant') {
      if (change.tenantId !== tenantId) {
        return resolveSettingValue(key, tenantId);
      }

      // Reset of the tenant override: the value for all tenants (override, else environment) applies.
      return change.value ?? resolveSettingValue(key, '');
    }

    const tenantOverride = getTenantSettingOverride(key, tenantId);

    if (tenantOverride !== undefined) {
      return tenantOverride;
    }

    return change.value ?? getEnvironmentSettingValue(key);
  }
}
