import { Injectable } from '@nestjs/common';

import { DEFAULT_COLLECTION_PROVIDER } from '../constants/collection.constants';
import type { DatedRate } from '../constants/dunning-rates.constants';
import {
  COLLECTION_MODES,
  CollectionMode,
  DunningInterestRule,
  DunningMode,
  parseDunningThreshold,
  type DunningThreshold,
} from '../constants/dunning.constants';
import type { InterestRuleConfig } from '../utils/dunning-interest.util';

export interface DunningConfig {
  mode: DunningMode;
  minAmount: number;
  interest: InterestRuleConfig;
  flatFeeBusiness: boolean;
  orderBlockThreshold: DunningThreshold;
  suspensionThreshold: DunningThreshold;
}

export interface CollectionConfig {
  mode: CollectionMode;
  graceDays: number;
  provider: string;
  agencyName: string | null;
  agencyEmail: string | null;
}

function env(key: string): string {
  return (process.env[key] ?? '').trim();
}

function enumValue<T extends string>(raw: string, values: readonly T[], fallback: T): T {
  return (values as readonly string[]).includes(raw) ? (raw as T) : fallback;
}

function numberValue(raw: string): number | null {
  if (raw === '') {
    return null;
  }

  const value = Number(raw);

  return Number.isFinite(value) ? value : null;
}

/**
 * Dunning / collection settings of the current tenant (settings catalog categories `dunning` and `collection`; read
 * per call inside the tenant context, so each tenant may configure its own).
 */
@Injectable()
export class DunningConfigService {
  getDunningConfig(): DunningConfig {
    const overridePercent = numberValue(env('DUNNING_REFERENCE_RATE_OVERRIDE_PERCENT'));
    const overrideFrom = env('DUNNING_REFERENCE_RATE_OVERRIDE_VALID_FROM');
    const override: DatedRate | null =
      overridePercent !== null && /^\d{4}-(01|07)-01$/.test(overrideFrom)
        ? { validFrom: overrideFrom, percent: overridePercent }
        : null;

    return {
      mode: enumValue(env('DUNNING_MODE'), Object.values(DunningMode), DunningMode.PROPOSAL),
      minAmount: Math.max(0, numberValue(env('DUNNING_MIN_AMOUNT')) ?? 0),
      interest: {
        rule: enumValue(env('DUNNING_INTEREST_RULE'), Object.values(DunningInterestRule), DunningInterestRule.OFF),
        fixedRatePercent: numberValue(env('DUNNING_INTEREST_FIXED_RATE_PERCENT')),
        referenceRateOverride: override,
      },
      flatFeeBusiness: env('DUNNING_FLAT_FEE_BUSINESS').toLowerCase() === 'true',
      orderBlockThreshold: parseDunningThreshold(env('DUNNING_ORDER_BLOCK_THRESHOLD')),
      suspensionThreshold: parseDunningThreshold(env('DUNNING_SUSPENSION_THRESHOLD')),
    };
  }

  getCollectionConfig(): CollectionConfig {
    const grace = numberValue(env('COLLECTION_HANDOVER_GRACE_DAYS'));
    const agencyEmail = env('COLLECTION_AGENCY_EMAIL');

    return {
      mode: enumValue(env('COLLECTION_MODE'), COLLECTION_MODES, CollectionMode.MANUAL),
      graceDays: grace !== null && grace >= 0 ? Math.min(365, Math.floor(grace)) : 0,
      provider: env('BILLING_DEFAULT_COLLECTION_PROVIDER') || DEFAULT_COLLECTION_PROVIDER,
      agencyName: env('COLLECTION_AGENCY_NAME') || null,
      agencyEmail: /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(agencyEmail) ? agencyEmail : null,
    };
  }
}
