import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
} from '@nestjs/common';

import {
  CustomerCloudCredentialsService,
  resolveItemCredentials,
} from '../cloud-accounts/services/customer-cloud-credentials.service';
import { ServiceHostnameDnsService } from '../dns/services/service-hostname-dns.service';
import {
  SubscriptionItemDetailResponseDto,
  SubscriptionItemResponseDto,
  SubscriptionSshAccessKeyResponseDto,
  type ActiveSubscriptionAddonSummaryDto,
  type ServiceDetailTabDto,
} from '../dto/subscription-item-response.dto';
import { BillingEmailPublisher } from '../email/billing-email.publisher';
import { ProvisioningStatus, type SubscriptionItemEntity } from '../entities/subscription-item.entity';
import { SubscriptionEntity, SubscriptionStatus } from '../entities/subscription.entity';
import { NodeAgentAdminService } from '../node-agents/services/node-agent-admin.service';
import { BillingNotificationSinkService } from '../notifications/billing-notification-sink.service';
import { BillingNotificationPublisher } from '../notifications/billing-notification.publisher';
import { ScriptsRepository } from '../repositories/scripts.repository';
import { ServicePlansRepository } from '../repositories/service-plans.repository';
import { SubscriptionAddonsRepository } from '../repositories/subscription-addons.repository';
import { SubscriptionItemsRepository } from '../repositories/subscription-items.repository';
import { SubscriptionsRepository } from '../repositories/subscriptions.repository';
import { BillingSearchIndexService } from '../search/billing-search-index.service';
import { resolveItemProvider } from '../utils/provider-selection.utils';
import { ServerInfo } from '../utils/provisioning.utils';
import { ProvisioningServiceType } from '../utils/scripts/integrated-provisioning-service';
import { normalizeProvisioningService } from '../utils/scripts/script-dispatch.utils';
import {
  appendServiceTabs,
  createDetailsTab,
  sanitizeScriptServiceTabs,
  sortResolvedServiceTabs,
  type ResolvedServiceDetailTab,
} from '../utils/service-detail-tabs.utils';
import { isDomainProvider } from '../utils/service-kind.utils';
import { domainNameOfItem, normalizeServiceAlias } from '../utils/service-name.utils';
import {
  mapServerInfoSnapshotToResponse,
  mapServerInfoToResponse,
  mapSubscriptionItemToResponse,
  enrichServerInfoWithConfigGeography,
  serverInfoHasGeography,
} from '../utils/subscription-item-response.utils';
import { isLiveAccessibleSubscriptionStatus } from '../utils/subscription-live-access.utils';

import { AddonModuleRegistryService } from './addon-module-registry.service';
import { BillingAuditLogService } from './billing-audit-log.service';
import { IntegratedScriptCatalogService, type IntegratedStackLabelResolver } from './integrated-script-catalog.service';
import { IntegratedStackRegistryService } from './integrated-stack-registry.service';
import { ProvisioningDispatchService } from './provisioning-dispatch.service';
import { ScriptDeliveryService } from './script-delivery.service';
import { ScriptModuleRegistryService } from './script-module-registry.service';
import { SUSPENDED_SERVICE_MESSAGE, ServiceSuspensionService } from './service-suspension.service';
import { SubscriptionService } from './subscription.service';

const SCRIPT_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

@Injectable()
export class SubscriptionItemServerService {
  private readonly logger = new Logger(SubscriptionItemServerService.name);

