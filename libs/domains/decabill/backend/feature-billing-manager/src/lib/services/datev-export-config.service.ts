import { DEFAULT_TENANT, areTenantsNumbersShared, envCronOrDefault } from '@forepath/shared/backend';
import {
  GLOBAL_SETTINGS_SCOPE,
  getTenantSettingOverride,
  resolveSettingValue,
} from '@forepath/shared/backend/util-settings-overrides';
import { Injectable, Logger, OnModuleInit } from '@nestjs/common';

import { parseBooleanEnv } from '../utils/datev-format.util';

import { TenantsGlobalViewsConfigService } from './tenants-global-views-config.service';

export interface DatevTenantExportConfig {
  consultantNumber: string;
  clientNumber: string;
  chartOfAccounts: 'SKR03' | 'SKR04';
  accountLength: number;
  revenueAccountStandard: string;
  revenueAccountReduced: string;
  revenueAccountReverseCharge: string;
  revenueAccountOss: string;
  revenueAccountThirdCountry: string;
  /** Revenue account of shipping charges (domestic VAT); empty: the regular revenue account of their rate. */
  revenueAccountShipping?: string;
  expenseAccountStandard: string;
  expenseAccountReduced: string;
  expenseAccountReverseCharge: string;
  expenseAccountOss: string;
  expenseAccountThirdCountry: string;
  debtorAccountStart: number;
  debtorAccountEnd: number;
  creditorAccountStart: number;
  creditorAccountEnd: number;
  buKeyStandard: string;
  buKeyReduced: string;
  buKeyReverseCharge: string;
  buKeyOss: string;
  buKeyThirdCountry: string;
  expenseBuKeyStandard: string;
  expenseBuKeyReduced: string;
  includeDocuments: boolean;
  /** Export bookings that originate from bank statement lines (off when the advisor gets bank data directly). */
  includeBankPostings: boolean;
  dictationAbbr: string;
  fiscalYearStartMonth: number;
}

interface DatevTenantConfigOverrides {
  consultantNumber?: string;
  clientNumber?: string;
  chartOfAccounts?: 'SKR03' | 'SKR04';
  accountLength?: number;
  revenueAccountStandard?: string;
  revenueAccountReduced?: string;
  revenueAccountReverseCharge?: string;
  revenueAccountOss?: string;
  revenueAccountThirdCountry?: string;
  revenueAccountShipping?: string;
  expenseAccountStandard?: string;
  expenseAccountReduced?: string;
  expenseAccountReverseCharge?: string;
  expenseAccountOss?: string;
  expenseAccountThirdCountry?: string;
  debtorAccountStart?: number;
  debtorAccountEnd?: number;
  creditorAccountStart?: number;
  creditorAccountEnd?: number;
  buKeyStandard?: string;
  buKeyReduced?: string;
  buKeyReverseCharge?: string;
  buKeyOss?: string;
  buKeyThirdCountry?: string;
  expenseBuKeyStandard?: string;
  expenseBuKeyReduced?: string;
  includeDocuments?: boolean;
  includeBankPostings?: boolean;
  dictationAbbr?: string;
  fiscalYearStartMonth?: number;
}

@Injectable()
export class DatevExportConfigService implements OnModuleInit {
  private readonly logger = new Logger(DatevExportConfigService.name);
  private tenantOverrides: Record<string, DatevTenantConfigOverrides> = {};
  /** Set while resolving synchronously for the consolidated export (see `resolveForTenant`). */
  private consolidatedResolution = false;

  constructor(private readonly tenantsGlobalViewsConfig: TenantsGlobalViewsConfigService) {}

  onModuleInit(): void {
    this.tenantOverrides = this.parseTenantConfigJson(process.env.BILLING_DATEV_TENANT_CONFIG);
    this.validateDebtorRanges();
  }

  isEnabled(): boolean {
    return parseBooleanEnv('BILLING_DATEV_EXPORT_ENABLED', true);
  }

  isUnifiedExportEnabled(): boolean {
    return this.isEnabled() && parseBooleanEnv('BILLING_DATEV_UNIFIED_EXPORT_ENABLED', false);
  }

  getUnifiedExportAllowedTenants(): readonly string[] {
    return this.tenantsGlobalViewsConfig.getAllowedTenants();
  }

