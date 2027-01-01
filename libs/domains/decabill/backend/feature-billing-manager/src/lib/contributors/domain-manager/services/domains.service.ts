import { AuthService, getAuthenticationMethod, toSecondFactorProof, UsersRepository } from '@forepath/identity/backend';
import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';

import { CustomerCloudCredentialsService } from '../../../cloud-accounts/services/customer-cloud-credentials.service';
import type { ServicePlanEntity } from '../../../entities/service-plan.entity';
import { ServiceLifecycleEventsService } from '../../../lifecycle/services/service-lifecycle-events.service';
import { SubscriptionItemsRepository } from '../../../repositories/subscription-items.repository';
import { SUSPENDED_SERVICE_MESSAGE } from '../../../services/service-suspension.service';
import {
  getProvisioningCredentials,
  hasCompleteProviderCredentials,
  isStrictProviderDefaults,
  normalizeStoredProviderDefaults,
} from '../../../utils/provider-env-defaults.utils';
import { resolvePlanAllowedProviders } from '../../../utils/provider-selection.utils';
import { DnsManagerModuleApi } from '../../dns-manager/services/dns-manager-module-api.service';
import type { RegistrarCapabilities, RegistrarDsRecord } from '../../shared/domain-registrar.types';
import { DOMAIN_MODULE_KEY, MAX_DOMAIN_NAMESERVERS } from '../constants/domain-manager.constants';
import { domainRenewalLeadDays } from '../constants/domain-manager.settings';
import type {
  DomainAuthCodeDto,
  DomainCheckDto,
  DomainCheckView,
  DomainContactsDto,
  DomainDnssecDto,
  DomainListQueryDto,
  DomainListView,
  DomainNameserversDto,
  DomainOperationView,
  DomainPlanView,
  DomainRetryDto,
  DomainTldView,
  DomainView,
} from '../dto/domain-manager.dto';
import type { DomainEntity } from '../entities/domain.entity';
import { DomainContactsRepository } from '../repositories/domain-contacts.repository';
import { DomainOperationsRepository } from '../repositories/domain-operations.repository';
import { DomainsRepository } from '../repositories/domains.repository';
import { DAY_MS, isContractedAfter } from '../utils/domain-dates.utils';
import {
  domainBadRequest,
  domainConflict,
  isAccountProblem,
  toDomainHttpException,
} from '../utils/domain-errors.utils';
import { displayDomainName, normalizeDomainName, normalizeNameservers } from '../utils/domain-name.utils';

import { DomainContactsService } from './domain-contacts.service';
import { DomainEventsService, type DomainActor } from './domain-events.service';
import { DomainLifecycleService } from './domain-lifecycle.service';
import { DomainRegistrarsService, type DomainRegistrarAccess } from './domain-registrars.service';
import { DomainTldsService, type DomainTldOffer } from './domain-tlds.service';
import { DomainZonesService } from './domain-zones.service';

type RegistrarMethod = Exclude<keyof DomainRegistrarAccess['api'], 'listTlds'>;

/** What customers and admins do with domains. Everything is refused that the registrar cannot do for this domain. */
@Injectable()
export class DomainsService {
  constructor(
    private readonly domains: DomainsRepository,
    private readonly operations: DomainOperationsRepository,
    private readonly contactRows: DomainContactsRepository,
    private readonly contacts: DomainContactsService,
    private readonly registrars: DomainRegistrarsService,
    private readonly tlds: DomainTldsService,
    private readonly zones: DomainZonesService,
    private readonly lifecycle: DomainLifecycleService,
    private readonly events: DomainEventsService,
    private readonly core: ServiceLifecycleEventsService,
    private readonly dns: DnsManagerModuleApi,
    private readonly items: SubscriptionItemsRepository,
    private readonly cloudCredentials: CustomerCloudCredentialsService,
    private readonly users: UsersRepository,
    private readonly moduleRef: ModuleRef,
  ) {}

