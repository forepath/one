import { getRequiredTenantId } from '@forepath/decabill/backend/util-tenant-query';
import { UsersRepository } from '@forepath/identity/backend';
import { isUniqueConstraintViolation } from '@forepath/shared/backend/util-database';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { DataSource, In, IsNull, Not, type EntityManager } from 'typeorm';

import type { ProviderEnvDefaultField } from '../../dto/provider-detail.dto';
import { ServicePlanEntity } from '../../entities/service-plan.entity';
import { ServiceTypeEntity } from '../../entities/service-type.entity';
import { SubscriptionItemEntity } from '../../entities/subscription-item.entity';
import { SubscriptionStatus } from '../../entities/subscription.entity';
import { BillingNotificationPublisher } from '../../notifications/billing-notification.publisher';
import { BillingAuditLogService } from '../../services/billing-audit-log.service';
import { ProviderModuleRegistryService } from '../../services/provider-module-registry.service';
import { ProviderRegistryService } from '../../services/provider-registry.service';
import { ProvisioningDispatchService } from '../../services/provisioning-dispatch.service';
import { getProviderEnvDefaultFields, getProvisioningCredentials } from '../../utils/provider-env-defaults.utils';
import { resolveServiceTypeAllowedProviders } from '../../utils/provider-selection.utils';
import { providerKindOf } from '../../utils/service-kind.utils';
import {
  CUSTOMER_CLOUD_ACCOUNTS_MAX_PER_CUSTOMER,
  CUSTOMER_CLOUD_CREDENTIAL_MAX_LENGTH,
  CustomerCloudAccountMode,
  CustomerCloudAccountStatus,
  CustomerCloudVerificationError,
} from '../constants/customer-cloud.constants';
import type {
  CreateCustomerCloudAccountDto,
  CustomerCloudAccountChoiceDto,
  CustomerCloudAccountListResponseDto,
  CustomerCloudAccountOptionsResponseDto,
  CustomerCloudAccountResponseDto,
  CustomerCloudAccountServiceDto,
  CustomerCloudProviderOptionDto,
  CustomerCloudServiceTypeOptionDto,
  UpdateCustomerCloudAccountDto,
} from '../dto/customer-cloud-account.dto';
import {
  CustomerCloudAccountEntity,
  CustomerCloudAccountServiceTypeEntity,
} from '../entities/customer-cloud-account.entity';
import { customerAccountLocked } from '../utils/customer-account-lock.utils';
import { outboundAddresses } from '../utils/outbound-addresses.utils';

import { CustomerCloudAccountNoticesService } from './customer-cloud-account-notices.service';
import { CustomerCloudCredentialsService } from './customer-cloud-credentials.service';

/** Who changes an account: the customer or an admin / manager acting for them. */
export interface CustomerCloudAccountActor {
  userId?: string | null;
  isAdmin: boolean;
}

const MAX_LIST_LIMIT = 200;
/** Re-verification after an operational failure at most once per account and window. */
const REVERIFY_AFTER_FAILURE_WINDOW_MS = 10 * 60 * 1000;
/** Subscription states whose services still run (block deletion, count as active). */
const ENDED_SUBSCRIPTION_STATUSES = [SubscriptionStatus.CANCELED];

/**
 * Customer cloud accounts: CRUD (customer self-service, admin read + lock), credential verification (on create,
 * on rotation and on demand), the rotation project check (running servers must stay visible with new credentials)
 * and the account choice of orders. Credentials are write-only: responses carry `credentialsConfigured` booleans.
 */
@Injectable()
export class CustomerCloudAccountsService {
  private readonly logger = new Logger(CustomerCloudAccountsService.name);
  private readonly lastReverifyAt = new Map<string, number>();

  constructor(
    private readonly dataSource: DataSource,
    private readonly usersRepository: UsersRepository,
    private readonly auditLog: BillingAuditLogService,
    private readonly providerRegistry: ProviderRegistryService,
    private readonly providerModules: ProviderModuleRegistryService,
    private readonly provisioningDispatch: ProvisioningDispatchService,
    private readonly credentials: CustomerCloudCredentialsService,
    @Optional() private readonly publisher?: BillingNotificationPublisher,
    @Optional() private readonly notices?: CustomerCloudAccountNoticesService,
  ) {}

  // --- catalog ----------------------------------------------------------------------------------------------------

  /** Providers customers can add accounts for (metadata flag + verification hook + provisioning). */
  supportedProviders(): CustomerCloudProviderOptionDto[] {
    return this.providerRegistry
      .getProviders()
      .filter((provider) => this.providerSupported(provider.id))
      .map((provider) => ({
        id: provider.id,
        displayName: provider.displayName,
        serviceKind: provider.serviceKind ?? 'server',
        credentialFields: this.credentialFields(provider.id),
      }));
  }

