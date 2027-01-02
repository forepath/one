import { AGENSTRA_EVENTS, type AgenstraEventsApi } from '@agenstra/notifications-api';
import type { IIdentityNotificationPublisher } from '@forepath/identity/backend';
import { Inject, Injectable } from '@nestjs/common';

type Data = Record<string, unknown>;

/** Events of accounts and of the members of workspaces. */
@Injectable()
export class IdentityEventsService implements IIdentityNotificationPublisher {
  constructor(@Inject(AGENSTRA_EVENTS) private readonly events: AgenstraEventsApi) {}

  publishUserCreated(data: Data): void {
    this.events.publish('user.created', { data });
  }

  publishUserUpdated(data: Data): void {
    this.events.publish('user.updated', { data });
  }

  publishUserDeleted(data: Data): void {
    this.events.publish('user.deleted', { data });
  }

  publishMcpSettingsUpdated(data: Data): void {
    this.events.publish('mcp.settings_updated', { data });
  }

  publishClientUserCreated(data: Data, clientId: string): void {
    this.events.publish('client_user.created', { data, clientId });
  }

  publishClientUserDeleted(data: Data, clientId: string): void {
    this.events.publish('client_user.deleted', { data, clientId });
  }
}
