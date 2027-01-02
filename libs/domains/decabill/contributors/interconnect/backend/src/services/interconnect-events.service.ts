import { EVENTS, type EventsApi } from '@forepath/decabill/backend/util-contributor-host';
import { Inject, Injectable, Logger } from '@nestjs/common';

import type {
  InterconnectEventType,
  InterconnectLinkEventData,
  InterconnectMemberEventData,
  InterconnectNetworkEventData,
  InterconnectPeeringEmail,
  InterconnectPeeringEventData,
} from '../types/interconnect-events.types';
import { toEmailDetails } from '../utils/interconnect-event-emails.utils';

/**
 * Publishes Interconnect events to one recipient each (the network owner; peering events to both sides). Thin wrapper
 * so services never build payloads with secrets by accident.
 */
@Injectable()
export class InterconnectEventsService {
  private readonly logger = new Logger(InterconnectEventsService.name);

  constructor(@Inject(EVENTS) private readonly events: EventsApi) {}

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

  peeringAccepted(userId: string, data: InterconnectPeeringEventData, email?: InterconnectPeeringEmail): void {
    this.publish('interconnect_peering.accepted', { ...data }, userId, email);
  }

  peeringRevoked(userId: string, data: InterconnectPeeringEventData, email?: InterconnectPeeringEmail): void {
    this.publish('interconnect_peering.revoked', { ...data }, userId, email);
  }

  private publish(
    event: InterconnectEventType,
    data: Record<string, unknown>,
    userId: string,
    email?: InterconnectPeeringEmail,
  ): void {
    try {
      this.events.publish(event, data, userId, email ? toEmailDetails(userId, email) : undefined);
    } catch (error: unknown) {
      this.logger.warn(`Interconnect event ${event} not published: ${(error as Error).message}`);
    }
  }
}
