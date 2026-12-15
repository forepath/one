import {
  isEnrollmentToken,
  NODE_AGENT_MIN_PROTOCOL_VERSION,
  NODE_AGENT_PROTOCOL_VERSION,
  randomToken,
  sha256Hex,
  verifyEnrollmentRequest,
  type EnrollmentResponse,
} from '@forepath/decabill/shared/util-node-agent-protocol';
import { getTenantIdOrDefault } from '@forepath/shared/backend';
import { Injectable, Logger, Optional } from '@nestjs/common';

import { BillingNotificationPublisher } from '../../notifications/billing-notification.publisher';
import { SubscriptionItemsRepository } from '../../repositories/subscription-items.repository';
import { nodeAgentEnrollmentTtlMinutes } from '../node-agent.settings';
import { NodeAgentsRepository } from '../repositories/node-agents.repository';

import { NodeAgentServerKeyService } from './node-agent-server-key.service';

/** A lost enrollment response may be retried with the same identity key within this window. */
const ENROLLMENT_RETRY_WINDOW_MS = 15 * 60_000;

export interface CreatedEnrollment {
  nodeAgentId: string;
  enrollmentToken: string;
  serverKeyFingerprint: string;
  /** Public server signing key (raw, base64url), given to the installer so the agent pins the key itself. */
  serverPublicKey: string;
  expiresAt: Date;
}

/**
 * One-time enrollment of node agents: Decabill creates a token (only its hash is stored) that the installer hands to
 * the agent; the agent redeems it once together with a proof of possession of its freshly generated identity key.
 */
@Injectable()
export class NodeAgentEnrollmentService {
  private readonly logger = new Logger(NodeAgentEnrollmentService.name);

  constructor(
    private readonly agents: NodeAgentsRepository,
    private readonly serverKeys: NodeAgentServerKeyService,
    private readonly items: SubscriptionItemsRepository,
    @Optional() private readonly notifications?: BillingNotificationPublisher,
  ) {}

  async createEnrollment(subscriptionItemId: string, now = new Date()): Promise<CreatedEnrollment> {
    const token = randomToken(32);
    const expiresAt = new Date(now.getTime() + nodeAgentEnrollmentTtlMinutes() * 60_000);
    const serverKey = await this.serverKeys.getActive(getTenantIdOrDefault());
    const agent = await this.agents.upsertForEnrollment({
      subscriptionItemId,
      enrollmentTokenHash: sha256Hex(token),
      enrollmentExpiresAt: expiresAt,
    });

    return {
      nodeAgentId: agent.id,
      enrollmentToken: token,
      serverKeyFingerprint: serverKey.fingerprint,
      serverPublicKey: serverKey.publicKey,
      expiresAt,
    };
  }

  /** Null for every refusal (unknown / spent / expired token, bad proof, unsupported protocol) so callers answer alike. */
  async enroll(token: string | undefined, body: unknown, now = new Date()): Promise<EnrollmentResponse | null> {
    const tenantId = getTenantIdOrDefault();

    if (!isEnrollmentToken(token)) return null;

    const request = verifyEnrollmentRequest(body, tenantId, now.getTime());

    if (
      !request ||
      request.protocolVersion < NODE_AGENT_MIN_PROTOCOL_VERSION ||
      request.protocolVersion > NODE_AGENT_PROTOCOL_VERSION
    ) {
      return null;
    }

    const tokenHash = sha256Hex(token);
    const agent = await this.agents.findAwaitingByTokenHash(tokenHash);

    if (!agent) {
      // Idempotent retry: the same key (proof of possession checked above) already redeemed a token just now and the
      // response was lost. Nothing new is granted: the answer is the node id and the public server key.
      const enrolled = await this.agents.findRecentlyEnrolledByKey(
        request.identityPublicKey,
        new Date(now.getTime() - ENROLLMENT_RETRY_WINDOW_MS),
      );

      if (!enrolled) return null;

      const serverKey = await this.serverKeys.getActive(tenantId);

      return { nodeId: enrolled.id, tenantId, serverPublicKey: serverKey.publicKey };
    }

    if (!agent.enrollmentExpiresAt || agent.enrollmentExpiresAt.getTime() <= now.getTime()) return null;

    if (!(await this.agents.completeEnrollment(agent.id, tokenHash, request.identityPublicKey, now))) return null;

    await this.agents.update(agent.id, {
      agentVersion: request.agentVersion,
      protocolVersion: request.protocolVersion,
    });
    const serverKey = await this.serverKeys.getActive(tenantId);

    this.logger.log(`Node agent ${agent.id} enrolled (item ${agent.subscriptionItemId})`);
    await this.notify('node_agent.enrolled', agent.id, agent.subscriptionItemId, {
      agentVersion: request.agentVersion,
    });

    return { nodeId: agent.id, tenantId, serverPublicKey: serverKey.publicKey };
  }

  /** Webhook with the ids of the node, its item and subscription (owner as client id); never keys or tokens. */
  async notify(
    type:
      | 'node_agent.enrolled'
      | 'node_agent.revoked'
      | 'node_agent.online'
      | 'node_agent.offline'
      | 'node_agent.key_rotated'
      | 'node_action.failed',
    nodeAgentId: string,
    subscriptionItemId: string,
    extra: Record<string, unknown> = {},
  ): Promise<void> {
    if (!this.notifications) return;

    try {
      const item = await this.items.findByIdWithRelations(subscriptionItemId);

      this.notifications.publish(
        type,
        {
          nodeAgentId,
          subscriptionItemId,
          subscriptionId: item?.subscriptionId ?? null,
          hostname: item?.hostname ?? null,
          ...extra,
        },
        item?.subscription?.userId,
      );
    } catch (error) {
      this.logger.warn(`Node agent webhook ${type} failed: ${(error as Error).message}`);
    }
  }
}