  constructor(
    private readonly subscriptionService: SubscriptionService,
    private readonly subscriptionsRepository: SubscriptionsRepository,
    private readonly subscriptionItemsRepository: SubscriptionItemsRepository,
    private readonly subscriptionAddonsRepository: SubscriptionAddonsRepository,
    private readonly provisioningDispatchService: ProvisioningDispatchService,
    private readonly serviceHostnameDnsService: ServiceHostnameDnsService,
    private readonly servicePlansRepository: ServicePlansRepository,
    private readonly billingNotificationPublisher: BillingNotificationPublisher,
    private readonly billingEmailPublisher: BillingEmailPublisher,
    private readonly addonModuleRegistry: AddonModuleRegistryService,
    private readonly integratedStackRegistry: IntegratedStackRegistryService,
    private readonly scriptModuleRegistry: ScriptModuleRegistryService,
    private readonly scriptsRepository: ScriptsRepository,
    private readonly serviceSuspension: ServiceSuspensionService,
    @Optional() private readonly scriptDeliveryService?: ScriptDeliveryService,
    @Optional() private readonly nodeAgentAdmin?: NodeAgentAdminService,
    @Optional() private readonly integratedScriptCatalog?: IntegratedScriptCatalogService,
    @Optional() private readonly notificationSink?: BillingNotificationSinkService,
    @Optional() private readonly cloudCredentials?: CustomerCloudCredentialsService,
    @Optional() private readonly auditLog?: BillingAuditLogService,
    @Optional() private readonly searchIndex?: BillingSearchIndexService,
  ) {}

  /** Stack lookup for item responses; display names follow the tenant's integrated script names. */
  private async stackLabels(): Promise<IntegratedStackLabelResolver> {
    return (await this.integratedScriptCatalog?.labelResolver()) ?? this.integratedStackRegistry;
  }

  /** Plan name for the service's default name; missing plans never break a response. */
  private async planName(planId: string): Promise<string | null> {
    return (await this.servicePlansRepository.findByIdOrThrow(planId).catch(() => null))?.name ?? null;
  }

  /**
   * Lists subscription items for a subscription. Ensures the subscription belongs to the user.
   */
  async listItems(subscriptionId: string, userId: string): Promise<SubscriptionItemResponseDto[]> {
    const subscription = await this.subscriptionService.getSubscription(subscriptionId, userId);
    const planName = await this.planName(subscription.planId);
    const items = await this.subscriptionItemsRepository.findBySubscription(subscriptionId);
    const stacks = await this.stackLabels();

    return items.map((item) => mapSubscriptionItemToResponse(item, stacks, planName));
  }

  /**
   * Returns detail for a subscription item when it is active and provisioned.
   * Removed or non-active items are reported as not found.
   */
  async getItemDetail(
    subscriptionId: string,
    itemId: string,
    userId: string,
  ): Promise<SubscriptionItemDetailResponseDto> {
    await this.subscriptionService.getSubscription(subscriptionId, userId);

    return await this.buildItemDetail(subscriptionId, itemId);
  }

  /** Admin path: subscription ownership is not checked; caller must enforce admin role. */
  async getItemDetailAsAdmin(subscriptionId: string, itemId: string): Promise<SubscriptionItemDetailResponseDto> {
    await this.subscriptionsRepository.findByIdOrThrow(subscriptionId);

    return await this.buildItemDetail(subscriptionId, itemId, { admin: true });
  }

  /**
   * Updates the alias of a service. Empty or null clears it (the plan name is shown again). Services that are still
   * being set up or failed can be named too; ended services return 404.
   */
  async updateDisplayName(
    subscriptionId: string,
    itemId: string,
    userId: string,
    displayName: string | null,
  ): Promise<SubscriptionItemResponseDto> {
    await this.subscriptionService.getSubscription(subscriptionId, userId);
    await this.serviceSuspension.assertItemNotSuspended(subscriptionId, itemId);

    return await this.updateDisplayNameInternal(subscriptionId, itemId, displayName, userId);
  }

  /** Admin path: subscription ownership is not checked; caller must enforce admin role. */
  async updateDisplayNameAsAdmin(
    subscriptionId: string,
    itemId: string,
    displayName: string | null,
    actorUserId?: string,
  ): Promise<SubscriptionItemResponseDto> {
    await this.subscriptionsRepository.findByIdOrThrow(subscriptionId);

    return await this.updateDisplayNameInternal(subscriptionId, itemId, displayName, actorUserId);
  }

