/** Choices of a price calculator (`GET /public/service-plan-offerings/{id}/options`). */
export interface PublicPlanBuilderOptionsParams {
  provider?: string;
  region?: string;
  customerCloud?: boolean;
  currency?: string;
}

export interface PublicPlanBuilderServerType {
  id: string;
  name: string;
  cores: number;
  memory: number;
  disk: number;
  architecture?: string;
  priceNet: number | null;
  priceGross: number | null;
}

export interface PublicPlanBuilderAddon {
  id: string;
  name: string;
  description: string | null;
  mandatory: boolean;
  priceNet: number | null;
  priceGross: number | null;
  usageBased: boolean;
  /** Costs nothing extra and fits the plan's operating system: a good default selection. */
  preselected: boolean;
  /** Feature of an integrated add-on (e.g. `update-manager`, `application-store`). */
  feature: string | null;
  /** Order fields with fixed choices. */
  fields: PublicPlanBuilderAddonField[];
  /** Offered operating systems the add-on does not run on. */
  incompatibleOsImages?: string[];
}

export interface PublicPlanBuilderOsImage {
  /** Canonical id, e.g. `ubuntu-26.04`. */
  id: string;
  label: string;
  distribution: string;
  version: string;
  /** CPU architectures the image exists for; empty when unknown. */
  architectures: string[];
}

export interface PublicPlanBuilderAddonField {
  key: string;
  label: string;
  options: Array<{ value: string; label: string }>;
  defaultValue: string | null;
}

export interface PublicPlanBuilderOptions {
  planId: string;
  currency: string;
  taxRate: number;
  billingIntervalType: string;
  billingIntervalValue: number;
  customerCloudAccountMode: 'prohibited' | 'optional' | 'required';
  customerCloud: boolean;
  allowCustomerProviderSelection: boolean;
  allowCustomerLocationSelection: boolean;
  allowCustomerServerTypeSelection: boolean;
  /** Missing (like the images) while the API is older than the website. */
  allowCustomerOsImageSelection?: boolean;
  providers: Array<{ id: string; name: string }>;
  provider: string | null;
  regions: Array<{ id: string; name: string; city?: string; country?: string }>;
  region: string | null;
  serverTypes: PublicPlanBuilderServerType[];
  /** Preselected server type. Without `serverTypes` the one of the plan, known by its id only. */
  serverType: string | null;
  serverTypesUnavailable?: boolean;
  /** Only the visitor's own cloud account can list the server types: the order offers them. */
  serverTypesAtOrder?: boolean;
  /** Operating systems to choose from, newest first. */
  osImages?: PublicPlanBuilderOsImage[];
  osImage?: string | null;
  addons: PublicPlanBuilderAddon[];
  usageBased: boolean;
}

export interface PublicPlanEstimateRequest extends PublicPlanBuilderOptionsParams {
  serverType?: string;
  addonIds?: string[];
}

export interface PublicPlanEstimate {
  planId: string;
  currency: string;
  billingIntervalType: string;
  billingIntervalValue: number;
  customerCloud: boolean;
  selection: { provider: string | null; region: string | null; serverType: string | null };
  planNet: number;
  addons: Array<{ id: string; name: string; priceNet: number | null }>;
  totalNet: number;
  taxRate: number;
  taxTotal: number;
  totalGross: number;
  priceUnavailable?: boolean;
  /** Only the order can calculate the price (server of an own cloud account): all amounts are 0. */
  priceAtOrder?: boolean;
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

/** App of the public list of the Application Store (`GET /contributor/addon/application-store/public-apps`). */
export interface PublicApplication {
  name: string;
  title: { en: string; de?: string };
  summary: { en: string; de?: string };
  categories: string[];
  license: string;
  homepage: string | null;
  appVersion: string;
  /** SVG as `data:` URI. */
  icon: string | null;
  /** What the app needs at least; null when unknown. */
  minMemoryMb: number | null;
  minDiskGb: number | null;
}

/** `gross` with the domestic tax of the seller. */
export interface PublicDomainPrice {
  net: number;
  gross: number;
}

/** A domain ending customers can order. */
export interface PublicDomainEnding {
  /** Without the leading dot. */
  ending: string;
  planId: string;
  currency: string;
  billingIntervalType: string;
  billingIntervalValue: number;
  /** First period of a new domain; null: cannot be registered. */
  registration: PublicDomainPrice | null;
  /** First period of a domain moved from another provider; null: cannot be transferred. */
  transfer: PublicDomainPrice | null;
  /** Every further period. */
  renewal: PublicDomainPrice;
  /** Charged once per order; null: none. */
  setupFee: PublicDomainPrice | null;
}