  providerSupported(providerId: string): boolean {
    const detail = this.providerRegistry.getProvider(providerId);
    const module = this.providerModules.get(providerId);

    return (
      detail?.supportsCustomerCloudAccounts === true &&
      typeof module?.verifyCredentials === 'function' &&
      (typeof module?.provision === 'function' || !!module?.domains) &&
      this.credentialFields(providerId).length > 0
    );
  }

  /** Credential fields of a provider (its env default fields: what service types override on the platform). */
  credentialFields(providerId: string): ProviderEnvDefaultField[] {
    const declared = this.providerRegistry.getProvider(providerId)?.envDefaultFields;

    return [...(declared?.length ? declared : getProviderEnvDefaultFields(providerId))];
  }

  /** Providers + service types of the tenant that have at least one active plan allowing customer cloud accounts. */
  async options(): Promise<CustomerCloudAccountOptionsResponseDto> {
    return {
      providers: this.supportedProviders(),
      serviceTypes: await this.eligibleServiceTypes(),
      outboundAddresses: outboundAddresses(),
    };
  }

  async eligibleServiceTypes(): Promise<CustomerCloudServiceTypeOptionDto[]> {
    const tenantId = getRequiredTenantId();
    const rows = await this.dataSource
      .getRepository(ServiceTypeEntity)
      .createQueryBuilder('st')
      .where('st.tenant_id = :tenantId', { tenantId })
      .andWhere('st.is_active = true')
      .andWhere(
        `EXISTS (SELECT 1 FROM billing_service_plans plan WHERE plan.service_type_id = st.id AND plan.tenant_id = :tenantId
           AND plan.is_active = true AND plan.customer_cloud_account_mode <> :prohibited)`,
        { prohibited: CustomerCloudAccountMode.PROHIBITED },
      )
      .orderBy('st.name', 'ASC')
      .getMany();

    return rows
      .map((row) => ({
        id: row.id,
        name: row.name,
        description: row.description ?? null,
        providerIds: resolveServiceTypeAllowedProviders(row).filter((id) => this.providerSupported(id)),
      }))
      .filter((row) => row.providerIds.length > 0);
  }

  // --- customer + admin reads ---------------------------------------------------------------------------------------

  /** Admin routes: the customer must belong to the current tenant. */
  async assertCustomerInTenant(userId: string): Promise<void> {
    if (!(await this.usersRepository.findByIdForTenant(userId))) {
      throw new NotFoundException('User not found');
    }
  }

  /** Admin routes by account id: the owning customer of an account of the current tenant. */
  async ownerOf(id: string): Promise<string> {
    return (await this.findInTenant(id)).userId;
  }

  async list(
    userId: string,
    options: { search?: string; kind?: string; limit?: number; offset?: number } = {},
  ): Promise<CustomerCloudAccountListResponseDto> {
    const qb = this.dataSource
      .getRepository(CustomerCloudAccountEntity)
      .createQueryBuilder('account')
      .where('account.tenant_id = :tenantId AND account.user_id = :userId', {
        tenantId: getRequiredTenantId(),
        userId,
      });
    const search = options.search?.trim();

    if (search) {
      qb.andWhere(`(account.name ILIKE :search ESCAPE '\\' OR account.provider_id ILIKE :search ESCAPE '\\')`, {
        search: `%${search.slice(0, 100).replace(/[%_\\]/g, '\\$&')}%`,
      });
    }

    if (options.kind === 'domain' || options.kind === 'server') {
      const registrars = this.providerRegistry
        .getProviders()
        .filter((provider) => provider.serviceKind === 'domain')
        .map((provider) => provider.id);

      qb.andWhere(
        options.kind === 'domain'
          ? 'account.provider_id = ANY(:registrars)'
          : 'account.provider_id <> ALL(:registrars)',
        { registrars },
      );
    }

    const limit = Math.min(Math.max(options.limit ?? 50, 1), MAX_LIST_LIMIT);
    const offset = Math.max(options.offset ?? 0, 0);
    const [rows, total] = await qb
      .orderBy('account.name', 'ASC')
      .addOrderBy('account.id', 'ASC')
      .take(limit)
      .skip(offset)
      .getManyAndCount();

    return { items: await this.toResponses(rows), total };
  }

  async get(userId: string, id: string): Promise<CustomerCloudAccountResponseDto> {
    const [response] = await this.toResponses([await this.findOwned(userId, id)]);

    return response;
  }

