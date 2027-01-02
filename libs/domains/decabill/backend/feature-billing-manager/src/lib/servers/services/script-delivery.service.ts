import { resolvePlainTextUserData } from '@forepath/decabill/backend/util-contributor-host';
import { getTenantIdOrDefault } from '@forepath/shared/backend';
import { Injectable, Logger, Optional } from '@nestjs/common';
import { isUUID } from 'class-validator';

import { isNodeAgentDeliveryEnabled } from '../../node-agents/node-agent.settings';
import { NodeAgentsRepository } from '../../node-agents/repositories/node-agents.repository';
import { NodeActionsService } from '../../node-agents/services/node-actions.service';
import { NodeAgentInstallerService } from '../../node-agents/services/node-agent-installer.service';
import { ProviderRegistryService } from '../../services/provider-registry.service';
import { parseBooleanEnv } from '../../utils/datev-format.util';
import type { AdminScriptDeliveryDto } from '../dto/script-delivery.dto';
import type { ScriptPayloadEntity } from '../entities/script-payload.entity';
import { ScriptPayloadsRepository } from '../repositories/script-payloads.repository';
import {
  bootstrapTokenMatches,
  buildScriptPayloadUrl,
  buildRemoteUserDataStub,
  SCRIPT_PAYLOAD_MAX_FETCHES,
  generateBootstrapToken,
  isRemoteDeliverableScript,
  resolveScriptPayloadTtlMinutes,
  resolvePublicApiBaseUrl,
  sha256Hex,
} from '../utils/remote-user-data.utils';

export interface PrepareProvisioningUserDataParams {
  provider: string;
  subscriptionItemId: string;
  /** User data as built by the stacks (base64 or plain), addon scripts already appended. */
  userData: string;
}

/** Upper bound for the provisioning script run by the agent (package installs, image pulls). */
const PROVISIONING_SCRIPT_TIMEOUT_MS = 90 * 60_000;

/**
 * Decides how scripts reach a new server. With agent delivery (setting `BILLING_NODE_AGENT_DELIVERY`, providers
 * flagged `supportsNodeAgent`) the script is queued as a durable node action and the provider only receives the agent
 * installer, which itself takes the cloud-init path below.
 *
 * Decides how cloud-init user data reaches a new server. Providers flagged `supportsRemoteUserData` get a small
 * bootstrap stub that fetches the full script from the public billing API (`BILLING_PUBLIC_API_URL`); every other
 * case (unsupported provider, no public URL, remote delivery disabled, non-script user data) keeps the full user data
 * inline exactly as before, including the provider's size limit.
 */
@Injectable()
export class ScriptDeliveryService {
  private readonly logger = new Logger(ScriptDeliveryService.name);

  constructor(
    private readonly payloadsRepository: ScriptPayloadsRepository,
    private readonly providerRegistry: ProviderRegistryService,
    @Optional() private readonly nodeAgentInstaller?: NodeAgentInstallerService,
    @Optional() private readonly nodeActions?: NodeActionsService,
    @Optional() private readonly nodeAgents?: NodeAgentsRepository,
  ) {}

  supportsNodeAgent(provider: string): boolean {
    return this.providerRegistry.getProvider(provider?.trim())?.supportsNodeAgent === true;
  }

  /**
   * Agent delivery: queues the script as the item's first durable node action and returns the plain installer, or
   * null when agent delivery does not apply (setting off, provider without support, no public URL or bundle,
   * non-executable user data such as `#cloud-config`).
   */
  async prepareAgentInstaller(params: PrepareProvisioningUserDataParams): Promise<string | null> {
    if (
      !this.nodeAgentInstaller ||
      !this.nodeActions ||
      !isNodeAgentDeliveryEnabled() ||
      !this.supportsNodeAgent(params.provider)
    ) {
      return null;
    }

    const plain = resolvePlainTextUserData(params.userData);

    if (!isRemoteDeliverableScript(plain)) {
      return null;
    }

    const installation = await this.nodeAgentInstaller.buildForItem(params.subscriptionItemId);

    if (!installation) {
      return null;
    }

    await this.nodeActions.enqueueExec({
      nodeAgentId: installation.nodeAgentId,
      subscriptionItemId: params.subscriptionItemId,
      purpose: 'provisioning-script',
      mode: 'durable',
      timeoutMs: PROVISIONING_SCRIPT_TIMEOUT_MS,
      script: plain,
      scriptMode: 'file',
    });
    this.logger.log(
      `Script of item ${params.subscriptionItemId} is delivered by the node agent ${installation.nodeAgentId}`,
    );

    return installation.script;
  }

  /** Public API base URL when remote delivery is enabled and configured, otherwise null (inline delivery). */
  resolveRemoteBaseUrl(): string | null {
    if (!parseBooleanEnv('BILLING_SCRIPT_REMOTE_DELIVERY', true)) {
      return null;
    }

    return resolvePublicApiBaseUrl(process.env['BILLING_PUBLIC_API_URL']);
  }

  supportsRemoteDelivery(provider: string): boolean {
    return this.providerRegistry.getProvider(provider?.trim())?.supportsRemoteUserData === true;
  }

