import { compactUserData } from '@forepath/shared/backend/util-cloud-providers';
import {
  buildProviderLocationCatalog,
  fetchDigitalOceanRegions,
  getOrSetProviderLocationsCatalog,
} from '@forepath/shared/backend/util-provisioning-geography';
import { readRedisConnectionConfig } from '@forepath/shared/backend/util-queue';
import { RedisCacheService } from '@forepath/shared/backend/util-redis-cache';
import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import axios, { AxiosError } from 'axios';

import {
  ProvisionedServer,
  ProvisioningProvider,
  ProviderLocation,
  ProvisionServerOptions,
  ServerInfo,
  ServerType,
  ServerTypeQuery,
} from '../provisioning-provider.interface';

import { buildAgentManagerUserData } from './provisioning-user-data';

/**
 * DigitalOcean provider implementation.
 * Handles server provisioning, configuration, and deletion via DigitalOcean API.
 */
@Injectable()
export class DigitalOceanProvider implements ProvisioningProvider {
  private readonly logger = new Logger(DigitalOceanProvider.name);
  private static readonly TYPE = 'digital-ocean';
  private static readonly API_BASE_URL = 'https://api.digitalocean.com/v2';

  constructor(private readonly redisCache: RedisCacheService) {}

  /** Read per call: the token can be changed in the settings while the controller runs. */
  private get apiToken(): string {
    return process.env.DIGITALOCEAN_API_TOKEN?.trim() || '';
  }

  isConfigured(): boolean {
    return this.apiToken !== '';
  }

  /**
   * Get the unique type identifier for this provider.
   * @returns 'digital-ocean'
   */
  getType(): string {
    return DigitalOceanProvider.TYPE;
  }

  /**
   * Get the human-readable display name for this provider.
   * @returns 'DigitalOcean'
   */
  getDisplayName(): string {
    return 'DigitalOcean';
  }

  /**
   * Get available server types (sizes) from DigitalOcean.
   * @returns Array of server types with specifications and pricing
   */
  async getServerTypes(options?: ServerTypeQuery): Promise<ServerType[]> {
    if (!this.apiToken) {
      throw new BadRequestException('DIGITALOCEAN_API_TOKEN environment variable is not set');
    }

    try {
      const response = await axios.get<{ sizes: DigitalOceanSize[] }>(
        `${DigitalOceanProvider.API_BASE_URL}/sizes?per_page=200`,
        {
          headers: {
            Authorization: `Bearer ${this.apiToken}`,
          },
        },
      );

      return response.data.sizes
        .filter(
          (size) =>
            size.available && !size.deprecated && (!options?.location || size.regions.includes(options.location)),
        )
        .map((size) => ({
          id: size.slug,
          name: size.slug.toUpperCase(),
          cores: size.vcpus,
          memory: size.memory / 1024, // Convert MB to GB
          disk: size.disk,
          priceMonthly: size.price_monthly,
          priceHourly: size.price_hourly,
          currency: 'USD',
          description: size.description || size.slug,
        }));
    } catch (error) {
      this.logger.error(`Failed to fetch server types from DigitalOcean: ${(error as AxiosError).message}`);
      throw new BadRequestException(`Failed to fetch server types: ${(error as AxiosError).message}`);
    }
  }

  /**
   * Get available regions from DigitalOcean with human-readable labels.
   */
  async getLocations(): Promise<ProviderLocation[]> {
    if (!this.apiToken) {
      throw new BadRequestException('DIGITALOCEAN_API_TOKEN environment variable is not set');
    }

    const keyPrefix = readRedisConnectionConfig().keyPrefix;

    return getOrSetProviderLocationsCatalog(
      this.redisCache,
      { keyPrefix, providerId: 'digital-ocean', apiToken: this.apiToken },
      async () => {
        try {
          const apiLocations = await fetchDigitalOceanRegions(this.apiToken);

          return buildProviderLocationCatalog('digital-ocean', apiLocations);
        } catch (error) {
          this.logger.warn(
            `Failed to fetch DigitalOcean regions from API, using static fallback catalog: ${(error as AxiosError).message}`,
          );

          return buildProviderLocationCatalog('digital-ocean', null);
        }
      },
    );
  }

