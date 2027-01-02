import { Injectable } from '@nestjs/common';

import { SubscriptionItemsRepository } from '../../repositories/subscription-items.repository';
import type { ServerKeyPinsApi } from '../../servers/types/server-key-pins.types';

/** Keeps the pinned host keys with the services. Goes with the area subscriptions. */
@Injectable()
export class KeyPinsOfServersService implements ServerKeyPinsApi {
  constructor(private readonly items: SubscriptionItemsRepository) {}

  async findFingerprint(serviceId: string): Promise<string | null> {
    return await this.items.findSshHostKeyFingerprint(serviceId);
  }

  async pin(serviceId: string, fingerprint: string): Promise<void> {
    await this.items.pinSshHostKeyFingerprint(serviceId, fingerprint);
  }

  async clear(serviceId: string): Promise<void> {
    await this.items.clearSshHostKeyFingerprint(serviceId);
  }
}