  /** Services that run in the account (newest first). */
  async listServices(userId: string, id: string): Promise<CustomerCloudAccountServiceDto[]> {
    const account = await this.findOwned(userId, id);
    const rows: Array<Record<string, unknown>> = await this.dataSource.query(
      `SELECT item.id AS item_id, item.display_name, item.hostname, item.provisioning_status,
              item.left_in_customer_cloud_at, sub.id AS subscription_id, sub.number, sub.status, plan.name AS plan_name
         FROM billing_subscription_items item
         JOIN billing_subscriptions sub ON sub.id = item.subscription_id
         JOIN billing_service_plans plan ON plan.id = sub.plan_id
        WHERE item.customer_cloud_account_id = $1 AND sub.user_id = $2
        ORDER BY item.created_at DESC
        LIMIT 500`,
      [account.id, account.userId],
    );

    return rows.map((row) => ({
      subscriptionId: String(row['subscription_id']),
      subscriptionNumber: (row['number'] as string | null) ?? null,
      itemId: String(row['item_id']),
      planName: String(row['plan_name'] ?? ''),
      displayName: (row['display_name'] as string | null) ?? null,
      hostname: (row['hostname'] as string | null) ?? null,
      subscriptionStatus: String(row['status']),
      provisioningStatus: String(row['provisioning_status']),
      leftInCustomerCloudAt: row['left_in_customer_cloud_at']
        ? new Date(row['left_in_customer_cloud_at'] as string).toISOString()
        : null,
    }));
  }

  // --- writes -------------------------------------------------------------------------------------------------------

  async create(
    userId: string,
    dto: CreateCustomerCloudAccountDto,
    actor: CustomerCloudAccountActor,
  ): Promise<CustomerCloudAccountResponseDto> {
    const tenantId = getRequiredTenantId();
    const name = this.normalizeName(dto.name);
    const providerId = dto.providerId?.trim();

    if (!providerId || !this.providerSupported(providerId)) {
      throw new BadRequestException('This provider does not support customer cloud accounts');
    }

    const credentials = this.normalizeCredentials(providerId, dto.credentials, { requireAll: true });
    const serviceTypeIds = await this.assertServiceTypes(providerId, dto.serviceTypeIds);
    const repository = this.dataSource.getRepository(CustomerCloudAccountEntity);

    if ((await repository.count({ where: { tenantId, userId } })) >= CUSTOMER_CLOUD_ACCOUNTS_MAX_PER_CUSTOMER) {
      throw new BadRequestException(`At most ${CUSTOMER_CLOUD_ACCOUNTS_MAX_PER_CUSTOMER} cloud accounts are allowed`);
    }

    const verification = await this.runVerification(providerId, credentials);

    this.assertVerificationAcceptable(verification);

    let saved: CustomerCloudAccountEntity;

    try {
      saved = await this.dataSource.transaction(async (manager) => {
        const entity = await manager.getRepository(CustomerCloudAccountEntity).save(
          manager.getRepository(CustomerCloudAccountEntity).create({
            tenantId,
            userId,
            name,
            providerId,
            credentials,
            status: verification.status,
            lastVerifiedAt: verification.status === CustomerCloudAccountStatus.VALID ? new Date() : null,
            lastVerificationError: verification.error ?? null,
            isActive: true,
            createdByUserId: actor.userId ?? null,
          }),
        );

        await this.replaceServiceTypeLinks(manager, entity.id, serviceTypeIds);

        return entity;
      });
    } catch (error) {
      if (isUniqueConstraintViolation(error)) {
        throw new ConflictException('A cloud account with this name already exists');
      }

      throw error;
    }

    await this.audit('customer_cloud_account.create', userId, actor, saved, { providerId, serviceTypeIds });
    this.publish('customer_cloud_account.created', saved, userId);

    return await this.get(userId, saved.id);
  }

