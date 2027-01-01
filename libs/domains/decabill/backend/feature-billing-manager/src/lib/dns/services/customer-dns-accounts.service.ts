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
import { isUUID } from 'class-validator';
import { DataSource, In, IsNull, Not } from 'typeorm';

import {
  CUSTOMER_CLOUD_ACCOUNTS_MAX_PER_CUSTOMER,
  CUSTOMER_CLOUD_CREDENTIAL_MAX_LENGTH,
  CustomerCloudAccountMode,
  CustomerCloudAccountStatus,
  CustomerCloudVerificationError,
  normalizeCustomerCloudAccountMode,
} from '../../cloud-accounts/constants/customer-cloud.constants';
import { customerAccountLocked } from '../../cloud-accounts/utils/customer-account-lock.utils';
import type { ProviderEnvDefaultField } from '../../dto/provider-detail.dto';
import { BillingEmailPublisher } from '../../email/billing-email.publisher';
import { ServicePlanEntity } from '../../entities/service-plan.entity';
import { BillingNotificationPublisher } from '../../notifications/billing-notification.publisher';
import { BillingAuditLogService } from '../../services/billing-audit-log.service';
import type {
  CreateCustomerDnsAccountDto,
  CustomerDnsAccountDomainDto,
  CustomerDnsAccountListResponseDto,
  CustomerDnsAccountOptionsResponseDto,
  CustomerDnsAccountResponseDto,
  CustomerDnsAccountZoneDto,
  UpdateCustomerDnsAccountDto,
} from '../dto/customer-dns-account.dto';
import { CustomerDnsAccountEntity } from '../entities/customer-dns-account.entity';
import { DnsZoneEntity } from '../entities/dns-zone.entity';
import { DnsProviderFactory } from '../providers/dns-provider.factory';
import {
  DnsProviderError,
  type DnsAccountCheck,
  type DnsAccountProvider,
  type DnsProviderAccounts,
} from '../providers/dns-provider.interface';
import { toDnsHttpException } from '../utils/dns-errors.utils';

/** Who changes an account: the customer or an admin / manager acting for them. */
export interface CustomerDnsAccountActor {
  userId?: string | null;
  isAdmin: boolean;
}

/** Error codes of domains in customer accounts (the console explains them). */
export const DNS_ACCOUNT_ERROR_CODES = {
  unavailable: 'DNS_ACCOUNT_UNAVAILABLE',
  prohibited: 'DNS_ACCOUNT_PROHIBITED',
  required: 'DNS_ACCOUNT_REQUIRED',
} as const;

const MAX_LIST_LIMIT = 200;
/** After a rejected call the credentials are checked at most once per account and window. */
const REVERIFY_AFTER_FAILURE_WINDOW_MS = 10 * 60_000;
const CHECK_ERRORS: Readonly<Record<Exclude<DnsAccountCheck, 'valid'>, CustomerCloudVerificationError>> = {
  missing: CustomerCloudVerificationError.MISSING,
  rejected: CustomerCloudVerificationError.REJECTED,
  read_only: CustomerCloudVerificationError.READ_ONLY,
  unreachable: CustomerCloudVerificationError.UNREACHABLE,
};

/**
 * DNS accounts of customers, the counterpart of the customer cloud accounts for domains: management (customers; admins
 * read, verify and lock), verification, and the strictly bound provider every call for a domain in such an
 * account goes through. Credentials are write-only.
 */
@Injectable()
export class CustomerDnsAccountsService {
  private readonly logger = new Logger(CustomerDnsAccountsService.name);
  private readonly lastReverifyAt = new Map<string, number>();

  constructor(
    private readonly dataSource: DataSource,
    private readonly providerFactory: DnsProviderFactory,
    private readonly usersRepository: UsersRepository,
    private readonly publisher: BillingNotificationPublisher,
    private readonly emails: BillingEmailPublisher,
    @Optional() private readonly auditLog?: BillingAuditLogService,
  ) {}

  // ---- Availability (plans) ----

  options(): CustomerDnsAccountOptionsResponseDto {
    return { providers: this.supportedProviders() };
  }

