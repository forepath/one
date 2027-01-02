import { DNS_MANAGER_API, type DnsManagerApi } from '@decabill/dns-manager-api';
import { SERVICES, type ServicesApi, isOsImageCompatible } from '@forepath/decabill/backend/util-contributor-host';
import { Inject, Injectable, Optional } from '@nestjs/common';

import { APP_STORE_MODULE_KEY } from '../../constants/application-store.constants';
import { APP_STORE_SETTINGS } from '../../constants/application-store.settings';
import type { AppInstallationDto, AppOperationDto } from '../../dto/app-installation.dto';
import type {
  AppStoreHostOptionsDto,
  AppStoreServiceOverviewDto,
  AppStoreServiceTargetDto,
} from '../../dto/app-store-service.dto';
import { AppStoreInstallationsRepository } from '../../repositories/app-store-installations.repository';
import { AppStoreOperationsRepository } from '../../repositories/app-store-operations.repository';
import type { AppStoreActor, AppStoreServiceContext } from '../../types/app-store-access.types';
import { freeName } from '../../utils/app-store-names.utils';
import { toOperationDto } from '../../utils/app-store-operation-dto.utils';
import { AppStoreAccessService } from '../app-store-access.service';
import { AppStoreInstallationViewsService } from '../app-store-installation-views.service';
import { AppStoreCatalogService } from '../catalog/app-store-catalog.service';
import { AppStoreHostOptionsService } from '../planning/app-store-host-options.service';
import { AppStoreLeasesService } from '../planning/app-store-leases.service';

import { AppStoreInstallationChecksService } from './app-store-installation-checks.service';

/** What the pages and the tab of a service show about its applications. */
@Injectable()
export class AppStoreServiceQueriesService {
  constructor(
    private readonly installations: AppStoreInstallationsRepository,
    private readonly operationsRepository: AppStoreOperationsRepository,
    private readonly access: AppStoreAccessService,
    private readonly catalog: AppStoreCatalogService,
    private readonly leases: AppStoreLeasesService,
    @Inject(SERVICES) private readonly services: ServicesApi,
    private readonly hostOptions: AppStoreHostOptionsService,
    private readonly checks: AppStoreInstallationChecksService,
    private readonly views: AppStoreInstallationViewsService,
    @Optional() @Inject(DNS_MANAGER_API) private readonly dnsApi?: DnsManagerApi,
  ) {}

  /** Addresses and Docker networks of the service the install form offers (read live from the server). */
  async hostOptionsOf(subscriptionId: string, itemId: string, actor: AppStoreActor): Promise<AppStoreHostOptionsDto> {
    const service = await this.access.assertService(subscriptionId, itemId, actor);
    const [options, suggestedName] = await Promise.all([this.hostOptions.load(service), this.suggestName(itemId)]);

    return { ...options, suggestedName };
  }

  /**
   * A free installation name like the readable part of generated hostnames (`adjective-noun`). Names are unique per
   * service only, so nothing is reserved: a name taken in the meantime is refused by the install like a typed one.
   */
  async suggestName(itemId: string): Promise<string> {
    return freeName(await this.installations.listByItem(itemId));
  }

  async overview(subscriptionId: string, itemId: string, actor: AppStoreActor): Promise<AppStoreServiceOverviewDto> {
    const service = await this.access.assertService(subscriptionId, itemId, actor);
    const rows = await this.installations.listByItem(itemId);
    const serviceUser = rows.find((row) =>
      Object.values(row.bindings.http ?? {}).some((entry) => entry.enabled && entry.kind === 'service'),
    );

    return {
      installations: await this.views.toDtos(rows),
      modules: {
        dnsManager: service.modules.dnsManager,
        networkManager: service.modules.networkManager,
        interconnect: service.modules.interconnect,
      },
      serviceFqdn: await this.access.serviceFqdn(service.item),
      serviceHostnameUsedBy: serviceUser?.name ?? null,
      dnsGrants: await this.writableDomains(service, actor),
      randomHostnames: await this.leases.randomHostnamesAvailable(service),
      limits: { maxInstallations: APP_STORE_SETTINGS.values.maxInstallationsPerService },
    };
  }

  /** Domains an application can get a name in. */
  async writableDomains(
    service: AppStoreServiceContext,
    actor: AppStoreActor,
  ): Promise<AppStoreServiceOverviewDto['dnsGrants']> {
    if (!service.modules.dnsManager || !this.dnsApi) return [];

    const overview = await this.dnsApi
      .overview(service.subscription.id, service.item.id, actor)
      .catch(() => ({ grants: [] }));

    return overview.grants
      .filter((grant) => grant.writable)
      .map((grant) => ({
        id: grant.id,
        root: grant.root,
        zoneKind: grant.zone.kind,
        zoneStatus: grant.zone.status,
      }));
  }

  async get(
    subscriptionId: string,
    itemId: string,
    installationId: string,
    actor: AppStoreActor,
    options: { reveal?: boolean } = {},
  ): Promise<AppInstallationDto> {
    await this.access.assertService(subscriptionId, itemId, actor);

    return await this.views.toDto(await this.checks.require(itemId, installationId), options.reveal === true);
  }

  async operations(
    subscriptionId: string,
    itemId: string,
    installationId: string,
    actor: AppStoreActor,
  ): Promise<AppOperationDto[]> {
    await this.access.assertService(subscriptionId, itemId, actor);
    await this.checks.require(itemId, installationId);

    return (await this.operationsRepository.listRecentByInstallation(installationId)).map((operation) =>
      toOperationDto(operation),
    );
  }

  /** Every installation of the customer (store page). */
  async listForUser(userId: string): Promise<AppInstallationDto[]> {
    return await this.views.toDtos(await this.installations.listByUser(userId));
  }

  /** Every installation of the tenant (admin page), optionally of one customer. */
  async listAll(filter: { userId?: string } = {}): Promise<AppInstallationDto[]> {
    const rows = filter.userId
      ? await this.installations.listByUser(filter.userId)
      : await this.installations.listAll();

    return await this.views.toDtos(rows);
  }

  /** Services of the customer the store can install on (store wizard), with template compatibility. */
  async targets(
    userId: string,
    template?: { repositoryId: string; app: string; version: string },
  ): Promise<AppStoreServiceTargetDto[]> {
    const manifest = template
      ? (await this.catalog.requireVersion(template.repositoryId, template.app, template.version)).manifest
      : null;
    const targets: AppStoreServiceTargetDto[] = [];
    const modulesBySubscription = new Map<string, Set<string>>();

    for (const item of await this.services.findLiveProvisionedWithActiveModule(userId, APP_STORE_MODULE_KEY)) {
      if (item.suspendedAt) continue;

      let modules = modulesBySubscription.get(item.subscriptionId);

      if (!modules) {
        modules = await this.access.activeModules(item.subscriptionId);
        modulesBySubscription.set(item.subscriptionId, modules);
      }

      const osImage =
        typeof item.configSnapshot?.['osImage'] === 'string' ? (item.configSnapshot['osImage'] as string) : null;

      targets.push({
        subscriptionId: item.subscriptionId,
        itemId: item.id,
        label: item.displayName || (await this.access.serviceFqdn(item)) || item.subscription?.number || item.id,
        osImage,
        compatible:
          !manifest?.compatibleOsImages || !osImage || isOsImageCompatible(osImage, manifest.compatibleOsImages),
        modules: {
          dnsManager: modules.has('dns-manager'),
          networkManager: modules.has('network-manager'),
          interconnect: modules.has('interconnect'),
        },
      });
    }

    return targets;
  }
}
