import { getTenantIdOrDefault } from '@forepath/shared/backend';
import { Injectable, Logger } from '@nestjs/common';
import { isUUID } from 'class-validator';

import type { AdminCloudInitDeliveryDto } from '../dto/subscription-item-response.dto';
import type { CloudInitPayloadEntity } from '../entities/cloud-init-payload.entity';
import { CloudInitPayloadsRepository } from '../repositories/cloud-init-payloads.repository';
import {
  bootstrapTokenMatches,
  buildCloudInitPayloadUrl,
  buildRemoteUserDataStub,
  CLOUD_INIT_PAYLOAD_MAX_FETCHES,
  generateBootstrapToken,
  isRemoteDeliverableScript,
  resolveCloudInitPayloadTtlMinutes,
  resolvePublicApiBaseUrl,
  sha256Hex,
} from '../utils/cloud-init/remote-user-data.utils';
import { resolvePlainTextUserData } from '../utils/cloud-init/user-data.utils';
import { parseBooleanEnv } from '../utils/datev-format.util';

import { ProviderRegistryService } from './provider-registry.service';

export interface PrepareProvisioningUserDataParams {
  provider: string;
  subscriptionItemId: string;
  /** User data as built by the stacks (base64 or plain), addon scripts already appended. */
  userData: string;
}

/**
 * Decides how cloud-init user data reaches a new server. Providers flagged `supportsRemoteUserData` get a small
 * bootstrap stub that fetches the full script from the public billing API (`BILLING_PUBLIC_API_URL`); every other
 * case (unsupported provider, no public URL, remote delivery disabled, non-script user data) keeps the full user data
 * inline exactly as before, including the provider's size limit.
 */
@Injectable()
export class CloudInitDeliveryService {
  private readonly logger = new Logger(CloudInitDeliveryService.name);

  constructor(
    private readonly payloadsRepository: CloudInitPayloadsRepository,
    private readonly providerRegistry: ProviderRegistryService,
  ) {}

  /** Public API base URL when remote delivery is enabled and configured, otherwise null (inline delivery). */
  resolveRemoteBaseUrl(): string | null {
    if (!parseBooleanEnv('BILLING_CLOUD_INIT_REMOTE_DELIVERY', true)) {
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
    const { provider, subscriptionItemId, userData } = params;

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
    const ttlMinutes = resolveCloudInitPayloadTtlMinutes(process.env['BILLING_CLOUD_INIT_PAYLOAD_TTL_MINUTES']);
    const payload = await this.payloadsRepository.create({
      subscriptionItemId,
      tokenHash: sha256Hex(token),
      content: plain,
      contentSha256,
      expiresAt: new Date(Date.now() + ttlMinutes * 60_000),
    });
    const stub = buildRemoteUserDataStub({
      payloadUrl: buildCloudInitPayloadUrl(baseUrl, payload.id),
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

    const counted = await this.payloadsRepository.registerFetch(payload.id, CLOUD_INIT_PAYLOAD_MAX_FETCHES, new Date());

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

  async getDeliveryStatus(subscriptionItemId: string): Promise<AdminCloudInitDeliveryDto> {
    const payload = await this.payloadsRepository.findLatestForItem(subscriptionItemId);

    if (!payload) {
      return {
        mode: 'inline',
        state: null,
        fetchCount: 0,
        fetchedAt: null,
        acknowledgedAt: null,
        expiresAt: null,
      };
    }

    return {
      mode: 'remote',
      state: resolveDeliveryState(payload, new Date()),
      fetchCount: payload.fetchCount,
      fetchedAt: payload.fetchedAt?.toISOString() ?? null,
      acknowledgedAt: payload.acknowledgedAt?.toISOString() ?? null,
      expiresAt: payload.expiresAt.toISOString(),
    };
  }

  private async findVerified(payloadId: string, token: string | undefined): Promise<CloudInitPayloadEntity | null> {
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

function resolveDeliveryState(payload: CloudInitPayloadEntity, now: Date): AdminCloudInitDeliveryDto['state'] {
  if (payload.acknowledgedAt) {
    return 'acknowledged';
  }

  if (payload.wipedAt || payload.expiresAt.getTime() <= now.getTime()) {
    return 'expired';
  }

  return payload.fetchedAt ? 'fetched' : 'awaiting_fetch';
}