  /**
   * A provider supports own accounts. Accounts and their domains can be prepared before a plan allows them; the plan
   * decides which services may use them (`modeOfPlan`).
   */
  isSupported(): boolean {
    return this.supportedProviders().length > 0;
  }

  /** Whether own domains of a plan's services may or must be in an account of the customer. */
  async modeOfPlan(planId: string): Promise<CustomerCloudAccountMode> {
    return (await this.modesOfPlans([planId])).get(planId) ?? CustomerCloudAccountMode.PROHIBITED;
  }

  async modesOfPlans(planIds: readonly string[]): Promise<Map<string, CustomerCloudAccountMode>> {
    if (planIds.length === 0) return new Map();

    const plans = await this.dataSource.getRepository(ServicePlanEntity).find({
      select: { id: true, customerDnsAccountMode: true },
      where: { id: In([...new Set(planIds)]), tenantId: getRequiredTenantId() },
    });

    return new Map(plans.map((plan) => [plan.id, normalizeCustomerCloudAccountMode(plan.customerDnsAccountMode)]));
  }

  supportedProviders(): CustomerDnsAccountOptionsResponseDto['providers'] {
    return this.providerFactory.list().flatMap((provider) =>
      provider.accounts?.fields.length
        ? [
            {
              type: provider.getType(),
              displayName: provider.getDisplayName(),
              credentialFields: [...provider.accounts.fields],
            },
          ]
        : [],
    );
  }

  // ---- Provider of a domain ----

  /** The provider bound to the account of a domain. Never falls back to the operator's credentials. */
  async providerForZone(
    zone: Pick<DnsZoneEntity, 'customerDnsAccountId' | 'providerType' | 'ownerUserId' | 'tenantId'>,
  ): Promise<DnsAccountProvider> {
    const account = zone.customerDnsAccountId
      ? await this.repository.findOne({ where: { id: zone.customerDnsAccountId, tenantId: zone.tenantId } })
      : null;

    if (!account || account.providerType !== zone.providerType || account.userId !== zone.ownerUserId) {
      throw unavailable();
    }

    return this.bind(account);
  }

  /** The account a customer wants to connect a domain with: owned, active and verified. */
  async requireUsable(userId: string, id: string): Promise<CustomerDnsAccountEntity> {
    const account = await this.findOwned(userId, id);

    if (account.lockedAt) throw customerAccountLocked();

    if (!account.isActive) throw new BadRequestException('The selected DNS account is deactivated');

    if (account.status !== CustomerCloudAccountStatus.VALID) {
      throw new BadRequestException('The selected DNS account has no verified credentials; verify it first');
    }

    return account;
  }

  bind(account: CustomerDnsAccountEntity): DnsAccountProvider {
    return watchRejections(this.requireAccounts(account.providerType).bind(account.credentials), () => {
      void this.reverifyAfterFailure(account.id, account.tenantId);
    });
  }

  /** Names and states for lists of domains (never credentials). */
  async summaries(
    ids: ReadonlyArray<string | null>,
  ): Promise<Map<string, Pick<CustomerDnsAccountEntity, 'id' | 'name' | 'status' | 'userId'>>> {
    const wanted = [...new Set(ids.filter((id): id is string => !!id))];
    const rows = wanted.length
      ? await this.repository.find({
          select: { id: true, name: true, status: true, userId: true },
          where: { id: In(wanted), tenantId: getRequiredTenantId() },
        })
      : [];

    return new Map(rows.map((row) => [row.id, row]));
  }

  // ---- Reads ----

  async assertCustomerInTenant(userId: string): Promise<void> {
    if (!(await this.usersRepository.findByIdForTenant(userId))) throw new NotFoundException('User not found');
  }

  /** Admin routes: the owner of an account of the current tenant. */
  async ownerOf(id: string): Promise<string> {
    const account = await this.repository.findOne({ where: { id, tenantId: getRequiredTenantId() } });

    if (!account) throw notFound();

    return account.userId;
  }