  isUnifiedExportAllowedForTenant(tenantId: string): boolean {
    return this.isUnifiedExportEnabled() && this.tenantsGlobalViewsConfig.isGlobalViewsAllowedForTenant(tenantId);
  }

  getExportTimezone(): string {
    return process.env.BILLING_DATEV_EXPORT_TIMEZONE ?? 'Europe/Berlin';
  }

  getExportCronPattern(): string {
    return envCronOrDefault('BILLING_DATEV_EXPORT_CRON', '0 0 1 * *');
  }

  /**
   * `consolidated`: resolution for the operator's consolidated (unified) export. Tenant console overrides are ignored
   * there, so a tenant cannot steer accounts / keys in the operator's books; `BILLING_DATEV_TENANT_CONFIG` still applies.
   */
  resolveForTenant(tenantId: string, options?: { consolidated?: boolean }): DatevTenantExportConfig | null {
    const previous = this.consolidatedResolution;

    this.consolidatedResolution = options?.consolidated === true;

    try {
      return this.resolveForTenantInternal(tenantId);
    } finally {
      this.consolidatedResolution = previous;
    }
  }

  private resolveForTenantInternal(tenantId: string): DatevTenantExportConfig | null {
    if (!this.isEnabled()) {
      return null;
    }

    const chartOfAccounts = this.resolveChartOfAccounts(tenantId);
    const config: DatevTenantExportConfig = {
      consultantNumber: this.resolveString(tenantId, 'consultantNumber', 'BILLING_DATEV_CONSULTANT_NUMBER'),
      clientNumber: this.resolveString(tenantId, 'clientNumber', 'BILLING_DATEV_CLIENT_NUMBER'),
      chartOfAccounts,
      accountLength: this.resolveNumber(tenantId, 'accountLength', 'BILLING_DATEV_ACCOUNT_LENGTH', 4),
      revenueAccountStandard: this.resolveString(
        tenantId,
        'revenueAccountStandard',
        chartOfAccounts === 'SKR04'
          ? 'BILLING_DATEV_REVENUE_ACCOUNT_STANDARD'
          : 'BILLING_DATEV_REVENUE_ACCOUNT_STANDARD',
        chartOfAccounts === 'SKR04' ? '4400' : '8400',
      ),
      revenueAccountShipping: this.resolveString(
        tenantId,
        'revenueAccountShipping',
        'BILLING_SHIPPING_REVENUE_ACCOUNT',
        '',
      ),
      revenueAccountReduced: this.resolveString(
        tenantId,
        'revenueAccountReduced',
        'BILLING_DATEV_REVENUE_ACCOUNT_REDUCED',
        chartOfAccounts === 'SKR04' ? '4300' : '8300',
      ),
      revenueAccountReverseCharge: this.resolveString(
        tenantId,
        'revenueAccountReverseCharge',
        'BILLING_DATEV_REVENUE_ACCOUNT_REVERSE_CHARGE',
        chartOfAccounts === 'SKR04' ? '4336' : '8336',
      ),
      revenueAccountOss: this.resolveString(
        tenantId,
        'revenueAccountOss',
        'BILLING_DATEV_REVENUE_ACCOUNT_OSS',
        chartOfAccounts === 'SKR04' ? '4400' : '8400',
      ),
      revenueAccountThirdCountry: this.resolveString(
        tenantId,
        'revenueAccountThirdCountry',
        'BILLING_DATEV_REVENUE_ACCOUNT_THIRD_COUNTRY',
        chartOfAccounts === 'SKR04' ? '4338' : '8338',
      ),
      expenseAccountStandard: this.resolveString(
        tenantId,
        'expenseAccountStandard',
        'BILLING_DATEV_EXPENSE_ACCOUNT_STANDARD',
        chartOfAccounts === 'SKR04' ? '5900' : '4900',
      ),
      expenseAccountReduced: this.resolveString(
        tenantId,
        'expenseAccountReduced',
        'BILLING_DATEV_EXPENSE_ACCOUNT_REDUCED',
        chartOfAccounts === 'SKR04' ? '5900' : '4900',
      ),
      expenseAccountReverseCharge: this.resolveString(
        tenantId,
        'expenseAccountReverseCharge',
        'BILLING_DATEV_EXPENSE_ACCOUNT_REVERSE_CHARGE',
        chartOfAccounts === 'SKR04' ? '5900' : '4900',
      ),
      expenseAccountOss: this.resolveString(
        tenantId,
        'expenseAccountOss',
        'BILLING_DATEV_EXPENSE_ACCOUNT_OSS',
        chartOfAccounts === 'SKR04' ? '5900' : '4900',
      ),
      expenseAccountThirdCountry: this.resolveString(
        tenantId,
        'expenseAccountThirdCountry',
        'BILLING_DATEV_EXPENSE_ACCOUNT_THIRD_COUNTRY',
        chartOfAccounts === 'SKR04' ? '5900' : '4900',
      ),
      debtorAccountStart: this.resolveNumber(
        tenantId,
        'debtorAccountStart',
        'BILLING_DATEV_DEBTOR_ACCOUNT_START',
        10_000,
      ),
      debtorAccountEnd: this.resolveNumber(tenantId, 'debtorAccountEnd', 'BILLING_DATEV_DEBTOR_ACCOUNT_END', 69_999),
      creditorAccountStart: this.resolveNumber(
        tenantId,
        'creditorAccountStart',
        'BILLING_DATEV_CREDITOR_ACCOUNT_START',
        70_000,
      ),
      creditorAccountEnd: this.resolveNumber(
        tenantId,
        'creditorAccountEnd',
        'BILLING_DATEV_CREDITOR_ACCOUNT_END',
        99_999,
      ),
      buKeyStandard: this.resolveString(tenantId, 'buKeyStandard', 'BILLING_DATEV_BU_KEY_STANDARD', ''),
      buKeyReduced: this.resolveString(tenantId, 'buKeyReduced', 'BILLING_DATEV_BU_KEY_REDUCED', ''),
      buKeyReverseCharge: this.resolveString(tenantId, 'buKeyReverseCharge', 'BILLING_DATEV_BU_KEY_REVERSE_CHARGE', ''),
      buKeyOss: this.resolveString(tenantId, 'buKeyOss', 'BILLING_DATEV_BU_KEY_OSS', ''),
      buKeyThirdCountry: this.resolveString(tenantId, 'buKeyThirdCountry', 'BILLING_DATEV_BU_KEY_THIRD_COUNTRY', ''),
      expenseBuKeyStandard: this.resolveString(
        tenantId,
        'expenseBuKeyStandard',
        'BILLING_DATEV_EXPENSE_BU_KEY_STANDARD',
        '',
      ),
      expenseBuKeyReduced: this.resolveString(
        tenantId,
        'expenseBuKeyReduced',
        'BILLING_DATEV_EXPENSE_BU_KEY_REDUCED',
        '',
      ),
      includeDocuments: this.resolveBoolean(
        tenantId,
        'includeDocuments',
        'BILLING_DATEV_EXPORT_INCLUDE_DOCUMENTS',
        true,
      ),
      includeBankPostings: this.resolveBoolean(
        tenantId,
        'includeBankPostings',
        'BILLING_DATEV_EXPORT_INCLUDE_BANK_POSTINGS',
        true,
      ),
      dictationAbbr: this.resolveString(tenantId, 'dictationAbbr', 'BILLING_DATEV_EXPORT_DICTATION_ABBR', 'DEC'),
      fiscalYearStartMonth: this.resolveNumber(
        tenantId,
        'fiscalYearStartMonth',
        'BILLING_DATEV_FISCAL_YEAR_START_MONTH',
        1,
      ),
    };

    if (!config.consultantNumber || !config.clientNumber) {
      return null;
    }

    return config;
  }