  async update(
    userId: string,
    id: string,
    dto: UpdateCustomerCloudAccountDto,
    actor: CustomerCloudAccountActor,
  ): Promise<CustomerCloudAccountResponseDto> {
    const entity = await this.findOwned(userId, id);
    const changes: Record<string, unknown> = {};
    // Only what changed is written: a lock set by staff during the (slow) credential check is never overwritten.
    const columns: Partial<CustomerCloudAccountEntity> = {};

    if (dto.isActive === true && entity.lockedAt) throw customerAccountLocked();

    if (dto.name !== undefined) {
      const name = this.normalizeName(dto.name);

      if (name !== entity.name) {
        changes['name'] = true;
        columns.name = name;
      }
    }

    let serviceTypeIds: string[] | undefined;

    if (dto.serviceTypeIds !== undefined) {
      serviceTypeIds = await this.assertServiceTypes(entity.providerId, dto.serviceTypeIds);
      await this.assertNoLiveServicesOnRemovedTypes(entity, serviceTypeIds);
      changes['serviceTypeIds'] = serviceTypeIds;
    }

    if (dto.isActive !== undefined && dto.isActive !== entity.isActive) {
      columns.isActive = dto.isActive;
      changes['isActive'] = dto.isActive;
    }

    let credentialsRotated = false;

    if (dto.credentials !== undefined) {
      const credentials = this.normalizeCredentials(entity.providerId, dto.credentials, { requireAll: true });
      const verification = await this.runVerification(entity.providerId, credentials);

      this.assertVerificationAcceptable(verification);
      await this.assertRunningServersVisible(entity, credentials);

      columns.credentials = credentials;
      columns.status = verification.status;
      columns.lastVerifiedAt = verification.status === CustomerCloudAccountStatus.VALID ? new Date() : null;
      columns.lastVerificationError = verification.error ?? null;
      credentialsRotated = true;
      changes['credentials'] = 'rotated';
    }

    try {
      await this.dataSource.transaction(async (manager) => {
        if (Object.keys(columns).length > 0) {
          const activating = columns.isActive === true;
          const result = await manager.getRepository(CustomerCloudAccountEntity).update(
            // Locked meanwhile: the activation must not win.
            { id: entity.id, tenantId: entity.tenantId, ...(activating ? { lockedAt: IsNull() } : {}) },
            columns,
          );

          if (!result.affected) {
            throw activating ? customerAccountLocked() : new NotFoundException('Cloud account not found');
          }
        }

        if (serviceTypeIds) {
          await this.replaceServiceTypeLinks(manager, entity.id, serviceTypeIds);
        }
      });
    } catch (error) {
      if (isUniqueConstraintViolation(error)) {
        throw new ConflictException('A cloud account with this name already exists');
      }

      throw error;
    }

    Object.assign(entity, columns);

    if (Object.keys(changes).length > 0) {
      await this.audit('customer_cloud_account.update', userId, actor, entity, changes);
      this.publish('customer_cloud_account.updated', entity, userId);
    }

    if (credentialsRotated && entity.status === CustomerCloudAccountStatus.VALID) {
      this.publish('customer_cloud_account.verified', entity, userId);
    }

    return await this.get(userId, entity.id);
  }

  /** Deletion: only without running services; ended services lose the account link (history keeps the name). */
  async delete(userId: string, id: string, actor: CustomerCloudAccountActor): Promise<void> {
    const entity = await this.findOwned(userId, id);

    // Deleting and adding it again would undo the lock.
    if (entity.lockedAt) throw customerAccountLocked();

    const live = await this.countLiveServices(entity.id);

    if (live > 0) {
      throw new ConflictException({
        message: 'The cloud account still has running services; cancel them first or deactivate the account',
        blockers: { services: live },
      });
    }

    await this.dataSource.transaction(async (manager) => {
      await manager.query(
        `UPDATE billing_subscription_items SET customer_cloud_account_id = NULL WHERE customer_cloud_account_id = $1`,
        [entity.id],
      );
      const result = await manager
        .getRepository(CustomerCloudAccountEntity)
        .delete({ id: entity.id, lockedAt: IsNull() });

      if (!result.affected) throw customerAccountLocked();
    });

    await this.audit('customer_cloud_account.delete', userId, actor, entity, {});
    this.publish('customer_cloud_account.deleted', entity, userId);
  }

  /** Verifies the stored credentials now (customer "Verify" action, admins, re-checks after failures). */
  async verify(userId: string, id: string, actor: CustomerCloudAccountActor): Promise<CustomerCloudAccountResponseDto> {
    const entity = await this.findOwned(userId, id);

    await this.verifyEntity(entity, actor);

    return await this.get(userId, entity.id);
  }

  /**
   * Admin: deactivates and locks, or unlocks and activates (credentials stay untouched and hidden). The customer is
   * told once per lock and unlock; an account the customer deactivated is activated without a notice.
   */
  async setActiveAsAdmin(id: string, isActive: boolean, adminUserId: string): Promise<CustomerCloudAccountResponseDto> {
    const entity = await this.findInTenant(id);
    const repository = this.dataSource.getRepository(CustomerCloudAccountEntity);
    const actor = { userId: adminUserId, isAdmin: true };
    const target = { id: entity.id, tenantId: entity.tenantId };

    if (!isActive) {
      const columns = { isActive: false, lockedAt: new Date(), lockedByUserId: adminUserId || null };

      if ((await repository.update({ ...target, lockedAt: IsNull() }, columns)).affected) {
        await this.announceLock(Object.assign(entity, columns), 'locked', actor);
      }
    } else {
      const columns = { isActive: true, lockedAt: null, lockedByUserId: null };

      if ((await repository.update({ ...target, lockedAt: Not(IsNull()) }, columns)).affected) {
        await this.announceLock(Object.assign(entity, columns), 'unlocked', actor);
      } else if (!entity.isActive) {
        await repository.update({ ...target, lockedAt: IsNull() }, { isActive: true });
        entity.isActive = true;
        await this.audit('customer_cloud_account.update', entity.userId, actor, entity, { isActive: true });
        this.publish('customer_cloud_account.updated', entity, entity.userId);
      }
    }

    return await this.get(entity.userId, id);
  }