  /** The page is there while domains can be ordered or the customer has some (or contacts). */
  async isVisible(userId?: string): Promise<boolean> {
    return (
      (await this.domains.count(userId)) > 0 ||
      (await this.contactRows.count(userId)) > 0 ||
      (await this.tlds.domainPlans()).length > 0
    );
  }

  async list(actor: DomainActor, query: DomainListQueryDto): Promise<DomainListView> {
    const { items, total } = await this.domains.list({ ...query, userId: actor.asAdmin ? undefined : userOf(actor) });
    const views = await Promise.all(items.map((domain) => this.toView(domain, actor)));

    return { items: actor.asAdmin ? await this.withOwnerEmails(views) : views, total };
  }

  async get(actor: DomainActor, id: string): Promise<DomainView> {
    const view = await this.toView(await this.find(actor, id), actor);

    return actor.asAdmin ? (await this.withOwnerEmails([view]))[0] : view;
  }

  /** Whose domains or contacts these are (lists of administrators). */
  async withOwnerEmails<T extends { userId: string }>(rows: T[]): Promise<Array<T & { ownerEmail: string | null }>> {
    const emails = new Map<string, string | null>();

    for (const id of new Set(rows.map((row) => row.userId))) {
      emails.set(id, (await this.users.findByIdForTenant(id))?.email ?? null);
    }

    return rows.map((row) => ({ ...row, ownerEmail: emails.get(row.userId) ?? null }));
  }

  async getOfSubscription(actor: DomainActor, subscriptionId: string): Promise<DomainView> {
    const domain = await this.domains.findBySubscription(subscriptionId);

    if (!domain || (!actor.asAdmin && domain.userId !== userOf(actor))) {
      throw new NotFoundException('Domain not found');
    }

    return await this.toView(domain, actor);
  }

  async listOperations(actor: DomainActor, id: string): Promise<DomainOperationView[]> {
    const domain = await this.find(actor, id);

    return (await this.operations.findByDomain(domain.id)).map((operation) => ({
      id: operation.id,
      kind: operation.kind,
      status: operation.status,
      errorCode: visibleErrorCode(domain, operation.errorCode, actor),
      attempts: operation.attempts,
      createdAt: operation.createdAt.toISOString(),
      updatedAt: operation.updatedAt.toISOString(),
    }));
  }

  // Ordering

  async listPlans(): Promise<DomainPlanView[]> {
    return (await this.tlds.domainPlans()).map(({ id, name }) => ({ id, name }));
  }

  /** TLDs of a plan; with an own account the ones of its registrar. */
  async listTlds(planId: string): Promise<DomainTldView[]> {
    const grouped = new Map<string, DomainTldView>();

    for (const offer of await this.tlds.offersOfPlan(await this.requirePlan(planId))) {
      const view = grouped.get(offer.tld) ?? { tld: offer.tld, registrars: [] };

      view.registrars.push({
        id: offer.providerId,
        name: this.registrars.displayName(offer.providerId),
        capabilities: offer.capabilities,
        contactFields: offer.contactFields,
      });
      grouped.set(offer.tld, view);
    }

    return [...grouped.values()].sort((a, b) => a.tld.localeCompare(b.tld));
  }

  async check(userId: string, dto: DomainCheckDto): Promise<DomainCheckView[]> {
    const plan = await this.requirePlan(dto.planId);
    const account = dto.customerCloudAccountId ? await this.ownAccount(userId, dto.customerCloudAccountId) : null;
    const results: DomainCheckView[] = [];

    for (const raw of dto.names) results.push(await this.checkName(plan, raw, account));

    return results;
  }

