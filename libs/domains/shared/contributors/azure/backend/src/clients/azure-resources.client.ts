import { CloudProviderError, throwawayPublicKey } from '@forepath/shared/backend/util-cloud-providers';

import { ADMIN_USER, API, DELETE_TIMEOUT_MS, SERVER_TAG } from '../constants/azure.constants';
import type { AzureImageReference, AzureServerGroup, AzureVm } from '../types/azure.types';

import { AzureApiClient } from './azure-api.client';

/** Servers with everything that belongs to them: one resource group each, which is also how they are removed. */
export class AzureResourcesClient {
  constructor(private readonly api: AzureApiClient) {}

  async createGroup(group: AzureServerGroup): Promise<void> {
    await this.api.request('PUT', group.path, API.resources, this.withTags(group));
  }

  /** Group that allows all inbound traffic; returns its resource id. */
  async createSecurityGroup(group: AzureServerGroup): Promise<string> {
    const path = `${this.networkPath(group)}/networkSecurityGroups/firewall`;

    await this.api.requestAndWait('PUT', path, API.network, {
      ...this.withTags(group),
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

    return path;
  }

  /** Network, static address and the interface that connects both; returns the resource id of the interface. */
  async createNetwork(group: AzureServerGroup, securityGroupId: string): Promise<string> {
    const network = this.networkPath(group);
    const addressPath = `${network}/publicIPAddresses/address`;
    const interfacePath = `${network}/networkInterfaces/interface`;

    await Promise.all([
      this.api.requestAndWait('PUT', `${network}/virtualNetworks/network`, API.network, {
        ...this.withTags(group),
        properties: {
          addressSpace: { addressPrefixes: ['10.0.0.0/24'] },
          subnets: [{ name: 'default', properties: { addressPrefix: '10.0.0.0/24' } }],
        },
      }),
      this.api.requestAndWait('PUT', addressPath, API.network, {
        ...this.withTags(group),
        sku: { name: 'Standard' },
        properties: { publicIPAllocationMethod: 'Static', publicIPAddressVersion: 'IPv4' },
      }),
    ]);
    await this.api.requestAndWait('PUT', interfacePath, API.network, {
      ...this.withTags(group),
      properties: {
        networkSecurityGroup: { id: securityGroupId },
        ipConfigurations: [
          {
            name: 'primary',
            properties: {
              subnet: { id: `${network}/virtualNetworks/network/subnets/default` },
              publicIPAddress: { id: addressPath },
            },
          },
        ],
      },
    });

    return interfacePath;
  }

  async createMachine(
    group: AzureServerGroup,
    machine: {
      name: string;
      serverType: string;
      image: AzureImageReference;
      interfaceId: string;
      diskSizeGb: number;
      userData: string;
    },
  ): Promise<void> {
    await this.api.requestAndWait(
      'PUT',
      `${group.path}/providers/Microsoft.Compute/virtualMachines/${machine.name}`,
      API.compute,
      {
        ...this.withTags(group),
        properties: {
          hardwareProfile: { vmSize: machine.serverType },
          storageProfile: {
            imageReference: machine.image,
            osDisk: {
              createOption: 'FromImage',
              deleteOption: 'Delete',
              diskSizeGB: Math.max(machine.diskSizeGb, 30),
              managedDisk: { storageAccountType: 'StandardSSD_LRS' },
            },
          },
          osProfile: {
            computerName: machine.name,
            adminUsername: ADMIN_USER,
            customData: machine.userData,
            linuxConfiguration: {
              disablePasswordAuthentication: true,
              // Azure insists on an admin account; its private key is discarded, access goes through root.
              ssh: {
                publicKeys: [{ path: `/home/${ADMIN_USER}/.ssh/authorized_keys`, keyData: throwawayPublicKey() }],
              },
            },
          },
          networkProfile: {
            networkInterfaces: [{ id: machine.interfaceId, properties: { deleteOption: 'Delete' } }],
          },
        },
      },
    );
  }

  /** Starts the removal without waiting for its end, which can take many minutes. */
  async startRemoval(groupPath: string): Promise<void> {
    await this.api.request('DELETE', groupPath, API.resources);
  }

  async removeGroup(groupPath: string): Promise<void> {
    try {
      await this.api.requestAndWait('DELETE', groupPath, API.resources, undefined, DELETE_TIMEOUT_MS);
    } catch (error) {
      if (!(error instanceof CloudProviderError) || error.code !== 'not_found') {
        throw error;
      }
    }
  }

  async fetchMachine(vmPath: string): Promise<AzureVm> {
    return (await this.api.request<AzureVm>('GET', vmPath, API.compute, undefined, { $expand: 'instanceView' })).data;
  }

  async fetchAddresses(groupPath: string): Promise<{ publicIp?: string; privateIp?: string }> {
    const network = `${groupPath}/providers/Microsoft.Network`;
    const [address, networkInterface] = await Promise.all([
      this.api.request<{ properties?: { ipAddress?: string } }>(
        'GET',
        `${network}/publicIPAddresses/address`,
        API.network,
      ),
      this.api.request<{ properties?: { ipConfigurations?: Array<{ properties?: { privateIPAddress?: string } }> } }>(
        'GET',
        `${network}/networkInterfaces/interface`,
        API.network,
      ),
    ]);

    return {
      publicIp: address.data.properties?.ipAddress,
      privateIp: networkInterface.data.properties?.ipConfigurations?.[0]?.properties?.privateIPAddress,
    };
  }

  private networkPath(group: AzureServerGroup): string {
    return `${group.path}/providers/Microsoft.Network`;
  }

  private withTags(group: AzureServerGroup): { location: string; tags: Record<string, string> } {
    return { location: group.region, tags: { [SERVER_TAG]: group.name } };
  }
}
