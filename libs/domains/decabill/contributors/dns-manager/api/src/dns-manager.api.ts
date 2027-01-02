import type {
  DnsDomainSigning,
  DnsDomainZone,
  DnsDomainZoneInput,
  DnsManagerActor,
  DnsRecordOwner,
  DnsServiceOverview,
  OwnedDnsRecord,
  OwnedDnsRecordInput,
} from './types/dns-manager.types';

/** What other areas and contributors may use. */
export interface DnsManagerApi {
  /** The domains of a service as the asking person sees them. */
  overview(subscriptionId: string, itemId: string, actor: DnsManagerActor): Promise<DnsServiceOverview>;

  /**
   * Creates or keeps a record that belongs to the calling add-on. The same access and limits apply as in the DNS add-on
   * itself, and records of others are never taken over.
   */
  ensureOwnedRecord(
    subscriptionId: string,
    itemId: string,
    owner: DnsRecordOwner,
    input: OwnedDnsRecordInput,
    actor: DnsManagerActor,
  ): Promise<void>;
  /** Goes on after an error of a provider. The answer is how many records are gone. */
  removeOwnedRecords(subscriptionId: string, owner: { module: string; ref?: string }): Promise<number>;
  listOwnedRecords(subscriptionId: string, ownerModule: string): Promise<OwnedDnsRecord[]>;
  /** The service of the calling add-on ends: forgets its records and removes them from domains of customers. */
  deleteOwnedRows(itemId: string, ownerModule: string): Promise<void>;

  /** Refuses a DNS account that is not the customer's, cannot be used or is not allowed by the plan. */
  assertDnsAccount(userId: string, planId: string, dnsAccountId: string | null): Promise<void>;
  /** The zone of a registered domain, assigned to its service. Refuses (409) a zone of somebody else. */
  ensureDomainZone(input: DnsDomainZoneInput): Promise<DnsDomainZone>;
  /** `null` when the customer does not have the zone anymore. */
  findOwnZone(userId: string, zoneId: string): Promise<DnsDomainZone | null>;
  /** Takes a zone as `ensureDomainZone` and `findOwnZone` return it. */
  supportsDnssec(zone: DnsDomainZone): Promise<boolean>;
  /** Signs the zone or stops signing it. Takes a zone as `ensureDomainZone` and `findOwnZone` return it. */
  dnssec(zone: DnsDomainZone, enabled: boolean): Promise<DnsDomainSigning>;
}
