import type { CloudCredential, CloudServerStatus } from '@forepath/shared/backend/util-cloud-providers';

export const AZURE_CREDENTIALS: readonly CloudCredential[] = [
  { key: 'AZURE_PROVISIONING_TENANT_ID', name: 'tenantId', label: 'Tenant ID', secret: false, maxLength: 64 },
  { key: 'AZURE_PROVISIONING_CLIENT_ID', name: 'clientId', label: 'Client ID', secret: false, maxLength: 64 },
  { key: 'AZURE_PROVISIONING_CLIENT_SECRET', name: 'clientSecret', label: 'Client secret', secret: true },
  {
    key: 'AZURE_PROVISIONING_SUBSCRIPTION_ID',
    name: 'subscriptionId',
    label: 'Subscription ID',
    secret: false,
    maxLength: 64,
  },
];

/** Names of the regions by id. */
export const AZURE_LOCATIONS: Readonly<Record<string, string>> = {
  australiaeast: 'Australia East',
  brazilsouth: 'Brazil South',
  canadacentral: 'Canada Central',
  canadaeast: 'Canada East',
  centralindia: 'Central India',
  centralus: 'Central US',
  eastasia: 'East Asia',
  eastus: 'East US',
  eastus2: 'East US 2',
  francecentral: 'France Central',
  germanywestcentral: 'Germany West Central',
  israelcentral: 'Israel Central',
  italynorth: 'Italy North',
  japaneast: 'Japan East',
  japanwest: 'Japan West',
  koreacentral: 'Korea Central',
  mexicocentral: 'Mexico Central',
  northcentralus: 'North Central US',
  northeurope: 'North Europe',
  norwayeast: 'Norway East',
  polandcentral: 'Poland Central',
  qatarcentral: 'Qatar Central',
  southafricanorth: 'South Africa North',
  southcentralus: 'South Central US',
  southeastasia: 'Southeast Asia',
  southindia: 'South India',
  spaincentral: 'Spain Central',
  swedencentral: 'Sweden Central',
  switzerlandnorth: 'Switzerland North',
  uaenorth: 'UAE North',
  uksouth: 'UK South',
  ukwest: 'UK West',
  westcentralus: 'West Central US',
  westeurope: 'West Europe',
  westus: 'West US',
  westus2: 'West US 2',
  westus3: 'West US 3',
};

export const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const REGION_ID = /^[a-z][a-z0-9]{2,40}$/;
export const VM_SIZE = /^[A-Za-z][A-Za-z0-9_-]{1,60}$/;
/** Resource group and server name; the subscription always comes from the credentials. */
export const SERVER_ID = /^(srv-[a-z][a-z0-9-]{0,60}):([a-z][a-z0-9-]{0,60})$/;
export const NSG_ID =
  /^\/subscriptions\/([0-9a-f-]{36})\/resourceGroups\/[A-Za-z0-9_.()-]{1,90}\/providers\/Microsoft\.Network\/networkSecurityGroups\/[A-Za-z0-9_.-]{1,80}$/i;
/** Versions of the parts of the API. */
export const API = {
  resources: '2021-04-01',
  compute: '2024-07-01',
  network: '2024-05-01',
  skus: '2021-07-01',
  metrics: '2023-10-01',
  permissions: '2022-04-01',
} as const;
export const DEFAULT_REGION = 'germanywestcentral';
export const MAX_ENCODED_USER_DATA_BYTES = 65_535;
export const OPERATION_TIMEOUT_MS = 20 * 60_000;
export const DELETE_TIMEOUT_MS = 30 * 60_000;
export const SERVER_TAG = 'cloud-server';
export const ADMIN_USER = 'cloudadmin';
export const MAX_PRICE_PAGES = 40;

/** Standard SSD tiers: a disk is billed as the smallest tier it fits into. */
export const DISK_TIERS: ReadonlyArray<[sizeGb: number, tier: string]> = [
  [32, 'E4'],
  [64, 'E6'],
  [128, 'E10'],
  [256, 'E15'],
  [512, 'E20'],
  [1024, 'E30'],
  [2048, 'E40'],
  [4096, 'E50'],
];
export const POWER_STATES: Readonly<Record<string, CloudServerStatus>> = {
  running: 'running',
  starting: 'starting',
  stopping: 'stopping',
  stopped: 'off',
  deallocating: 'stopping',
  deallocated: 'off',
};
/** Errors with a clearer explanation than Azure gives. */
export const EXPLANATIONS: Readonly<Record<string, string>> = {
  MissingSubscriptionRegistration:
    'register the resource providers Microsoft.Compute and Microsoft.Network in the subscription first',
  QuotaExceeded: 'the quota of the subscription is used up in this region',
  PublicIPCountLimitReached: 'the public IP address quota of the subscription is used up in this region',
};
export const CAPACITY_CODES = new Set([
  'SkuNotAvailable',
  'AllocationFailed',
  'ZonalAllocationFailed',
  'OverconstrainedAllocationRequest',
]);
/** Permissions without which no server can be created. */
export const REQUIRED_ACTIONS = [
  'Microsoft.Resources/subscriptions/resourceGroups/write',
  'Microsoft.Compute/virtualMachines/write',
  'Microsoft.Network/networkInterfaces/write',
] as const;
