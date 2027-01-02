import { isLiveAccessibleSubscriptionStatus } from '@forepath/decabill/backend/util-contributor-host';
import { getTenantIdOrDefault } from '@forepath/shared/backend';
import { BadRequestException, ConflictException, Injectable, Logger, NotFoundException } from '@nestjs/common';

import type { SubscriptionItemEntity } from '../../entities/subscription-item.entity';
import { SubscriptionItemsRepository } from '../../repositories/subscription-items.repository';
import { SubscriptionsRepository } from '../../repositories/subscriptions.repository';
import { snapshotPublicIp } from '../../services/node-execution.service';
import { SshExecutorService } from '../../services/ssh-executor.service';
import type {
  NodeActionDto,
  NodeActionPageDto,
  NodeAgentActionQueuedResponseDto,
  NodeAgentDetailDto,
  NodeAgentInstallResponseDto,
  NodeAgentListResponseDto,
  NodeAgentProbeResponseDto,
  NodeAgentSummaryDto,
} from '../dto/node-agent.dto';
import type { NodeActionEntity } from '../entities/node-action.entity';
import type { NodeAgentEntity, NodeAgentStatus } from '../entities/node-agent.entity';
import { nodeAgentOfflineAfterSeconds } from '../node-agent.settings';
import { NodeActionsRepository } from '../repositories/node-actions.repository';
import { NodeAgentsRepository } from '../repositories/node-agents.repository';
import { probeNodeAgentListener } from '../utils/node-agent-probe.utils';

import { NodeActionsService, parseActionOutput } from './node-actions.service';
import { NodeAgentBundleService } from './node-agent-bundle.service';
import { NodeAgentBusService } from './node-agent-bus.service';
import { NodeAgentEnrollmentService } from './node-agent-enrollment.service';
import { NodeAgentInstallerService } from './node-agent-installer.service';
import { NodeAgentServerKeyService } from './node-agent-server-key.service';

const MAX_PAGE_SIZE = 100;
const INSTALL_TIMEOUT_MS = 20 * 60_000;
const SSH_WAIT_MS = 60_000;
const UPDATE_TIMEOUT_MS = 5 * 60_000;

export interface NodeAgentAccess {
  /** Owner check for customers; admins skip it. */
  userId?: string;
  asAdmin: boolean;
}

/** Node agent details and admin operations for one service (customers read, admins manage). */
@Injectable()
export class NodeAgentAdminService {
  private readonly logger = new Logger(NodeAgentAdminService.name);

  constructor(
    private readonly agents: NodeAgentsRepository,
    private readonly actionRows: NodeActionsRepository,
    private readonly actions: NodeActionsService,
    private readonly items: SubscriptionItemsRepository,
    private readonly subscriptions: SubscriptionsRepository,
    private readonly bundles: NodeAgentBundleService,
    private readonly installer: NodeAgentInstallerService,
    private readonly enrollment: NodeAgentEnrollmentService,
    private readonly serverKeys: NodeAgentServerKeyService,
    private readonly bus: NodeAgentBusService,
    private readonly ssh: SshExecutorService,
  ) {}

  /** Summary for the service details (null without agent). */
  async summaryForItem(subscriptionItemId: string): Promise<NodeAgentSummaryDto | null> {
    const agent = await this.agents.findForItem(subscriptionItemId);

    return agent ? await this.toSummary(agent) : null;
  }

  async getDetail(subscriptionId: string, itemId: string, access: NodeAgentAccess): Promise<NodeAgentDetailDto> {
    const item = await this.resolveItem(subscriptionId, itemId, access);
    const agent = await this.agents.findForItem(item.id);

    if (!agent) throw new NotFoundException('No node agent for this service');

    const detail: NodeAgentDetailDto = { ...(await this.toSummary(agent)) };

    if (access.asAdmin) {
      detail.hostFacts = agent.hostFacts ?? null;
      detail.previousKeyPending = !!agent.previousIdentityPublicKey;
      detail.listener = {
        port: agent.listenerPort ?? null,
        certificateFingerprint: agent.listenerFingerprint ?? null,
        lastProbeAt: agent.lastProbeAt?.toISOString() ?? null,
        lastProbeOk: agent.lastProbeOk ?? null,
      };
    }

    return detail;
  }

