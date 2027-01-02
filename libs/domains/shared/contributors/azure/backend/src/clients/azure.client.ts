import {
  chartsWithSamples,
  type CloudAvailability,
  type CloudClientOptions,
  type CloudCredentialCheck,
  type CloudLocation,
  type CloudMetricChart,
  type CloudMetricQuery,
  type CloudOsImage,
  type CloudProviderClient,
  CloudProviderError,
  type CloudServer,
  type CloudServerType,
  type CloudServerTypeQuery,
  type CreateCloudServerInput,
  encodeUserData,
  normalizeDiskSizeGb,
  randomSuffix,
  requirePattern,
  toResourceName,
  withLeftovers,
} from '@forepath/shared/backend/util-cloud-providers';

import {
  API,
  MAX_ENCODED_USER_DATA_BYTES,
  POWER_STATES,
  REGION_ID,
  REQUIRED_ACTIONS,
  VM_SIZE,
} from '../constants/azure.constants';
import type { AzureCredentials, AzureRole, AzureServerGroup, AzureServerPaths } from '../types/azure.types';
import {
  allows,
  architectureOf,
  imageReference,
  isOrderable,
  parseServerId,
  powerStateOf,
  requireSecurityGroup,
} from '../utils/azure.utils';

import { AzureApiClient } from './azure-api.client';
import { AzureCatalogClient } from './azure-catalog.client';
import { AzureResourcesClient } from './azure-resources.client';

/**
 * Virtual machines in a resource group of their own, together with network, public address and disk. Removing a server
 * removes the group, so nothing is left behind.
 */
export class AzureClient implements CloudProviderClient {
  private readonly api: AzureApiClient;
  private readonly catalog: AzureCatalogClient;
  private readonly resources: AzureResourcesClient;

  constructor(
    private readonly credentials: AzureCredentials,
    options: CloudClientOptions = {},
  ) {
    this.api = new AzureApiClient(credentials, options.pollIntervalMs ?? 5000);
    this.catalog = new AzureCatalogClient(this.api);
    this.resources = new AzureResourcesClient(this.api);
  }

  listLocations(): Promise<CloudLocation[]> {
    return this.catalog.listLocations();
  }

  listServerTypes(query?: CloudServerTypeQuery): Promise<CloudServerType[]> {
    return this.catalog.listServerTypes(query);
  }

  listOsImages(): Promise<CloudOsImage[]> {
    return this.catalog.listOsImages();
  }

  checkAvailability(region: string, serverType: string): Promise<CloudAvailability> {
    return this.catalog.checkAvailability(region, serverType);
  }

  async createServer(input: CreateCloudServerInput): Promise<{ serverId: string }> {
    const region = requirePattern(input.region, REGION_ID, 'region');
    const serverType = requirePattern(input.serverType, VM_SIZE, 'server type');
    const diskSizeGb = normalizeDiskSizeGb(input.diskSizeGb);
    const userData = encodeUserData(input.userData, input.sshPublicKey, 'Azure', {
      encoded: MAX_ENCODED_USER_DATA_BYTES,
      binary: true,
    });
    const existingGroup = input.securityGroupId
      ? requireSecurityGroup(input.securityGroupId, this.credentials.subscriptionId)
      : undefined;
    const sku = (await this.catalog.listSkus(region)).find((entry) => entry.name === serverType);

    if (!sku || !isOrderable(sku)) {
      throw new CloudProviderError('capacity', `Azure does not offer ${serverType} in ${region}`);
    }

    const image = imageReference(input.image, sku);
    const vmName = toResourceName(input.name, 50);
    const groupName = `srv-${toResourceName(input.name, 40)}-${randomSuffix()}`;
    const group: AzureServerGroup = {
      name: groupName,
      path: `${this.api.subscriptionPath}/resourcegroups/${groupName}`,
      region,
    };
    const serverId = `${groupName}:${vmName}`;

    await input.onServerId?.(serverId);
    await this.resources.createGroup(group);

    try {
      const securityGroupId = existingGroup ?? (await this.resources.createSecurityGroup(group));
      const interfaceId = await this.resources.createNetwork(group, securityGroupId);

      await this.resources.createMachine(group, {
        name: vmName,
        serverType,
        image,
        interfaceId,
        diskSizeGb,
        userData,
      });
    } catch (error) {
      try {
        await this.resources.startRemoval(group.path);
      } catch {
        throw withLeftovers(error, `resource group ${groupName}`, serverId);
      }

      throw error;
    }

    return { serverId };
  }

