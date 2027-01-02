import { type RegistrarContactField, USERS, type UsersApi } from '@forepath/decabill/backend/util-contributor-host';
import type { SettingsOf } from '@forepath/shared/backend/util-settings-overrides';
import { Inject, Injectable } from '@nestjs/common';

import { DAY_MS, DOMAIN_EARLY_RENEWAL_MS } from '../constants/domain-manager.constants';
import { DOMAIN_SETTINGS } from '../constants/domain-manager.settings';
import type { DomainEntity } from '../entities/domain.entity';
import type {
  DomainActor,
  DomainCapabilities,
  DomainRegistrarAccess,
  DomainRegistrarMethod,
  DomainTldOffer,
} from '../types/domain-services.types';
import type { DomainView } from '../types/domain-views.types';
import { visibleErrorCode } from '../utils/domain-actors.utils';
import { isContractedAfter } from '../utils/domain-dates.utils';
import { displayDomainName } from '../utils/domain-name.utils';

import { DomainContractsService } from './domain-contracts.service';
import { DomainRegistrarsService } from './domain-registrars.service';
import { DomainTldsService } from './domain-tlds.service';
import { DomainZonesService } from './domain-zones.service';

/** What people see of a domain and what its registrar can change. */
@Injectable()
export class DomainViewsService {
  constructor(
    private readonly registrars: DomainRegistrarsService,
    private readonly tlds: DomainTldsService,
    private readonly zones: DomainZonesService,
    private readonly contracts: DomainContractsService,
    @Inject(USERS) private readonly users: UsersApi,
    @Inject(DOMAIN_SETTINGS.token) private readonly settings: SettingsOf<typeof DOMAIN_SETTINGS>,
  ) {}

  async toView(domain: DomainEntity, actor: DomainActor): Promise<DomainView> {
    const api = this.registrars.api(domain.providerId);
    const [capabilities, zone, contract] = await Promise.all([
      this.capabilitiesOf(domain, { api }),
      this.zones.find(domain),
      this.contracts.contractOf(domain),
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
        renews && expiresAt
          ? new Date(expiresAt.getTime() - this.settings.renewalLeadDays * DAY_MS).toISOString()
          : null,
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
        renew:
          changeable &&
          renews &&
          !!api.renew &&
          !!expiresAt &&
          expiresAt.getTime() - Date.now() <= DOMAIN_EARLY_RENEWAL_MS,
        resendVerification: changeable && domain.ownerVerificationPending && !!api.resendOwnerVerification,
      },
      lastSyncedAt: domain.lastSyncedAt?.toISOString() ?? null,
      createdAt: domain.createdAt.toISOString(),
    };
  }

  /** Whose domains or contacts these are (lists of administrators). */
  async withOwnerEmails<T extends { userId: string }>(rows: T[]): Promise<Array<T & { ownerEmail: string | null }>> {
    const emails = new Map<string, string | null>();

    for (const id of new Set(rows.map((row) => row.userId))) {
      emails.set(id, (await this.users.findByIdForTenant(id))?.email ?? null);
    }

    return rows.map((row) => ({ ...row, ownerEmail: emails.get(row.userId) ?? null }));
  }

  async contactFieldsOf(domain: DomainEntity): Promise<readonly RegistrarContactField[]> {
    return (await this.offerOf(domain))?.contactFields ?? [];
  }

  /** What the registrar offers for the TLD; without a price list (own account only) what its API can do. */
  async capabilitiesOf(domain: DomainEntity, access: Pick<DomainRegistrarAccess, 'api'>): Promise<DomainCapabilities> {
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

  async supports(domain: DomainEntity, access: DomainRegistrarAccess, method: DomainRegistrarMethod): Promise<boolean> {
    const capabilities = await this.capabilitiesOf(domain, access);
    const byMethod: Partial<Record<DomainRegistrarMethod, boolean>> = {
      setContacts: capabilities.contacts,
      setNameservers: capabilities.nameservers,
      setLock: capabilities.transferLock,
      setPrivacy: capabilities.privacy,
      getAuthCode: capabilities.authCode,
    };

    return byMethod[method] ?? !!access.api[method];
  }

  private async offerOf(domain: DomainEntity): Promise<DomainTldOffer | null> {
    return await this.tlds.offerFor({ providerConfigDefaults: {} }, domain.providerId, domain.name);
  }
}
