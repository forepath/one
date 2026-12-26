import type { AxiosResponse } from 'axios';

import { CloudHttp, delay, pollUntil, retryAfterMs } from './cloud-http';
import {
  HOURS_PER_MONTH,
  encodeUserData,
  normalizeDiskSizeGb,
  randomSuffix,
  requirePattern,
  roundPrice,
  toResourceName,
  throwawayPublicKey,
} from './cloud-input.utils';
import { CloudProviderError, withLeftovers } from './cloud-provider.error';
import type {
  CloudArchitecture,
  CloudAvailability,
  CloudClientOptions,
  CloudCredentialCheck,
  CloudLocation,
  CloudMetricChart,
  CloudMetricQuery,
  CloudOsImage,
  CloudProviderClient,
  CloudServer,
  CloudServerStatus,
  CloudServerType,
  CloudServerTypeQuery,
  CreateCloudServerInput,
} from './cloud-provider.types';
import { cachedPublicPrices } from './public-price-cache';

const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const REGION_ID = /^[a-z][a-z0-9]{2,40}$/;
const VM_SIZE = /^[A-Za-z][A-Za-z0-9_-]{1,60}$/;
/** Resource group and server name; the subscription always comes from the credentials. */
const SERVER_ID = /^(srv-[a-z][a-z0-9-]{0,60}):([a-z][a-z0-9-]{0,60})$/;
const NSG_ID =
  /^\/subscriptions\/([0-9a-f-]{36})\/resourceGroups\/[A-Za-z0-9_.()-]{1,90}\/providers\/Microsoft\.Network\/networkSecurityGroups\/[A-Za-z0-9_.-]{1,80}$/i;
const API = {
  resources: '2021-04-01',
  compute: '2024-07-01',
  network: '2024-05-01',
  skus: '2021-07-01',
  metrics: '2023-10-01',
  permissions: '2022-04-01',
} as const;
const DEFAULT_REGION = 'germanywestcentral';
const MAX_ENCODED_USER_DATA_BYTES = 65_535;
const OPERATION_TIMEOUT_MS = 20 * 60_000;
const DELETE_TIMEOUT_MS = 30 * 60_000;
const SERVER_TAG = 'cloud-server';
const ADMIN_USER = 'cloudadmin';
const MAX_PRICE_PAGES = 40;
const IMAGES = [
  { distribution: 'ubuntu', version: '26.04', label: 'Ubuntu 26.04 LTS', ...ubuntu('26_04') },
  { distribution: 'ubuntu', version: '24.04', label: 'Ubuntu 24.04 LTS', ...ubuntu('24_04') },
  { distribution: 'ubuntu', version: '22.04', label: 'Ubuntu 22.04 LTS', ...ubuntu('22_04') },
  {
    distribution: 'debian',
    version: '13',
    label: 'Debian 13',
    publisher: 'Debian',
    offer: 'debian-13',
    skus: { gen2: '13-gen2', gen1: '13', arm: '13-arm64' },
  },
] as const;

function ubuntu(release: string) {
  return {
    publisher: 'Canonical',
    offer: `ubuntu-${release}-lts`,
    skus: { gen2: 'server', gen1: 'server-gen1', arm: 'server-arm64' },
  };
}

/** Standard SSD tiers: a disk is billed as the smallest tier it fits into. */
const DISK_TIERS: ReadonlyArray<[sizeGb: number, tier: string]> = [
  [32, 'E4'],
  [64, 'E6'],
  [128, 'E10'],
  [256, 'E15'],
  [512, 'E20'],
  [1024, 'E30'],
  [2048, 'E40'],
  [4096, 'E50'],
];
const POWER_STATES: Readonly<Record<string, CloudServerStatus>> = {
  running: 'running',
  starting: 'starting',
  stopping: 'stopping',
  stopped: 'off',
  deallocating: 'stopping',
  deallocated: 'off',
};
/** Errors with a clearer explanation than Azure gives. */
const EXPLANATIONS: Readonly<Record<string, string>> = {
  MissingSubscriptionRegistration:
    'register the resource providers Microsoft.Compute and Microsoft.Network in the subscription first',
  QuotaExceeded: 'the quota of the subscription is used up in this region',
  PublicIPCountLimitReached: 'the public IP address quota of the subscription is used up in this region',
};
const CAPACITY_CODES = new Set([
  'SkuNotAvailable',
  'AllocationFailed',
  'ZonalAllocationFailed',
  'OverconstrainedAllocationRequest',
]);

