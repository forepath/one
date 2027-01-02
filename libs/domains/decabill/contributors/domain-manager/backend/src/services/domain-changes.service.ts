import { DNS_MANAGER_API, type DnsManagerApi } from '@decabill/dns-manager-api';
import {
  type RegistrarDsRecord,
  SERVICE_LIFECYCLE,
  type ServiceLifecycleApi,
  SERVICES,
  type ServicesApi,
  SUSPENDED_SERVICE_MESSAGE,
  USER_CONFIRMATION,
  type UserConfirmationApi,
} from '@forepath/decabill/backend/util-contributor-host';
import { BadRequestException, ForbiddenException, Inject, Injectable } from '@nestjs/common';

import {
  DOMAIN_EARLY_RENEWAL_MS,
  DOMAIN_MODULE_KEY,
  MAX_DOMAIN_NAMESERVERS,
} from '../constants/domain-manager.constants';
import type { DomainAuthCodeDto } from '../dto/domain-auth-code.dto';
import type {
  DomainContactsDto,
  DomainDnssecDto,
  DomainNameserversDto,
  DomainRetryDto,
} from '../dto/domain-manager.dto';
import type { DomainEntity } from '../entities/domain.entity';
import { DomainsRepository } from '../repositories/domains.repository';
import type { DomainActor, DomainRegistrarAccess, DomainRegistrarMethod } from '../types/domain-services.types';
import type { DomainView } from '../types/domain-views.types';
import { isContractedAfter } from '../utils/domain-dates.utils';
import {
  domainBadRequest,
  domainConflict,
  domainNotSupported,
  toDomainHttpException,
} from '../utils/domain-errors.utils';
import { normalizeNameservers } from '../utils/domain-name.utils';

import { DomainContactsService } from './domain-contacts.service';
import { DomainContractsService } from './domain-contracts.service';
import { DomainEventsService } from './domain-events.service';
import { DomainLifecycleService } from './domain-lifecycle.service';
import { DomainRegistrarsService } from './domain-registrars.service';
import { DomainRenewalsService } from './domain-renewals.service';
import { DomainViewsService } from './domain-views.service';
import { DomainZonesService } from './domain-zones.service';
import { DomainsService } from './domains.service';

/** What customers and admins change. Everything is refused that the registrar cannot do for this domain. */
@Injectable()
export class DomainChangesService {
  constructor(
    private readonly overview: DomainsService,
    private readonly views: DomainViewsService,
    private readonly domains: DomainsRepository,
    private readonly contacts: DomainContactsService,
    private readonly registrars: DomainRegistrarsService,
    private readonly zones: DomainZonesService,
    private readonly contracts: DomainContractsService,
    private readonly renewals: DomainRenewalsService,
    private readonly lifecycle: DomainLifecycleService,
    private readonly events: DomainEventsService,
    @Inject(DNS_MANAGER_API) private readonly dns: DnsManagerApi,
    @Inject(SERVICE_LIFECYCLE) private readonly core: ServiceLifecycleApi,
    @Inject(SERVICES) private readonly items: ServicesApi,
    @Inject(USER_CONFIRMATION) private readonly confirmation: UserConfirmationApi,
  ) {}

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
      if (!(await this.views.capabilitiesOf(domain, access)).dnssec) throw domainNotSupported();

      const zone = domain.zoneState === 'ready' ? await this.zones.find(domain) : null;
      const publish = async (records: RegistrarDsRecord[]): Promise<void> => {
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

        if (!access.api.setDsRecords) throw domainNotSupported();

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

      await this.contacts.assertUsable(domain.userId, Object.values(columns), await this.views.contactFieldsOf(domain));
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
      const contract = await this.contracts.contractOf(domain);

      if (!domain.expiresAt || !isContractedAfter(contract, domain.expiresAt)) {
        throw domainBadRequest('inactive', 'The subscription ends before the domain expires');
      }

      if (domain.expiresAt.getTime() - Date.now() > DOMAIN_EARLY_RENEWAL_MS) {
        throw domainBadRequest('notSupported', 'A domain can be renewed from 90 days before it expires');
      }

      if (!(await this.renewals.renew(domain, access, actor.actorUserId ?? actor.userId ?? null))) {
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
    await this.overview.getEntity(actor, id);
    await this.confirmation.assertConfirmed(principal, dto);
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
    const domain = await this.overview.getEntity(actor, id);

    await this.assertNotSuspended(domain);

    if (domain.status !== 'failed' || domain.contractEndedAt) {
      throw domainBadRequest('inactive', 'Only refused orders can be tried again');
    }

    if (domain.action === 'transfer' && !dto.authCode?.trim()) {
      throw domainBadRequest('authCodeRequired', 'The transfer code (auth code) is required');
    }

    if (dto.ownerContactId) {
      await this.contacts.assertUsable(domain.userId, [dto.ownerContactId], await this.views.contactFieldsOf(domain));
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

    return await this.overview.get(actor, id);
  }

  private async change(
    actor: DomainActor,
    id: string,
    action: string,
    method: DomainRegistrarMethod | null,
    run: (domain: DomainEntity, access: DomainRegistrarAccess) => Promise<Record<string, unknown>>,
    options: { afterContract?: boolean } = {},
  ): Promise<DomainView> {
    const found = await this.overview.getEntity(actor, id);

    await this.assertNotSuspended(found);

    const usable = found.activatedAt && (options.afterContract || !found.contractEndedAt) && found.status !== 'ended';

    if (!usable) throw domainBadRequest('inactive', 'The domain cannot be changed at the moment');

    const access = await this.registrars.access(found);

    if (method && !(await this.views.supports(found, access, method))) throw domainNotSupported();

    if (!(await this.domains.lock(found))) {
      throw domainConflict('busy', 'The domain is being processed, try again in a moment');
    }

    try {
      const domain = await this.domains.getById(id);
      const context = await run(domain, access);

      await this.events.record(domain, actor, action, context);

      return await this.views.toView(domain, actor);
    } catch (error) {
      throw toDomainHttpException(error, !actor.asAdmin && !found.customerCloudAccountId);
    } finally {
      await this.domains.unlock(found);
    }
  }

  private async assertNotSuspended(domain: DomainEntity): Promise<void> {
    if ((await this.items.findByIdWithRelations(domain.subscriptionItemId))?.suspendedAt) {
      throw new ForbiddenException(SUSPENDED_SERVICE_MESSAGE);
    }
  }
}
