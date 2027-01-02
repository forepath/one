/** Who asks: the customer (`userId`) or an admin. Admins may always write. */
export interface DnsManagerActor {
  readonly userId?: string;
  readonly asAdmin?: boolean;
}

/** The add-on that a record belongs to, and what it is for there. */
export interface DnsRecordOwner {
  /** Key of the add-on. */
  readonly module: string;
  /** Id of the other add-on, for example of an installed application. */
  readonly ref: string;
}

/** A domain or a subdomain that a service can use. */
export interface DnsServiceDomain {
  readonly id: string;
  /** Everything of it is below this name. */
  readonly root: string;
  /** Whether the asking person may change records. */
  readonly writable: boolean;
  readonly zone: {
    readonly kind: 'platform' | 'customer';
    readonly status: 'pending' | 'active' | 'error';
  };
}

export interface DnsServiceOverview {
  readonly grants: readonly DnsServiceDomain[];
}

export interface OwnedDnsRecordInput {
  /** Id of the domain from the overview. */
  readonly grantId: string;
  readonly type: 'A' | 'AAAA' | 'CNAME';
  /** Relative to the domain (`www`, `@`) or complete. */
  readonly name: string;
  readonly content: string;
  readonly ttl?: number;
}

/** A record that another add-on has created. */
export interface OwnedDnsRecord {
  /** Complete name of the record. */
  readonly name: string;
  readonly ownerModule: string;
  readonly ownerRef: string;
}

/** The zone of a registered domain. */
export interface DnsDomainZone {
  readonly id: string;
  /** `active` once the nameservers of the domain are in use. */
  readonly status: 'pending' | 'active' | 'error';
  readonly nameservers: string[];
}

export interface DnsDomainZoneInput {
  readonly userId: string;
  readonly subscriptionId: string;
  readonly itemId: string;
  readonly name: string;
  /** The DNS account of the customer that gets the zone. `null`: the DNS provider of the operator. */
  readonly dnsAccountId: string | null;
  /** A zone that is already at the operator's provider belongs to this domain. */
  readonly adoptExisting: boolean;
}

export interface DnsDomainSigning {
  readonly enabled: boolean;
  /** What the registry of the domain has to publish. `null` until the zone is signed. */
  readonly ds: {
    readonly keyTag: number;
    readonly algorithm: number;
    readonly digestType: number;
    readonly digest: string;
    readonly publicKey?: string;
  } | null;
}
