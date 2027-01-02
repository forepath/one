import { AUDIT_LOGS, type AuditLogsApi } from '@decabill/platform-api';
import { SERVICES, type ServicesApi } from '@forepath/decabill/backend/util-contributor-host';
import { Inject, Injectable, NotFoundException, OnModuleInit } from '@nestjs/common';

import { SERVER_KEY_PINS } from '../servers/constants/servers.tokens';
import type { ServerKeyPinsApi } from '../servers/types/server-key-pins.types';

import { SshExecutorService, type SshHostKeyStore } from './ssh-executor.service';

/**
 * Trust-on-first-use SSH host key pinning per subscription item. The provider APIs (Hetzner, DigitalOcean) do not
 * expose server host keys, so the first successful connection after provisioning pins the key and every later
 * connection must present the same key. Registers itself as the host key store of the (global) SSH executor.
 */
@Injectable()
export class SshHostKeyPinService implements SshHostKeyStore, OnModuleInit {
  constructor(
    private readonly sshExecutor: SshExecutorService,
    @Inject(SERVICES) private readonly services: ServicesApi,
    @Inject(SERVER_KEY_PINS) private readonly pins: ServerKeyPinsApi,
    @Inject(AUDIT_LOGS) private readonly auditLog: AuditLogsApi,
  ) {}

  onModuleInit(): void {
    this.sshExecutor.setHostKeyStore(this);
  }

  async getPinnedFingerprint(subscriptionItemId: string): Promise<string | null> {
    return await this.pins.findFingerprint(subscriptionItemId);
  }

  async pinFingerprint(subscriptionItemId: string, fingerprint: string): Promise<void> {
    await this.pins.pin(subscriptionItemId, fingerprint);
  }

  /** Admin reset after a legitimate host key change: the next connection pins the server's current key. */
  async resetForItem(subscriptionId: string, itemId: string, actorUserId: string): Promise<void> {
    const item = await this.services.findByIdAndSubscriptionId(itemId, subscriptionId);

    if (!item) {
      throw new NotFoundException('Subscription item not found');
    }

    await this.pins.clear(item.id);
    await this.auditLog.log({
      process: 'subscription.service.ssh_host_key_reset',
      level: 'warn',
      message: 'Pinned SSH host key reset',
      userId: item.subscription?.userId,
      correlationId: `ssh-host-key-reset:${item.id}`,
      context: { subscriptionId, itemId: item.id, actorUserId },
    });
  }
}
