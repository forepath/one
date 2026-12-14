import { isIP } from 'node:net';

import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
} from '@nestjs/common';

import { ProvisioningStatus, type SubscriptionItemEntity } from '../../../entities/subscription-item.entity';
import type { MetricRange } from '../../../metrics/service-metrics.types';
import { buildMetricQuery } from '../../../metrics/service-metrics.utils';
import { BillingNotificationPublisher } from '../../../notifications/billing-notification.publisher';
import { ServicePlansRepository } from '../../../repositories/service-plans.repository';
import { SubscriptionAddonsRepository } from '../../../repositories/subscription-addons.repository';
import { SubscriptionItemsRepository } from '../../../repositories/subscription-items.repository';
import { SubscriptionsRepository } from '../../../repositories/subscriptions.repository';
import { AddonModuleRegistryService } from '../../../services/addon-module-registry.service';
import { BillingAuditLogService } from '../../../services/billing-audit-log.service';
import { SUSPENDED_SERVICE_MESSAGE } from '../../../services/service-suspension.service';
import { SshExecutorService } from '../../../services/ssh-executor.service';
import { isLiveAccessibleSubscriptionStatus } from '../../../utils/subscription-live-access.utils';
import {
  CONTAINER_MANAGER_HISTORY_MAX_POINTS,
  CONTAINER_MANAGER_MODULE_KEY,
  DOCKER_CONTAINER_ID_PATTERN,
  DOCKER_IMAGE_ID_PATTERN,
  DOCKER_NETWORK_ID_PATTERN,
  DOCKER_VOLUME_NAME_PATTERN,
} from '../constants/container-manager.constants';
import type {
  ContainerManagerContainersResponseDto,
  ContainerManagerLogsResponseDto,
  ContainerManagerActionResponseDto,
  ContainerManagerContainerAction,
  ContainerManagerResourcesResponseDto,
  ContainerManagerStatsHistoryResponseDto,
} from '../dto/container-manager.dto';
import { ContainerStatsSamplesRepository } from '../repositories/container-stats-samples.repository';
import { ContainerStatsSummariesRepository } from '../repositories/container-stats-summaries.repository';
import {
  DOCKER_NOT_INSTALLED_CODE,
  DOCKER_NOT_RUNNING_CODE,
  isDockerMissing,
} from '../utils/container-manager-docker.utils';
import {
  buildResourcesResponse,
  CONTAINER_MANAGER_RESOURCES_COMMAND,
  DOCKER_NOT_RUNNING_EXIT_CODE,
  mapStatsRow,
  parseNdjson,
} from '../utils/container-manager-resources.utils';

import { ContainerManagerDockerService } from './container-manager-docker.service';

/** Length of the container ids `docker ps` prints (the stats samples are keyed by them). */
const SHORT_CONTAINER_ID_LENGTH = 12;
const SSH_USER = 'root';
const SSH_PORT = 22;
const DEFAULT_SSH_TIMEOUT_MS = 60_000;
const DEFAULT_LOG_TAIL = 200;
const MAX_LOG_TAIL = 500;
/** Soft cap on combined log payload returned to clients. */
const MAX_LOG_PAYLOAD_CHARS = 256_000;

@Injectable()
export class ContainerManagerService {
  private readonly logger = new Logger(ContainerManagerService.name);

  constructor(
    private readonly subscriptionsRepository: SubscriptionsRepository,
    private readonly subscriptionItemsRepository: SubscriptionItemsRepository,
    private readonly subscriptionAddonsRepository: SubscriptionAddonsRepository,
    private readonly servicePlansRepository: ServicePlansRepository,
    private readonly sshExecutor: SshExecutorService,
    private readonly addonModuleRegistry: AddonModuleRegistryService,
    private readonly billingNotificationPublisher: BillingNotificationPublisher,
    private readonly samplesRepository: ContainerStatsSamplesRepository,
    private readonly summariesRepository: ContainerStatsSummariesRepository,
    private readonly auditLog: BillingAuditLogService,
    @Optional() private readonly dockerService?: ContainerManagerDockerService,
  ) {}