  private async checkName(
    plan: ServicePlanEntity,
    raw: string,
    account: { providerId: string; defaults: Record<string, string> } | null,
  ): Promise<DomainCheckView> {
    const name = normalizeDomainName(raw);

    if (!name) {
      return { name: raw.slice(0, 253), displayName: raw.slice(0, 253), availability: 'invalid', registrar: null };
    }

    const view = { name, displayName: displayDomainName(name) };
    const serviceTypeDefaults = normalizeStoredProviderDefaults(plan.serviceType?.providerDefaults);
    const allowed = plan.serviceType ? resolvePlanAllowedProviders(plan, plan.serviceType) : [];
    const sources = (account ? allowed.filter((id) => id === account.providerId) : allowed).map((providerId) => ({
      providerId,
      defaults: account?.defaults ?? serviceTypeDefaults,
    }));
    const offers: Array<{ offer: DomainTldOffer; defaults: Record<string, string> }> = [];

    for (const { providerId, defaults } of sources) {
      if (!isStrictProviderDefaults(defaults) && !hasCompleteProviderCredentials(providerId, defaults)) continue;

      const offer = await this.guard(() => this.tlds.offerFor(plan, providerId, name, defaults));

      if (offer) offers.push({ offer, defaults });
    }

    const best = offers.sort((a, b) => (a.offer.renew ?? Infinity) - (b.offer.renew ?? Infinity))[0];

    if (!best) return { ...view, availability: 'unsupported', registrar: null };

    const { providerId } = best.offer;

    return {
      ...view,
      registrar: { id: providerId, name: this.registrars.displayName(providerId) },
      availability: await this.registrars
        .api(providerId)
        .checkAvailability(name, getProvisioningCredentials(providerId, best.defaults))
        .catch(() => 'unknown' as const),
    };
  }

  /** Domains of an own registrar account that can still be connected. */
  async listConnectable(userId: string, accountId: string): Promise<Array<{ name: string; expiresAt: string | null }>> {
    const { providerId, defaults } = await this.ownAccount(userId, accountId);
    const remote = await this.guard(() =>
      this.registrars.api(providerId).listDomains(getProvisioningCredentials(providerId, defaults)),
    );
    const free: Array<{ name: string; expiresAt: string | null }> = [];

    for (const domain of remote) {
      if (domain.status === 'active' && !(await this.domains.findLiveByName(domain.name))) {
        free.push({ name: domain.name, expiresAt: domain.expiresAt?.toISOString() ?? null });
      }
    }

    return free;
  }

  // Changes

  async setNameservers(actor: DomainActor, id: string, dto: DomainNameserversDto): Promise<DomainView> {
    return await this.change(actor, id, 'nameservers', 'setNameservers', async (domain, access) => {
      const external = dto.mode === 'external';
      let names: string[] | null;

      if (external) {
        names = normalizeNameservers(dto.nameservers);

        if (!names || names.length < 2 || names.length > MAX_DOMAIN_NAMESERVERS) {
          throw new BadRequestException(`Enter 2 to ${MAX_DOMAIN_NAMESERVERS} valid nameservers`);
        }
      } else {
        names = (await this.zones.createZone(domain)).nameservers;

        if (names.length === 0) throw new BadRequestException('The DNS zone has no nameservers yet');
      }

      // Keys of the old nameservers would make the domain unreachable at the new ones.
      if (domain.dsRecords.length > 0 && access.api.setDsRecords) {
        await access.api.setDsRecords(domain.name, [], access.credentials);
        await this.domains.update(domain, { dsRecords: [] });
      }

      await access.api.setNameservers?.(domain.name, names, access.credentials);
      await this.domains.update(domain, {
        nameservers: names,
        nameserverMode: dto.mode,
        zoneState: external ? (domain.dnsZoneId ? 'kept' : 'none') : 'ready',
      });

      return { mode: dto.mode, nameservers: names };
    });
  }

  async setLock(actor: DomainActor, id: string, enabled: boolean): Promise<DomainView> {
    return await this.change(actor, id, 'transfer_lock', 'setLock', async (domain, access) => {
      await access.api.setLock?.(domain.name, enabled, access.credentials);
      await this.domains.update(domain, { transferLock: enabled });

      return { enabled };
    });
  }