  /**
   * Returns the user data to submit to the provider: a base64 bootstrap stub (payload stored for remote delivery)
   * or the unchanged input (inline delivery).
   */
  async prepareUserData(params: PrepareProvisioningUserDataParams): Promise<string> {
    const installer = await this.prepareAgentInstaller(params);
    // The installer reaches the server like any script: remote stub when supported, otherwise inline.
    const { provider, subscriptionItemId } = params;
    const userData = installer !== null ? Buffer.from(installer).toString('base64') : params.userData;

    if (!this.supportsRemoteDelivery(provider)) {
      return userData;
    }

    const baseUrl = this.resolveRemoteBaseUrl();

    if (!baseUrl) {
      return userData;
    }

    const plain = resolvePlainTextUserData(userData);

    if (!isRemoteDeliverableScript(plain)) {
      return userData;
    }

    const token = generateBootstrapToken();
    const contentSha256 = sha256Hex(plain);
    const ttlMinutes = resolveScriptPayloadTtlMinutes(process.env['BILLING_SCRIPT_PAYLOAD_TTL_MINUTES']);
    const payload = await this.payloadsRepository.create({
      subscriptionItemId,
      tokenHash: sha256Hex(token),
      content: plain,
      contentSha256,
      expiresAt: new Date(Date.now() + ttlMinutes * 60_000),
    });
    const stub = buildRemoteUserDataStub({
      payloadUrl: buildScriptPayloadUrl(baseUrl, payload.id),
      tenantId: getTenantIdOrDefault(),
      token,
      contentSha256,
    });

    this.logger.log(`Cloud-init user data of item ${subscriptionItemId} is delivered remotely (payload ${payload.id})`);

    return Buffer.from(stub).toString('base64');
  }

  /**
   * Payload content for a valid token, counting the delivery; null for every refusal (unknown, wrong token,
   * expired, fetch limit reached, wiped) so callers answer them all alike.
   */
  async deliver(payloadId: string, token: string | undefined): Promise<string | null> {
    const payload = await this.findVerified(payloadId, token);

    if (!payload?.content) {
      return null;
    }

    const counted = await this.payloadsRepository.registerFetch(payload.id, SCRIPT_PAYLOAD_MAX_FETCHES, new Date());

    return counted ? payload.content : null;
  }

  /** Stub acknowledgement after the checksum matched: wipes the payload. False for every refusal. */
  async acknowledge(payloadId: string, token: string | undefined): Promise<boolean> {
    const payload = await this.findVerified(payloadId, token);

    if (!payload || !payload.fetchedAt) {
      return false;
    }

    return await this.payloadsRepository.wipe(payload.id, new Date(), true);
  }

  /** Rollback / deprovision: no payload of the item stays fetchable. Never throws. */
  async wipeForItem(subscriptionItemId: string): Promise<void> {
    try {
      await this.payloadsRepository.wipeForItem(subscriptionItemId, new Date());
    } catch (error) {
      this.logger.warn(`Failed to wipe cloud-init payloads of item ${subscriptionItemId}: ${(error as Error).message}`);
    }
  }

  /** Background cleanup across tenants. */
  async wipeExpired(): Promise<number> {
    const wiped = await this.payloadsRepository.wipeExpired(new Date());

    if (wiped > 0) {
      this.logger.log(`Wiped ${wiped} expired cloud-init payload(s)`);
    }

    return wiped;
  }

  async getDeliveryStatus(subscriptionItemId: string): Promise<AdminScriptDeliveryDto> {
    const payload = await this.payloadsRepository.findLatestForItem(subscriptionItemId);
    const viaAgent = !!(await this.nodeAgents?.findForItem(subscriptionItemId).catch(() => null));

    if (!payload) {
      return {
        mode: viaAgent ? 'agent' : 'inline',
        installerMode: viaAgent ? 'inline' : null,
        state: null,
        fetchCount: 0,
        fetchedAt: null,
        acknowledgedAt: null,
        expiresAt: null,
      };
    }

    return {
      mode: viaAgent ? 'agent' : 'remote',
      installerMode: viaAgent ? 'remote' : null,
      state: resolveDeliveryState(payload, new Date()),
      fetchCount: payload.fetchCount,
      fetchedAt: payload.fetchedAt?.toISOString() ?? null,
      acknowledgedAt: payload.acknowledgedAt?.toISOString() ?? null,
      expiresAt: payload.expiresAt.toISOString(),
    };
  }

  private async findVerified(payloadId: string, token: string | undefined): Promise<ScriptPayloadEntity | null> {
    if (!isUUID(payloadId)) {
      return null;
    }

    const payload = await this.payloadsRepository.findDeliverable(payloadId);

    if (!payload || payload.expiresAt.getTime() <= Date.now() || !bootstrapTokenMatches(token, payload.tokenHash)) {
      return null;
    }

    return payload;
  }
}

function resolveDeliveryState(payload: ScriptPayloadEntity, now: Date): AdminScriptDeliveryDto['state'] {
  if (payload.acknowledgedAt) {
    return 'acknowledged';
  }

  if (payload.wipedAt || payload.expiresAt.getTime() <= now.getTime()) {
    return 'expired';
  }

  return payload.fetchedAt ? 'fetched' : 'awaiting_fetch';
}