  async list(
    userId: string,
    options: { search?: string; limit?: number; offset?: number } = {},
  ): Promise<CustomerDnsAccountListResponseDto> {
    const qb = this.repository
      .createQueryBuilder('account')
      .where('account.tenant_id = :tenantId AND account.user_id = :userId', {
        tenantId: getRequiredTenantId(),
        userId,
      });
    const search = typeof options.search === 'string' ? options.search.trim() : '';

    if (search) {
      qb.andWhere(`(account.name ILIKE :search ESCAPE '\\' OR account.provider_type ILIKE :search ESCAPE '\\')`, {
        search: `%${search.slice(0, 100).replace(/[%_\\]/g, '\\$&')}%`,
      });
    }

    const [rows, total] = await qb
      .orderBy('account.name', 'ASC')
      .addOrderBy('account.id', 'ASC')
      .take(Math.min(Math.max(options.limit ?? 50, 1), MAX_LIST_LIMIT))
      .skip(Math.max(options.offset ?? 0, 0))
      .getManyAndCount();

    return { items: await this.toResponses(rows), total };
  }

  async get(userId: string, id: string): Promise<CustomerDnsAccountResponseDto> {
    const [response] = await this.toResponses([await this.findOwned(userId, id)]);

    return response;
  }

  /** Domains connected through the account. */
  async listDomains(userId: string, id: string): Promise<CustomerDnsAccountDomainDto[]> {
    const account = await this.findOwned(userId, id);
    const rows: Array<Record<string, unknown>> = await this.dataSource.query(
      `SELECT zone.id, zone.name, zone.status, zone.created_at,
              (SELECT COUNT(*) FROM billing_dns_zone_grants g WHERE g.zone_id = zone.id)::int AS service_count
         FROM billing_dns_zones zone
        WHERE zone.customer_dns_account_id = $1 AND zone.tenant_id = $2
        ORDER BY zone.name ASC`,
      [account.id, account.tenantId],
    );

    return rows.map((row) => ({
      id: String(row['id']),
      name: String(row['name']),
      status: row['status'] as CustomerDnsAccountDomainDto['status'],
      serviceCount: Number(row['service_count']),
      createdAt: new Date(row['created_at'] as string).toISOString(),
    }));
  }

  /** Zones that exist in the customer's account, to pick from. */
  async listProviderZones(userId: string, id: string): Promise<CustomerDnsAccountZoneDto[]> {
    const account = await this.requireUsable(userId, id);
    const connected = new Set((await this.zonesOf(account.id)).map((zone) => zone.name));

    try {
      return (await this.bind(account).listZones())
        .map((zone) => ({ name: zone.name, status: zone.status, connected: connected.has(zone.name) }))
        .sort((a, b) => a.name.localeCompare(b.name));
    } catch (error) {
      throw toDnsHttpException(error);
    }
  }

  // ---- Writes ----

  async create(
    userId: string,
    dto: CreateCustomerDnsAccountDto,
    actor: CustomerDnsAccountActor,
  ): Promise<CustomerDnsAccountResponseDto> {
    const providerType = dto.providerType.trim();
    const accounts = this.requireAccounts(providerType);
    const tenantId = getRequiredTenantId();
    const credentials = this.normalizeCredentials(accounts.fields, dto.credentials);

    if ((await this.repository.count({ where: { tenantId, userId } })) >= CUSTOMER_CLOUD_ACCOUNTS_MAX_PER_CUSTOMER) {
      throw new BadRequestException(`At most ${CUSTOMER_CLOUD_ACCOUNTS_MAX_PER_CUSTOMER} DNS accounts are allowed`);
    }

    const verification = await this.check(accounts, credentials);

    this.assertAcceptable(verification);
    const saved = await this.save(
      this.repository.create({
        tenantId,
        userId,
        name: this.normalizeName(dto.name),
        providerType,
        credentials,
        ...verificationColumns(verification),
        isActive: true,
        createdByUserId: actor.userId ?? null,
      }),
    );

    await this.audit('customer_dns_account.create', actor, saved, {});
    this.publish('customer_dns_account.created', saved);

    return await this.get(userId, saved.id);
  }