  private async announceLock(
    entity: CustomerCloudAccountEntity,
    change: 'locked' | 'unlocked',
    actor: CustomerCloudAccountActor,
  ): Promise<void> {
    await this.audit(
      change === 'locked' ? 'customer_cloud_account.lock' : 'customer_cloud_account.unlock',
      entity.userId,
      actor,
      entity,
      { isActive: entity.isActive },
    );
    this.publish(`customer_cloud_account.${change}`, entity, entity.userId);
    await this.notices?.lockChanged(entity, change);
  }

  /**
   * An operation of a service in the account failed (provisioning, teardown, power action): re-verify the credentials
   * at most once per window, so revoked tokens surface as invalid accounts (customer notice) without spamming the
   * provider. Never throws.
   */
  async reverifyAfterFailure(accountId: string | null | undefined): Promise<void> {
    if (!accountId) {
      return;
    }

    const now = Date.now();
    const last = this.lastReverifyAt.get(accountId) ?? 0;

    if (now - last < REVERIFY_AFTER_FAILURE_WINDOW_MS) {
      return;
    }

    this.lastReverifyAt.set(accountId, now);

    try {
      const entity = await this.dataSource
        .getRepository(CustomerCloudAccountEntity)
        .findOne({ where: { id: accountId } });

      if (entity) {
        await this.verifyEntity(entity, { userId: null, isAdmin: false });
      }
    } catch (error) {
      this.logger.warn(`Re-verification of cloud account ${accountId} failed: ${(error as Error).message}`);
    }
  }

  // --- orders -------------------------------------------------------------------------------------------------------

  /** Valid, active accounts of the customer for a service type (and provider), names only (order forms). */
  async choicesFor(
    userId: string,
    serviceTypeId: string,
    providerIds?: string[],
  ): Promise<CustomerCloudAccountChoiceDto[]> {
    const qb = this.dataSource
      .getRepository(CustomerCloudAccountEntity)
      .createQueryBuilder('account')
      .innerJoin(CustomerCloudAccountServiceTypeEntity, 'link', 'link.account_id = account.id')
      .where('account.tenant_id = :tenantId AND account.user_id = :userId', { tenantId: getRequiredTenantId(), userId })
      .andWhere('link.service_type_id = :serviceTypeId', { serviceTypeId })
      .andWhere('account.is_active = true')
      .andWhere('account.status = :valid', { valid: CustomerCloudAccountStatus.VALID });

    if (providerIds?.length) {
      qb.andWhere('account.provider_id IN (:...providerIds)', { providerIds });
    }

    const rows = await qb.orderBy('account.name', 'ASC').getMany();

    return rows
      .filter((row) => this.providerSupported(row.providerId))
      .map((row) => ({ id: row.id, name: row.name, providerId: row.providerId }));
  }

  /**
   * The account an order wants to run in, checked server-side: owned by the customer (same tenant), active, valid,
   * assigned to the plan's service type and of a provider the plan allows.
   */
  async resolveForOrder(params: {
    userId: string;
    accountId: string;
    serviceTypeId: string;
    allowedProviders: string[];
  }): Promise<CustomerCloudAccountEntity> {
    const entity = await this.dataSource.getRepository(CustomerCloudAccountEntity).findOne({
      where: { id: params.accountId, tenantId: getRequiredTenantId(), userId: params.userId },
    });

    if (!entity) {
      throw new BadRequestException('The selected cloud account was not found');
    }

    if (!entity.isActive) {
      throw new BadRequestException(
        entity.lockedAt ? 'The selected cloud account is locked' : 'The selected cloud account is deactivated',
      );
    }

    if (entity.status !== CustomerCloudAccountStatus.VALID) {
      throw new BadRequestException('The selected cloud account has no verified credentials; verify it first');
    }

    if (!this.providerSupported(entity.providerId) || !params.allowedProviders.includes(entity.providerId)) {
      throw new BadRequestException('The selected cloud account uses a provider this plan does not offer');
    }

    const linked = await this.dataSource
      .getRepository(CustomerCloudAccountServiceTypeEntity)
      .count({ where: { accountId: entity.id, serviceTypeId: params.serviceTypeId } });

    if (!linked) {
      throw new BadRequestException('The selected cloud account is not assigned to this service type');
    }

    return entity;
  }