interface AzureSku {
  name?: string;
  resourceType?: string;
  capabilities?: Array<{ name: string; value: string }>;
  restrictions?: Array<{ type?: string; reasonCode?: string }>;
}

interface AzureVm {
  name?: string;
  location?: string;
  properties?: {
    hardwareProfile?: { vmSize?: string };
    storageProfile?: { imageReference?: { offer?: string; sku?: string } };
    provisioningState?: string;
    instanceView?: { statuses?: Array<{ code?: string }> };
  };
}

interface AzurePrice {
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

interface RegionPrices {
  /** EUR per hour by VM size. */
  sizes: Record<string, number>;
  /** EUR per month by disk tier. */
  disks: Record<string, number>;
  /** EUR per hour of a static public IPv4 address. */
  address: number | null;
}

/**
 * Virtual machines in a resource group of their own, together with network, public address and disk. Removing a server
 * removes the group, so nothing is left behind.
 */
export class AzureClient implements CloudProviderClient {
  readonly providerId = 'azure' as const;
  private readonly management: CloudHttp;
  private readonly login: CloudHttp;
  private readonly prices: CloudHttp;
  private readonly subscriptionPath: string;
  private readonly pollIntervalMs: number;
  private token: { value: string; expiresAt: number } | null = null;

  constructor(
    private readonly credentials: {
      tenantId: string;
      clientId: string;
      clientSecret: string;
      subscriptionId: string;
    },
    options: CloudClientOptions = {},
  ) {
    requirePattern(credentials.tenantId, GUID, 'Azure tenant ID');
    requirePattern(credentials.clientId, GUID, 'Azure client ID');
    this.subscriptionPath = `/subscriptions/${requirePattern(credentials.subscriptionId, GUID, 'Azure subscription ID')}`;
    this.pollIntervalMs = options.pollIntervalMs ?? 5000;

    const secrets = [credentials.clientSecret];

    this.management = new CloudHttp({
      baseUrl: 'https://management.azure.com',
      provider: 'Azure',
      secrets,
      readError: (body) => {
        const error = (body as { error?: { code?: string; message?: string } } | undefined)?.error;

        return { message: (error?.code && EXPLANATIONS[error.code]) || error?.message, code: error?.code };
      },
    });
    this.login = new CloudHttp({
      baseUrl: 'https://login.microsoftonline.com',
      provider: 'Azure sign-in',
      secrets,
      readError: (body) => {
        const error = body as { error?: string } | undefined;

        return { message: error?.error, code: error?.error };
      },
    });
    this.prices = new CloudHttp({
      baseUrl: 'https://prices.azure.com',
      provider: 'Azure price list',
      secrets,
      readError: () => ({}),
    });
  }

  async listLocations(): Promise<CloudLocation[]> {
    const { data } = await this.arm<{
      value?: Array<{
        name: string;
        displayName: string;
        metadata?: { regionType?: string; physicalLocation?: string };
      }>;
    }>('GET', `${this.subscriptionPath}/locations`, API.resources);

    return (data.value ?? [])
      .filter((location) => location.metadata?.regionType === 'Physical' && REGION_ID.test(location.name))
      .map((location) => ({
        id: location.name,
        name: location.displayName,
        city: location.metadata?.physicalLocation || undefined,
      }));
  }

