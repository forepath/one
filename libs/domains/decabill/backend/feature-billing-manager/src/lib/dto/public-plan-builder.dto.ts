import { ArrayMaxSize, ArrayUnique, IsArray, IsBoolean, IsOptional, IsString, IsUUID, Matches } from 'class-validator';

import type { BillingIntervalType } from '../entities/service-plan.entity';

const SLUG = /^[a-z0-9][a-z0-9._-]{0,63}$/i;
const CURRENCY = /^[a-z]{3}$/i;

/** Choices a visitor makes in a price calculator; choices the plan does not offer are refused or ignored. */
export class PublicPlanBuilderOptionsQueryDto {
  @IsOptional()
  @IsString()
  @Matches(SLUG)
  provider?: string;

  @IsOptional()
  @IsString()
  @Matches(SLUG)
  region?: string;

  /** `true`: options and prices for the visitor's own cloud account. */
  @IsOptional()
  @Matches(/^(true|false)$/)
  customerCloud?: string;

  @IsOptional()
  @IsString()
  @Matches(CURRENCY)
  currency?: string;
}

export class PublicPlanEstimateRequestDto {
  @IsOptional()
  @IsString()
  @Matches(SLUG)
  provider?: string;

  @IsOptional()
  @IsString()
  @Matches(SLUG)
  region?: string;

  @IsOptional()
  @IsString()
  @Matches(SLUG)
  serverType?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @ArrayUnique()
  @IsUUID('4', { each: true })
  addonIds?: string[];

  @IsOptional()
  @IsBoolean()
  customerCloud?: boolean;

  @IsOptional()
  @IsString()
  @Matches(CURRENCY)
  currency?: string;
}

export interface PublicPlanBuilderServerTypeDto {
  id: string;
  name: string;
  cores: number;
  memory: number;
  disk: number;
  architecture?: string;
  /** Final plan price per billing period on this server type; null when it does not depend on it or is unavailable. */
  priceNet: number | null;
  priceGross: number | null;
}

export interface PublicPlanBuilderAddonDto {
  id: string;
  name: string;
  description: string | null;
  /** Always part of the plan. */
  mandatory: boolean;
  priceNet: number | null;
  priceGross: number | null;
  /** Has usage-based charges on top of its price. */
  usageBased: boolean;
  /** Costs nothing extra and fits the plan's operating system: a good default selection. */
  preselected: boolean;
  /** Feature of an integrated add-on (e.g. `update-manager`, `application-store`); null for add-ons of the operator. */
  feature: string | null;
  /** Order fields with fixed choices. Other order fields are asked for in the order itself. */
  fields: PublicPlanBuilderAddonFieldDto[];
  /** Offered operating systems (`osImages` ids) the add-on does not run on. */
  incompatibleOsImages: string[];
}

export interface PublicPlanBuilderOsImageDto {
  /** Canonical id, e.g. `ubuntu-26.04`. */
  id: string;
  label: string;
  distribution: string;
  version: string;
  /** CPU architectures the image exists for; empty when unknown. */
  architectures: string[];
}

export interface PublicPlanBuilderAddonFieldDto {
  key: string;
  label: string;
  options: Array<{ value: string; label: string }>;
  defaultValue: string | null;
}

/** Everything a price calculator can offer for one plan. Provider prices, margins and credentials are never included. */
export interface PublicPlanBuilderOptionsDto {
  planId: string;
  currency: string;
  taxRate: number;
  billingIntervalType: BillingIntervalType;
  billingIntervalValue: number;
  customerCloudAccountMode: 'prohibited' | 'optional' | 'required';
  /** The options apply to the visitor's own cloud account: the provider bills the servers separately. */
  customerCloud: boolean;
  allowCustomerProviderSelection: boolean;
  allowCustomerLocationSelection: boolean;
  allowCustomerServerTypeSelection: boolean;
  allowCustomerOsImageSelection: boolean;
  providers: Array<{ id: string; name: string }>;
  provider: string | null;
  regions: Array<{ id: string; name: string; city?: string; country?: string }>;
  region: string | null;
  serverTypes: PublicPlanBuilderServerTypeDto[];
  /** Preselected server type. Without `serverTypes` the one of the plan, known by its id only. */
  serverType: string | null;
  /** The provider's price list cannot be read right now. */
  serverTypesUnavailable?: boolean;
  /**
   * The platform cannot list the server types of the provider (own cloud accounts): customers choose from them in the
   * order, where their account is known.
   */
  serverTypesAtOrder?: boolean;
  /** Operating systems to choose from, newest first; empty without the choice or when they cannot be read right now. */
  osImages: PublicPlanBuilderOsImageDto[];
  /** Preselected operating system. */
  osImage: string | null;
  addons: PublicPlanBuilderAddonDto[];
  /** The plan has usage-based charges on top of its price. */
  usageBased: boolean;
}

export interface PublicPlanEstimateDto {
  planId: string;
  currency: string;
  billingIntervalType: BillingIntervalType;
  billingIntervalValue: number;
  customerCloud: boolean;
  /** Selection the estimate was calculated for (defaults filled in). */
  selection: { provider: string | null; region: string | null; serverType: string | null };
  /** Plan with its server, without add-ons. */
  planNet: number;
  addons: Array<{ id: string; name: string; priceNet: number | null }>;
  totalNet: number;
  taxRate: number;
  taxTotal: number;
  totalGross: number;
  /** Something of the selection has no price in the currency: the totals are incomplete. */
  priceUnavailable?: boolean;
  /** The price depends on a server only the customer's own cloud account can list: all amounts are 0, the order shows it. */
  priceAtOrder?: boolean;
  /** The first period is charged by the day when it is shorter than a full one. */
  firstPeriod?: {
    endsAt: string;
    days: number;
    fullDays: number;
    totalNet: number;
    taxTotal: number;
    totalGross: number;
  };
  /** Setup fees of the plan and its add-ons, charged once. */
  setup?: { totalNet: number; taxTotal: number; totalGross: number };
  /** Price per period until `endsAt`; afterwards the totals above apply. */
  firstRate?: { totalNet: number; taxTotal: number; totalGross: number; endsAt: string };
}