  async update(
    userId: string,
    id: string,
    dto: UpdateCustomerDnsAccountDto,
    actor: CustomerDnsAccountActor,
  ): Promise<CustomerDnsAccountResponseDto> {
    const account = await this.findOwned(userId, id);
    const changes: Record<string, unknown> = {};
    // Only what changed is written: a lock set by staff during the (slow) credential check is never overwritten.
    const columns: Partial<CustomerDnsAccountEntity> = {};

    if (dto.isActive === true && account.lockedAt) throw customerAccountLocked();

    if (dto.name !== undefined && this.normalizeName(dto.name) !== account.name) {
      columns.name = this.normalizeName(dto.name);
      changes['name'] = true;
    }

    if (dto.isActive !== undefined && dto.isActive !== account.isActive) {
      columns.isActive = dto.isActive;
      changes['isActive'] = dto.isActive;
    }

    if (dto.credentials !== undefined) {
      const accounts = this.requireAccounts(account.providerType);
      const credentials = this.normalizeCredentials(accounts.fields, dto.credentials);
      const verification = await this.check(accounts, credentials);

      this.assertAcceptable(verification);
      await this.assertDomainsVisible(account, accounts.bind(credentials));
      Object.assign(columns, { credentials, ...verificationColumns(verification) });
      changes['credentials'] = 'rotated';
    }

    if (Object.keys(changes).length > 0) {
      await this.store(account, columns);
      await this.audit('customer_dns_account.update', actor, account, changes);
      this.publish('customer_dns_account.updated', account);

      if (changes['credentials'] && account.status === CustomerCloudAccountStatus.VALID) {
        this.publish('customer_dns_account.verified', account);
      }
    }

    return await this.get(userId, account.id);
  }

  /** Refused while domains are connected: they could not be managed anymore. */
  async delete(userId: string, id: string, actor: CustomerDnsAccountActor): Promise<void> {
    const account = await this.findOwned(userId, id);

    // Deleting and adding it again would undo the lock.
    if (account.lockedAt) throw customerAccountLocked();

    const domains = (await this.zonesOf(account.id)).length;

    if (domains > 0) throw stillConnected(domains);

    try {
      const result = await this.repository.delete({
        id: account.id,
        tenantId: account.tenantId,
        lockedAt: IsNull(),
      });

      if (!result.affected) throw customerAccountLocked();
    } catch (error) {
      // A domain was connected in the meantime (foreign key).
      if ((error as { code?: string }).code === '23503') throw stillConnected(1);

      throw error;
    }

    await this.audit('customer_dns_account.delete', actor, account, {});
    this.publish('customer_dns_account.deleted', account);
  }

  async verify(userId: string, id: string, actor: CustomerDnsAccountActor): Promise<CustomerDnsAccountResponseDto> {
    await this.verifyAccount(await this.findOwned(userId, id), actor);

    return await this.get(userId, id);
  }

  /**
   * Admin: deactivates and locks, or unlocks and activates (credentials stay untouched and hidden). The customer is
   * told once per lock and unlock; an account the customer deactivated is activated without a notice.
   */
  async setActiveAsAdmin(id: string, isActive: boolean, adminUserId: string): Promise<CustomerDnsAccountResponseDto> {
    const account = await this.findOwned(await this.ownerOf(id), id);
    const actor = { userId: adminUserId, isAdmin: true };
    const target = { id: account.id, tenantId: account.tenantId };

    if (!isActive) {
      const columns = { isActive: false, lockedAt: new Date(), lockedByUserId: adminUserId || null };

      if ((await this.repository.update({ ...target, lockedAt: IsNull() }, columns)).affected) {
        await this.announceLock(Object.assign(account, columns), 'locked', actor);
      }
    } else {
      const columns = { isActive: true, lockedAt: null, lockedByUserId: null };

      if ((await this.repository.update({ ...target, lockedAt: Not(IsNull()) }, columns)).affected) {
        await this.announceLock(Object.assign(account, columns), 'unlocked', actor);
      } else if (!account.isActive) {
        await this.repository.update({ ...target, lockedAt: IsNull() }, { isActive: true });
        account.isActive = true;
        await this.audit('customer_dns_account.update', actor, account, { isActive: true });
        this.publish('customer_dns_account.updated', account);
      }
    }

    return await this.get(account.userId, id);
  }