  /**
   * Provision a new server instance (droplet) on DigitalOcean.
   * @param options - Provisioning options including server type, name, etc.
   * @returns Provisioned server information including ID, IP address, and endpoint
   */
  async provisionServer(options: ProvisionServerOptions): Promise<ProvisionedServer> {
    if (!this.apiToken) {
      throw new BadRequestException('DIGITALOCEAN_API_TOKEN environment variable is not set');
    }

    try {
      // Generate user data script for Docker CE installation and agent-manager setup
      const userData = this.generateUserDataScript(options.userData || '');
      // Get SSH key ID if SSH key fingerprint/ID is provided
      let sshKeyIds: number[] | undefined;

      if (options.sshKey) {
        sshKeyIds = await this.getSshKeyIds(options.sshKey);
      }

      // Create droplet
      // Use Unix timestamp (seconds since epoch) for provisioned-at tag
      const provisionedAt = Math.floor(Date.now() / 1000).toString();
      const createResponse = await axios.post<{ droplet: DigitalOceanDroplet }>(
        `${DigitalOceanProvider.API_BASE_URL}/droplets`,
        {
          name: options.name,
          region: options.location || 'fra1',
          size: options.serverType,
          image: options.image || 'ubuntu-22-04-x64',
          ssh_keys: sshKeyIds,
          user_data: userData,
          tags: ['managed-by-agent-controller', `provisioned-at-${provisionedAt}`],
        },
        {
          headers: {
            Authorization: `Bearer ${this.apiToken}`,
            'Content-Type': 'application/json',
          },
        },
      );
      const droplet = createResponse.data.droplet;

      this.logger.log(`Created DigitalOcean droplet ${droplet.id} (${droplet.name})`);

      // Wait for droplet to be running
      await this.waitForServerReady(droplet.id.toString());

      // Get droplet details to get IP address
      const serverInfo = await this.getServerInfo(droplet.id.toString());

      return {
        serverId: droplet.id.toString(),
        name: droplet.name,
        publicIp: serverInfo.publicIp,
        privateIp: serverInfo.privateIp,
        endpoint: `https://${serverInfo.publicIp}:3000`,
        status: serverInfo.status,
        metadata: {
          region: droplet.region.slug,
          regionName: droplet.region.name,
        },
      };
    } catch (error) {
      const axiosError = error as AxiosError;

      this.logger.error(`Failed to provision DigitalOcean droplet: ${axiosError.message}`);

      if (axiosError.response?.data) {
        const errorData = axiosError.response.data as { message?: string; id?: string };

        throw new BadRequestException(`Failed to provision server: ${errorData.message || axiosError.message}`);
      }

      throw new BadRequestException(`Failed to provision server: ${axiosError.message}`);
    }
  }

  /**
   * Delete a provisioned server instance (droplet).
   * @param serverId - The DigitalOcean droplet ID
   */
  async deleteServer(serverId: string): Promise<void> {
    if (!this.apiToken) {
      throw new BadRequestException('DIGITALOCEAN_API_TOKEN environment variable is not set');
    }

    try {
      await axios.delete(`${DigitalOceanProvider.API_BASE_URL}/droplets/${serverId}`, {
        headers: {
          Authorization: `Bearer ${this.apiToken}`,
        },
      });
      this.logger.log(`Deleted DigitalOcean droplet ${serverId}`);
    } catch (error) {
      const axiosError = error as AxiosError;

      this.logger.error(`Failed to delete DigitalOcean droplet ${serverId}: ${axiosError.message}`);

      if (axiosError.response?.status === 404) {
        // Droplet already deleted or doesn't exist - treat as success
        this.logger.warn(`Droplet ${serverId} not found, assuming already deleted`);

        return;
      }

      throw new BadRequestException(`Failed to delete server: ${axiosError.message}`);
    }
  }

