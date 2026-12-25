import { createHash } from 'node:crypto';

import {
  CloudProviderError,
  createCloudProviderClient,
  type CloudCredentialCheck,
  type CloudProviderClient,
  type CloudProviderId,
} from '@forepath/shared/backend/util-cloud-providers';
import {
  buildProviderLocationCatalog,
  getOrSetProviderLocationsCatalog,
  getProviderLocationFallbackLabels,
  resolveProviderLocationLabel,
} from '@forepath/shared/backend/util-provisioning-geography';
import { readRedisConnectionConfig } from '@forepath/shared/backend/util-queue';
import type { RedisCacheService } from '@forepath/shared/backend/util-redis-cache';
import { BadRequestException, Logger } from '@nestjs/common';

import { CustomerCloudVerificationError } from '../../cloud-accounts/constants/customer-cloud.constants';
import type { OsImageDto } from '../../dto/os-image.dto';
import type { ProviderLocationDto } from '../../dto/provider-location.dto';
import type { ServerTypeDto } from '../../dto/server-type.dto';
import type { BillingProviderModule, ServerTypeCatalogOptions } from '../../services/provider-module-registry.service';
import { DEFAULT_OS_IMAGE_ID, buildOsImageId } from '../../utils/os-image.utils';
import {
  hasCompleteCredentialValues,
  hasCompleteProviderCredentials,
  requireProviderCredentialValues,
  resolveProviderCredentialValues,
  type ProvisioningCredentials,
} from '../../utils/provider-env-defaults.utils';
import { getOrSetProviderOsImagesCatalog } from '../../utils/provider-os-images-cache.utils';
import type { ServerInfo } from '../../utils/provisioning.utils';
import { resolvePlainTextUserData } from '../../utils/scripts/user-data.utils';
import { createPowerStateSuspensionHooks } from '../../utils/server-suspension.utils';

export interface CloudProviderModuleOptions {
  providerId: CloudProviderId;
  displayName: string;
  /** Currency of the provider's catalog prices. */
  catalogCurrency: string;
  /** The public address is assigned after the create call returned. */
  assignsPublicIpLate?: boolean;
  redisCache: RedisCacheService;
  /** Replaced in tests. */
  createClient?: typeof createCloudProviderClient;
}

interface ProvisionConfig {
  name: string;
  serverType: string;
  location: string;
  userData: string;
  sshPublicKey?: string;
  osImage?: string;
  osImageProviderRef?: string;
  diskSizeGb?: number;
  securityGroupId?: string;
  subnetId?: string;
  networkSecurityGroupId?: string;
  onServerId?: (serverId: string) => Promise<void>;
}

/** Catalogs of the large providers take several requests; one order reads them more than once. */
const SERVER_TYPES_CACHE_TTL_MS = 5 * 60_000;
const SERVER_TYPES_CACHE_MAX_ENTRIES = 200;
const VERIFICATION_ERRORS: Readonly<Record<Exclude<CloudCredentialCheck, 'valid'>, CustomerCloudVerificationError>> = {
  missing: CustomerCloudVerificationError.MISSING,
  rejected: CustomerCloudVerificationError.REJECTED,
  read_only: CustomerCloudVerificationError.READ_ONLY,
  unreachable: CustomerCloudVerificationError.UNREACHABLE,
};

/**
 * Billing provider module on top of the shared cloud provider clients: resolves credentials (platform, service type or
 * strict customer account), caches catalogs and maps results to the billing types.
 */