  private async announceLock(
    account: CustomerDnsAccountEntity,
    change: 'locked' | 'unlocked',
    actor: CustomerDnsAccountActor,
  ): Promise<void> {
    await this.audit(
      change === 'locked' ? 'customer_dns_account.lock' : 'customer_dns_account.unlock',
      actor,
      account,
      { isActive: account.isActive },
    );
    this.publish(`customer_dns_account.${change}`, account);

    try {
      await this.emails.publishCustomerAccountLock(`customer_dns_account.${change}`, account.userId, {
        accountName: account.name,
        providerName: this.providerName(account.providerType),
      });
    } catch (error) {
      this.logger.warn(`Sending the DNS account lock notice failed: ${(error as Error).message}`);
    }
  }

  // ---- Internals ----

  private get repository() {
    return this.dataSource.getRepository(CustomerDnsAccountEntity);
  }

  private async zonesOf(accountId: string): Promise<DnsZoneEntity[]> {
    return await this.dataSource.getRepository(DnsZoneEntity).find({ where: { customerDnsAccountId: accountId } });
  }

  private requireAccounts(providerType: string): DnsProviderAccounts {
    const accounts = this.providerFactory.findProvider(providerType)?.accounts;

    if (!accounts?.fields.length) throw new BadRequestException('This provider does not support own DNS accounts');

    return accounts;
  }

  /** A call was refused: revoked credentials must surface as such, without asking the provider every time. */
  private async reverifyAfterFailure(accountId: string, tenantId: string): Promise<void> {
    const now = Date.now();

    if (now - (this.lastReverifyAt.get(accountId) ?? 0) < REVERIFY_AFTER_FAILURE_WINDOW_MS) return;

    this.lastReverifyAt.set(accountId, now);

    try {
      const account = await this.repository.findOne({ where: { id: accountId, tenantId } });

      if (account) await this.verifyAccount(account, { userId: null, isAdmin: false });
    } catch (error) {
      this.logger.warn(`Checking DNS account ${accountId} failed: ${(error as Error).message}`);
    }
  }

  private async verifyAccount(account: CustomerDnsAccountEntity, actor: CustomerDnsAccountActor): Promise<void> {
    const previous = account.status;
    const verification = await this.check(this.requireAccounts(account.providerType), account.credentials);
    const columns =
      // Provider unreachable: the last known state stays, only the reason is recorded.
      verification === 'unreachable'
        ? { lastVerificationError: CHECK_ERRORS.unreachable }
        : verificationColumns(verification);

    Object.assign(account, columns);
    await this.repository.update({ id: account.id }, columns);

    if (verification === 'unreachable') return;

    if (verification === 'valid') {
      this.publish('customer_dns_account.verified', account);

      return;
    }

    this.publish('customer_dns_account.verification_failed', account);

    if (previous === CustomerCloudAccountStatus.INVALID) return;

    await this.audit('customer_dns_account.invalid', actor, account, { error: account.lastVerificationError });

    try {
      await this.emails.publishCustomerDnsAccountInvalid(account.userId, {
        accountName: account.name,
        providerName: this.providerName(account.providerType),
      });
    } catch (error) {
      this.logger.warn(`Sending the DNS account notice failed: ${(error as Error).message}`);
    }
  }

  private async check(accounts: DnsProviderAccounts, credentials: Record<string, string>): Promise<DnsAccountCheck> {
    try {
      return await accounts.bind(credentials).verifyCredentials();
    } catch (error) {
      this.logger.warn(`Checking DNS credentials failed: ${(error as Error).message}`);

      return 'unreachable';
    }
  }

  private assertAcceptable(check: DnsAccountCheck): void {
    if (check === 'valid' || check === 'unreachable') return;

    throw new BadRequestException({
      statusCode: 400,
      error: 'Bad Request',
      code: CHECK_ERRORS[check],
      message:
        check === 'missing'
          ? 'The credentials are incomplete'
          : check === 'read_only'
            ? 'The provider accepted the credentials but they are read-only'
            : 'The provider rejected the credentials',
    });
  }