  async listServerTypes(query: CloudServerTypeQuery = {}): Promise<CloudServerType[]> {
    const region = requirePattern(query.region ?? DEFAULT_REGION, REGION_ID, 'region');
    const diskSizeGb = normalizeDiskSizeGb(query.diskSizeGb);
    const [skus, prices] = await Promise.all([this.listSkus(region), this.regionPrices(region)]);
    const disk = prices.disks[diskTier(diskSizeGb)];
    const extrasPerMonth =
      disk === undefined || prices.address === null ? null : disk + prices.address * HOURS_PER_MONTH;

    return skus
      .filter((sku) => isOrderable(sku) && architectureOf(sku))
      .map((sku) => {
        const id = String(sku.name);
        const hourly = prices.sizes[id];
        // Without disk and address prices the total would be too low, so the size stays without a price.
        const monthly =
          hourly === undefined || extrasPerMonth === null ? undefined : hourly * HOURS_PER_MONTH + extrasPerMonth;

        return {
          id,
          name: id.replace(/^Standard_/, '').replace(/_/g, ' '),
          cores: Number(capability(sku, 'vCPUs') ?? 0),
          memory: Number(capability(sku, 'MemoryGB') ?? 0),
          disk: diskSizeGb,
          ...(monthly === undefined
            ? {}
            : { priceMonthly: roundPrice(monthly), priceHourly: roundPrice(monthly / HOURS_PER_MONTH, 6) }),
          currency: 'EUR',
          architecture: architectureOf(sku),
          description: id,
        };
      })
      .sort((a, b) => a.id.localeCompare(b.id));
  }

  async listOsImages(): Promise<CloudOsImage[]> {
    return IMAGES.map((image) => ({
      distribution: image.distribution,
      version: image.version,
      // The variant for the processor and generation is chosen when a server is created.
      ref: `${image.distribution}-${image.version}`,
      label: image.label,
      architectures: ['x86', 'arm'],
    }));
  }

  async checkAvailability(region: string, serverType: string): Promise<CloudAvailability> {
    requirePattern(serverType, VM_SIZE, 'server type');

    const sku = (await this.listSkus(region)).find((entry) => entry.name === serverType);

    if (!sku) {
      return { isAvailable: false, reason: 'Server type not available in region' };
    }

    return isOrderable(sku)
      ? { isAvailable: true }
      : { isAvailable: false, reason: 'Server type not available for this subscription' };
  }