  /** Paginated, searchable operation history of a service's node agent. */
  async listActions(
    subscriptionId: string,
    itemId: string,
    access: NodeAgentAccess,
    params: { page: number; pageSize: number; search?: unknown },
  ): Promise<NodeActionPageDto> {
    const item = await this.resolveItem(subscriptionId, itemId, access);

    if (!(await this.agents.findForItem(item.id))) throw new NotFoundException('No node agent for this service');

    const pageSize = Math.min(MAX_PAGE_SIZE, Math.max(1, Math.floor(params.pageSize) || 25));
    const page = Math.max(1, Math.floor(params.page) || 1);
    const [rows, total] = await this.actionRows.pageForItem(item.id, {
      skip: (page - 1) * pageSize,
      take: pageSize,
      // A repeated `q` arrives as an array: only a single string is a search term.
      search: typeof params.search === 'string' ? params.search.slice(0, 200) : undefined,
    });

    return { items: rows.map((action) => this.toActionDto(action, access.asAdmin)), total, page, pageSize };
  }

  async list(status: NodeAgentStatus | undefined, page: number, pageSize: number): Promise<NodeAgentListResponseDto> {
    const take = Math.min(100, Math.max(1, pageSize));
    const [rows, total] = await this.agents.list({ status, skip: Math.max(0, page - 1) * take, take });
    const items = await Promise.all(
      rows.map(async (agent) => {
        const item = await this.items.findByIdWithRelations(agent.subscriptionItemId).catch(() => null);

        return {
          ...(await this.toSummary(agent)),
          subscriptionItemId: agent.subscriptionItemId,
          hostname: item?.hostname ?? null,
        };
      }),
    );

    return { items, total };
  }

  /** Revokes the agent: refused from now on, open actions canceled, a connected agent is told and disconnected. */
  async revoke(subscriptionId: string, itemId: string): Promise<NodeAgentSummaryDto> {
    const item = await this.resolveItem(subscriptionId, itemId, { asAdmin: true });
    const agent = await this.agents.findForItem(item.id);

    if (!agent) throw new NotFoundException('No node agent for this service');

    await this.revokeAgent(agent, 'Revoked by an administrator');

    return await this.toSummary((await this.agents.findById(agent.id)) as NodeAgentEntity);
  }

  /** Teardown / deprovision: revokes the item's agent if there is one. Never throws. */
  async revokeForItem(subscriptionItemId: string, reason: string): Promise<void> {
    try {
      const agent = await this.agents.findForItem(subscriptionItemId);

      if (agent && agent.status !== 'revoked') await this.revokeAgent(agent, reason);
    } catch (error) {
      this.logger.warn(`Failed to revoke the node agent of item ${subscriptionItemId}: ${(error as Error).message}`);
    }
  }

  /**
   * (Re-)installs the agent over SSH: existing servers adopt the agent, broken installations are replaced. A new
   * enrollment replaces the previous identity of the item.
   */
  async install(subscriptionId: string, itemId: string): Promise<NodeAgentInstallResponseDto> {
    const item = await this.resolveItem(subscriptionId, itemId, { asAdmin: true });
    const host = snapshotPublicIp(item);

    if (!item.sshPrivateKey || !host) {
      throw new BadRequestException('The agent can only be installed over SSH on this service');
    }

    const previous = await this.agents.findForItem(item.id);

    if (previous && previous.status === 'enrolled') {
      await this.revokeAgent(previous, 'Replaced by a new installation');
    }

    const installation = await this.installer.buildForItem(item.id);

    if (!installation) {
      throw new ConflictException('Agent installation needs BILLING_PUBLIC_API_URL (https) and the agent bundle');
    }

    await this.ssh.waitUntilReachable(host, 22, { timeoutMs: SSH_WAIT_MS });
    const result = await this.ssh.exec(host, 22, 'root', item.sshPrivateKey, installation.script, {
      commandTimeoutMs: INSTALL_TIMEOUT_MS,
      subscriptionItemId: item.id,
    });

    if (result.code !== 0) {
      this.logger.warn(
        `Agent installation on item ${item.id} failed (exit ${result.code}): ${result.stderr.slice(-500)}`,
      );
    }

    return { nodeAgentId: installation.nodeAgentId, transport: 'ssh', exitCode: result.code };
  }