  resolveUnified(): DatevTenantExportConfig | null {
    return this.resolveForTenant('unified');
  }

  /**
   * Tenant whose console overrides apply. The consolidated export uses the values for all tenants only, so neither a
   * tenant's overrides nor a tenant that happens to be called `unified` can steer it.
   */
  private settingsTenant(tenantId: string): string {
    return this.consolidatedResolution || tenantId === 'unified' ? GLOBAL_SETTINGS_SCOPE : tenantId;
  }

  private resolveChartOfAccounts(tenantId: string): 'SKR03' | 'SKR04' {
    const stored = getTenantSettingOverride(
      'BILLING_DATEV_CHART_OF_ACCOUNTS',
      this.settingsTenant(tenantId),
    )?.toUpperCase();

    if (stored === 'SKR03' || stored === 'SKR04') {
      return stored;
    }

    const override = this.tenantOverrides[tenantId]?.chartOfAccounts;
    const global = (
      resolveSettingValue('BILLING_DATEV_CHART_OF_ACCOUNTS', this.settingsTenant(tenantId)) ?? 'SKR03'
    ).toUpperCase();

    if (override) {
      return override;
    }

    return global === 'SKR04' ? 'SKR04' : 'SKR03';
  }

  private resolveString(
    tenantId: string,
    key: keyof DatevTenantConfigOverrides,
    envKey: string,
    fallback = '',
  ): string {
    const stored = getTenantSettingOverride(envKey, this.settingsTenant(tenantId));

    if (stored !== undefined) {
      return stored;
    }

    const override = this.tenantOverrides[tenantId]?.[key];

    if (typeof override === 'string') {
      return override;
    }

    return resolveSettingValue(envKey, this.settingsTenant(tenantId)) ?? fallback;
  }

