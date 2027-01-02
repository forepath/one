import type { ProviderLocation, ServerType } from '@agenstra/provisioning-api';
import {
  type CloudProviderClient,
  CloudProviderError,
  createCloudProviderClient,
  type CloudServer,
} from '@forepath/shared/backend/util-cloud-providers';
import {
  buildProviderLocationCatalog,
  countLocationRequest,
  getOrSetProviderLocationsCatalog,
  resolveProviderLocationLabel,
} from '@forepath/shared/backend/util-provisioning-geography';
import { readRedisConnectionConfig } from '@forepath/shared/backend/util-queue';
import type { RedisCacheService } from '@forepath/shared/backend/util-redis-cache';
import { resolveSettingValue } from '@forepath/shared/backend/util-settings-overrides';
import { BadRequestException, Logger } from '@nestjs/common';

import { createHostScript } from '../templates/agent-manager-host.template';
import type { CloudServerProviderDefinition } from '../types/cloud-server.types';
import type {
  ProvisionedServer,
  ProvisioningProvider,
  ProvisionServerOptions,
  ServerInfo,
  ServerTypeQuery,
} from '../types/provisioning-provider.types';

const SERVER_IMAGE = 'ubuntu-24.04';
const READY_TIMEOUT_MS = 10 * 60_000;
const READY_POLL_MS = 5_000;

/** Provisioning provider on top of the shared cloud provider clients. */
export class CloudServerProvider implements ProvisioningProvider {
  private readonly logger: Logger;

  constructor(
    private readonly definition: CloudServerProviderDefinition,
    private readonly redisCache: RedisCacheService,
    private readonly options: {
      createClient?: typeof createCloudProviderClient;
      pollMs?: number;
      readyMs?: number;
    } = {},
  ) {
    this.logger = new Logger(`${definition.displayName}Provider`);
  }

  getType(): string {
    return this.definition.key;
  }

  getDisplayName(): string {
    return this.definition.displayName;
  }

  isConfigured(): boolean {
    return Object.values(this.credentials()).every((value) => value !== '');
  }

  async getServerTypes(query?: ServerTypeQuery): Promise<ServerType[]> {
    return await this.run('fetch server types', (client) =>
      client.listServerTypes({ region: query?.location || this.definition.provider.defaults.location }),
    );
  }

  async getLocations(): Promise<ProviderLocation[]> {
    const client = this.client();
    const { key } = this.definition;

    return await getOrSetProviderLocationsCatalog(
      this.redisCache,
      {
        keyPrefix: readRedisConnectionConfig().keyPrefix,
        providerId: key,
        apiToken: JSON.stringify(this.credentials()),
      },
      async () => {
        try {
          return (await countLocationRequest(key, () => client.listLocations()))
            .map((location) => ({
              ...location,
              name: location.name === location.id ? resolveProviderLocationLabel(key, location.id) : location.name,
            }))
            .sort((a, b) => a.name.localeCompare(b.name));
        } catch (error) {
          this.logger.warn(`Using the built-in region list: ${(error as Error).message}`);

          return buildProviderLocationCatalog(key, null);
        }
      },
    );
  }

  async provisionServer(options: ProvisionServerOptions): Promise<ProvisionedServer> {
    const userData = createHostScript(options.userData || '');

    return await this.run('provision server', async (client) => {
      const { serverId } = await client.createServer({
        name: options.name,
        region: options.location || this.definition.provider.defaults.location,
        serverType: options.serverType,
        image: options.image || this.definition.provider.defaults.image || SERVER_IMAGE,
        userData,
        sshPublicKey: options.sshKey,
        labels: { 'managed-by': 'agent-controller', 'provisioned-at': String(Math.floor(Date.now() / 1000)) },
      });

      this.logger.log(`Created ${this.definition.displayName} server ${serverId}`);

      let server: CloudServer;

      try {
        server = await this.waitUntilReady(client, serverId);
      } catch (error) {
        // Nothing refers to the server yet: without cleanup it would run and be billed unnoticed.
        await client
          .deleteServer(serverId)
          .catch((cleanupError: Error) =>
            this.logger.error(`Server ${serverId} was not deleted after a failed start: ${cleanupError.message}`),
          );

        throw error;
      }

      return { ...this.toServerInfo(server), endpoint: `https://${server.publicIp}:3000` };
    });
  }

  async deleteServer(serverId: string): Promise<void> {
    await this.run('delete server', (client) => client.deleteServer(serverId));
    this.logger.log(`Deleted ${this.definition.displayName} server ${serverId}`);
  }

  async getServerInfo(serverId: string): Promise<ServerInfo> {
    return this.toServerInfo(await this.run('get server info', (client) => client.getServer(serverId)));
  }

  private toServerInfo(server: CloudServer): ServerInfo {
    return {
      serverId: server.serverId,
      name: server.name,
      publicIp: server.publicIp,
      privateIp: server.privateIp,
      status: server.status,
      metadata:
        server.metadata ??
        (server.region
          ? { region: server.region, regionName: resolveProviderLocationLabel(this.definition.key, server.region) }
          : {}),
    };
  }

  private async waitUntilReady(client: CloudProviderClient, serverId: string): Promise<CloudServer> {
    const deadline = Date.now() + (this.options.readyMs ?? READY_TIMEOUT_MS);

    while (Date.now() < deadline) {
      try {
        const server = await client.getServer(serverId);

        if (server.status === 'running' && server.publicIp) {
          return server;
        }
      } catch (error) {
        this.logger.warn(`Status of server ${serverId} unavailable: ${(error as Error).message}`);
      }

      await new Promise((resolve) => setTimeout(resolve, this.options.pollMs ?? READY_POLL_MS));
    }

    throw new CloudProviderError('timeout', `Server ${serverId} did not become ready in time`);
  }

  /** Read per call: credentials can be changed in the settings while the controller runs. */
  private credentials(): Record<string, string> {
    return Object.fromEntries(
      this.definition.provider.credentials.map(({ key }) => [key, resolveSettingValue(key)?.trim() ?? '']),
    );
  }

  private client(): CloudProviderClient {
    if (!this.isConfigured()) {
      throw new BadRequestException(`The ${this.definition.displayName} credentials are not configured`);
    }

    return (this.options.createClient ?? createCloudProviderClient)(this.definition.provider, this.credentials(), {
      warn: (message) => this.logger.warn(message),
    });
  }

  private async run<T>(action: string, call: (client: CloudProviderClient) => Promise<T>): Promise<T> {
    const client = this.client();

    try {
      return await call(client);
    } catch (error) {
      if (!(error instanceof CloudProviderError)) {
        throw error;
      }

      this.logger.error(`Failed to ${action}: ${error.message}`);

      throw new BadRequestException(`Failed to ${action}: ${error.message}`);
    }
  }
}