  async createServer(input: CreateCloudServerInput): Promise<{ serverId: string }> {
    const region = requirePattern(input.region, REGION_ID, 'region');
    const serverType = requirePattern(input.serverType, VM_SIZE, 'server type');
    const diskSizeGb = normalizeDiskSizeGb(input.diskSizeGb);
    const userData = encodeUserData(input.userData, input.sshPublicKey, 'Azure', {
      encoded: MAX_ENCODED_USER_DATA_BYTES,
      binary: true,
    });
    const existingGroup = input.securityGroupId ? this.requireSecurityGroup(input.securityGroupId) : undefined;
    const sku = (await this.listSkus(region)).find((entry) => entry.name === serverType);

    if (!sku || !isOrderable(sku)) {
      throw new CloudProviderError('capacity', `Azure does not offer ${serverType} in ${region}`);
    }

    const image = this.imageReference(input.image, sku);
    const vmName = toResourceName(input.name, 50);
    const groupName = `srv-${toResourceName(input.name, 40)}-${randomSuffix()}`;
    const groupPath = `${this.subscriptionPath}/resourcegroups/${groupName}`;
    const network = `${groupPath}/providers/Microsoft.Network`;
    const tags = { [SERVER_TAG]: groupName };
    const id = (type: string, name: string) => ({ id: `${network}/${type}/${name}` });
    const serverId = `${groupName}:${vmName}`;

    await input.onServerId?.(serverId);
    await this.arm('PUT', groupPath, API.resources, { location: region, tags });

    try {
      if (!existingGroup) {
        await this.armAndWait('PUT', `${network}/networkSecurityGroups/firewall`, API.network, {
          location: region,
          tags,
          properties: {
            // Filtered on the server itself, as for the other providers.
            securityRules: [
              {
                name: 'allow-all-inbound',
                properties: {
                  priority: 100,
                  direction: 'Inbound',
                  access: 'Allow',
                  protocol: '*',
                  sourceAddressPrefix: '*',
                  sourcePortRange: '*',
                  destinationAddressPrefix: '*',
                  destinationPortRange: '*',
                },
              },
            ],
          },
        });
      }

      await Promise.all([
        this.armAndWait('PUT', `${network}/virtualNetworks/network`, API.network, {
          location: region,
          tags,
          properties: {
            addressSpace: { addressPrefixes: ['10.0.0.0/24'] },
            subnets: [{ name: 'default', properties: { addressPrefix: '10.0.0.0/24' } }],
          },
        }),
        this.armAndWait('PUT', `${network}/publicIPAddresses/address`, API.network, {
          location: region,
          tags,
          sku: { name: 'Standard' },
          properties: { publicIPAllocationMethod: 'Static', publicIPAddressVersion: 'IPv4' },
        }),
      ]);
      await this.armAndWait('PUT', `${network}/networkInterfaces/interface`, API.network, {
        location: region,
        tags,
        properties: {
          networkSecurityGroup: existingGroup ? { id: existingGroup } : id('networkSecurityGroups', 'firewall'),
          ipConfigurations: [
            {
              name: 'primary',
              properties: {
                subnet: { id: `${network}/virtualNetworks/network/subnets/default` },
                publicIPAddress: id('publicIPAddresses', 'address'),
              },
            },
          ],
        },
      });
      await this.armAndWait('PUT', `${groupPath}/providers/Microsoft.Compute/virtualMachines/${vmName}`, API.compute, {
        location: region,
        tags,
        properties: {
          hardwareProfile: { vmSize: serverType },
          storageProfile: {
            imageReference: image,
            osDisk: {
              createOption: 'FromImage',
              deleteOption: 'Delete',
              diskSizeGB: Math.max(diskSizeGb, 30),
              managedDisk: { storageAccountType: 'StandardSSD_LRS' },
            },
          },
          osProfile: {
            computerName: vmName,
            adminUsername: ADMIN_USER,
            customData: userData,
            linuxConfiguration: {
              disablePasswordAuthentication: true,
              // Azure insists on an admin account; its private key is discarded, access goes through root.
              ssh: {
                publicKeys: [{ path: `/home/${ADMIN_USER}/.ssh/authorized_keys`, keyData: throwawayPublicKey() }],
              },
            },
          },
          networkProfile: {
            networkInterfaces: [{ ...id('networkInterfaces', 'interface'), properties: { deleteOption: 'Delete' } }],
          },
        },
      });
    } catch (error) {
      try {
        await this.arm('DELETE', groupPath, API.resources);
      } catch {
        throw withLeftovers(error, `resource group ${groupName}`, serverId);
      }

      throw error;
    }

    return { serverId };
  }

  async deleteServer(serverId: string): Promise<void> {
    const { groupPath } = this.parseServerId(serverId);

    try {
      await this.armAndWait('DELETE', groupPath, API.resources, undefined, DELETE_TIMEOUT_MS);
    } catch (error) {
      if (!(error instanceof CloudProviderError) || error.code !== 'not_found') {
        throw error;
      }
    }
  }

  async getServer(serverId: string): Promise<CloudServer> {
    const { groupPath, vmPath, vmName } = this.parseServerId(serverId);
    const network = `${groupPath}/providers/Microsoft.Network`;
    const [vm, address, networkInterface] = await Promise.all([
      this.fetchVm(vmPath),
      this.arm<{ properties?: { ipAddress?: string } }>('GET', `${network}/publicIPAddresses/address`, API.network),
      this.arm<{ properties?: { ipConfigurations?: Array<{ properties?: { privateIPAddress?: string } }> } }>(
        'GET',
        `${network}/networkInterfaces/interface`,
        API.network,
      ),
    ]);
    const powerState = powerStateOf(vm);

    return {
      serverId,
      name: vm.name ?? vmName,
      status:
        POWER_STATES[powerState] ?? (vm.properties?.provisioningState === 'Creating' ? 'initializing' : 'unknown'),
      providerStatus: powerState || (vm.properties?.provisioningState ?? ''),
      publicIp: address.data.properties?.ipAddress ?? '',
      privateIp: networkInterface.data.properties?.ipConfigurations?.[0]?.properties?.privateIPAddress,
      region: vm.location,
      serverType: vm.properties?.hardwareProfile?.vmSize,
      imageRef: vm.properties?.storageProfile?.imageReference?.offer,
    };
  }

  async startServer(serverId: string): Promise<void> {
    await this.armAndWait('POST', `${this.parseServerId(serverId).vmPath}/start`, API.compute);
  }