  /**
   * One-time reveal of the provisioning SSH private key. Sets sshAccessGrantedAt and notifies.
   * Subsequent calls are rejected with ConflictException.
   */
  async getSshAccessKey(
    subscriptionId: string,
    itemId: string,
    userId: string,
  ): Promise<SubscriptionSshAccessKeyResponseDto> {
    const subscription = await this.subscriptionService.getSubscription(subscriptionId, userId);

    await this.serviceSuspension.assertItemNotSuspended(subscriptionId, itemId);

    return await this.revealSshAccessKey(subscription, itemId, userId);
  }

  /** Admin path: subscription ownership is not checked; caller must enforce admin role. */
  async getSshAccessKeyAsAdmin(
    subscriptionId: string,
    itemId: string,
    adminUserId: string,
  ): Promise<SubscriptionSshAccessKeyResponseDto> {
    const subscription = await this.subscriptionsRepository.findByIdOrThrow(subscriptionId);

    return await this.revealSshAccessKey(subscription, itemId, adminUserId);
  }

  private async revealSshAccessKey(
    subscription: SubscriptionEntity,
    itemId: string,
    actorUserId: string,
  ): Promise<SubscriptionSshAccessKeyResponseDto> {
    const item = await this.subscriptionItemsRepository.findByIdAndSubscriptionId(itemId, subscription.id);

    if (!item) {
      throw new NotFoundException(`Subscription item ${itemId} not found`);
    }

    this.assertProvisioned(item);

    const privateKey = item.sshPrivateKey?.trim();

    if (!privateKey) {
      throw new BadRequestException('SSH access key is not available for this service');
    }

    const claimed = await this.subscriptionItemsRepository.claimSshAccessGranted(itemId);

    if (!claimed) {
      throw new ConflictException('SSH access key has already been revealed for this service');
    }

    const grantedAt = new Date();
    const plan = await this.servicePlansRepository.findByIdOrThrow(subscription.planId);

    this.logger.log(
      `SSH access granted for subscription item ${itemId} on subscription ${subscription.id} by user ${actorUserId}`,
    );

    this.billingNotificationPublisher.publishSshAccessGranted({
      subscription,
      itemId: item.id,
      hostname: item.hostname,
      grantedAt,
    });
    await this.billingEmailPublisher.publishSshAccessGranted(subscription, plan.name, {
      itemId: item.id,
      hostname: item.hostname,
      grantedAt,
    });

    return { privateKey };
  }

  /**
   * Fetches server info from the provider, updates the cached snapshot, and returns it.
   * Ensures the subscription belongs to the user and the item is provisioned.
   */
  async getServerInfo(subscriptionId: string, itemId: string, userId: string): Promise<ServerInfo> {
    await this.subscriptionService.getSubscription(subscriptionId, userId);

    return await this.fetchServerInfoForItem(subscriptionId, itemId);
  }

  /** Admin path: subscription ownership is not checked; caller must enforce admin role. */
  async getServerInfoAsAdmin(subscriptionId: string, itemId: string): Promise<ServerInfo> {
    await this.subscriptionsRepository.findByIdOrThrow(subscriptionId);

    return await this.fetchServerInfoForItem(subscriptionId, itemId);
  }

  async startServer(subscriptionId: string, itemId: string, userId: string): Promise<void> {
    const item = await this.resolveItemForAction(subscriptionId, itemId, userId);

    await this.runPowerAction(item, 'start');

    this.billingNotificationPublisher.publish('subscription.service.started', { subscriptionId, itemId }, userId);
  }

  async stopServer(subscriptionId: string, itemId: string, userId: string): Promise<void> {
    const item = await this.resolveItemForAction(subscriptionId, itemId, userId);

    await this.runPowerAction(item, 'stop');

    this.billingNotificationPublisher.publish('subscription.service.stopped', { subscriptionId, itemId }, userId);
  }

  async restartServer(subscriptionId: string, itemId: string, userId: string): Promise<void> {
    const item = await this.resolveItemForAction(subscriptionId, itemId, userId);

    await this.runPowerAction(item, 'restart');

    this.billingNotificationPublisher.publish('subscription.service.restarted', { subscriptionId, itemId }, userId);
  }

