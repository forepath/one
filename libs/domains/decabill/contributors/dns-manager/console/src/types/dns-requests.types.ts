import type { DnsAssignableService, DnsDomainDetail, DnsDomainList } from './dns-domains.types';
import type {
  DnsGrant,
  DnsManagerOverview,
  DnsRecord,
  DnsRecordInput,
  DnsSubdomainSuggestion,
} from './dns-manager.types';
import type { DnsRecordTarget } from './dns-records.types';
import type { DnsAccount, DnsAccountZone, DnsGrantAccess, DnsZone, DnsZoneStatus } from './dns-zones.types';

export interface DnsServiceRef {
  subscriptionId: string;
  itemId: string;
}

/** What can be loaded, by the name it has in the state. */
export interface DnsValues {
  overview: DnsManagerOverview;
  domains: DnsDomainList;
  domain: DnsDomainDetail;
  records: DnsRecord[];
  assignable: DnsAssignableService[];
  accounts: DnsAccount[];
  accountZones: DnsAccountZone[];
  zones: DnsZone[];
}

export type DnsValueName = keyof DnsValues;

export type DnsRequest =
  | { kind: 'overview'; service: DnsServiceRef; adminMode: boolean }
  | { kind: 'domains' }
  | { kind: 'domain'; domainId: string; adminMode: boolean }
  | { kind: 'records'; target: DnsRecordTarget }
  | { kind: 'assignable'; domainId: string; adminMode: boolean }
  | { kind: 'accounts' }
  | { kind: 'accountZones'; accountId: string }
  | { kind: 'zones' };

/** Everything that people can change, with what the server answers in {@link DnsChangeResults}. */
export type DnsChange =
  | { kind: 'claimSubdomain'; service: DnsServiceRef; zoneId: string; label: string }
  | { kind: 'suggestSubdomain'; service: DnsServiceRef; zoneId: string }
  | { kind: 'addZone'; service: DnsServiceRef; name: string; dnsAccountId: string | null; adminMode: boolean }
  | { kind: 'createGrant'; service: DnsServiceRef; zoneId: string; label: string | null; access: DnsGrantAccess }
  | { kind: 'updateGrantAccess'; service: DnsServiceRef; grantId: string; access: DnsGrantAccess }
  | { kind: 'removeGrant'; service: DnsServiceRef; grantId: string; adminMode: boolean }
  | {
      kind: 'assignDomain';
      domainId: string;
      service: DnsServiceRef & { access?: DnsGrantAccess };
      adminMode: boolean;
    }
  | { kind: 'unassignDomain'; domainId: string; grantId: string; adminMode: boolean }
  | { kind: 'createDomain'; name: string; dnsAccountId: string | null }
  | { kind: 'verifyDomain'; domainId: string; adminMode: boolean }
  | { kind: 'deleteDomain'; domainId: string }
  | { kind: 'createRecord'; target: DnsRecordTarget; input: DnsRecordInput }
  | { kind: 'updateRecord'; target: DnsRecordTarget; recordId: string; input: DnsRecordInput }
  | { kind: 'deleteRecord'; target: DnsRecordTarget; recordId: string };

export interface DnsChangeResults {
  claimSubdomain: DnsGrant;
  suggestSubdomain: DnsSubdomainSuggestion;
  addZone: DnsGrant;
  createGrant: DnsGrant;
  updateGrantAccess: DnsGrant;
  removeGrant: void;
  assignDomain: DnsDomainDetail;
  unassignDomain: void;
  createDomain: DnsDomainDetail;
  verifyDomain: { status: DnsZoneStatus };
  deleteDomain: void;
  createRecord: DnsRecord;
  updateRecord: DnsRecord;
  deleteRecord: void;
}

export type DnsChangeKind = keyof DnsChangeResults;
/** Changes of one area wait for each other: their buttons are off while one runs. */
export type DnsChangeArea = 'domains' | 'records' | 'suggestions';

/** Why a change was refused, and where the domain can be found instead. */
export interface DnsChangeFailure {
  kind: DnsChangeKind;
  message: string;
  link: string[] | null;
}

/** A page, tab or table that forgets its values and ends its requests when it closes. */
export type DnsView = 'service' | 'domains' | 'domain' | 'records' | 'ownDomainForm';