  /** Deallocates: a VM that is only powered off keeps being billed. The static address stays. */
  async stopServer(serverId: string): Promise<void> {
    await this.armAndWait('POST', `${this.parseServerId(serverId).vmPath}/deallocate`, API.compute);
  }

  async restartServer(serverId: string): Promise<void> {
    await this.armAndWait('POST', `${this.parseServerId(serverId).vmPath}/restart`, API.compute);
  }

  async changeServerType(serverId: string, serverType: string): Promise<void> {
    const { vmPath } = this.parseServerId(serverId);

    requirePattern(serverType, VM_SIZE, 'server type');

    const vm = await this.fetchVm(vmPath);
    const previousType = vm.properties?.hardwareProfile?.vmSize;
    const skus = await this.listSkus(requirePattern(vm.location, REGION_ID, 'region'));
    const target = skus.find((sku) => sku.name === serverType);
    const current = skus.find((sku) => sku.name === previousType);

    if (!target || !isOrderable(target)) {
      throw new CloudProviderError('capacity', `Azure does not offer ${serverType} in this region`);
    }

    if (current && architectureOf(current) !== architectureOf(target)) {
      throw new CloudProviderError('invalid_input', 'The new server type uses another processor architecture');
    }

    const wasRunning = ['running', 'starting'].includes(powerStateOf(vm));
    const resize = (vmSize: string) =>
      this.armAndWait('PATCH', vmPath, API.compute, { properties: { hardwareProfile: { vmSize } } });

    // A deallocated VM can move to any size of the region, not only to those of its current hardware.
    await this.stopServer(serverId);

    try {
      await resize(serverType);

      if (wasRunning) {
        await this.startServer(serverId);
      }
    } catch (error) {
      if (previousType) {
        await resize(previousType).catch(() => undefined);
      }

      if (wasRunning) {
        await this.startServer(serverId);
      }

      throw error;
    }
  }

  async getMetrics(serverId: string, query: CloudMetricQuery): Promise<CloudMetricChart[]> {
    const { vmPath } = this.parseServerId(serverId);
    const interval =
      query.stepSeconds <= 300 ? ['PT5M', 300] : query.stepSeconds <= 3600 ? ['PT1H', 3600] : ['P1D', 86400];
    const seconds = Number(interval[1]);
    const { data } = await this.arm<{
      value?: Array<{
        name?: { value?: string };
        timeseries?: Array<{ data?: Array<{ timeStamp: string; average?: number; total?: number }> }>;
      }>;
    }>('GET', `${vmPath}/providers/Microsoft.Insights/metrics`, API.metrics, undefined, {
      metricnames: 'Percentage CPU,Network In Total,Network Out Total,Disk Read Bytes,Disk Write Bytes',
      timespan: `${query.from.toISOString()}/${query.to.toISOString()}`,
      interval: String(interval[0]),
      aggregation: 'Average,Total',
    });
    const points = (name: string, kind: 'average' | 'total'): Array<[number, number]> =>
      (data.value?.find((metric) => metric.name?.value === name)?.timeseries?.[0]?.data ?? [])
        .filter((point) => Number.isFinite(point[kind]))
        .map((point) => [
          Date.parse(point.timeStamp),
          kind === 'total' ? (point.total ?? 0) / seconds : (point.average ?? 0),
        ]);
    const charts: CloudMetricChart[] = [
      {
        key: 'cpu',
        title: 'CPU',
        unit: 'percent',
        series: [{ key: 'cpu', label: 'CPU', points: points('Percentage CPU', 'average') }],
      },
      {
        key: 'network-bandwidth',
        title: 'Network traffic (public)',
        unit: 'bytes_per_second',
        series: [
          { key: 'in', label: 'Inbound', points: points('Network In Total', 'total') },
          { key: 'out', label: 'Outbound', points: points('Network Out Total', 'total') },
        ],
      },
      {
        key: 'disk-bandwidth',
        title: 'Disk throughput',
        unit: 'bytes_per_second',
        series: [
          { key: 'read', label: 'Read', points: points('Disk Read Bytes', 'total') },
          { key: 'write', label: 'Write', points: points('Disk Write Bytes', 'total') },
        ],
      },
    ];

    return charts
      .map((chart) => ({ ...chart, series: chart.series.filter((series) => series.points.length > 0) }))
      .filter((chart) => chart.series.length > 0);
  }