  async setPrivacy(actor: DomainActor, id: string, enabled: boolean): Promise<DomainView> {
    return await this.change(actor, id, 'privacy', 'setPrivacy', async (domain, access) => {
      await access.api.setPrivacy?.(domain.name, enabled, access.credentials);
      await this.domains.update(domain, { privacy: enabled });

      return { enabled };
    });
  }

  /**
   * One switch for zones managed here: the zone is signed and its key goes to the registry. External nameservers need
   * the keys of the zone there. Switching off removes the key at the registry.
   */
  async setDnssec(actor: DomainActor, id: string, dto: DomainDnssecDto): Promise<DomainView> {
    return await this.change(actor, id, 'dnssec', null, async (domain, access) => {
      if (!(await this.capabilitiesOf(domain, access)).dnssec) throw notSupported();

      const zone = domain.zoneState === 'ready' ? await this.zones.find(domain) : null;
      const publish = async (records: RegistrarDsRecord[]) => {
        await access.api.setDsRecords?.(domain.name, records, access.credentials);
        await this.domains.update(domain, { dsRecords: records });
      };

      if (!dto.enabled) {
        await publish([]);

        // Resolvers know the old key for up to a day: the zone stays signed, else they would refuse it. Where the DNS
        // provider is the registrar it takes care of the order.
        if (zone && !access.api.setDsRecords && (await this.dns.supportsDnssec(zone))) {
          await this.dns.dnssec(zone, false);
        }

        return { enabled: false };
      }

      if (!zone) {
        if (!dto.dsRecords?.length) throw new BadRequestException('The DS records of the nameservers are required');

        if (!access.api.setDsRecords) throw notSupported();

        await publish(dto.dsRecords.map((record) => ({ ...record, digest: record.digest.toUpperCase() })));

        return { enabled: true };
      }

      const { ds } = await this.dns.dnssec(zone, true);

      if (!ds) throw new BadRequestException('The DNS zone is not signed yet, try again in a few minutes');

      await publish([ds]);

      return { enabled: true };
    });
  }

  async setContacts(actor: DomainActor, id: string, dto: DomainContactsDto): Promise<DomainView> {
    return await this.change(actor, id, 'contacts', 'setContacts', async (domain, access) => {
      const columns = {
        ownerContactId: dto.ownerContactId,
        adminContactId: dto.adminContactId ?? null,
        techContactId: dto.techContactId ?? null,
        billingContactId: dto.billingContactId ?? null,
      };

      await this.contacts.assertUsable(domain.userId, Object.values(columns), await this.contactFieldsOf(domain));
      const contacts = await this.contacts.forRegistrar(columns);

      if (!contacts) throw domainBadRequest('contactRequired', 'Choose the owner of the domain');

      await access.api.setContacts?.(domain.name, contacts, access.credentials);
      // Registries may ask the owner to confirm the change: the next check reports it.
      await this.domains.update(domain, { ...columns, nextCheckAt: new Date() });

      return { ownerChanged: domain.ownerContactId !== dto.ownerContactId };
    });
  }

  /** Renews before the time; the year is part of the next subscription period. */
  async renew(actor: DomainActor, id: string): Promise<DomainView> {
    return await this.change(actor, id, 'renew', 'renew', async (domain, access) => {
      const contract = await this.lifecycle.contractOf(domain);

      if (!domain.expiresAt || !isContractedAfter(contract, domain.expiresAt)) {
        throw domainBadRequest('inactive', 'The subscription ends before the domain expires');
      }

      if (domain.expiresAt.getTime() - Date.now() > 90 * DAY_MS) {
        throw domainBadRequest('notSupported', 'A domain can be renewed from 90 days before it expires');
      }

      if (!(await this.lifecycle.renew(domain, access, actor.actorUserId ?? actor.userId ?? null))) {
        throw domainBadRequest('registrar', 'The domain could not be renewed', { reason: domain.errorCode });
      }

      return {};
    });
  }