  async startServerAsAdmin(subscriptionId: string, itemId: string, _adminUserId: string): Promise<void> {
    const { item, ownerUserId } = await this.resolveItemForAdminAction(subscriptionId, itemId);

    await this.runPowerAction(item, 'start');

    this.billingNotificationPublisher.publish('subscription.service.started', { subscriptionId, itemId }, ownerUserId);
  }

  async stopServerAsAdmin(subscriptionId: string, itemId: string, _adminUserId: string): Promise<void> {
    const { item, ownerUserId } = await this.resolveItemForAdminAction(subscriptionId, itemId);

    await this.runPowerAction(item, 'stop');

    this.billingNotificationPublisher.publish('subscription.service.stopped', { subscriptionId, itemId }, ownerUserId);
  }

  async restartServerAsAdmin(subscriptionId: string, itemId: string, _adminUserId: string): Promise<void> {
    const { item, ownerUserId } = await this.resolveItemForAdminAction(subscriptionId, itemId);

    await this.runPowerAction(item, 'restart');

    this.billingNotificationPublisher.publish(
      'subscription.service.restarted',
      { subscriptionId, itemId },
      ownerUserId,
    );
  }

  /**
   * Power action on the item's server with the item's own provider (customer choice, not the service type primary) and
   * credentials (customer cloud account or platform defaults).
   */
  private async runPowerAction(item: SubscriptionItemEntity, action: 'start' | 'stop' | 'restart'): Promise<void> {
    const provider = resolveItemProvider(item);

    if (!provider || !item.providerReference) {
      throw new BadRequestException('Service has no provisioned server');
    }

    const credentials = await resolveItemCredentials(this.cloudCredentials, item, provider);

    if (action === 'start') {
      await this.provisioningDispatchService.startServer(provider, item.providerReference, credentials);
    } else if (action === 'stop') {
      await this.provisioningDispatchService.stopServer(provider, item.providerReference, credentials);
    } else {
      await this.provisioningDispatchService.restartServer(provider, item.providerReference, credentials);
    }
  }