  async getCachedSummary(itemId: string): Promise<{
    containerCount: number;
    healthyCount: number;
    lastCollectedAt: string | null;
  } | null> {
    return await this.summariesRepository.findByItemId(itemId);
  }

  async listContainers(
    subscriptionId: string,
    itemId: string,
    options?: { userId?: string; asAdmin?: boolean },
  ): Promise<ContainerManagerContainersResponseDto> {
    const item = await this.assertContainerManagerAccess(subscriptionId, itemId, options);

    try {
      return await this.collectLiveContainersForItem(item);
    } catch (error: unknown) {
      if (error instanceof BadRequestException) {
        throw error;
      }

      await this.notifyCollectionFailed(subscriptionId, itemId, error);
      throw new BadRequestException('Unable to collect container information');
    }
  }

  /**
   * Live SSH docker ps + stats for a provisioned item. Does not persist graph history.
   * Callers must enforce eligibility/authz before invoking.
   */
  async collectLiveContainersForItem(item: SubscriptionItemEntity): Promise<ContainerManagerContainersResponseDto> {
    const host = this.resolvePublicIp(item);
    const privateKey = item.sshPrivateKey;

    if (!privateKey) {
      throw new BadRequestException('SSH access is not available for this service');
    }

    await this.sshExecutor.waitUntilReachable(host, SSH_PORT, { timeoutMs: DEFAULT_SSH_TIMEOUT_MS });
    const listRaw = await this.execDockerJson(item.id, host, privateKey, `docker ps -a --format '{{json .}}'`);
    const containersMeta = parseNdjson(listRaw);
    const statsRaw = await this.execDockerJson(
      item.id,
      host,
      privateKey,
      `docker stats --no-stream --format '{{json .}}'`,
    );
    const statsByName = new Map<string, Record<string, unknown>>();

    for (const row of parseNdjson(statsRaw)) {
      const name = typeof row['Name'] === 'string' ? row['Name'] : null;

      if (name) {
        statsByName.set(name.replace(/^\//, ''), row);
      }
    }

    const collectedAt = new Date().toISOString();
    const containers = containersMeta.map((row) => {
      const id = String(row['ID'] ?? row['Id'] ?? '');
      const name = String(row['Names'] ?? row['Name'] ?? '').replace(/^\//, '');
      const state = String(row['State'] ?? '');
      const status = String(row['Status'] ?? '');
      const statsRow = statsByName.get(name) ?? null;
      const stats = statsRow ? mapStatsRow(statsRow) : null;

      return {
        id,
        name,
        image: String(row['Image'] ?? ''),
        state,
        status,
        createdAt: typeof row['CreatedAt'] === 'string' ? row['CreatedAt'] : null,
        stats,
      };
    });

    return { containers, collectedAt };
  }

  async getStatsHistory(
    subscriptionId: string,
    itemId: string,
    containerId: string,
    options?: { userId?: string; asAdmin?: boolean; range?: MetricRange },
  ): Promise<ContainerManagerStatsHistoryResponseDto> {
    await this.assertContainerManagerAccess(subscriptionId, itemId, options);
    const safeContainerId = this.assertSafeDockerContainerId(containerId);
    // Samples are stored under the short id `docker ps` prints; the resource listing uses full ids from `inspect`.
    const sampleId = safeContainerId.slice(0, SHORT_CONTAINER_ID_LENGTH);
    // With a range: the window, bucketed by the database; without: the latest points (unchanged API behaviour).
    const query = options?.range ? buildMetricQuery(options.range) : null;
    const points = query
      ? await this.samplesRepository.findBucketedPoints(itemId, sampleId, query.from, query.to, query.stepSeconds)
      : await this.samplesRepository.findLatestPoints(itemId, sampleId, CONTAINER_MANAGER_HISTORY_MAX_POINTS);

    return {
      containerId: safeContainerId,
      points,
    };
  }

  async getLogs(
    subscriptionId: string,
    itemId: string,
    containerId: string,
    options?: { userId?: string; asAdmin?: boolean; tail?: number },
  ): Promise<ContainerManagerLogsResponseDto> {
    const item = await this.assertContainerManagerAccess(subscriptionId, itemId, options);
    const safeContainerId = this.assertSafeDockerContainerId(containerId);
    const tail = this.normalizeLogTail(options?.tail);
    const host = this.resolvePublicIp(item);
    const privateKey = item.sshPrivateKey;

    if (!privateKey) {
      throw new BadRequestException('SSH access is not available for this service');
    }

    try {
      await this.sshExecutor.waitUntilReachable(host, SSH_PORT, { timeoutMs: DEFAULT_SSH_TIMEOUT_MS });
      // Merge stderr into stdout so container stderr lines are included in one stream.
      const raw = await this.execDockerJson(
        item.id,
        host,
        privateKey,
        `docker logs --timestamps --tail ${tail} ${safeContainerId} 2>&1`,
      );
      const { lines, truncated } = this.normalizeLogOutput(raw);

      return {
        containerId: safeContainerId,
        lines,
        collectedAt: new Date().toISOString(),
        truncated,
        tail,
      };
    } catch (error: unknown) {
      if (error instanceof BadRequestException) {
        throw error;
      }

      await this.publishCollectionFailed(subscriptionId, itemId, error);
      throw new BadRequestException('Unable to collect container logs');
    }
  }

  async notifyCollectionFailed(subscriptionId: string, itemId: string, error: unknown): Promise<void> {
    await this.publishCollectionFailed(subscriptionId, itemId, error);
  }

  /** Every Docker resource of the host (compose projects, containers with usage, images, volumes, networks). */
  async listResources(
    subscriptionId: string,
    itemId: string,
    options?: { userId?: string; asAdmin?: boolean },
  ): Promise<ContainerManagerResourcesResponseDto> {
    const { item } = await this.assertContainerManagerAccessWithOwner(subscriptionId, itemId, options);
    const host = this.resolvePublicIp(item);
    const privateKey = this.requirePrivateKey(item);

    try {
      await this.sshExecutor.waitUntilReachable(host, SSH_PORT, { timeoutMs: DEFAULT_SSH_TIMEOUT_MS });
      const result = await this.sshExecutor.exec(
        host,
        SSH_PORT,
        SSH_USER,
        privateKey,
        CONTAINER_MANAGER_RESOURCES_COMMAND,
        {
          commandTimeoutMs: DEFAULT_SSH_TIMEOUT_MS,
          subscriptionItemId: item.id,
        },
      );

      if (isDockerMissing(result)) {
        throw new ConflictException({
          statusCode: 409,
          error: 'Conflict',
          code: DOCKER_NOT_INSTALLED_CODE,
          message: 'Docker is not installed on this host',
          installing: this.dockerService?.isInstalling(item.id) ?? false,
        });
      }

      if (result.code === DOCKER_NOT_RUNNING_EXIT_CODE) {
        throw new ConflictException({
          statusCode: 409,
          error: 'Conflict',
          code: DOCKER_NOT_RUNNING_CODE,
          message: 'Docker is installed but not running on this host',
        });
      }

      if (result.code !== 0) {
        throw new Error(`Docker command failed: exit ${result.code}`);
      }

      return buildResourcesResponse(result.stdout ?? '', new Date().toISOString());
    } catch (error: unknown) {
      if (error instanceof BadRequestException || error instanceof ConflictException) {
        throw error;
      }

      await this.publishCollectionFailed(subscriptionId, itemId, error);
      throw new BadRequestException('Unable to collect Docker resources');
    }
  }

  /** Starts, stops or restarts one container. */
  async runContainerAction(
    subscriptionId: string,
    itemId: string,
    containerId: string,
    action: ContainerManagerContainerAction,
    options: { userId?: string; asAdmin?: boolean; actorUserId?: string },
  ): Promise<ContainerManagerActionResponseDto> {
    const safeId = this.assertSafeDockerContainerId(containerId);

    return await this.performAction(subscriptionId, itemId, options, {
      action,
      resourceType: 'container',
      resourceId: safeId,
      command: `docker ${action} ${safeId}`,
    });
  }

  /** Removes an unused image, volume or network (Docker refuses resources in use; nothing is forced). */
  async removeResource(
    subscriptionId: string,
    itemId: string,
    resourceType: 'image' | 'volume' | 'network',
    resourceId: string,
    options: { userId?: string; asAdmin?: boolean; actorUserId?: string },
  ): Promise<ContainerManagerActionResponseDto> {
    const id = this.assertSafeDockerResourceId(resourceType, resourceId);

    return await this.performAction(subscriptionId, itemId, options, {
      action: 'remove',
      resourceType,
      resourceId: id,
      command: `docker ${resourceType} rm ${id}`,
    });
  }

  private async performAction(
    subscriptionId: string,
    itemId: string,
    options: { userId?: string; asAdmin?: boolean; actorUserId?: string },
    target: {
      action: ContainerManagerActionResponseDto['action'];
      resourceType: ContainerManagerActionResponseDto['resourceType'];
      resourceId: string;
      command: string;
    },
  ): Promise<ContainerManagerActionResponseDto> {
    const { item, ownerUserId } = await this.assertContainerManagerAccessWithOwner(subscriptionId, itemId, options);
    const host = this.resolvePublicIp(item);
    const privateKey = this.requirePrivateKey(item);

    await this.sshExecutor.waitUntilReachable(host, SSH_PORT, { timeoutMs: DEFAULT_SSH_TIMEOUT_MS });
    const result = await this.sshExecutor.exec(host, SSH_PORT, SSH_USER, privateKey, target.command, {
      commandTimeoutMs: DEFAULT_SSH_TIMEOUT_MS,
      subscriptionItemId: item.id,
    });

    if (result.code !== 0) {
      // Docker explains refusals (resource in use, not found): pass its first line on, without host details.
      const reason = (result.stderr ?? '')
        .split('\n')
        .find((line) => line.trim())
        ?.trim()
        .slice(0, 300);

      throw new ConflictException(reason || `Docker could not ${target.action} the ${target.resourceType}`);
    }

    const performedAt = new Date().toISOString();

    await this.recordAction(subscriptionId, itemId, ownerUserId, options, target);

    return {
      action: target.action,
      resourceType: target.resourceType,
      resourceId: target.resourceId,
      performedAt,
    };
  }

  /** Access-checked SSH target of a service (owner for audit / webhooks). Used by every Container Manager action. */
  async resolveSshTarget(
    subscriptionId: string,
    itemId: string,
    options?: { userId?: string; asAdmin?: boolean },
  ): Promise<{ item: SubscriptionItemEntity; ownerUserId: string; host: string; privateKey: string }> {
    const { item, ownerUserId } = await this.assertContainerManagerAccessWithOwner(subscriptionId, itemId, options);

    return { item, ownerUserId, host: this.resolvePublicIp(item), privateKey: this.requirePrivateKey(item) };
  }

  /** Audit entry `container_manager.<type>.<action>` plus the `addon.action_performed` webhook (ids only). */
  async recordAction(
    subscriptionId: string,
    itemId: string,
    ownerUserId: string,
    options: { userId?: string; asAdmin?: boolean; actorUserId?: string },
    target: { action: string; resourceType: string; resourceId: string },
  ): Promise<void> {
    const event = {
      subscriptionId,
      itemId,
      addonKey: CONTAINER_MANAGER_MODULE_KEY,
      moduleKey: CONTAINER_MANAGER_MODULE_KEY,
      action: target.action,
      resourceType: target.resourceType,
      resourceId: target.resourceId,
    };

    await this.auditLog.log({
      process: `container_manager.${target.resourceType}.${target.action}`,
      level: 'info',
      message: `Container Manager: ${target.action} ${target.resourceType} ${target.resourceId}`,
      userId: ownerUserId,
      correlationId: `container-manager:${itemId}`,
      context: { ...event, actorUserId: options.actorUserId ?? options.userId ?? null, asAdmin: !!options.asAdmin },
    });
    this.billingNotificationPublisher.publish('addon.action_performed', event, ownerUserId);
  }

  /** Starts the Docker setup in the background (the tab's "Install Docker"). */
  async installDocker(
    subscriptionId: string,
    itemId: string,
    options: { userId?: string; asAdmin?: boolean; actorUserId?: string },
  ): Promise<{ started: boolean }> {
    const { ownerUserId } = await this.resolveSshTarget(subscriptionId, itemId, options);
    const started =
      this.dockerService?.startEnsureDocker({ subscriptionId, subscriptionItemId: itemId }, (error) =>
        this.notifyCollectionFailed(subscriptionId, itemId, error),
      ) ?? false;

    if (started) {
      await this.recordAction(subscriptionId, itemId, ownerUserId, options, {
        action: 'install',
        resourceType: 'docker',
        resourceId: itemId,
      });
    }

    return { started };
  }

  private requirePrivateKey(item: SubscriptionItemEntity): string {
    if (!item.sshPrivateKey) {
      throw new BadRequestException('SSH access is not available for this service');
    }

    return item.sshPrivateKey;
  }

  private async assertContainerManagerAccessWithOwner(
    subscriptionId: string,
    itemId: string,
    options?: { userId?: string; asAdmin?: boolean },
  ): Promise<{ item: SubscriptionItemEntity; ownerUserId: string }> {
    const item = await this.assertContainerManagerAccess(subscriptionId, itemId, options);
    const subscription = await this.subscriptionsRepository.findByIdOrThrow(subscriptionId);

    return { item, ownerUserId: subscription.userId };
  }

  private async assertContainerManagerAccess(
    subscriptionId: string,
    itemId: string,
    options?: { userId?: string; asAdmin?: boolean },
  ) {
    const subscription = await this.subscriptionsRepository.findByIdOrThrow(subscriptionId);

    if (!options?.asAdmin) {
      if (!options?.userId || subscription.userId !== options.userId) {
        throw new NotFoundException(`Subscription item ${itemId} not found`);
      }
    }

    if (!isLiveAccessibleSubscriptionStatus(subscription.status)) {
      throw new NotFoundException(`Subscription item ${itemId} not found`);
    }

    if (!this.addonModuleRegistry.has(CONTAINER_MANAGER_MODULE_KEY)) {
      throw new BadRequestException('Container Manager module is not registered');
    }

    const activeAddons = await this.subscriptionAddonsRepository.findActiveBySubscriptionId(subscriptionId);
    const hasModule = activeAddons.some(
      (row) =>
        row.status === 'active' &&
        row.addon?.implementationType === 'module' &&
        row.addon.moduleKey === CONTAINER_MANAGER_MODULE_KEY,
    );

    if (!hasModule) {
      throw new NotFoundException('Container Manager is not enabled for this service');
    }

    const item = await this.subscriptionItemsRepository.findByIdAndSubscriptionId(itemId, subscriptionId);

    if (!item || item.provisioningStatus !== ProvisioningStatus.ACTIVE || !item.providerReference?.trim()) {
      throw new NotFoundException(`Subscription item ${itemId} not found`);
    }

    // Suspended services are powered off and closed to customers; admins keep access.
    if (item.suspendedAt && !options?.asAdmin) {
      throw new ForbiddenException(SUSPENDED_SERVICE_MESSAGE);
    }

    return item;
  }

  private resolvePublicIp(item: { serverInfoSnapshot?: Record<string, unknown> | null }): string {
    const snapshot = item.serverInfoSnapshot;
    const ip = snapshot && typeof snapshot['publicIp'] === 'string' ? snapshot['publicIp'].trim() : '';

    // Only allow literal IPv4/IPv6 hosts — blocks hostnames / shell metacharacters if a snapshot is poisoned.
    if (!ip || isIP(ip) === 0) {
      throw new BadRequestException('Service public IP is not available');
    }

    return ip;
  }

  /** Same as {@link assertSafeDockerContainerId}, one fixed pattern per type (the id ends up in a shell command). */
  private assertSafeDockerResourceId(resourceType: 'image' | 'volume' | 'network', resourceId: string): string {
    const trimmed = resourceId.trim();

    if (resourceType === 'image' && DOCKER_IMAGE_ID_PATTERN.test(trimmed)) {
      return trimmed;
    }

    if (resourceType === 'volume' && DOCKER_VOLUME_NAME_PATTERN.test(trimmed)) {
      return trimmed;
    }

    if (resourceType === 'network' && DOCKER_NETWORK_ID_PATTERN.test(trimmed)) {
      return trimmed;
    }

    throw new BadRequestException(`Invalid ${resourceType} id`);
  }

  private assertSafeDockerContainerId(containerId: string): string {
    const trimmed = containerId.trim();

    if (!DOCKER_CONTAINER_ID_PATTERN.test(trimmed)) {
      throw new BadRequestException('Invalid container id');
    }

    return trimmed;
  }

  private normalizeLogTail(raw: number | undefined): number {
    if (raw == null || !Number.isFinite(raw)) {
      return DEFAULT_LOG_TAIL;
    }

    const rounded = Math.trunc(raw);

    if (rounded < 1) {
      return DEFAULT_LOG_TAIL;
    }

    return Math.min(rounded, MAX_LOG_TAIL);
  }

  private normalizeLogOutput(raw: string): { lines: string[]; truncated: boolean } {
    const normalized = raw.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
    let truncated = false;
    let payload = normalized;

    if (payload.length > MAX_LOG_PAYLOAD_CHARS) {
      truncated = true;
      payload = payload.slice(payload.length - MAX_LOG_PAYLOAD_CHARS);
      const firstNewline = payload.indexOf('\n');

      if (firstNewline >= 0 && firstNewline < payload.length - 1) {
        payload = payload.slice(firstNewline + 1);
      }
    }

    const lines = payload.split('\n').filter((line, index, all) => !(index === all.length - 1 && line === ''));

    return { lines, truncated };
  }

  private async execDockerJson(itemId: string, host: string, privateKey: string, command: string): Promise<string> {
    const result = await this.sshExecutor.exec(host, SSH_PORT, SSH_USER, privateKey, command, {
      commandTimeoutMs: DEFAULT_SSH_TIMEOUT_MS,
      subscriptionItemId: itemId,
    });

    if (result.code !== 0) {
      this.logger.warn(`Docker command failed on ${host}: exit ${result.code}`);
      throw new Error('Docker command failed');
    }

    return result.stdout ?? '';
  }

  private async publishCollectionFailed(subscriptionId: string, itemId: string, error: unknown): Promise<void> {
    const message = error instanceof Error ? error.message : String(error);

    this.logger.warn(`Container Manager collection failed for item ${itemId}: ${message}`);

    try {
      const subscription = await this.subscriptionsRepository.findByIdOrThrow(subscriptionId);
      const plan = await this.servicePlansRepository.findByIdOrThrow(subscription.planId);
      const addons = await this.subscriptionAddonsRepository.findActiveBySubscriptionId(subscriptionId);
      const row = addons.find((a) => a.addon?.moduleKey === CONTAINER_MANAGER_MODULE_KEY);

      if (!row?.addon) {
        return;
      }

      this.billingNotificationPublisher.publish(
        'addon.collection_failed',
        {
          subscriptionId,
          itemId,
          addonId: row.addon.id,
          addonKey: row.addon.key,
          addonName: row.addon.name,
          planId: plan.id,
          planName: plan.name,
          errorMessage: 'Unable to collect container information',
        },
        subscription.userId,
      );
    } catch (publishError: unknown) {
      const publishMessage = publishError instanceof Error ? publishError.message : String(publishError);

      this.logger.warn(`Failed to publish container manager collection failure: ${publishMessage}`);
    }
  }
}
