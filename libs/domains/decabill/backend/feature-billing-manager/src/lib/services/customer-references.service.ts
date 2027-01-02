import {
  changedNotificationRoutingGroups,
  normalizeNotificationRoute,
  type NotificationRoute,
  NotificationRoutingGroup,
} from '@decabill/notifications-api';
import { AUDIT_LOGS, type AuditLogsApi } from '@decabill/platform-api';
import { getRequiredTenantId } from '@forepath/decabill/backend/util-tenant-query';
import { UsersRepository } from '@forepath/identity/backend';
import { isUniqueConstraintViolation } from '@forepath/shared/backend/util-database';
import {
  Inject,
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { DataSource, In } from 'typeorm';

import {
  CUSTOMER_REFERENCE_KINDS,
  CUSTOMER_REFERENCE_MAX_PER_CUSTOMER,
  CustomerReferenceKind,
  ReferenceDocumentOwner,
} from '../constants/customer-reference.constants';
import type {
  CreateCustomerReferenceDto,
  CustomerReferenceListResponseDto,
  CustomerReferenceResponseDto,
  UpdateCustomerReferenceDto,
} from '../dto/customer-reference.dto';
import { CustomerReferenceEntity } from '../entities/customer-reference.entity';
import { ReferenceDocumentEntity } from '../entities/reference-document.entity';
import { ProfilesEmailsService } from '../notifications/profiles/profiles-emails.service';
import { ProfilesEventsService } from '../notifications/profiles/profiles-events.service';
import {
  CUSTOMER_REFERENCE_COLUMN_BY_KIND,
  type CustomerReferenceSnapshot,
  customerReferenceEntries,
  mapReferenceDocument,
  normalizeCustomerReference,
  normalizeCustomerReferenceDate,
} from '../utils/customer-reference.utils';
import { parseNotificationRouteInput } from '../utils/notification-routing.utils';

/** Who changes a reference: the customer themselves or an admin / manager acting for them. */
export interface CustomerReferenceActor {
  userId?: string | null;
  isAdmin: boolean;
}

const MAX_LIST_LIMIT = 200;

/**
 * Registry of customer references ("your reference"): purchase orders, contracts, projects and buyer references of a
 * customer, reusable on later orders and backed by uploaded documents. Business documents keep their own snapshot of
 * the values; this service never rewrites them.
 */
@Injectable()
export class CustomerReferencesService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly usersRepository: UsersRepository,
    @Inject(AUDIT_LOGS) private readonly auditLog: AuditLogsApi,
    @Optional() private readonly publisher?: ProfilesEventsService,
    @Optional() private readonly billingEmailPublisher?: ProfilesEmailsService,
  ) {}

  /** Admin routes: the customer must belong to the current tenant. */
  async assertCustomerInTenant(userId: string): Promise<void> {
    if (!(await this.usersRepository.findByIdForTenant(userId))) {
      throw new NotFoundException('User not found');
    }
  }

  /** Admin routes by registry id: the owning customer of an entry of the current tenant. */
  async ownerOf(id: string): Promise<string> {
    const entity = await this.dataSource
      .getRepository(CustomerReferenceEntity)
      .findOne({ where: { id, tenantId: getRequiredTenantId() } });

    if (!entity) {
      throw new NotFoundException('Reference not found');
    }

    return entity.userId;
  }

  async list(
    userId: string,
    options: { kind?: string; search?: string; limit?: number; offset?: number } = {},
  ): Promise<CustomerReferenceListResponseDto> {
    const tenantId = getRequiredTenantId();
    const qb = this.dataSource
      .getRepository(CustomerReferenceEntity)
      .createQueryBuilder('ref')
      .where('ref.tenant_id = :tenantId AND ref.user_id = :userId', { tenantId, userId });

    if (options.kind) {
      if (!CUSTOMER_REFERENCE_KINDS.includes(options.kind as CustomerReferenceKind)) {
        throw new BadRequestException('Unknown reference kind');
      }

      qb.andWhere('ref.kind = :kind', { kind: options.kind });
    }

    const search = options.search?.trim();

    if (search) {
      qb.andWhere(`(ref.value ILIKE :search ESCAPE '\\' OR ref.label ILIKE :search ESCAPE '\\')`, {
        search: `%${search.slice(0, 100).replace(/[%_\\]/g, '\\$&')}%`,
      });
    }

    const limit = Math.min(Math.max(options.limit ?? 50, 1), MAX_LIST_LIMIT);
    const offset = Math.max(options.offset ?? 0, 0);
    const [rows, total] = await qb
      .orderBy('ref.updated_at', 'DESC')
      .addOrderBy('ref.id', 'ASC')
      .take(limit)
      .skip(offset)
      .getManyAndCount();

    return { items: await this.toResponses(rows), total };
  }

  async get(userId: string, id: string): Promise<CustomerReferenceResponseDto> {
    const [response] = await this.toResponses([await this.findOwned(userId, id)]);

    return response;
  }

  /** Registers a reference; a known kind + value (case-insensitive) returns the existing entry (dates / label filled). */
  async create(
    userId: string,
    dto: CreateCustomerReferenceDto,
    actor: CustomerReferenceActor,
  ): Promise<CustomerReferenceResponseDto> {
    const value = normalizeCustomerReference(dto.value);

    if (!value) {
      throw new BadRequestException('A reference value is required');
    }

    const before = dto.notificationRoute !== undefined ? await this.findByValue(userId, dto.kind, value) : null;
    const entity = await this.getOrCreate(userId, dto.kind, value, actor, {
      issuedOn: normalizeCustomerReferenceDate(dto.issuedOn),
      validUntil: normalizeCustomerReferenceDate(dto.validUntil),
      label: dto.label?.trim() || null,
      ...(dto.notificationRoute !== undefined
        ? { notificationRoute: parseNotificationRouteInput(dto.notificationRoute) }
        : {}),
    });

    if (dto.notificationRoute !== undefined) {
      const previousRoute = before?.notificationRoute ?? null;
      const nextRoute = entity.notificationRoute ?? null;

      if (Boolean(previousRoute?.email) !== Boolean(nextRoute?.email)) {
        // Contact data stays out of the audit log: only whether a route is set.
        await this.auditLog.log({
          process: 'customer_reference.update',
          level: 'info',
          message: `Set the notification route of a ${entity.kind} reference`,
          userId,
          context: {
            customerReferenceId: entity.id,
            actorUserId: actor.userId ?? null,
            byAdmin: actor.isAdmin,
            changes: { notificationRoute: { from: Boolean(previousRoute?.email), to: Boolean(nextRoute?.email) } },
          },
        });
      }

      await this.notifyRouteChange(entity, previousRoute, nextRoute);
    }

    return await this.get(userId, entity.id);
  }

  async update(
    userId: string,
    id: string,
    dto: UpdateCustomerReferenceDto,
    actor: CustomerReferenceActor,
  ): Promise<CustomerReferenceResponseDto> {
    const entity = await this.findOwned(userId, id);
    const changes: Partial<CustomerReferenceEntity> = {};

    if (dto.issuedOn !== undefined) {
      changes.issuedOn = normalizeCustomerReferenceDate(dto.issuedOn);
    }

    if (dto.validUntil !== undefined) {
      changes.validUntil = normalizeCustomerReferenceDate(dto.validUntil);
    }

    if (dto.label !== undefined) {
      changes.label = dto.label?.trim() || null;
    }

    if (dto.notificationRoute !== undefined) {
      changes.notificationRoute = parseNotificationRouteInput(dto.notificationRoute);
    }

    if (Object.keys(changes).length > 0) {
      await this.dataSource.getRepository(CustomerReferenceEntity).update({ id: entity.id }, changes);
      await this.auditLog.log({
        process: 'customer_reference.update',
        level: 'info',
        message: `Updated ${entity.kind} reference`,
        userId,
        context: {
          customerReferenceId: entity.id,
          actorUserId: actor.userId ?? null,
          byAdmin: actor.isAdmin,
          changes: {
            issuedOn: { from: entity.issuedOn ?? null, to: changes.issuedOn },
            validUntil: { from: entity.validUntil ?? null, to: changes.validUntil },
            label: { from: entity.label ?? null, to: changes.label },
            // Contact data stays out of the audit log: only whether a route is set.
            ...(changes.notificationRoute !== undefined
              ? {
                  notificationRoute: {
                    from: Boolean(entity.notificationRoute?.email),
                    to: Boolean(changes.notificationRoute?.email),
                  },
                }
              : {}),
          },
        },
      });
      this.publish('customer_reference.updated', { ...entity, ...changes });

      if (changes.notificationRoute !== undefined) {
        await this.notifyRouteChange(entity, entity.notificationRoute, changes.notificationRoute);
      }
    }

    return await this.get(userId, entity.id);
  }

  /** Deletes an unused reference and its documents; references of final documents stay (archive). */
  async delete(userId: string, id: string, actor: CustomerReferenceActor): Promise<void> {
    const entity = await this.findOwned(userId, id);

    if (await this.isInUse(entity)) {
      throw new ConflictException('The reference is used by an order or invoice and cannot be deleted');
    }

    await this.dataSource.transaction(async (manager) => {
      await manager.getRepository(ReferenceDocumentEntity).delete({
        ownerType: ReferenceDocumentOwner.CUSTOMER_REFERENCE,
        ownerId: entity.id,
      });
      await manager.getRepository(CustomerReferenceEntity).delete({ id: entity.id });
    });
    await this.auditLog.log({
      process: 'customer_reference.delete',
      level: 'info',
      message: `Deleted ${entity.kind} reference`,
      userId,
      context: {
        customerReferenceId: entity.id,
        kind: entity.kind,
        value: entity.value,
        actorUserId: actor.userId ?? null,
        byAdmin: actor.isAdmin,
      },
    });
    this.publish('customer_reference.deleted', entity);
  }

  /**
   * Registers every reference of a document snapshot (implicit get-or-create). Best effort for the registry only:
   * the document keeps its snapshot even if registering fails.
   */
  async registerSnapshot(
    userId: string,
    snapshot: CustomerReferenceSnapshot | null | undefined,
    actor: CustomerReferenceActor,
  ): Promise<void> {
    for (const entry of customerReferenceEntries(snapshot)) {
      await this.getOrCreate(userId, entry.kind, entry.value, actor, { issuedOn: entry.issuedOn });
    }
  }

  /** Registry entries (with documents) matching the references of a document snapshot. */
  async findForSnapshot(
    userId: string,
    snapshot: CustomerReferenceSnapshot | null | undefined,
  ): Promise<CustomerReferenceResponseDto[]> {
    const entries = customerReferenceEntries(snapshot);

    if (entries.length === 0) {
      return [];
    }

    const tenantId = getRequiredTenantId();
    const qb = this.dataSource
      .getRepository(CustomerReferenceEntity)
      .createQueryBuilder('ref')
      .where('ref.tenant_id = :tenantId AND ref.user_id = :userId', { tenantId, userId });

    qb.andWhere(
      `(${entries.map((_, index) => `(ref.kind = :kind${index} AND lower(ref.value) = lower(:value${index}))`).join(' OR ')})`,
      Object.fromEntries(
        entries.flatMap((entry, index) => [
          [`kind${index}`, entry.kind],
          [`value${index}`, entry.value],
        ]),
      ),
    );

    return await this.toResponses(await qb.getMany());
  }

  /**
   * The customer's archived reference documents of a document's references (e.g. the signed purchase order) as
   * e-invoice supporting document references (BG-24: id and file name, never embedded). Best effort: empty on errors.
   */
  async supportingDocumentsFor(
    document: CustomerReferenceSnapshot & { userId: string },
  ): Promise<Array<{ id: string; description: string }>> {
    try {
      return (await this.findForSnapshot(document.userId, document))
        .flatMap((reference) => reference.documents)
        .slice(0, 10)
        .map((file) => ({ id: file.id, description: file.fileName }));
    } catch {
      return [];
    }
  }

  /** The reference (by registry id) is used by a final business document of its customer. */
  async isInUse(entity: Pick<CustomerReferenceEntity, 'userId' | 'kind' | 'value'>): Promise<boolean> {
    return (await this.usedValues(entity.userId, [entity])).has(this.useKey(entity.kind, entity.value));
  }

  /**
   * Orders of customers who require an order reference on every order (profile setting): throws when neither the
   * order nor the profile's standing order reference carries one.
   */
  async assertOrderReferenceForCustomer(
    userId: string,
    snapshot: CustomerReferenceSnapshot | null | undefined,
  ): Promise<void> {
    if (normalizeCustomerReference(snapshot?.customerOrderReference)) {
      return;
    }

    const rows: Array<{ required: boolean; standing: string | null }> = await this.dataSource.query(
      `SELECT order_reference_required AS required, standing_order_reference AS standing
         FROM billing_customer_profiles WHERE user_id = $1`,
      [userId],
    );

    if (rows[0]?.required && !normalizeCustomerReference(rows[0].standing)) {
      throw new BadRequestException('An order reference (your purchase order number) is required for this order');
    }
  }

  private async getOrCreate(
    userId: string,
    kind: CustomerReferenceKind,
    value: string,
    actor: CustomerReferenceActor,
    details: {
      issuedOn?: string | null;
      validUntil?: string | null;
      label?: string | null;
      notificationRoute?: NotificationRoute | null;
    } = {},
  ): Promise<CustomerReferenceEntity> {
    const repository = this.dataSource.getRepository(CustomerReferenceEntity);
    const tenantId = getRequiredTenantId();
    const existing = await this.findByValue(userId, kind, value);

    if (existing) {
      const fill: Partial<CustomerReferenceEntity> = {};

      if (!existing.issuedOn && details.issuedOn) {
        fill.issuedOn = details.issuedOn;
      }

      if (!existing.validUntil && details.validUntil) {
        fill.validUntil = details.validUntil;
      }

      if (!existing.label && details.label) {
        fill.label = details.label;
      }

      if (!existing.notificationRoute?.email && details.notificationRoute) {
        fill.notificationRoute = details.notificationRoute;
      }

      if (Object.keys(fill).length > 0) {
        await repository.update({ id: existing.id }, fill);
        Object.assign(existing, fill);
      }

      return existing;
    }

    const count = await repository.count({ where: { tenantId, userId } });

    if (count >= CUSTOMER_REFERENCE_MAX_PER_CUSTOMER) {
      throw new BadRequestException(`At most ${CUSTOMER_REFERENCE_MAX_PER_CUSTOMER} references per customer`);
    }

    try {
      const created = await repository.save(
        repository.create({
          tenantId,
          userId,
          kind,
          value,
          issuedOn: details.issuedOn ?? null,
          validUntil: details.validUntil ?? null,
          label: details.label ?? null,
          notificationRoute: details.notificationRoute ?? null,
          createdByUserId: actor.userId ?? null,
          createdByAdmin: actor.isAdmin,
        }),
      );

      await this.auditLog.log({
        process: 'customer_reference.create',
        level: 'info',
        message: `Registered ${kind} reference`,
        userId,
        context: {
          customerReferenceId: created.id,
          kind,
          value,
          actorUserId: actor.userId ?? null,
          byAdmin: actor.isAdmin,
        },
      });
      this.publish('customer_reference.created', created);

      return created;
    } catch (error) {
      // A concurrent registration of the same value won the unique index: use its row.
      if (isUniqueConstraintViolation(error)) {
        const raced = await this.findByValue(userId, kind, value);

        if (raced) {
          return raced;
        }
      }

      throw error;
    }
  }

  private async findByValue(
    userId: string,
    kind: CustomerReferenceKind,
    value: string,
  ): Promise<CustomerReferenceEntity | null> {
    return await this.dataSource
      .getRepository(CustomerReferenceEntity)
      .createQueryBuilder('ref')
      .where('ref.tenant_id = :tenantId AND ref.user_id = :userId AND ref.kind = :kind', {
        tenantId: getRequiredTenantId(),
        userId,
        kind,
      })
      .andWhere('lower(ref.value) = lower(:value)', { value })
      .getOne();
  }

  private async findOwned(userId: string, id: string): Promise<CustomerReferenceEntity> {
    const entity = await this.dataSource
      .getRepository(CustomerReferenceEntity)
      .findOne({ where: { id, userId, tenantId: getRequiredTenantId() } });

    if (!entity) {
      throw new NotFoundException('Reference not found');
    }

    return entity;
  }

  private useKey(kind: string, value: string): string {
    return `${kind}\u0000${value.toLocaleLowerCase('en')}`;
  }

  /**
   * (kind, value) keys of the given references used by final documents of the customer: accepted offers,
   * subscriptions, projects, article orders and issued invoices.
   */
  private async usedValues(
    userId: string,
    references: Array<Pick<CustomerReferenceEntity, 'kind' | 'value'>>,
  ): Promise<Set<string>> {
    const used = new Set<string>();

    if (references.length === 0) {
      return used;
    }

    const sources: Array<{ table: string; condition: string }> = [
      { table: 'billing_offers', condition: `status = 'accepted'` },
      { table: 'billing_invoices', condition: `status <> 'draft'` },
      { table: 'billing_subscriptions', condition: 'TRUE' },
      { table: 'billing_projects', condition: 'TRUE' },
      { table: 'billing_article_orders', condition: 'TRUE' },
    ];

    for (const kind of CUSTOMER_REFERENCE_KINDS) {
      const values = references.filter((ref) => ref.kind === kind).map((ref) => ref.value.toLocaleLowerCase('en'));

      if (values.length === 0) {
        continue;
      }

      const column = CUSTOMER_REFERENCE_COLUMN_BY_KIND[kind];
      const rows: Array<{ value: string }> = await this.dataSource.query(
        sources
          .map(
            (source) =>
              `SELECT DISTINCT lower(${column}) AS value FROM ${source.table}
               WHERE user_id = $1 AND ${source.condition} AND lower(${column}) = ANY($2::text[])`,
          )
          .join(' UNION '),
        [userId, values],
      );

      for (const row of rows) {
        used.add(this.useKey(kind, row.value));
      }
    }

    return used;
  }

  private async toResponses(rows: CustomerReferenceEntity[]): Promise<CustomerReferenceResponseDto[]> {
    if (rows.length === 0) {
      return [];
    }

    const documents = await this.dataSource.getRepository(ReferenceDocumentEntity).find({
      where: { ownerType: ReferenceDocumentOwner.CUSTOMER_REFERENCE, ownerId: In(rows.map((row) => row.id)) },
      order: { createdAt: 'ASC' },
    });
    const usedByUser = new Map<string, Set<string>>();

    for (const userId of new Set(rows.map((row) => row.userId))) {
      usedByUser.set(
        userId,
        await this.usedValues(
          userId,
          rows.filter((row) => row.userId === userId),
        ),
      );
    }

    return rows.map((row) => {
      const inUse = usedByUser.get(row.userId)?.has(this.useKey(row.kind, row.value)) ?? false;

      return {
        id: row.id,
        userId: row.userId,
        kind: row.kind,
        value: row.value,
        issuedOn: row.issuedOn ?? null,
        validUntil: row.validUntil ?? null,
        label: row.label ?? null,
        notificationRoute: normalizeNotificationRoute(row.notificationRoute),
        createdByAdmin: row.createdByAdmin,
        inUse,
        documents: documents
          .filter((document) => document.ownerId === row.id)
          .map((document) => mapReferenceDocument(document, !inUse)),
        createdAt: row.createdAt,
        updatedAt: row.updatedAt,
      };
    });
  }

  /**
   * Security notice when the invoice email route of a reference changed (it redirects invoices and payment emails
   * like the profile routing does): to the profile email, never to a routed address. Best effort.
   */
  private async notifyRouteChange(
    entity: Pick<CustomerReferenceEntity, 'userId' | 'value'>,
    previous: NotificationRoute | null | undefined,
    next: NotificationRoute | null | undefined,
  ): Promise<void> {
    const changed =
      changedNotificationRoutingGroups(
        { [NotificationRoutingGroup.INVOICING]: normalizeNotificationRoute(previous) ?? undefined },
        { [NotificationRoutingGroup.INVOICING]: normalizeNotificationRoute(next) ?? undefined },
      ).length > 0;

    if (!changed || !this.billingEmailPublisher) {
      return;
    }

    try {
      await this.billingEmailPublisher.publishNotificationRoutingChanged(
        entity.userId,
        [NotificationRoutingGroup.INVOICING, NotificationRoutingGroup.PAYMENTS],
        null,
        entity.value,
      );
    } catch {
      // The route itself is saved; the notice is best effort.
    }
  }

  private publish(
    type: 'customer_reference.created' | 'customer_reference.updated' | 'customer_reference.deleted',
    entity: CustomerReferenceEntity,
  ): void {
    try {
      this.publisher?.publish(type, {
        customerReference: {
          id: entity.id,
          userId: entity.userId,
          kind: entity.kind,
          value: entity.value,
          issuedOn: entity.issuedOn ?? null,
          validUntil: entity.validUntil ?? null,
          createdByAdmin: entity.createdByAdmin,
        },
      });
    } catch {
      // Webhooks are best effort.
    }
  }
}
