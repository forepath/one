import { ClientEntity } from '@forepath/identity/backend';
import type { InAppNotice, InAppNotices, PublishedEvent } from '@forepath/notification-delivery-api';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { resolveAgenstraInAppNotification } from './agenstra-in-app-notification.rules';
import type { AgenstraNotificationEventType } from './agenstra-notification.events';

const NAME_CACHE_TTL_MS = 60_000;
const NAME_CACHE_MAX = 500;
/** After these events the rooms of a user may be others (membership, role or lock). */
const MEMBERSHIP_EVENTS: Partial<Record<string, string>> = {
  'client_user.created': 'userId',
  'client_user.deleted': 'userId',
  'user.updated': 'id',
  'user.deleted': 'id',
};

/** Which events become notices of the console, by the rules in `agenstra-in-app-notification.rules.ts`. */
@Injectable()
export class AgenstraInAppNoticesService implements InAppNotices {
  private readonly clientNames = new Map<string, { name: string | null; at: number }>();

  constructor(@InjectRepository(ClientEntity) private readonly clients: Repository<ClientEntity>) {}

  async find({ type, clientId, data }: PublishedEvent): Promise<InAppNotice | null> {
    const userId = data?.[MEMBERSHIP_EVENTS[type] ?? ''];

    if (typeof userId === 'string') return { refreshUserId: userId };

    const notification = resolveAgenstraInAppNotification(type as AgenstraNotificationEventType, clientId, data);

    if (!notification) return null;

    const { rooms, draft, limit, resolves, recoveryOnly } = notification;
    const params = { ...draft.params, ...(await this.nameParams(draft.params ?? {})) };

    return { resolves, message: { rooms, draft: { ...draft, params }, limit, recoveryOnly } };
  }

  /** Name of the workspace, when the event only has its id. */
  private async nameParams(params: Record<string, unknown>): Promise<Record<string, unknown>> {
    const id = params['clientId'];
    const name = typeof id === 'string' && typeof params['clientName'] !== 'string' && (await this.clientName(id));

    return name ? { clientName: name } : {};
  }

  private async clientName(clientId: string): Promise<string | null> {
    const cached = this.clientNames.get(clientId);

    if (cached && Date.now() - cached.at < NAME_CACHE_TTL_MS) {
      return cached.name;
    }

    let name: string | null = null;

    try {
      const client = await this.clients.findOne({ where: { id: clientId }, select: { id: true, name: true } });

      name = client?.name ?? null;
    } catch {
      // The name is optional.
    }

    if (this.clientNames.size >= NAME_CACHE_MAX) {
      this.clientNames.delete(this.clientNames.keys().next().value as string);
    }

    this.clientNames.set(clientId, { name, at: Date.now() });

    return name;
  }
}