  async resendVerification(actor: DomainActor, id: string): Promise<void> {
    await this.change(actor, id, 'resend_verification', 'resendOwnerVerification', async (domain, access) => {
      await access.api.resendOwnerVerification?.(domain.name, access.credentials);

      return {};
    });
  }

  /** The code to move the domain elsewhere: only for a confirmed person, never stored or logged. */
  async revealAuthCode(
    actor: DomainActor,
    principal: { userId: string; sid?: string },
    id: string,
    dto: DomainAuthCodeDto,
  ): Promise<{ authCode: string }> {
    await this.find(actor, id);
    await this.confirm(principal, dto);
    let authCode = '';

    await this.change(
      actor,
      id,
      'auth_code',
      'getAuthCode',
      async (domain, access) => {
        authCode = (await access.api.getAuthCode?.(domain.name, access.credentials)) ?? '';

        return {};
      },
      { afterContract: true },
    );

    return { authCode };
  }

  /** Tries a refused order again, with a new transfer code or owner if given. */
  async retry(actor: DomainActor, id: string, dto: DomainRetryDto): Promise<DomainView> {
    const domain = await this.find(actor, id);

    await this.assertNotSuspended(domain);

    if (domain.status !== 'failed' || domain.contractEndedAt) {
      throw domainBadRequest('inactive', 'Only refused orders can be tried again');
    }

    if (domain.action === 'transfer' && !dto.authCode?.trim()) {
      throw domainBadRequest('authCodeRequired', 'The transfer code (auth code) is required');
    }

    if (dto.ownerContactId) {
      await this.contacts.assertUsable(domain.userId, [dto.ownerContactId], await this.contactFieldsOf(domain));
    }

    const reopened = await this.domains.reopen(domain, {
      errorCode: null,
      nextCheckAt: new Date(),
      ...(dto.authCode ? { authCode: dto.authCode.trim() } : {}),
      ...(dto.ownerContactId ? { ownerContactId: dto.ownerContactId } : {}),
    });

    if (!reopened) throw domainConflict('busy', 'The domain is being processed, try again in a moment');

    await this.core.report({
      moduleKey: DOMAIN_MODULE_KEY,
      subscriptionId: domain.subscriptionId,
      subscriptionItemId: domain.subscriptionItemId,
      type: 'retrying',
      key: String(Date.now()),
    });
    await this.events.record(domain, actor, 'retry');
    await this.lifecycle.run(domain);

    return await this.get(actor, id);
  }

  /** Reads the domain from the registrar now and repeats what is open. */
  async refresh(actor: DomainActor, id: string): Promise<DomainView> {
    const domain = await this.find(actor, id);

    if (domain.status !== 'ended') await this.lifecycle.run(domain);

    return await this.get(actor, id);
  }

  // Helpers

  private async change(
    actor: DomainActor,
    id: string,
    action: string,
    method: RegistrarMethod | null,
    run: (domain: DomainEntity, access: DomainRegistrarAccess) => Promise<Record<string, unknown>>,
    options: { afterContract?: boolean } = {},
  ): Promise<DomainView> {
    const found = await this.find(actor, id);

    await this.assertNotSuspended(found);

    const usable = found.activatedAt && (options.afterContract || !found.contractEndedAt) && found.status !== 'ended';

    if (!usable) throw domainBadRequest('inactive', 'The domain cannot be changed at the moment');

    const access = await this.registrars.access(found);

    if (method && !(await this.supports(found, access, method))) throw notSupported();

    if (!(await this.domains.lock(found))) {
      throw domainConflict('busy', 'The domain is being processed, try again in a moment');
    }

    try {
      const domain = await this.domains.findByIdOrThrow(id);
      const context = await run(domain, access);

      await this.events.record(domain, actor, action, context);

      return await this.toView(domain, actor);
    } catch (error) {
      throw toDomainHttpException(error, !actor.asAdmin && !found.customerCloudAccountId);
    } finally {
      await this.domains.unlock(found);
    }
  }