  private resolveNumber(
    tenantId: string,
    key: keyof DatevTenantConfigOverrides,
    envKey: string,
    fallback: number,
  ): number {
    const stored = getTenantSettingOverride(envKey, this.settingsTenant(tenantId));

    if (stored !== undefined && Number.isFinite(Number.parseInt(stored, 10))) {
      return Number.parseInt(stored, 10);
    }

    const override = this.tenantOverrides[tenantId]?.[key];

    if (typeof override === 'number') {
      return override;
    }

    const parsed = parseInt(resolveSettingValue(envKey, this.settingsTenant(tenantId)) ?? String(fallback), 10);

    return Number.isFinite(parsed) ? parsed : fallback;
  }

  private resolveBoolean(
    tenantId: string,
    key: keyof DatevTenantConfigOverrides,
    envKey: string,
    fallback: boolean,
  ): boolean {
    const stored = getTenantSettingOverride(envKey, this.settingsTenant(tenantId));

    if (stored === 'true' || stored === 'false') {
      return stored === 'true';
    }

    const override = this.tenantOverrides[tenantId]?.[key];

    if (typeof override === 'boolean') {
      return override;
    }

    const raw = resolveSettingValue(envKey, this.settingsTenant(tenantId))?.trim().toLowerCase();

    if (raw === 'true' || raw === '1') {
      return true;
    }

    if (raw === 'false' || raw === '0') {
      return false;
    }

    return fallback;
  }

  private parseTenantConfigJson(raw: string | undefined): Record<string, DatevTenantConfigOverrides> {
    if (!raw?.trim()) {
      return {};
    }

    try {
      const parsed = JSON.parse(raw) as Record<string, DatevTenantConfigOverrides>;

      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch (error) {
      this.logger.warn('Failed to parse BILLING_DATEV_TENANT_CONFIG JSON', error);

      return {};
    }
  }

  private validateDebtorRanges(): void {
    // Overlap only matters when numbers are tenant-isolated (unified export can collide).
    if (areTenantsNumbersShared()) {
      return;
    }

    const ranges = new Map<string, { start: number; end: number }>();

    for (const [tenantId, config] of Object.entries(this.tenantOverrides)) {
      if (tenantId === 'unified') {
        continue;
      }

      if (config.debtorAccountStart != null && config.debtorAccountEnd != null) {
        ranges.set(tenantId, { start: config.debtorAccountStart, end: config.debtorAccountEnd });
      }
    }

    const defaultConfig = this.resolveForTenant(DEFAULT_TENANT);

    if (defaultConfig) {
      ranges.set(DEFAULT_TENANT, {
        start: defaultConfig.debtorAccountStart,
        end: defaultConfig.debtorAccountEnd,
      });
    }

    const entries = [...ranges.entries()];

    for (let i = 0; i < entries.length; i += 1) {
      for (let j = i + 1; j < entries.length; j += 1) {
        const [tenantA, rangeA] = entries[i];
        const [tenantB, rangeB] = entries[j];

        if (rangeA.start <= rangeB.end && rangeB.start <= rangeA.end) {
          this.logger.warn(
            `DATEV debtor account ranges overlap between tenants ${tenantA} and ${tenantB}. Unified exports may collide.`,
          );
        }
      }
    }
  }
}