export function createCloudProviderModule(options: CloudProviderModuleOptions): BillingProviderModule {
  const { providerId, displayName, redisCache } = options;
  const createClient = options.createClient ?? createCloudProviderClient;
  const logger = new Logger(`${displayName}Provider`);
  const serverTypes = new Map<string, { expiresAt: number; value: Promise<ServerTypeDto[]> }>();
  const run = async <T>(action: string, call: () => Promise<T>): Promise<T> => {
    try {
      return await call();
    } catch (error) {
      if (!(error instanceof CloudProviderError)) {
        throw error;
      }

      logger.warn(`Failed to ${action}: ${error.message}`);

      const failure = new BadRequestException(`Failed to ${action}: ${error.message}`);

      throw error.leftoverServerId ? Object.assign(failure, { leftoverServerId: error.leftoverServerId }) : failure;
    }
  };
  const withServer = <T>(
    action: string,
    credentials: ProvisioningCredentials | undefined,
    call: (client: CloudProviderClient) => Promise<T>,
  ): Promise<T> =>
    run(action, () => {
      const values = requireProviderCredentialValues(providerId, credentials);

      if (!hasCompleteCredentialValues(providerId, values)) {
        throw new CloudProviderError('credentials', `No complete ${displayName} credentials are configured`);
      }

      return call(createClient(providerId, values));
    });
  const catalogValues = (providerDefaults: Record<string, string> | undefined): Record<string, string> => {
    if (!hasCompleteProviderCredentials(providerId, providerDefaults)) {
      throw new BadRequestException(`No complete ${displayName} credentials are configured`);
    }

    return resolveProviderCredentialValues(providerId, providerDefaults);
  };
  const getServerInfo = async (serverId: string, credentials?: ProvisioningCredentials): Promise<ServerInfo> => {
    const server = await withServer('get server info', credentials, async (client) => {
      try {
        return await client.getServer(serverId);
      } catch (error) {
        if (error instanceof CloudProviderError && error.code === 'not_found') {
          throw new BadRequestException(`Server ${serverId} not found`);
        }

        throw error;
      }
    });

    return {
      serverId: server.serverId,
      name: server.name,
      publicIp: server.publicIp,
      privateIp: server.privateIp,
      // Every account, region or server has a network of its own, often with the same default range.
      isPrivateNetworkIsolated: true,
      status: server.status,
      metadata: server.region
        ? { region: server.region, regionName: resolveProviderLocationLabel(providerId, server.region) }
        : {},
    };
  };
  const startServer = (serverId: string, credentials?: ProvisioningCredentials) =>
    withServer('start server', credentials, (client) => client.startServer(serverId));
  const stopServer = (serverId: string, credentials?: ProvisioningCredentials) =>
    withServer('stop server', credentials, (client) => client.stopServer(serverId));

  return {
    id: providerId,
    catalogCurrency: options.catalogCurrency,
    assignsPublicIpLate: options.assignsPublicIpLate === true,
    collectMeters: async () => [],
    provision: (config, credentials) =>
      withServer('provision server', credentials, async (client) => {
        const request = config as unknown as ProvisionConfig;
        const result = await client.createServer({
          name: request.name,
          region: request.location,
          serverType: request.serverType,
          image: request.osImageProviderRef?.trim() || request.osImage?.trim() || DEFAULT_OS_IMAGE_ID,
          userData: resolvePlainTextUserData(request.userData),
          sshPublicKey: request.sshPublicKey,
          diskSizeGb: request.diskSizeGb,
          // Separate settings, so one plan can offer both providers with an own group each.
          securityGroupId: providerId === 'azure' ? request.networkSecurityGroupId : request.securityGroupId,
          subnetId: request.subnetId,
          onServerId: request.onServerId,
        });

        logger.log(`Provisioned ${displayName} server ${result.serverId}`);

        return result;
      }),
    deprovision: (serverId, credentials) =>
      withServer('deprovision server', credentials, async (client) => {
        const isGone = await client.getServer(serverId).then(
          () => false,
          (error) => {
            if (error instanceof CloudProviderError && error.code === 'not_found') return true;

            throw error;
          },
        );

        // Also removes what an interrupted removal left behind.
        await client.deleteServer(serverId);

        // The credentials may belong to another account by now: the server must not count as removed then.
        if (isGone) {
          throw new CloudProviderError('not_found', `Server ${serverId} was not found in this account`);
        }
      }),
    getServerInfo,
    getServerMetrics: (serverId, query, credentials) =>
      withServer('get server metrics', credentials, (client) => client.getMetrics(serverId, query)),
    startServer,
    stopServer,
    restartServer: (serverId, credentials) =>
      withServer('restart server', credentials, (client) => client.restartServer(serverId)),
    ...createPowerStateSuspensionHooks({ getServerInfo, startServer, stopServer }),
    changeServerType: (serverId, serverType, changeOptions) =>
      withServer('change server type', changeOptions?.credentials, (client) =>
        client.changeServerType(serverId, serverType),
      ),
    getLocations: async (providerDefaults) => {
      const values = catalogValues(providerDefaults);
      const known = getProviderLocationFallbackLabels(providerId);

      return await getOrSetProviderLocationsCatalog(
        redisCache,
        { keyPrefix: readRedisConnectionConfig().keyPrefix, providerId, apiToken: JSON.stringify(values) },
        async (): Promise<ProviderLocationDto[]> => {
          try {
            const locations = await createClient(providerId, values).listLocations();

            // Orders accept the regions of the config schema; the account may offer fewer of them.
            return locations
              .filter((location) => known[location.id])
              .map((location) => ({
                ...location,
                name: location.name === location.id ? known[location.id] : location.name,
              }))
              .sort((a, b) => a.name.localeCompare(b.name));
          } catch (error) {
            logger.warn(`Using the built-in region list: ${(error as Error).message}`);

            return buildProviderLocationCatalog(providerId, null);
          }
        },
      );
    },
    getServerTypes: async (providerDefaults, query?: ServerTypeCatalogOptions) => {
      const values = catalogValues(providerDefaults);
      const key = createHash('sha256')
        .update(JSON.stringify([values, query?.region ?? '', query?.diskSizeGb ?? 0]))
        .digest('hex');
      const cached = serverTypes.get(key);

      if (cached && cached.expiresAt > Date.now()) {
        return await cached.value;
      }

      const value = run('fetch server types', () => createClient(providerId, values).listServerTypes(query));

      if (serverTypes.size >= SERVER_TYPES_CACHE_MAX_ENTRIES) {
        serverTypes.clear();
      }

      serverTypes.set(key, { expiresAt: Date.now() + SERVER_TYPES_CACHE_TTL_MS, value });

      try {
        return await value;
      } catch (error) {
        serverTypes.delete(key);

        throw error;
      }
    },
    getOsImages: async (providerDefaults) => {
      const values = catalogValues(providerDefaults);

      return await getOrSetProviderOsImagesCatalog(
        redisCache,
        { keyPrefix: readRedisConnectionConfig().keyPrefix, providerId },
        async () => ({
          images: await run('fetch OS images', async () => {
            const byId = new Map<string, OsImageDto>();

            for (const { ref, ...image } of await createClient(providerId, values).listOsImages()) {
              const id = buildOsImageId(image.distribution, image.version);

              if (id && !byId.has(id)) {
                byId.set(id, { ...image, id, providerImage: ref });
              }
            }

            return [...byId.values()];
          }),
          isFallback: false,
        }),
      );
    },
    checkAvailability: async ({ region, serverType, providerDefaults }) => {
      const values = catalogValues(providerDefaults);
      const result = await run('check availability', () =>
        createClient(providerId, values).checkAvailability(region, serverType),
      );

      return {
        isAvailable: result.isAvailable,
        reason: result.reason,
        alternatives: result.availableTypes ? { availableTypes: result.availableTypes } : {},
      };
    },
    verifyCredentials: async (credentials) => {
      let client: CloudProviderClient;

      try {
        client = createClient(providerId, credentials.values ?? {});
      } catch (error) {
        const missing = error instanceof CloudProviderError && error.code === 'credentials';

        return {
          valid: false,
          error: missing ? CustomerCloudVerificationError.MISSING : CustomerCloudVerificationError.REJECTED,
        };
      }

      const result = await client.verifyCredentials();

      return result === 'valid' ? { valid: true } : { valid: false, error: VERIFICATION_ERRORS[result] };
    },
  };
}
