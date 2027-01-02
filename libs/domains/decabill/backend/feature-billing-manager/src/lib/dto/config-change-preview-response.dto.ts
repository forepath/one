import type { ConfigChangeErrorCode } from '../constants/config-change-error.constants';
import type { ConfigChangeAddonFirstRates } from '../entities/subscription-config-change.entity';

import type { ChildAddonLinkDto } from './child-addons.dto';

export class ConfigChangeEligibilityDto {
  canRequestChange!: boolean;
  /** Populated when `canRequestChange` is false. */
  reasonCode?: ConfigChangeErrorCode;
  reason?: string;
  hasPendingChange!: boolean;
  /** Effective cloud provider for this subscription (configSnapshot, then service-type primary). */
  provider?: string;
  /** Own cloud account the service runs in; its catalog lists the server types. */
  customerCloudAccountId?: string;
  /** Region of the server; server type prices can depend on it. */
  region?: string;
  currentServerType?: string;
  /** Canonical OS image of the server (e.g. ubuntu-26.04); add-ons are only offered when compatible with it. */
  currentOsImage?: string;
  /** Server types of the plan to change to; empty without the choice, or for every type (`allowsAnyServerType`). */
  allowedServerTypes!: string[];
  /** The plan restricts nothing: every server type of the provider with the processor architecture of the server. */
  allowsAnyServerType!: boolean;
  supportsServerTypeUpgrade!: boolean;
  supportsServerTypeDowngrade!: boolean;
  /** Addon IDs the plan offers and that are not active on the subscription yet. */
  availableAddonIds!: string[];
  activeAddonIds!: string[];
  /**
   * Child addons of the subscription's provisioning option (script or integrated stack); mandatory ones
   * cannot be removed.
   */
  provisioningChildAddons!: ChildAddonLinkDto[];
  /**
   * Active add-ons that cannot be removed on their own: required by another active module (`CONFIG_CHANGE_ADDON_REQUIRED`)
   * or refused by the module's removal guard (`ADDON_GUARD_REFUSED`). `reason` is display text.
   */
  lockedAddons!: ConfigChangeLockedAddonDto[];
}

export class ConfigChangeLockedAddonDto {
  addonId!: string;
  code!: ConfigChangeErrorCode;
  reason!: string;
}

export class ConfigChangeAmountsDto {
  currency!: string;
  /** Net price of one billing period under the current configuration. */
  currentPeriodNet!: number;
  /** Net price of one billing period after the change. */
  newPeriodNet!: number;
  periodDeltaNet!: number;
  /**
   * Prorated net amount settled at the time of the change: positive is charged,
   * negative is credited back to the customer.
   */
  immediateAdjustmentNet!: number;
  /** The running period is on an invoice already (only plans billed in advance). */
  periodInvoiced!: boolean;
  /** Share of the current billing period still unconsumed, in [0, 1]. */
  remainingPeriodRatio!: number;
  /** Setup fees of the added add-ons (net), charged once on the next invoice. */
  setupNet!: number;
  /** Added and removed add-ons that have their own price during their first interval. */
  addonFirstRates!: ConfigChangeAddonFirstRates;
  /** Plan price per period during the first interval after a server type change, when the plan has a first rate. */
  firstPeriodNet?: number;
}

export class ConfigChangeDisclaimerDto {
  kind!: 'charge' | 'credit' | 'none';
  effectiveAt!: Date;
  notes!: string[];
}

export class ConfigChangeDiscountDto {
  redemptionId!: string;
  code!: string;
  advantageType!: string;
  remainingBillingPeriods?: number | null;
  remainingAmountNet?: number | null;
}

export class ConfigChangePreviewResponseDto {
  eligibility!: ConfigChangeEligibilityDto;
  amounts!: ConfigChangeAmountsDto;
  disclaimer!: ConfigChangeDisclaimerDto;
  /** Active promotions that keep applying after the change. */
  discounts!: ConfigChangeDiscountDto[];
}
