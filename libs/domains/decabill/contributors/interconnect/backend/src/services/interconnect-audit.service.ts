import { AUDIT_LOG, type AuditLogApi, EVENTS, type EventsApi } from '@forepath/decabill/backend/util-contributor-host';
import { Inject, Injectable } from '@nestjs/common';

import { INTERCONNECT_ADDON_KEY, INTERCONNECT_MODULE_KEY } from '../constants/interconnect.constants';
import type { InterconnectAccessOptions } from '../types/interconnect-access.types';
import type { InterconnectAuditAction } from '../types/interconnect-events.types';

/**
 * Audit trail `interconnect.<resource>.<action>` plus the `addon.action_performed` webhook (ids only), like the Network
 * Manager's actions. Never pass keys, tokens or passwords in `context`.
 */
@Injectable()
export class InterconnectAuditService {
  constructor(
    @Inject(AUDIT_LOG) private readonly auditLog: AuditLogApi,
    @Inject(EVENTS) private readonly events: EventsApi,
  ) {}

  async record(
    ownerUserId: string,
    options: InterconnectAccessOptions,
    action: InterconnectAuditAction,
  ): Promise<void> {
    const event = {
      ...(action.subscriptionId ? { subscriptionId: action.subscriptionId } : {}),
      ...(action.itemId ? { itemId: action.itemId } : {}),
      ...(action.networkId ? { networkId: action.networkId } : {}),
      addonKey: INTERCONNECT_ADDON_KEY,
      moduleKey: INTERCONNECT_MODULE_KEY,
      action: action.action,
      resourceType: action.resourceType,
      resourceId: action.resourceId,
      ...(action.status ? { status: action.status } : {}),
    };

    await this.auditLog.log({
      process: `interconnect.${action.resourceType}.${action.action}`,
      level: action.status === 'failed' ? 'warn' : 'info',
      message: `Interconnect: ${action.action} ${action.resourceType} ${action.resourceId}`,
      userId: ownerUserId,
      correlationId: `interconnect:${action.networkId ?? action.itemId ?? action.resourceId}`,
      context: {
        ...event,
        ...(action.context ?? {}),
        actorUserId: options.actorUserId ?? options.userId ?? null,
        asAdmin: !!options.asAdmin,
      },
    });
    this.events.publish('addon.action_performed', event, ownerUserId);
  }
}