  /**
   * Get server status and information.
   * @param serverId - The DigitalOcean droplet ID
   * @returns Server information including status, IP address, etc.
   */
  async getServerInfo(serverId: string): Promise<ServerInfo> {
    if (!this.apiToken) {
      throw new BadRequestException('DIGITALOCEAN_API_TOKEN environment variable is not set');
    }

    try {
      const response = await axios.get<{ droplet: DigitalOceanDroplet }>(
        `${DigitalOceanProvider.API_BASE_URL}/droplets/${serverId}`,
        {
          headers: {
            Authorization: `Bearer ${this.apiToken}`,
          },
        },
      );
      const droplet = response.data.droplet;
      const publicIp = droplet.networks.v4.find((net) => net.type === 'public')?.ip_address || '';
      const privateIp = droplet.networks.v4.find((net) => net.type === 'private')?.ip_address || undefined;

      return {
        serverId: droplet.id.toString(),
        name: droplet.name,
        publicIp,
        privateIp,
        status: droplet.status,
        metadata: {
          region: droplet.region.slug,
          regionName: droplet.region.name,
        },
      };
    } catch (error) {
      const axiosError = error as AxiosError;

      this.logger.error(`Failed to get DigitalOcean droplet info ${serverId}: ${axiosError.message}`);

      if (axiosError.response?.status === 404) {
        throw new BadRequestException(`Server ${serverId} not found`);
      }

      throw new BadRequestException(`Failed to get server info: ${axiosError.message}`);
    }
  }

  /**
   * Wait for droplet to be in active state.
   * @param serverId - The DigitalOcean droplet ID
   * @param maxWaitTime - Maximum time to wait in milliseconds (default: 5 minutes)
   */
  private async waitForServerReady(serverId: string, maxWaitTime = 300000): Promise<void> {
    const startTime = Date.now();
    const checkInterval = 5000; // Check every 5 seconds

    while (Date.now() - startTime < maxWaitTime) {
      try {
        const info = await this.getServerInfo(serverId);

        if (info.status === 'active') {
          // Additional wait for SSH to be ready
          await new Promise((resolve) => setTimeout(resolve, 10000));

          return;
        }

        this.logger.debug(`Droplet ${serverId} status: ${info.status}, waiting...`);
      } catch (error) {
        this.logger.warn(`Error checking droplet status: ${(error as Error).message}`);
      }

      await new Promise((resolve) => setTimeout(resolve, checkInterval));
    }

    throw new BadRequestException(`Server ${serverId} did not become ready within ${maxWaitTime}ms`);
  }

  /**
   * Get SSH key IDs from DigitalOcean API.
   * If the provided SSH key is a fingerprint or ID, look it up.
   * @param sshKey - SSH key fingerprint, ID, or public key
   * @returns Array of SSH key IDs
   */
  private async getSshKeyIds(sshKey: string): Promise<number[]> {
    try {
      // First, try to get all SSH keys and match by fingerprint or public key
      const response = await axios.get<{ ssh_keys: DigitalOceanSshKey[] }>(
        `${DigitalOceanProvider.API_BASE_URL}/account/keys`,
        {
          headers: {
            Authorization: `Bearer ${this.apiToken}`,
          },
        },
      );
      // If it's a numeric ID, use it directly
      const numericId = parseInt(sshKey, 10);

      if (!isNaN(numericId)) {
        const keyExists = response.data.ssh_keys.some((key) => key.id === numericId);

        if (keyExists) {
          return [numericId];
        }
      }

      // Try to match by fingerprint
      const matchedKey = response.data.ssh_keys.find((key) => key.fingerprint === sshKey || key.public_key === sshKey);

      if (matchedKey) {
        return [matchedKey.id];
      }

      // If no match found, log warning and continue without SSH key
      this.logger.warn(`SSH key not found in DigitalOcean account: ${sshKey}`);

      return [];
    } catch (error) {
      this.logger.warn(`Failed to lookup SSH keys: ${(error as AxiosError).message}`);

      return [];
    }
  }