  private async buildItemDetail(
    subscriptionId: string,
    itemId: string,
    options: { admin?: boolean } = {},
  ): Promise<SubscriptionItemDetailResponseDto> {
    const subscription = await this.subscriptionsRepository.findByIdOrThrow(subscriptionId);

    if (!this.isSubscriptionServiceDetailAccessible(subscription.status)) {
      throw new NotFoundException(`Subscription item ${itemId} not found`);
    }

    const item = await this.subscriptionItemsRepository.findByIdAndSubscriptionId(itemId, subscriptionId);

    if (!item || !this.isDetailEligible(item.providerReference, item.provisioningStatus)) {
      throw new NotFoundException(`Subscription item ${itemId} not found`);
    }

    const response: SubscriptionItemDetailResponseDto = {
      ...mapSubscriptionItemToResponse(item, await this.stackLabels(), await this.planName(subscription.planId)),
      tabs: [createDetailsTab()],
      activeAddons: [],
    };

    if (item.customerCloudAccountId) {
      response.customerCloudAccountName =
        (await this.cloudCredentials?.accountOf(item).catch(() => null))?.name ?? null;
    }

    if (options.admin) {
      const itemProvider = resolveItemProvider(item);

      response.suspension = {
        suspensionSource: (item.suspensionSource as 'admin' | 'dunning' | null | undefined) ?? null,
        suspensionReason: item.suspensionReason ?? null,
        suspensionSupported: itemProvider ? this.provisioningDispatchService.supportsSuspension(itemProvider) : false,
        // Customer cloud services: no manual suspension (automations such as dunning still apply).
        manualSuspensionAllowed: !item.customerCloudAccountId,
      };

      if (this.scriptDeliveryService) {
        response.scriptDelivery = await this.scriptDeliveryService.getDeliveryStatus(item.id);
      }
    }

    const nodeAgent = await this.nodeAgentAdmin?.summaryForItem(item.id).catch(() => null);

    if (nodeAgent) {
      response.nodeAgent = nodeAgent;
    }

    const hostname = item.hostname;
    const hostnameFqdn = await this.serviceHostnameDnsService.getFqdn(item);
    const provider = resolveItemProvider(item);
    let serverInfo = item.serverInfoSnapshot
      ? mapServerInfoSnapshotToResponse(item.serverInfoSnapshot, hostname, hostnameFqdn)
      : undefined;

    // Cached snapshots often omit geography, and a snapshot taken while the server was still starting carries a
    // transitional status ("initializing"): refresh from the provider (and the snapshot) until it settled.
    if (!serverInfo || !serverInfoHasGeography(serverInfo.metadata) || !isSettledServerStatus(serverInfo.status)) {
      try {
        const liveInfo = await this.fetchLiveServerInfo(item);

        if (liveInfo) {
          serverInfo = mapServerInfoToResponse(liveInfo);
        }
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : String(error);

        this.logger.warn(
          `Live server info refresh failed for item ${itemId}; falling back to cached snapshot: ${message}`,
        );
      }
    }

    serverInfo = enrichServerInfoWithConfigGeography(serverInfo, item.configSnapshot, provider);

    if (serverInfo) {
      response.serverInfo = serverInfo;
    }

    const activeAddonRows = await this.subscriptionAddonsRepository.findActiveBySubscriptionId(subscriptionId);
    const activeAddons: ActiveSubscriptionAddonSummaryDto[] = activeAddonRows
      .filter((row) => row.status === 'active' || row.status === 'pending')
      .map((row) => ({
        id: row.id,
        addonId: row.addonId,
        key: row.addon?.key ?? row.addonId,
        name: row.addon?.name ?? row.addonId,
        moduleKey: row.addon?.moduleKey ?? null,
        status: row.status,
      }));
    const tabs: ResolvedServiceDetailTab[] = [createDetailsTab()];
    const tabCtx = { subscriptionId, itemId };
    const addonSummaries: Record<string, Record<string, unknown>> = {};

    for (const row of activeAddonRows) {
      if (row.status !== 'active') {
        continue;
      }

      const moduleKey = row.addon?.moduleKey;

      if (!moduleKey || row.addon?.implementationType !== 'module') {
        continue;
      }

      const module = this.addonModuleRegistry.get(moduleKey);

      appendServiceTabs(tabs, module?.serviceTabs, 'addon', moduleKey, tabCtx);

      if (module?.getServiceSummary && row.addon) {
        try {
          const summary = await module.getServiceSummary({
            subscriptionId,
            subscriptionItemId: item.id,
            addonId: row.addon.id,
            addonKey: row.addon.key,
            provider: provider ?? '',
            providerReference: item.providerReference,
            configSnapshot: row.configSnapshot,
            hostname: item.hostname,
            notify: this.notificationSink?.forModule(moduleKey, { subscriptionId, itemId: item.id }),
          });

          if (summary) {
            addonSummaries[moduleKey] = summary;
          }
        } catch (error: unknown) {
          this.logger.warn(
            `Add-on summary of ${moduleKey} failed for item ${itemId}: ${error instanceof Error ? error.message : String(error)}`,
          );
        }
      }
    }

    await this.appendProvisioningContributorTabs(tabs, item, tabCtx);

    response.tabs = sortResolvedServiceTabs(tabs) as ServiceDetailTabDto[];
    response.activeAddons = activeAddons;

    if (Object.keys(addonSummaries).length > 0) {
      response.addonSummaries = addonSummaries;
    }

    return response;
  }