  /** New credentials must reach every connected domain, otherwise it would be lost to Decabill. */
  private async assertDomainsVisible(account: CustomerDnsAccountEntity, provider: DnsAccountProvider): Promise<void> {
    for (const zone of await this.zonesOf(account.id)) {
      let visible = false;

      try {
        visible = (await provider.getZone(zone.providerZoneRef))?.name === zone.name;
      } catch (error) {
        if (error instanceof DnsProviderError && error.retryable) throw toDnsHttpException(error);
      }

      if (!visible) {
        throw new BadRequestException({
          statusCode: 400,
          error: 'Bad Request',
          code: CustomerCloudVerificationError.PROJECT_MISMATCH,
          message: `The new credentials cannot see the domain ${zone.name}; use credentials of the same account`,
          domain: zone.name,
        });
      }
    }
  }

  private normalizeName(value: string): string {
    const name = value.trim();

    if (!name) throw new BadRequestException('Name is required');

    return name;
  }

  /** Only the provider's own fields; unknown keys are dropped, required ones must be given. */
  private normalizeCredentials(
    fields: readonly ProviderEnvDefaultField[],
    input: Record<string, string>,
  ): Record<string, string> {
    const credentials: Record<string, string> = {};

    for (const field of fields) {
      const raw = Object.prototype.hasOwnProperty.call(input, field.envKey) ? input[field.envKey] : undefined;
      const value = typeof raw === 'string' ? raw.trim() : '';

      if (value.length > CUSTOMER_CLOUD_CREDENTIAL_MAX_LENGTH) {
        throw new BadRequestException(`${field.label} is too long`);
      }

      if (!value && field.required !== false) throw new BadRequestException(`${field.label} is required`);

      if (value) credentials[field.envKey] = value;
    }

    return credentials;
  }

  private async save(account: CustomerDnsAccountEntity): Promise<CustomerDnsAccountEntity> {
    try {
      return await this.repository.save(account);
    } catch (error) {
      throw isUniqueConstraintViolation(error) ? nameTaken() : error;
    }
  }

  /** Writes the changed columns of an account only (see `update`). */
  private async store(account: CustomerDnsAccountEntity, columns: Partial<CustomerDnsAccountEntity>): Promise<void> {
    const activating = columns.isActive === true;

    try {
      const result = await this.repository.update(
        // Locked meanwhile: the activation must not win.
        { id: account.id, tenantId: account.tenantId, ...(activating ? { lockedAt: IsNull() } : {}) },
        columns,
      );

      if (!result.affected) throw activating ? customerAccountLocked() : notFound();
    } catch (error) {
      throw isUniqueConstraintViolation(error) ? nameTaken() : error;
    }

    Object.assign(account, columns);
  }

  private async findOwned(userId: string, id: string): Promise<CustomerDnsAccountEntity> {
    const account =
      userId && isUUID(id)
        ? await this.repository.findOne({ where: { id, tenantId: getRequiredTenantId(), userId } })
        : null;

    if (!account) throw notFound();

    return account;
  }

  private providerName(type: string): string {
    return this.providerFactory.findProvider(type)?.getDisplayName() ?? type;
  }

  private async toResponses(rows: CustomerDnsAccountEntity[]): Promise<CustomerDnsAccountResponseDto[]> {
    if (rows.length === 0) return [];

    const counts: Array<{ id: string; count: number }> = await this.dataSource.query(
      `SELECT customer_dns_account_id AS id, COUNT(*)::int AS count FROM billing_dns_zones
        WHERE customer_dns_account_id = ANY($1::uuid[]) GROUP BY customer_dns_account_id`,
      [rows.map((row) => row.id)],
    );

    return rows.map((row) => ({
      id: row.id,
      userId: row.userId,
      name: row.name,
      providerType: row.providerType,
      providerName: this.providerName(row.providerType),
      status: row.status,
      lastVerifiedAt: row.lastVerifiedAt ? new Date(row.lastVerifiedAt).toISOString() : null,
      lastVerificationError: row.lastVerificationError ?? null,
      isActive: row.isActive,
      lockedAt: row.lockedAt ? new Date(row.lockedAt).toISOString() : null,
      credentialsConfigured: Object.fromEntries(
        (this.providerFactory.findProvider(row.providerType)?.accounts?.fields ?? []).map((field) => [
          field.envKey,
          Boolean(row.credentials?.[field.envKey]),
        ]),
      ),
      domainCount: Number(counts.find((entry) => entry.id === row.id)?.count ?? 0),
      createdAt: new Date(row.createdAt).toISOString(),
      updatedAt: new Date(row.updatedAt).toISOString(),
    }));
  }