  /**
   * Generate cloud-init compatible user-data script for server initialization.
   * Installs Docker CE and starts agent-manager container.
   *
   * The script is cloud-init compatible:
   * - Starts with #!/bin/bash (recognized by cloud-init)
   * - Executed by cloud-init during instance initialization
   * - Includes network connectivity checks
   * - Proper error handling and logging
   *
   * @param additionalUserData - Additional user data to append (base64 encoded or plain text)
   * @returns Plain text user data script (DigitalOcean accepts plain text or base64)
   * @throws BadRequestException if the total user data exceeds 64KiB limit (DigitalOcean requirement)
   */
  private generateUserDataScript(additionalUserData: string): string {
    const MAX_USER_DATA_SIZE = 64 * 1024; // 64KiB
    // Larger scripts go out compressed, as a plain text cloud-init message.
    const script = compactUserData(buildAgentManagerUserData(additionalUserData), MAX_USER_DATA_SIZE);
    // Check size limit: DigitalOcean user_data is limited to 64KiB (65,536 bytes)
    // Note: The limit applies to the submitted content
    const scriptSize = Buffer.byteLength(script, 'utf8');

    if (scriptSize > MAX_USER_DATA_SIZE) {
      const sizeKB = (scriptSize / 1024).toFixed(2);
      const maxKB = (MAX_USER_DATA_SIZE / 1024).toFixed(2);

      throw new BadRequestException(
        `User data script size (${sizeKB}KB) exceeds DigitalOcean limit of ${maxKB}KB. Please reduce the configuration size.`,
      );
    }

    // DigitalOcean API accepts plain text user_data (cloud-init compatible)
    return script;
  }
}

/**
 * DigitalOcean API response types
 */
interface DigitalOceanSize {
  slug: string;
  memory: number; // Memory in MB
  vcpus: number;
  disk: number; // Disk in GB
  transfer: number; // Transfer in TB
  price_monthly: number;
  price_hourly: number;
  regions: string[];
  available: boolean;
  description?: string;
  deprecated?: boolean;
}

interface DigitalOceanDroplet {
  id: number;
  name: string;
  memory: number;
  vcpus: number;
  disk: number;
  locked: boolean;
  status: string; // 'new', 'active', 'off', 'archive'
  kernel?: {
    id: number;
    name: string;
    version: string;
  };
  created_at: string;
  features: string[];
  backup_ids: number[];
  snapshot_ids: number[];
  image: {
    id: number;
    name: string;
    distribution: string;
    slug: string;
    public: boolean;
    regions: string[];
    created_at: string;
    min_disk_size: number;
    type: string;
    size_gigabytes: number;
  };
  size: {
    slug: string;
    memory: number;
    vcpus: number;
    disk: number;
    transfer: number;
    price_monthly: number;
    price_hourly: number;
    regions: string[];
    available: boolean;
  };
  size_slug: string;
  networks: {
    v4: Array<{
      ip_address: string;
      netmask: string;
      gateway: string;
      type: string; // 'public' or 'private'
    }>;
    v6: Array<{
      ip_address: string;
      netmask: number;
      gateway: string;
      type: string;
    }>;
  };
  region: {
    name: string;
    slug: string;
    sizes: string[];
    available: boolean;
    features: string[];
  };
  tags: string[];
  volume_ids: number[];
  vpc_uuid?: string;
}

interface DigitalOceanSshKey {
  id: number;
  fingerprint: string;
  public_key: string;
  name: string;
}