  private async updateDisplayNameInternal(
    subscriptionId: string,
    itemId: string,
    displayName: string | null,
    actorUserId?: string,
  ): Promise<SubscriptionItemResponseDto> {
    const subscription = await this.subscriptionsRepository.findByIdOrThrow(subscriptionId);

    if (!this.isSubscriptionServiceDetailAccessible(subscription.status)) {
      throw new NotFoundException(`Subscription item ${itemId} not found`);
    }

    const item = await this.subscriptionItemsRepository.findByIdAndSubscriptionId(itemId, subscriptionId);

    if (!item || !this.isNameable(item.providerReference, item.provisioningStatus)) {
      throw new NotFoundException(`Subscription item ${itemId} not found`);
    }

    // Domain services always carry a name (other lists show it): clearing the alias restores the domain.
    const normalized = normalizeServiceAlias(displayName) ?? domainNameOfItem(item);

    await this.subscriptionItemsRepository.updateDisplayName(itemId, normalized);

    this.billingNotificationPublisher.publish(
      'subscription.service.renamed',
      {
        subscriptionId,
        itemId,
        displayName: normalized,
      },
      subscription.userId,
    );
    await this.auditLog?.log({
      process: 'subscription.service_rename',
      level: 'info',
      message: 'Renamed a service',
      userId: subscription.userId,
      context: {
        subscriptionId,
        itemId,
        actorUserId: actorUserId ?? null,
        previousName: item.displayName ?? null,
        displayName: normalized,
      },
    });
    this.searchIndex?.scheduleSubscriptionRefresh(subscriptionId);

    const refreshed = await this.subscriptionItemsRepository.findByIdAndSubscriptionId(itemId, subscriptionId);

    if (!refreshed) {
      throw new NotFoundException(`Subscription item ${itemId} not found`);
    }

    return mapSubscriptionItemToResponse(refreshed, await this.stackLabels(), await this.planName(subscription.planId));
  }

  private async fetchServerInfoForItem(subscriptionId: string, itemId: string): Promise<ServerInfo> {
    const item = await this.subscriptionItemsRepository.findByIdAndSubscriptionId(itemId, subscriptionId);

    if (!item) {
      throw new NotFoundException(`Subscription item ${itemId} not found`);
    }

    this.assertProvisioned(item);

    const info = await this.fetchLiveServerInfo(item);

    if (!info) {
      throw new BadRequestException('Provider does not support server info');
    }

    return info;
  }

  /** Updates the cached state from the provider (background refresh of lists; no access checks). */
  async refreshServerInfoSnapshot(item: SubscriptionItemEntity): Promise<void> {
    await this.fetchLiveServerInfo(item);
  }

  private async fetchLiveServerInfo(
    item: Awaited<ReturnType<SubscriptionItemsRepository['findByIdAndSubscriptionId']>> & object,
  ): Promise<ServerInfo | undefined> {
    const provider = resolveItemProvider(item);

    if (!provider || !item.providerReference || isDomainProvider(provider)) {
      return undefined;
    }

    const credentials = await resolveItemCredentials(this.cloudCredentials, item, provider);
    const info = await this.provisioningDispatchService.getServerInfo(provider, item.providerReference, credentials);

    if (!info) {
      return undefined;
    }

    const metadata = { ...info.metadata, provider };
    const hostname = item.hostname;
    const hostnameFqdn = await this.serviceHostnameDnsService.getFqdn(item);

    await this.subscriptionItemsRepository.updateServerInfoSnapshot(item.id, {
      serverId: info.serverId,
      name: info.name,
      publicIp: info.publicIp,
      privateIp: info.privateIp,
      ...(info.isPrivateNetworkIsolated ? { isPrivateNetworkIsolated: true } : {}),
      status: info.status,
      metadata,
    });

    return { ...info, metadata, hostname, hostnameFqdn };
  }

  /** Everything but ended services: setting up, failed, or active with a live reference. */
  private isNameable(providerReference: string | null | undefined, status: ProvisioningStatus): boolean {
    return status !== ProvisioningStatus.ACTIVE || !!providerReference;
  }

  private isDetailEligible(providerReference: string | undefined, status: ProvisioningStatus): boolean {
    return providerReference != null && providerReference !== '' && status === ProvisioningStatus.ACTIVE;
  }

  /** Service details / rename / power remain available while the subscription still owns a live service. */
  private isSubscriptionServiceDetailAccessible(status: SubscriptionStatus): boolean {
    return isLiveAccessibleSubscriptionStatus(status);
  }

  /** Customer power actions: ownership, then no actions while the service is suspended (admins are not affected). */
  private async resolveItemForAction(subscriptionId: string, itemId: string, userId: string) {
    await this.subscriptionService.getSubscription(subscriptionId, userId);

    const { item } = await this.resolveItemForAdminAction(subscriptionId, itemId);

    if (item.suspendedAt) {
      throw new ForbiddenException(SUSPENDED_SERVICE_MESSAGE);
    }

    return item;
  }