  private async find(actor: DomainActor, id: string): Promise<DomainEntity> {
    return actor.asAdmin ? await this.domains.findByIdOrThrow(id) : await this.domains.findOwned(id, userOf(actor));
  }

  private async assertNotSuspended(domain: DomainEntity): Promise<void> {
    if ((await this.items.findByIdWithRelations(domain.subscriptionItemId))?.suspendedAt) {
      throw new ForbiddenException(SUSPENDED_SERVICE_MESSAGE);
    }
  }

  private async requirePlan(planId: string): Promise<ServicePlanEntity> {
    const plan = (await this.tlds.domainPlans()).find((entry) => entry.id === planId);

    if (!plan) throw new NotFoundException(`Service plan ${planId} not found`);

    return plan;
  }

  private async ownAccount(userId: string, accountId: string) {
    const account = await this.cloudCredentials.accountOf({ customerCloudAccountId: accountId }).catch(() => null);

    if (
      !account ||
      account.userId !== userId ||
      !account.isActive ||
      !this.registrars.ids().includes(account.providerId)
    ) {
      throw new NotFoundException('Registrar account not found');
    }

    return {
      providerId: account.providerId,
      defaults: await this.cloudCredentials.providerDefaultsFor({ customerCloudAccountId: accountId }),
    };
  }

  /** Accounts with a local password confirm it (plus second factor); OIDC and SAML sign-ins have none to ask for. */
  private async confirm(principal: { userId: string; sid?: string }, dto: DomainAuthCodeDto): Promise<void> {
    if (getAuthenticationMethod() !== 'users') return;

    if (!(await this.users.findByIdForTenant(principal.userId))?.passwordHash) return;

    await this.moduleRef
      .get(AuthService, { strict: false })
      .assertStepUp(
        { id: principal.userId, sid: principal.sid },
        { currentPassword: dto.currentPassword, ...toSecondFactorProof(dto) },
      );
  }

  private async guard<T>(run: () => Promise<T>): Promise<T> {
    try {
      return await run();
    } catch (error) {
      throw toDomainHttpException(error);
    }
  }

  private async offerOf(domain: DomainEntity): Promise<DomainTldOffer | null> {
    return await this.tlds.offerFor({ providerConfigDefaults: {} }, domain.providerId, domain.name);
  }

  private async contactFieldsOf(domain: DomainEntity) {
    return (await this.offerOf(domain))?.contactFields ?? [];
  }

  /** What the registrar offers for the TLD; without a price list (own account only) what its API can do. */
  private async capabilitiesOf(
    domain: DomainEntity,
    access: Pick<DomainRegistrarAccess, 'api'>,
  ): Promise<Omit<RegistrarCapabilities, 'register' | 'transferIn' | 'renewal'>> {
    const listed = (await this.offerOf(domain))?.capabilities;
    const { api } = access;

    return {
      contacts: !!api.setContacts && (listed?.contacts ?? true),
      nameservers: !!api.setNameservers && (listed?.nameservers ?? true),
      dnssec: listed?.dnssec ?? !!api.setDsRecords,
      transferLock: !!api.setLock && (listed?.transferLock ?? true),
      privacy: !!api.setPrivacy && (listed?.privacy ?? true),
      authCode: !!api.getAuthCode && (listed?.authCode ?? true),
      autoRenewControl: !!api.setAutoRenew && (listed?.autoRenewControl ?? true),
    };
  }

  private async supports(
    domain: DomainEntity,
    access: DomainRegistrarAccess,
    method: RegistrarMethod,
  ): Promise<boolean> {
    const capabilities = await this.capabilitiesOf(domain, access);
    const byMethod: Partial<Record<RegistrarMethod, boolean>> = {
      setContacts: capabilities.contacts,
      setNameservers: capabilities.nameservers,
      setLock: capabilities.transferLock,
      setPrivacy: capabilities.privacy,
      getAuthCode: capabilities.authCode,
    };

    return byMethod[method] ?? !!access.api[method];
  }