  // --- internals ----------------------------------------------------------------------------------------------------

  private async verifyEntity(entity: CustomerCloudAccountEntity, actor: CustomerCloudAccountActor): Promise<void> {
    const previous = entity.status;
    const verification = await this.runVerification(entity.providerId, entity.credentials);

    if (verification.status === CustomerCloudAccountStatus.UNVERIFIED) {
      // Provider unreachable: keep the last known state, only record the error code.
      entity.lastVerificationError = verification.error ?? null;
      await this.dataSource
        .getRepository(CustomerCloudAccountEntity)
        .update({ id: entity.id }, { lastVerificationError: entity.lastVerificationError });

      return;
    }

    entity.status = verification.status;
    entity.lastVerifiedAt = new Date();
    entity.lastVerificationError = verification.error ?? null;
    await this.dataSource.getRepository(CustomerCloudAccountEntity).update(
      { id: entity.id },
      {
        status: entity.status,
        lastVerifiedAt: entity.lastVerifiedAt,
        lastVerificationError: entity.lastVerificationError,
      },
    );

    if (entity.status === CustomerCloudAccountStatus.VALID) {
      this.publish('customer_cloud_account.verified', entity, entity.userId);
    } else {
      this.publish('customer_cloud_account.verification_failed', entity, entity.userId);

      if (previous !== CustomerCloudAccountStatus.INVALID) {
        await this.audit('customer_cloud_account.invalid', entity.userId, actor, entity, {
          error: entity.lastVerificationError,
        });
        await this.notices?.credentialsRejected(entity).catch(() => undefined);
      }
    }
  }

  private async runVerification(
    providerId: string,
    credentials: Record<string, string>,
  ): Promise<{ status: CustomerCloudAccountStatus; error?: string }> {
    const module = this.providerModules.get(providerId);

    if (!module?.verifyCredentials) {
      return { status: CustomerCloudAccountStatus.INVALID, error: CustomerCloudVerificationError.UNSUPPORTED };
    }

    try {
      const strict = getProvisioningCredentials(
        providerId,
        this.credentials.providerDefaultsOfAccount({ credentials }),
      );
      const result = await module.verifyCredentials(strict);

      if (result.valid) {
        return { status: CustomerCloudAccountStatus.VALID };
      }

      if (result.error === CustomerCloudVerificationError.UNREACHABLE) {
        return { status: CustomerCloudAccountStatus.UNVERIFIED, error: result.error };
      }

      return {
        status: CustomerCloudAccountStatus.INVALID,
        error: result.error ?? CustomerCloudVerificationError.REJECTED,
      };
    } catch (error) {
      this.logger.warn(`Verification of ${providerId} credentials failed: ${(error as Error).message}`);

      return { status: CustomerCloudAccountStatus.INVALID, error: CustomerCloudVerificationError.MISSING };
    }
  }

  /** New / rotated credentials must be usable: rejected, read-only or missing credentials are refused (400). */
  private assertVerificationAcceptable(verification: { status: CustomerCloudAccountStatus; error?: string }): void {
    if (verification.status !== CustomerCloudAccountStatus.INVALID) {
      return;
    }

    const messages: Record<string, string> = {
      [CustomerCloudVerificationError.READ_ONLY]:
        'The provider accepted the credentials but they are read-only; servers cannot be created with them',
      [CustomerCloudVerificationError.IP_NOT_ALLOWED]:
        'The provider only accepts requests from addresses you allowed there; add the address shown and try again',
      [CustomerCloudVerificationError.MISSING]: 'The credentials are incomplete',
      [CustomerCloudVerificationError.UNSUPPORTED]: 'This provider does not support customer cloud accounts',
    };

    throw new BadRequestException({
      message: messages[verification.error ?? ''] ?? 'The provider rejected the credentials',
      code: verification.error ?? CustomerCloudVerificationError.REJECTED,
    });
  }