  async verifyCredentials(): Promise<CloudCredentialCheck> {
    try {
      await this.accessToken();
      await this.arm('GET', this.subscriptionPath, API.resources);
    } catch (error) {
      return (error as CloudProviderError).code === 'unavailable' ? 'unreachable' : 'rejected';
    }

    try {
      const { data } = await this.arm<{ value?: Array<{ actions?: string[]; notActions?: string[] }> }>(
        'GET',
        `${this.subscriptionPath}/providers/Microsoft.Authorization/permissions`,
        API.permissions,
      );
      const required = [
        'Microsoft.Resources/subscriptions/resourceGroups/write',
        'Microsoft.Compute/virtualMachines/write',
        'Microsoft.Network/networkInterfaces/write',
      ];

      return required.every((action) => (data.value ?? []).some((role) => allows(role, action)))
        ? 'valid'
        : 'read_only';
    } catch (error) {
      return (error as CloudProviderError).code === 'forbidden' ? 'read_only' : 'unreachable';
    }
  }

  private async accessToken(): Promise<string> {
    if (this.token && this.token.expiresAt > Date.now()) {
      return this.token.value;
    }

    const { tenantId, clientId, clientSecret } = this.credentials;
    const { data } = await this.login.request<{ access_token?: string; expires_in?: number }>(
      'POST',
      `/${tenantId}/oauth2/v2.0/token`,
      {
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        data: new URLSearchParams({
          grant_type: 'client_credentials',
          client_id: clientId,
          client_secret: clientSecret,
          scope: 'https://management.azure.com/.default',
        }).toString(),
      },
    );

    if (!data.access_token) {
      throw new CloudProviderError('credentials', 'Azure sign-in returned no token');
    }

    this.token = {
      value: data.access_token,
      expiresAt: Date.now() + Math.max(60, (data.expires_in ?? 3600) - 300) * 1000,
    };

    return this.token.value;
  }

  private async arm<T = unknown>(
    method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
    path: string,
    apiVersion: string,
    data?: unknown,
    params: Record<string, string> = {},
  ): Promise<AxiosResponse<T>> {
    try {
      return await this.management.request<T>(method, path, {
        // Actions without a body still need a content length.
        data: method === 'POST' ? (data ?? {}) : data,
        params: { 'api-version': apiVersion, ...params },
        headers: { Authorization: `Bearer ${await this.accessToken()}` },
      });
    } catch (error) {
      if (error instanceof CloudProviderError && error.providerCode && CAPACITY_CODES.has(error.providerCode)) {
        throw new CloudProviderError('capacity', error.message, error.providerCode);
      }

      // Azure names client, scope and subscription here, and customers may see the text.
      if (error instanceof CloudProviderError && error.code === 'forbidden') {
        throw new CloudProviderError(
          'forbidden',
          'Azure request failed: the application lacks a required permission',
          error.providerCode,
        );
      }

      throw error;
    }
  }

  /** Runs a request and follows its asynchronous operation until it finished. */
  private async armAndWait(
    method: 'POST' | 'PUT' | 'PATCH' | 'DELETE',
    path: string,
    apiVersion: string,
    data?: unknown,
    timeoutMs = OPERATION_TIMEOUT_MS,
  ): Promise<void> {
    const response = await this.arm<{ properties?: { provisioningState?: string } }>(method, path, apiVersion, data);
    const operation = operationPath(response.headers?.['azure-asyncoperation']);
    const location = operationPath(response.headers?.['location']);

    if (operation) {
      await this.followOperation(operation, response.headers?.['retry-after'], timeoutMs);
    } else if (response.status === 202 && location) {
      await this.followLocation(location, response.headers?.['retry-after'], timeoutMs);
    }
  }

