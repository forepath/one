import { Injectable, Logger } from '@nestjs/common';

import type { BillingNotificationEventType } from '../../../notifications/billing-notification.events';
import { BillingNotificationPublisher } from '../../../notifications/billing-notification.publisher';

/** Webhook / in-app events of Interconnect (ids, names and statuses only; never keys, tokens or pre-shared keys). */
export type InterconnectEventType = Extract<
  BillingNotificationEventType,
  | 'interconnect_network.created'
  | 'interconnect_network.updated'
  | 'interconnect_network.deleted'
  | 'interconnect_member.joined'
  | 'interconnect_member.left'
  | 'interconnect_member.failed'
  | 'interconnect_link.up'
  | 'interconnect_link.down'
  | 'interconnect_peering.requested'
  | 'interconnect_peering.accepted'
  | 'interconnect_peering.revoked'
>;

export interface InterconnectNetworkEventData {
  networkId: string;
  name: string;
}

export interface InterconnectMemberEventData {
  networkId: string;
  memberId: string;
  kind: 'server' | 'external';
  subscriptionId?: string | null;
  itemId?: string | null;
  errorMessage?: string | null;
}

export interface InterconnectLinkEventData {
  networkId: string;
  linkId: string;
  memberAId: string;
  memberBId: string;
  interfaceName: string;
  transport: string;
  subscriptionId?: string | null;
  itemId?: string | null;
}

export interface InterconnectPeeringEventData {
  peeringId: string;
  networkId: string;
  peerNetworkId?: string | null;
}

/**
 * Publishes Interconnect events to one recipient each (the network owner; peering events to both sides). Thin wrapper
 * so services never build payloads with secrets by accident.
 */
@Injectable()
export class InterconnectEventsService {
  private readonly logger = new Logger(InterconnectEventsService.name);

  constructor(private readonly publisher: BillingNotificationPublisher) {}

  networkCreated(userId: string, data: InterconnectNetworkEventData): void {
    this.publish('interconnect_network.created', { ...data }, userId);
  }

  networkUpdated(userId: string, data: InterconnectNetworkEventData & { changes: string[] }): void {
    this.publish('interconnect_network.updated', { ...data }, userId);
  }

  networkDeleted(userId: string, data: InterconnectNetworkEventData): void {
    this.publish('interconnect_network.deleted', { ...data }, userId);
  }

  memberJoined(userId: string, data: InterconnectMemberEventData): void {
    this.publish('interconnect_member.joined', { ...data }, userId);
  }

  memberLeft(userId: string, data: InterconnectMemberEventData): void {
    this.publish('interconnect_member.left', { ...data }, userId);
  }

  memberFailed(userId: string, data: InterconnectMemberEventData): void {
    this.publish('interconnect_member.failed', { ...data }, userId);
  }

  linkUp(userId: string, data: InterconnectLinkEventData): void {
    this.publish('interconnect_link.up', { ...data }, userId);
  }

  linkDown(userId: string, data: InterconnectLinkEventData): void {
    this.publish('interconnect_link.down', { ...data }, userId);
  }

  peeringRequested(userId: string, data: InterconnectPeeringEventData): void {
    this.publish('interconnect_peering.requested', { ...data }, userId);
  }

  peeringAccepted(userId: string, data: InterconnectPeeringEventData): void {
    this.publish('interconnect_peering.accepted', { ...data }, userId);
  }

  peeringRevoked(userId: string, data: InterconnectPeeringEventData): void {
    this.publish('interconnect_peering.revoked', { ...data }, userId);
  }

  private publish(event: InterconnectEventType, data: Record<string, unknown>, userId: string): void {
    try {
      this.publisher.publish(event, data, userId);
    } catch (error: unknown) {
      this.logger.warn(`Interconnect event ${event} not published: ${(error as Error).message}`);
    }
  }
}