  /**
   * Rotation must keep the account's running servers reachable: every live server of the account has to be visible
   * with the new credentials (same project / account), otherwise the rotation is refused.
   */
  private async assertRunningServersVisible(
    entity: CustomerCloudAccountEntity,
    credentials: Record<string, string>,
  ): Promise<void> {
    const items = await this.dataSource
      .getRepository(SubscriptionItemEntity)
      .createQueryBuilder('item')
      .innerJoin('item.subscription', 'sub')
      .where('item.customer_cloud_account_id = :accountId', { accountId: entity.id })
      .andWhere('item.provider_reference IS NOT NULL')
      .andWhere('sub.status NOT IN (:...ended)', { ended: ENDED_SUBSCRIPTION_STATUSES })
      .take(50)
      .getMany();

    if (!items.length) {
      return;
    }

    const strict = getProvisioningCredentials(
      entity.providerId,
      this.credentials.providerDefaultsOfAccount({ credentials }),
    );

    for (const item of items) {
      try {
        const domains = this.providerModules.get(entity.providerId)?.domains;
        const info = domains
          ? await domains.getDomain(item.providerReference!, strict)
          : await this.provisioningDispatch.getServerInfo(entity.providerId, item.providerReference!, strict);

        if (!info) {
          throw new Error('not found');
        }
      } catch {
        throw new BadRequestException({
          message:
            'The new credentials cannot see the servers running in this account; use credentials of the same project',
          code: CustomerCloudVerificationError.PROJECT_MISMATCH,
        });
      }
    }
  }

  private async assertNoLiveServicesOnRemovedTypes(
    entity: CustomerCloudAccountEntity,
    nextServiceTypeIds: string[],
  ): Promise<void> {
    const rows: Array<{ service_type_id: string }> = await this.dataSource.query(
      `SELECT DISTINCT item.service_type_id FROM billing_subscription_items item
         JOIN billing_subscriptions sub ON sub.id = item.subscription_id
        WHERE item.customer_cloud_account_id = $1 AND sub.status::text <> ALL($2::text[])`,
      [entity.id, ENDED_SUBSCRIPTION_STATUSES],
    );
    const next = new Set(nextServiceTypeIds);

    if (rows.some((row) => row.service_type_id && !next.has(row.service_type_id))) {
      throw new ConflictException('Services of a removed service type still run in this cloud account');
    }
  }

  private async countLiveServices(accountId: string): Promise<number> {
    const [row]: Array<{ count: string }> = await this.dataSource.query(
      `SELECT COUNT(*)::text AS count FROM billing_subscription_items item
         JOIN billing_subscriptions sub ON sub.id = item.subscription_id
        WHERE item.customer_cloud_account_id = $1 AND sub.status::text <> ALL($2::text[])`,
      [accountId, ENDED_SUBSCRIPTION_STATUSES],
    );

    return Number(row?.count ?? 0);
  }

  private async assertServiceTypes(providerId: string, serviceTypeIds: string[] | undefined): Promise<string[]> {
    const ids = [...new Set((serviceTypeIds ?? []).filter(Boolean))];

    // Accounts may be set up before a plan allows them; orders need the assignment (`resolveForOrder`).
    if (!ids.length) return [];

    const eligible = new Map((await this.eligibleServiceTypes()).map((row) => [row.id, row]));

    for (const id of ids) {
      const row = eligible.get(id);

      if (!row) {
        throw new BadRequestException('A selected service type does not allow customer cloud accounts');
      }

      if (!row.providerIds.includes(providerId)) {
        throw new BadRequestException(`The service type ${row.name} does not use this provider`);
      }
    }

    return ids;
  }

  private normalizeName(value: string | undefined): string {
    const name = (value ?? '').trim();

    if (!name) {
      throw new BadRequestException('Name is required');
    }

    return name;
  }

  /** Only the provider's credential fields; every field required (no partial updates of secrets). */
  private normalizeCredentials(
    providerId: string,
    input: Record<string, string> | undefined,
    options: { requireAll: boolean },
  ): Record<string, string> {
    const fields = this.credentialFields(providerId);
    const out: Record<string, string> = {};

    for (const field of fields) {
      const raw = input?.[field.envKey];
      const value = typeof raw === 'string' ? raw.trim() : '';

      if (value.length > CUSTOMER_CLOUD_CREDENTIAL_MAX_LENGTH) {
        throw new BadRequestException(`${field.label} is too long`);
      }

      if (!value && options.requireAll) {
        throw new BadRequestException(`${field.label} is required`);
      }

      if (value) {
        out[field.envKey] = value;
      }
    }

    return out;
  }

  private async replaceServiceTypeLinks(
    manager: EntityManager,
    accountId: string,
    serviceTypeIds: string[],
  ): Promise<void> {
    const repository = manager.getRepository(CustomerCloudAccountServiceTypeEntity);

    await repository.delete({ accountId });

    if (serviceTypeIds.length) {
      await repository.insert(serviceTypeIds.map((serviceTypeId) => ({ accountId, serviceTypeId })));
    }
  }

  private async findOwned(userId: string, id: string): Promise<CustomerCloudAccountEntity> {
    const entity = await this.dataSource
      .getRepository(CustomerCloudAccountEntity)
      .findOne({ where: { id, tenantId: getRequiredTenantId(), userId } });

    if (!entity) {
      throw new NotFoundException('Cloud account not found');
    }

    return entity;
  }