  private async toView(domain: DomainEntity, actor: DomainActor): Promise<DomainView> {
    const api = this.registrars.api(domain.providerId);
    const [capabilities, zone, contract] = await Promise.all([
      this.capabilitiesOf(domain, { api }),
      this.zones.find(domain),
      this.lifecycle.contractOf(domain),
    ]);
    const changeable =
      !!domain.activatedAt && !domain.contractEndedAt && domain.status !== 'ended' && !contract.suspended;
    const renews = !!domain.expiresAt && !contract.suspended && isContractedAfter(contract, domain.expiresAt);
    const { expiresAt } = domain;

    return {
      id: domain.id,
      userId: domain.userId,
      subscriptionId: domain.subscriptionId,
      subscriptionItemId: domain.subscriptionItemId,
      name: domain.name,
      displayName: displayDomainName(domain.name),
      tld: domain.tld,
      action: domain.action,
      status: domain.status,
      errorCode: visibleErrorCode(domain, domain.errorCode, actor),
      registrar: { id: domain.providerId, name: this.registrars.displayName(domain.providerId) },
      ownAccount: domain.customerCloudAccountId !== null,
      expiresAt: expiresAt?.toISOString() ?? null,
      renewsAt:
        renews && expiresAt ? new Date(expiresAt.getTime() - domainRenewalLeadDays() * DAY_MS).toISOString() : null,
      contractEndedAt: domain.contractEndedAt?.toISOString() ?? null,
      suspended: contract.suspended,
      nameserverMode: domain.nameserverMode,
      nameservers: domain.nameservers,
      zone: { id: zone?.id ?? null, state: domain.zoneState, nameservers: zone?.nameservers ?? [] },
      transferLock: domain.transferLock,
      privacy: domain.privacy,
      dnssec: { enabled: domain.dsRecords.length > 0, dsRecords: domain.dsRecords },
      contacts: {
        owner: domain.ownerContactId,
        admin: domain.adminContactId,
        tech: domain.techContactId,
        billing: domain.billingContactId,
      },
      ownerVerificationPending: domain.ownerVerificationPending,
      capabilities: {
        contacts: changeable && capabilities.contacts,
        nameservers: changeable && capabilities.nameservers,
        dnssec: changeable && capabilities.dnssec,
        transferLock: changeable && capabilities.transferLock,
        privacy: changeable && capabilities.privacy,
        // Moving the domain elsewhere stays possible until it expires.
        authCode: !!domain.activatedAt && domain.status !== 'ended' && !contract.suspended && capabilities.authCode,
        autoRenewControl: capabilities.autoRenewControl,
        retry: domain.status === 'failed' && !domain.contractEndedAt && !contract.suspended,
        renew: changeable && renews && !!api.renew && !!expiresAt && expiresAt.getTime() - Date.now() <= 90 * DAY_MS,
        resendVerification: changeable && domain.ownerVerificationPending && !!api.resendOwnerVerification,
      },
      lastSyncedAt: domain.lastSyncedAt?.toISOString() ?? null,
      createdAt: domain.createdAt.toISOString(),
    };
  }
}

/** Trouble with the operator's registrar account is not the customer's business: they only learn that it takes longer. */
function visibleErrorCode(domain: DomainEntity, code: string | null, actor: DomainActor): string | null {
  return code && !actor.asAdmin && !domain.customerCloudAccountId && isAccountProblem(code) ? 'delayed' : code;
}

function userOf(actor: DomainActor): string {
  if (!actor.userId) throw new ForbiddenException('User not authenticated');

  return actor.userId;
}

function notSupported() {
  return domainBadRequest('notSupported', 'The registrar does not support this for the domain');
}
