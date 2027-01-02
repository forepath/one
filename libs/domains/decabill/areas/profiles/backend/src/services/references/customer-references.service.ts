import {
  CUSTOMER_REFERENCE_KINDS,
  type CustomerReferenceActor,
  customerReferenceEntries,
  type CustomerReferenceItem,
  type CustomerReferenceKind,
  type CustomerReferenceList,
  type CustomerReferencesApi,
  type CustomerReferenceSnapshot,
  type CustomerReferenceValue,
  normalizeCustomerReference,
  normalizeCustomerReferenceDate,
  REFERENCE_FILES,
  type ReferenceFilesApi,
} from '@decabill/profiles-api';
import { USERS, type UsersApi } from '@forepath/decabill/backend/util-contributor-host';
import { BadRequestException, ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { EntityManager } from 'typeorm';

import type { CreateCustomerReferenceDto, UpdateCustomerReferenceDto } from '../../dto/customer-reference.dto';
import { CustomerProfilesRepository } from '../../repositories/customer-profiles.repository';
import { CustomerReferencesRepository } from '../../repositories/customer-references.repository';
import type { ReferenceDetails } from '../../types/reference-details.types';
import { parseNotificationRouteInput } from '../../utils/notification-routing-input.utils';
import { referenceKey, toAuditedChanges } from '../../utils/reference-details.utils';
import { ProfileContributionsService } from '../profile-contributions.service';
import { RoutingChangeNoticesService } from '../routing-change-notices.service';

import { ReferenceAnswersService } from './reference-answers.service';
import { ReferenceRegistryService } from './reference-registry.service';

const MAX_LIST_LIMIT = 200;
const MAX_SUPPORTING_DOCUMENTS = 10;

/**
 * References that customers use again ("your reference"): orders, contracts, projects and buyer references. Documents
 * keep the values that they were written with, so nothing here changes them.
 */
@Injectable()
export class CustomerReferencesService implements CustomerReferencesApi {
  constructor(
    private readonly references: CustomerReferencesRepository,
    private readonly profiles: CustomerProfilesRepository,
    private readonly registry: ReferenceRegistryService,
    private readonly answers: ReferenceAnswersService,
    private readonly contributions: ProfileContributionsService,
    private readonly routingNotices: RoutingChangeNoticesService,
    @Inject(USERS) private readonly users: UsersApi,
    @Inject(REFERENCE_FILES) private readonly files: ReferenceFilesApi<EntityManager>,
  ) {}

  /** Staff only reaches customers of its own tenant. */
  async assertCustomerInTenant(userId: string): Promise<void> {
    if (!(await this.users.findByIdForTenant(userId))) throw new NotFoundException('User not found');
  }

  async getOwnerId(id: string): Promise<string> {
    return (await this.references.getById(id)).userId;
  }

  async list(
    userId: string,
    { kind, search, limit = 50, offset = 0 }: { kind?: string; search?: string; limit?: number; offset?: number } = {},
  ): Promise<CustomerReferenceList<Date>> {
    if (kind && !CUSTOMER_REFERENCE_KINDS.includes(kind as CustomerReferenceKind)) {
      throw new BadRequestException('Unknown reference kind');
    }

    const [rows, total] = await this.references.listPage(userId, {
      kind: (kind as CustomerReferenceKind) || undefined,
      search: search?.trim(),
      limit: Math.min(Math.max(limit, 1), MAX_LIST_LIMIT),
      offset: Math.max(offset, 0),
    });

    return { items: await this.answers.toItems(rows), total };
  }

  async get(userId: string, id: string): Promise<CustomerReferenceItem<Date>> {
    const [item] = await this.answers.toItems([await this.references.getOfCustomer(userId, id)]);

    return item;
  }

  /** A known value returns the reference that is there, with the details that it did not have yet. */
  async create(
    userId: string,
    dto: CreateCustomerReferenceDto,
    actor: CustomerReferenceActor,
  ): Promise<CustomerReferenceItem<Date>> {
    const value = normalizeCustomerReference(dto.value);

    if (!value) throw new BadRequestException('A reference value is required');

    const hasRoute = dto.notificationRoute !== undefined;
    const before = hasRoute ? await this.references.findByValue(userId, dto.kind, value) : null;
    const reference = await this.registry.getOrCreate(userId, { kind: dto.kind, value }, actor, {
      issuedOn: normalizeCustomerReferenceDate(dto.issuedOn),
      validUntil: normalizeCustomerReferenceDate(dto.validUntil),
      label: dto.label?.trim() || null,
      ...(hasRoute ? { notificationRoute: parseNotificationRouteInput(dto.notificationRoute) } : {}),
    });

    if (hasRoute) {
      const from = Boolean(before?.notificationRoute?.email);
      const to = Boolean(reference.notificationRoute?.email);

      if (from !== to) {
        const message = `Set the notification route of a ${reference.kind} reference`;

        await this.registry.audit('update', message, reference, actor, {
          changes: { notificationRoute: { from, to } },
        });
      }

      await this.routingNotices.announceReference(reference, before?.notificationRoute, reference.notificationRoute);
    }

    return await this.get(userId, reference.id);
  }

  async update(
    userId: string,
    id: string,
    dto: UpdateCustomerReferenceDto,
    actor: CustomerReferenceActor,
  ): Promise<CustomerReferenceItem<Date>> {
    const reference = await this.references.getOfCustomer(userId, id);
    const changes = this.toChanges(dto);

    if (Object.keys(changes).length > 0) {
      await this.references.update(reference.id, changes);
      await this.registry.audit('update', `Updated ${reference.kind} reference`, reference, actor, {
        changes: toAuditedChanges(reference, changes),
      });
      this.registry.publish('updated', { ...reference, ...changes });

      if (changes.notificationRoute !== undefined) {
        await this.routingNotices.announceReference(reference, reference.notificationRoute, changes.notificationRoute);
      }
    }

    return await this.get(userId, reference.id);
  }

  /** With its files. References of final documents stay, because those are archived. */
  async delete(userId: string, id: string, actor: CustomerReferenceActor): Promise<void> {
    const reference = await this.references.getOfCustomer(userId, id);

    if (await this.isInUse(reference)) {
      throw new ConflictException('The reference is used by an order or invoice and cannot be deleted');
    }

    await this.references.delete(reference.id, async (manager) => await this.files.deleteFiles(reference.id, manager));
    await this.registry.audit('delete', `Deleted ${reference.kind} reference`, reference, actor, {
      kind: reference.kind,
      value: reference.value,
    });
    this.registry.publish('deleted', reference);
  }

  async registerSnapshot(
    userId: string,
    snapshot: CustomerReferenceSnapshot | null | undefined,
    actor: CustomerReferenceActor,
  ): Promise<void> {
    for (const { kind, value, issuedOn } of customerReferenceEntries(snapshot)) {
      await this.registry.getOrCreate(userId, { kind, value }, actor, { issuedOn });
    }
  }

  async supportingDocumentsFor(
    document: CustomerReferenceSnapshot & { userId: string },
  ): Promise<{ id: string; description: string }[]> {
    try {
      const rows = await this.references.listByValues(document.userId, customerReferenceEntries(document));
      const references = await this.answers.toItems(rows);

      return references
        .flatMap(({ documents }) => documents)
        .slice(0, MAX_SUPPORTING_DOCUMENTS)
        .map(({ id, fileName }) => ({ id, description: fileName }));
    } catch {
      // The invoice is complete without them.
      return [];
    }
  }

  async isInUse(reference: CustomerReferenceValue & { userId: string }): Promise<boolean> {
    const used = await this.contributions.listUsedReferences(reference.userId, [reference]);

    return used.some((found) => referenceKey(found) === referenceKey(reference));
  }

  async assertOrderReferenceForCustomer(
    userId: string,
    snapshot: CustomerReferenceSnapshot | null | undefined,
  ): Promise<void> {
    if (normalizeCustomerReference(snapshot?.customerOrderReference)) return;

    const rule = await this.profiles.findOrderReferenceRule(userId);

    if (rule?.required && !normalizeCustomerReference(rule.standing)) {
      throw new BadRequestException('An order reference (your purchase order number) is required for this order');
    }
  }

  private toChanges(dto: UpdateCustomerReferenceDto): ReferenceDetails {
    return {
      ...(dto.issuedOn !== undefined ? { issuedOn: normalizeCustomerReferenceDate(dto.issuedOn) } : {}),
      ...(dto.validUntil !== undefined ? { validUntil: normalizeCustomerReferenceDate(dto.validUntil) } : {}),
      ...(dto.label !== undefined ? { label: dto.label?.trim() || null } : {}),
      ...(dto.notificationRoute !== undefined
        ? { notificationRoute: parseNotificationRouteInput(dto.notificationRoute) }
        : {}),
    };
  }
}