  private async resolveItemForAdminAction(subscriptionId: string, itemId: string) {
    const subscription = await this.subscriptionsRepository.findByIdOrThrow(subscriptionId);

    if (!this.isSubscriptionServiceDetailAccessible(subscription.status)) {
      throw new NotFoundException(`Subscription item ${itemId} not found`);
    }

    const item = await this.subscriptionItemsRepository.findByIdAndSubscriptionId(itemId, subscriptionId);

    if (!item) {
      throw new NotFoundException(`Subscription item ${itemId} not found`);
    }

    this.assertProvisioned(item);

    if (!resolveItemProvider(item)) {
      throw new BadRequestException('Service type has no provider');
    }

    // Webhook `client_id` is the subscription owner (customer), never the acting admin.
    return { item, ownerUserId: subscription.userId };
  }

  private assertProvisioned(item: SubscriptionItemEntity): void {
    const { providerReference, provisioningStatus: status } = item;

    if (isDomainProvider(resolveItemProvider(item))) {
      throw new BadRequestException('This service has no server');
    }

    if (!providerReference) {
      throw new BadRequestException('Service is not provisioned yet');
    }

    if (status !== ProvisioningStatus.ACTIVE) {
      throw new BadRequestException(
        `Service is not active (status: ${status}). Only provisioned services can be queried or controlled.`,
      );
    }
  }

  /**
   * Merges tabs from the item's integrated stack or custom script (entity + code module).
   */
  private async appendProvisioningContributorTabs(
    tabs: ResolvedServiceDetailTab[],
    item: { serviceTypeId: string | null; configSnapshot?: Record<string, unknown> },
    ctx: { subscriptionId: string; itemId: string },
  ): Promise<void> {
    if (item.serviceTypeId == null || isDomainProvider(resolveItemProvider(item))) {
      return;
    }

    const service = normalizeProvisioningService(item.configSnapshot?.['service'] as string | undefined);

    if (service === ProvisioningServiceType.None) {
      return;
    }

    if (service === ProvisioningServiceType.Custom) {
      const rawConfigId = item.configSnapshot?.['scriptId'];
      const scriptId = typeof rawConfigId === 'string' ? rawConfigId.trim() : '';

      if (!scriptId || !SCRIPT_ID_PATTERN.test(scriptId)) {
        return;
      }

      const config = await this.scriptsRepository.findById(scriptId);

      if (!config) {
        return;
      }

      let declarativeTabs = config.serviceTabs ?? [];

      try {
        declarativeTabs = sanitizeScriptServiceTabs(declarativeTabs);
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : String(error);

        this.logger.warn(
          `Ignoring invalid script serviceTabs on config ${config.id} while building item detail: ${message}`,
        );
        declarativeTabs = [];
      }

      appendServiceTabs(tabs, declarativeTabs, 'script', config.key, ctx);

      const codeModule = this.scriptModuleRegistry.get(config.key);

      appendServiceTabs(tabs, codeModule?.serviceTabs, 'script', config.key, ctx);

      return;
    }

    // Any registered stack (first-party and DYNAMIC_INTEGRATED_STACK_MODULES); unknown stacks add no tabs.
    const stackModule = this.integratedStackRegistry.resolve(service);

    if (stackModule) {
      appendServiceTabs(tabs, stackModule.serviceTabs, 'integrated', stackModule.key, ctx);
    }
  }
}

/**
 * Provider server statuses that do not change on their own (Hetzner: running / off; DigitalOcean: active / off /
 * archive). Anything else (initializing, starting, stopping, migrating, …) is refreshed from the provider.
 */
const SETTLED_SERVER_STATUSES = new Set(['running', 'off', 'stopped', 'active', 'archive']);

export function isSettledServerStatus(status: string | null | undefined): boolean {
  return typeof status === 'string' && SETTLED_SERVER_STATUSES.has(status.trim().toLowerCase());
}