  async probe(subscriptionId: string, itemId: string): Promise<NodeAgentProbeResponseDto> {
    const item = await this.resolveItem(subscriptionId, itemId, { asAdmin: true });
    const agent = await this.agents.findForItem(item.id);
    const checkedAt = new Date();

    if (
      !agent ||
      agent.status !== 'enrolled' ||
      !agent.listenerFingerprint ||
      !agent.listenerCertificate ||
      !agent.listenerPort
    ) {
      return {
        reachable: false,
        checkedAt: checkedAt.toISOString(),
        reason: 'The agent has not registered a listener',
      };
    }

    const serverKey = await this.serverKeys.getActive(getTenantIdOrDefault());
    const result = await probeNodeAgentListener({
      host: snapshotPublicIp(item) ?? '',
      port: agent.listenerPort,
      certificateFingerprint: agent.listenerFingerprint,
      certificatePem: agent.listenerCertificate,
      tenantId: getTenantIdOrDefault(),
      nodeId: agent.id,
      serverPrivateKeyPem: serverKey.privateKeyPem,
      identityPublicKeys: [agent.identityPublicKey, agent.previousIdentityPublicKey],
    });

    await this.agents.update(agent.id, { lastProbeAt: checkedAt, lastProbeOk: result.reachable });

    return { ...result, checkedAt: checkedAt.toISOString() };
  }

  /** Queues a self-update to the bundle this API ships. */
  async update(subscriptionId: string, itemId: string): Promise<NodeAgentActionQueuedResponseDto> {
    const item = await this.resolveItem(subscriptionId, itemId, { asAdmin: true });
    const agent = await this.agents.findForItem(item.id);
    const bundle = await this.bundles.get();

    if (!agent || agent.status !== 'enrolled') throw new NotFoundException('No enrolled node agent for this service');

    if (!bundle) throw new ConflictException('No agent bundle available in this deployment');

    const action = await this.actions.enqueueUpdate({
      nodeAgentId: agent.id,
      subscriptionItemId: item.id,
      purpose: 'agent-update',
      mode: 'durable',
      timeoutMs: UPDATE_TIMEOUT_MS,
      version: bundle.version,
      sha256: bundle.sha256,
    });

    return { actionId: action.id };
  }

  private async revokeAgent(agent: NodeAgentEntity, reason: string): Promise<void> {
    const now = new Date();

    await this.agents.update(agent.id, {
      status: 'revoked',
      revokedAt: now,
      connected: false,
      enrollmentTokenHash: null,
      enrollmentExpiresAt: null,
      previousIdentityPublicKey: null,
    });
    await this.actionRows.cancelOpenForAgent(agent.id, now, reason);
    this.bus.publishControl({ tenantId: getTenantIdOrDefault(), nodeAgentId: agent.id, command: 'revoke' });
    await this.enrollment.notify('node_agent.revoked', agent.id, agent.subscriptionItemId, { reason });
  }

  private async resolveItem(
    subscriptionId: string,
    itemId: string,
    access: NodeAgentAccess,
  ): Promise<SubscriptionItemEntity> {
    const subscription = await this.subscriptions.findById(subscriptionId);

    if (
      !subscription ||
      (!access.asAdmin && (!access.userId || subscription.userId !== access.userId)) ||
      !isLiveAccessibleSubscriptionStatus(subscription.status)
    ) {
      throw new NotFoundException(`Subscription item ${itemId} not found`);
    }

    const item = await this.items.findByIdAndSubscriptionId(itemId, subscriptionId);

    if (!item) throw new NotFoundException(`Subscription item ${itemId} not found`);

    return item;
  }

  private async toSummary(agent: NodeAgentEntity): Promise<NodeAgentSummaryDto> {
    const bundle = await this.bundles.get();

    return {
      id: agent.id,
      status: agent.status,
      online:
        agent.status === 'enrolled' &&
        agent.connected &&
        !!agent.lastSeenAt &&
        Date.now() - agent.lastSeenAt.getTime() <= nodeAgentOfflineAfterSeconds() * 1000,
      agentVersion: agent.agentVersion ?? null,
      latestVersion: bundle?.version ?? null,
      enrolledAt: agent.enrolledAt?.toISOString() ?? null,
      lastSeenAt: agent.lastSeenAt?.toISOString() ?? null,
      identityRotatedAt: agent.identityRotatedAt?.toISOString() ?? null,
    };
  }

  private toActionDto(action: NodeActionEntity, asAdmin: boolean): NodeActionDto {
    const base: NodeActionDto = {
      id: action.id,
      kind: action.kind,
      mode: action.mode,
      purpose: action.purpose,
      status: action.status,
      createdAt: action.createdAt.toISOString(),
      dispatchedAt: action.dispatchedAt?.toISOString() ?? null,
      startedAt: action.startedAt?.toISOString() ?? null,
      finishedAt: action.finishedAt?.toISOString() ?? null,
      exitCode: action.exitCode ?? null,
    };

    // Scripts and their output may contain operator secrets: customers only see the status.
    return asAdmin ? { ...base, error: action.error ?? null, ...parseActionOutput(action.output) } : base;
  }
}
