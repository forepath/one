import { AUDIT_LOGS, type AuditLogsApi } from '@decabill/platform-api';
import {
  CUSTOMER_REFERENCE_MAX_PER_CUSTOMER,
  type CustomerReferenceActor,
  type CustomerReferenceValue,
} from '@decabill/profiles-api';
import { EVENTS, type EventsApi } from '@forepath/decabill/backend/util-contributor-host';
import { isUniqueConstraintViolation } from '@forepath/shared/backend/util-database';
import { LiveService } from '@forepath/shared/backend/util-live';
import { BadRequestException, Inject, Injectable } from '@nestjs/common';

import { REFERENCES_LIVE } from '../../constants/profiles-live.constants';
import type { CustomerReferenceEntity } from '../../entities/customer-reference.entity';
import { CustomerReferencesRepository } from '../../repositories/customer-references.repository';
import type { ReferenceDetails } from '../../types/reference-details.types';
import { listMissingDetails } from '../../utils/reference-details.utils';

/** Adds references that are not there yet, and records every change. */
@Injectable()
export class ReferenceRegistryService {
  constructor(
    private readonly references: CustomerReferencesRepository,
    @Inject(AUDIT_LOGS) private readonly auditLog: AuditLogsApi,
    @Inject(EVENTS) private readonly events: EventsApi,
    private readonly live: LiveService,
  ) {}

  /** A known reference only gets the details that it does not have yet. */
  async getOrCreate(
    userId: string,
    reference: CustomerReferenceValue,
    actor: CustomerReferenceActor,
    details: ReferenceDetails = {},
  ): Promise<CustomerReferenceEntity> {
    const existing = await this.references.findByValue(userId, reference.kind, reference.value);

    if (!existing) return await this.create(userId, reference, actor, details);

    const missing = listMissingDetails(existing, details);

    if (Object.keys(missing).length > 0) {
      await this.references.update(existing.id, missing);
      this.notice('updated', existing);
    }

    return Object.assign(existing, missing);
  }

  async audit(
    action: 'create' | 'update' | 'delete',
    message: string,
    reference: CustomerReferenceEntity,
    actor: CustomerReferenceActor,
    context: Record<string, unknown>,
  ): Promise<void> {
    await this.auditLog.log({
      process: `customer_reference.${action}`,
      level: 'info',
      message,
      userId: reference.userId,
      context: {
        customerReferenceId: reference.id,
        ...context,
        actorUserId: actor.userId ?? null,
        byAdmin: actor.isAdmin,
      },
    });
  }

  publish(change: 'created' | 'updated' | 'deleted', reference: CustomerReferenceEntity): void {
    this.notice(change, reference);

    try {
      this.events.publish(`customer_reference.${change}`, {
        customerReference: {
          id: reference.id,
          userId: reference.userId,
          kind: reference.kind,
          value: reference.value,
          issuedOn: reference.issuedOn ?? null,
          validUntil: reference.validUntil ?? null,
          createdByAdmin: reference.createdByAdmin,
        },
      });
    } catch {
      // The reference itself is stored.
    }
  }

  /** Names the customer, because changes by query do not know it and a deleted reference has none. */
  private notice(action: 'created' | 'updated' | 'deleted', { id, userId }: CustomerReferenceEntity): void {
    this.live.changed(REFERENCES_LIVE, { id, action, userIds: [userId] });
  }

  private async create(
    userId: string,
    { kind, value }: CustomerReferenceValue,
    actor: CustomerReferenceActor,
    details: ReferenceDetails,
  ): Promise<CustomerReferenceEntity> {
    if ((await this.references.countOfCustomer(userId)) >= CUSTOMER_REFERENCE_MAX_PER_CUSTOMER) {
      throw new BadRequestException(`At most ${CUSTOMER_REFERENCE_MAX_PER_CUSTOMER} references per customer`);
    }

    try {
      const created = await this.references.create({
        userId,
        kind,
        value,
        issuedOn: details.issuedOn ?? null,
        validUntil: details.validUntil ?? null,
        label: details.label ?? null,
        notificationRoute: details.notificationRoute ?? null,
        createdByUserId: actor.userId ?? null,
        createdByAdmin: actor.isAdmin,
      });

      await this.audit('create', `Registered ${kind} reference`, created, actor, { kind, value });
      this.publish('created', created);

      return created;
    } catch (error) {
      // Somebody else added it at the same time.
      const raced = isUniqueConstraintViolation(error) ? await this.references.findByValue(userId, kind, value) : null;

      if (!raced) throw error;

      return raced;
    }
  }
}