  async deleteServer(serverId: string): Promise<void> {
    await this.resources.removeGroup(this.pathsOf(serverId).groupPath);
  }

  async getServer(serverId: string): Promise<CloudServer> {
    const { groupPath, vmPath, vmName } = this.pathsOf(serverId);
    const [vm, { publicIp, privateIp }] = await Promise.all([
      this.resources.fetchMachine(vmPath),
      this.resources.fetchAddresses(groupPath),
    ]);
    const powerState = powerStateOf(vm);

    return {
      serverId,
      name: vm.name ?? vmName,
      status:
        POWER_STATES[powerState] ?? (vm.properties?.provisioningState === 'Creating' ? 'initializing' : 'unknown'),
      providerStatus: powerState || (vm.properties?.provisioningState ?? ''),
      publicIp: publicIp ?? '',
      privateIp,
      region: vm.location,
      serverType: vm.properties?.hardwareProfile?.vmSize,
      imageRef: vm.properties?.storageProfile?.imageReference?.offer,
    };
  }

  async startServer(serverId: string): Promise<void> {
    await this.api.requestAndWait('POST', `${this.pathsOf(serverId).vmPath}/start`, API.compute);
  }

  /** Deallocates: a VM that is only powered off keeps being billed. The static address stays. */
  async stopServer(serverId: string): Promise<void> {
    await this.api.requestAndWait('POST', `${this.pathsOf(serverId).vmPath}/deallocate`, API.compute);
  }

  async restartServer(serverId: string): Promise<void> {
    await this.api.requestAndWait('POST', `${this.pathsOf(serverId).vmPath}/restart`, API.compute);
  }

  async changeServerType(serverId: string, serverType: string): Promise<void> {
    const { vmPath } = this.pathsOf(serverId);

    requirePattern(serverType, VM_SIZE, 'server type');

    const vm = await this.resources.fetchMachine(vmPath);
    const previousType = vm.properties?.hardwareProfile?.vmSize;
    const skus = await this.catalog.listSkus(requirePattern(vm.location, REGION_ID, 'region'));
    const target = skus.find((sku) => sku.name === serverType);
    const current = skus.find((sku) => sku.name === previousType);

    if (!target || !isOrderable(target)) {
      throw new CloudProviderError('capacity', `Azure does not offer ${serverType} in this region`);
    }

    if (current && architectureOf(current) !== architectureOf(target)) {
      throw new CloudProviderError('invalid_input', 'The new server type uses another processor architecture');
    }

    const wasRunning = ['running', 'starting'].includes(powerStateOf(vm));
    const resize = (vmSize: string): Promise<void> =>
      this.api.requestAndWait('PATCH', vmPath, API.compute, { properties: { hardwareProfile: { vmSize } } });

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
    const { vmPath } = this.pathsOf(serverId);
    const interval =
      query.stepSeconds <= 300 ? ['PT5M', 300] : query.stepSeconds <= 3600 ? ['PT1H', 3600] : ['P1D', 86400];
    const seconds = Number(interval[1]);
    const { data } = await this.api.request<{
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

    return chartsWithSamples(charts);
  }

  async verifyCredentials(): Promise<CloudCredentialCheck> {
    try {
      await this.api.accessToken();
      await this.api.request('GET', this.api.subscriptionPath, API.resources);
    } catch (error) {
      return (error as CloudProviderError).code === 'unavailable' ? 'unreachable' : 'rejected';
    }

    try {
      const { data } = await this.api.request<{ value?: AzureRole[] }>(
        'GET',
        `${this.api.subscriptionPath}/providers/Microsoft.Authorization/permissions`,
        API.permissions,
      );

      return REQUIRED_ACTIONS.every((action) => (data.value ?? []).some((role) => allows(role, action)))
        ? 'valid'
        : 'read_only';
    } catch (error) {
      return (error as CloudProviderError).code === 'forbidden' ? 'read_only' : 'unreachable';
    }
  }

  private pathsOf(serverId: string): AzureServerPaths {
    return parseServerId(serverId, this.api.subscriptionPath);
  }
}
