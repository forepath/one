export interface AzureCredentials {
  tenantId: string;
  clientId: string;
  clientSecret: string;
  subscriptionId: string;
}

/** Address of a running operation on the management API. */
export interface AzureOperation {
  path: string;
  params: Record<string, string>;
}

/** Resource group that holds one server with everything that belongs to it. */
export interface AzureServerGroup {
  name: string;
  path: string;
  region: string;
}

export interface AzureServerPaths {
  groupPath: string;
  vmPath: string;
  vmName: string;
}

export interface AzureImageReference {
  publisher: string;
  offer: string;
  sku: string;
  version: string;
}

export interface AzureRole {
  actions?: string[];
  notActions?: string[];
}

export interface AzureSku {
  name?: string;
  resourceType?: string;
  capabilities?: Array<{ name: string; value: string }>;
  restrictions?: Array<{ type?: string; reasonCode?: string }>;
}

export interface AzureVm {
  name?: string;
  location?: string;
  properties?: {
    hardwareProfile?: { vmSize?: string };
    storageProfile?: { imageReference?: { offer?: string; sku?: string } };
    provisioningState?: string;
    instanceView?: { statuses?: Array<{ code?: string }> };
  };
}

export interface AzurePrice {
  armSkuName?: string;
  skuName?: string;
  meterName?: string;
  productName?: string;
  retailPrice?: number;
  unitOfMeasure?: string;
  type?: string;
  effectiveStartDate?: string;
  tierMinimumUnits?: number;
}

export interface AzureRegionPrices {
  /** EUR per hour by VM size. */
  sizes: Record<string, number>;
  /** EUR per month by disk tier. */
  disks: Record<string, number>;
  /** EUR per hour of a static public IPv4 address. */
  address: number | null;
}