  private async followOperation(
    url: { path: string; params: Record<string, string> },
    retryAfter: unknown,
    timeoutMs: number,
  ) {
    await pollUntil(
      async () => {
        await this.pause(retryAfter);

        const { data } = await this.management.request<{
          status?: string;
          error?: { code?: string; message?: string };
        }>('GET', url.path, {
          params: url.params,
          headers: { Authorization: `Bearer ${await this.accessToken()}` },
        });

        if (data.status === 'Succeeded') {
          return true;
        }

        if (data.status === 'Failed' || data.status === 'Canceled') {
          const code = data.error?.code ?? '';
          const detail = EXPLANATIONS[code] ?? data.error?.message?.replace(/\s+/g, ' ').slice(0, 300) ?? data.status;

          throw new CloudProviderError(
            CAPACITY_CODES.has(code) ? 'capacity' : 'failed',
            `Azure request failed: ${detail}`,
            code || undefined,
          );
        }

        return undefined;
      },
      { intervalMs: this.pollIntervalMs, timeoutMs, description: 'the Azure operation' },
    );
  }

  private async followLocation(
    url: { path: string; params: Record<string, string> },
    retryAfter: unknown,
    timeoutMs: number,
  ) {
    await pollUntil(
      async () => {
        await this.pause(retryAfter);

        const { status } = await this.management.request('GET', url.path, {
          params: url.params,
          headers: { Authorization: `Bearer ${await this.accessToken()}` },
        });

        return status === 202 ? undefined : true;
      },
      { intervalMs: this.pollIntervalMs, timeoutMs, description: 'the Azure operation' },
    );
  }

  /** Azure asks for at least `Retry-After` seconds; the regular interval comes on top. */
  private async pause(retryAfter: unknown): Promise<void> {
    const extra = retryAfterMs(retryAfter, 0) - this.pollIntervalMs;

    if (extra > 0) {
      await delay(extra);
    }
  }

  private async fetchVm(vmPath: string): Promise<AzureVm> {
    return (await this.arm<AzureVm>('GET', vmPath, API.compute, undefined, { $expand: 'instanceView' })).data;
  }

  private async listSkus(region: string): Promise<AzureSku[]> {
    requirePattern(region, REGION_ID, 'region');

    const { data } = await this.arm<{ value?: AzureSku[] }>(
      'GET',
      `${this.subscriptionPath}/providers/Microsoft.Compute/skus`,
      API.skus,
      undefined,
      { $filter: `location eq '${region}'` },
    );

    return (data.value ?? []).filter((sku) => sku.resourceType === 'virtualMachines' && sku.name);
  }

  /** Public list prices in EUR; no credentials involved. */
  private async regionPrices(region: string): Promise<RegionPrices> {
    return await cachedPublicPrices(`azure:${region}`, async () => {
      const filter = (service: string, extra = '') =>
        `serviceName eq '${service}' and armRegionName eq '${region}' and priceType eq 'Consumption'${extra}`;
      const [machines, disks, addresses] = await Promise.all([
        this.retailPrices(filter('Virtual Machines')),
        this.retailPrices(filter('Storage', " and productName eq 'Standard SSD Managed Disks'")),
        this.retailPrices(filter('Virtual Network', " and productName eq 'IP Addresses'")),
      ]);
      const result: RegionPrices = { sizes: {}, disks: {}, address: null };

      for (const price of machines) {
        const variant = `${price.skuName} ${price.meterName}`;

        if (
          price.armSkuName &&
          price.unitOfMeasure === '1 Hour' &&
          !/Windows|Cloud ?Services/i.test(price.productName ?? '') &&
          !/Spot|Low Priority/i.test(variant)
        ) {
          result.sizes[price.armSkuName] = price.retailPrice ?? 0;
        }
      }

      for (const price of disks) {
        const [, tier] = /^(E\d+) LRS Disk$/.exec(price.meterName ?? '') ?? [];

        if (tier) {
          result.disks[tier] = price.retailPrice ?? 0;
        }
      }

      result.address =
        addresses.find((price) => price.meterName === 'Standard IPv4 Static Public IP')?.retailPrice ?? null;

      return result;
    });
  }