  private publish(
    type:
      | 'customer_dns_account.created'
      | 'customer_dns_account.updated'
      | 'customer_dns_account.deleted'
      | 'customer_dns_account.locked'
      | 'customer_dns_account.unlocked'
      | 'customer_dns_account.verified'
      | 'customer_dns_account.verification_failed',
    account: CustomerDnsAccountEntity,
  ): void {
    try {
      // Ids, names and codes only (never credentials).
      this.publisher.publish(
        type,
        {
          customerDnsAccountId: account.id,
          userId: account.userId,
          name: account.name,
          providerType: account.providerType,
          status: account.status,
          isActive: account.isActive,
          verificationErrorCode: account.lastVerificationError ?? null,
        },
        account.userId,
      );
    } catch (error) {
      this.logger.warn(`Publishing ${type} failed: ${(error as Error).message}`);
    }
  }

  private async audit(
    process: string,
    actor: CustomerDnsAccountActor,
    account: CustomerDnsAccountEntity,
    changes: Record<string, unknown>,
  ): Promise<void> {
    await this.auditLog
      ?.log({
        process,
        level: 'info',
        message: `DNS account ${account.id} (${account.providerType})`,
        userId: account.userId,
        context: {
          customerDnsAccountId: account.id,
          providerType: account.providerType,
          actorUserId: actor.userId ?? null,
          byAdmin: actor.isAdmin,
          changes,
        },
      })
      .catch(() => undefined);
  }
}

function verificationColumns(
  check: DnsAccountCheck,
): Pick<CustomerDnsAccountEntity, 'status' | 'lastVerifiedAt' | 'lastVerificationError'> {
  if (check === 'valid') {
    return { status: CustomerCloudAccountStatus.VALID, lastVerifiedAt: new Date(), lastVerificationError: null };
  }

  return check === 'unreachable'
    ? {
        status: CustomerCloudAccountStatus.UNVERIFIED,
        lastVerifiedAt: null,
        lastVerificationError: CHECK_ERRORS.unreachable,
      }
    : {
        status: CustomerCloudAccountStatus.INVALID,
        lastVerifiedAt: new Date(),
        lastVerificationError: CHECK_ERRORS[check],
      };
}

/** Reports calls the provider refused for lack of authorization; the error itself is passed on unchanged. */
function watchRejections(provider: DnsAccountProvider, onRejected: () => void): DnsAccountProvider {
  return new Proxy(provider, {
    get(target, property) {
      const member = Reflect.get(target, property, target) as unknown;

      if (typeof member !== 'function') return member;

      return (...args: unknown[]) => {
        const result = (member as (...input: unknown[]) => unknown).apply(target, args);

        if (!(result instanceof Promise)) return result;

        return result.catch((error: unknown) => {
          if (error instanceof DnsProviderError && (error.status === 401 || error.status === 403)) onRejected();

          throw error;
        });
      };
    },
  });
}

function nameTaken(): ConflictException {
  return new ConflictException('A DNS account with this name already exists');
}

function notFound(): NotFoundException {
  return new NotFoundException('DNS account not found');
}

function unavailable(): BadRequestException {
  return new BadRequestException({
    statusCode: 400,
    error: 'Bad Request',
    code: DNS_ACCOUNT_ERROR_CODES.unavailable,
    message: 'The DNS account of this domain is not available',
  });
}

function stillConnected(domains: number): ConflictException {
  return new ConflictException({
    statusCode: 409,
    error: 'Conflict',
    message: 'Domains are still connected through this DNS account; remove them first or deactivate the account',
    blockers: { domains },
  });
}