  private async findInTenant(id: string): Promise<CustomerCloudAccountEntity> {
    const entity = await this.dataSource
      .getRepository(CustomerCloudAccountEntity)
      .findOne({ where: { id, tenantId: getRequiredTenantId() } });

    if (!entity) {
      throw new NotFoundException('Cloud account not found');
    }

    return entity;
  }

  private async toResponses(rows: CustomerCloudAccountEntity[]): Promise<CustomerCloudAccountResponseDto[]> {
    if (!rows.length) {
      return [];
    }

    const ids = rows.map((row) => row.id);
    const links = await this.dataSource
      .getRepository(CustomerCloudAccountServiceTypeEntity)
      .find({ where: { accountId: In(ids) }, relations: { serviceType: true } });
    const counts: Array<{ account_id: string; count: string }> = await this.dataSource.query(
      `SELECT item.customer_cloud_account_id AS account_id, COUNT(*)::text AS count
         FROM billing_subscription_items item
         JOIN billing_subscriptions sub ON sub.id = item.subscription_id
        WHERE item.customer_cloud_account_id = ANY($1::uuid[]) AND sub.status::text <> ALL($2::text[])
        GROUP BY item.customer_cloud_account_id`,
      [ids, ENDED_SUBSCRIPTION_STATUSES],
    );
    const countById = new Map(counts.map((row) => [row.account_id, Number(row.count)]));

    return rows.map((row) => {
      const own = links.filter((link) => link.accountId === row.id);
      const fields = this.credentialFields(row.providerId);

      return {
        id: row.id,
        userId: row.userId,
        name: row.name,
        providerId: row.providerId,
        providerName: this.providerRegistry.getProvider(row.providerId)?.displayName ?? row.providerId,
        serviceKind: providerKindOf(row.providerId),
        status: row.status,
        lastVerifiedAt: row.lastVerifiedAt ? new Date(row.lastVerifiedAt).toISOString() : null,
        lastVerificationError: row.lastVerificationError ?? null,
        isActive: row.isActive,
        lockedAt: row.lockedAt ? new Date(row.lockedAt).toISOString() : null,
        serviceTypeIds: own.map((link) => link.serviceTypeId),
        serviceTypes: own.map((link) => ({
          id: link.serviceTypeId,
          name: link.serviceType?.name ?? link.serviceTypeId,
        })),
        credentialsConfigured: Object.fromEntries(
          fields.map((field) => [field.envKey, Boolean(row.credentials?.[field.envKey]?.trim())]),
        ),
        activeServicesCount: countById.get(row.id) ?? 0,
        createdAt: new Date(row.createdAt).toISOString(),
        updatedAt: new Date(row.updatedAt).toISOString(),
      };
    });
  }

  private publish(
    type:
      | 'customer_cloud_account.created'
      | 'customer_cloud_account.updated'
      | 'customer_cloud_account.deleted'
      | 'customer_cloud_account.locked'
      | 'customer_cloud_account.unlocked'
      | 'customer_cloud_account.verified'
      | 'customer_cloud_account.verification_failed',
    entity: CustomerCloudAccountEntity,
    userId: string,
  ): void {
    try {
      // Webhooks are best effort; ids, names and codes only (never credentials).
      this.publisher?.publish(
        type,
        {
          customerCloudAccountId: entity.id,
          userId: entity.userId,
          name: entity.name,
          providerId: entity.providerId,
          status: entity.status,
          isActive: entity.isActive,
          verificationErrorCode: entity.lastVerificationError ?? null,
        },
        userId,
      );
    } catch (error) {
      this.logger.warn(`Failed to publish ${type}: ${(error as Error).message}`);
    }
  }

  private async audit(
    process: string,
    userId: string,
    actor: CustomerCloudAccountActor,
    entity: CustomerCloudAccountEntity,
    changes: Record<string, unknown>,
  ): Promise<void> {
    await this.auditLog
      .log({
        process,
        level: 'info',
        message: `Cloud account ${entity.id} (${entity.providerId})`,
        userId,
        context: {
          customerCloudAccountId: entity.id,
          providerId: entity.providerId,
          actorUserId: actor.userId ?? null,
          byAdmin: actor.isAdmin,
          changes,
        },
      })
      .catch(() => undefined);
  }
}

/** Plans of the tenant that allow customer cloud accounts (internal checks). */
export function planAllowsCustomerCloud(plan: Pick<ServicePlanEntity, 'customerCloudAccountMode'>): boolean {
  return (
    plan.customerCloudAccountMode === CustomerCloudAccountMode.OPTIONAL ||
    plan.customerCloudAccountMode === CustomerCloudAccountMode.REQUIRED
  );
}