  private async retailPrices(filter: string): Promise<AzurePrice[]> {
    const items: AzurePrice[] = [];
    const now = Date.now();

    for (let page = 0; page < MAX_PRICE_PAGES; page++) {
      const { data } = await this.prices.request<{ Items?: AzurePrice[]; NextPageLink?: string | null }>(
        'GET',
        '/api/retail/prices',
        { params: { currencyCode: 'EUR', $filter: filter, $skip: page * 1000 } },
      );

      items.push(...(data.Items ?? []));

      if (!data.NextPageLink) {
        break;
      }
    }

    // Announced prices are listed early; of the rest the newest wins.
    return items
      .filter((item) => (item.retailPrice ?? 0) > 0 && !item.tierMinimumUnits)
      .filter((item) => !(Date.parse(item.effectiveStartDate ?? '') > now))
      .sort((a, b) => (a.effectiveStartDate ?? '').localeCompare(b.effectiveStartDate ?? ''));
  }

  private imageReference(imageId: string, sku: AzureSku) {
    const image = IMAGES.find((entry) => `${entry.distribution}-${entry.version}` === imageId);

    if (!image) {
      throw new CloudProviderError('invalid_input', 'Azure offers no such image');
    }

    const generations = capability(sku, 'HyperVGenerations') ?? 'V1';
    const variant = architectureOf(sku) === 'arm' ? 'arm' : generations.includes('V2') ? 'gen2' : 'gen1';

    return { publisher: image.publisher, offer: image.offer, sku: image.skus[variant], version: 'latest' };
  }

  private requireSecurityGroup(value: string): string {
    requirePattern(value, NSG_ID, 'network security group');

    if (NSG_ID.exec(value)?.[1]?.toLowerCase() !== this.credentials.subscriptionId.toLowerCase()) {
      throw new CloudProviderError('invalid_input', 'The network security group belongs to another subscription');
    }

    return value;
  }

  private parseServerId(serverId: string): { groupPath: string; vmPath: string; vmName: string } {
    const [, groupName, vmName] = SERVER_ID.exec(serverId) ?? [];

    if (!groupName || !vmName) {
      throw new CloudProviderError('invalid_input', 'Invalid server id');
    }

    const groupPath = `${this.subscriptionPath}/resourcegroups/${groupName}`;

    return { groupPath, vmPath: `${groupPath}/providers/Microsoft.Compute/virtualMachines/${vmName}`, vmName };
  }
}

/** Only follows operations on the management API itself: the access token is never sent anywhere else. */
function operationPath(header: unknown): { path: string; params: Record<string, string> } | null {
  if (typeof header !== 'string' || !header) {
    return null;
  }

  let url: URL;

  try {
    url = new URL(header);
  } catch {
    return null;
  }

  if (url.origin !== 'https://management.azure.com') {
    throw new CloudProviderError('failed', 'Azure returned an unexpected operation address');
  }

  return { path: url.pathname, params: Object.fromEntries(url.searchParams) };
}

function capability(sku: AzureSku, name: string): string | undefined {
  return sku.capabilities?.find((entry) => entry.name === name)?.value;
}

function architectureOf(sku: AzureSku): CloudArchitecture | undefined {
  const value = capability(sku, 'CpuArchitectureType');

  return value === 'Arm64' ? 'arm' : value === 'x64' ? 'x86' : undefined;
}

/** Restrictions of type `Location` block the size everywhere in the region; zone restrictions do not matter here. */
function isOrderable(sku: AzureSku): boolean {
  return !(sku.restrictions ?? []).some((restriction) => restriction.type === 'Location');
}

function powerStateOf(vm: AzureVm): string {
  const code = vm.properties?.instanceView?.statuses?.find((status) => status.code?.startsWith('PowerState/'))?.code;

  return code?.slice('PowerState/'.length).toLowerCase() ?? '';
}

function diskTier(sizeGb: number): string {
  return (DISK_TIERS.find(([limit]) => sizeGb <= limit) ?? DISK_TIERS[DISK_TIERS.length - 1])[1];
}

function allows(role: { actions?: string[]; notActions?: string[] }, action: string): boolean {
  const matches = (pattern: string) =>
    new RegExp(`^${pattern.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*')}$`, 'i').test(action);

  return (role.actions ?? []).some(matches) && !(role.notActions ?? []).some(matches);
}
