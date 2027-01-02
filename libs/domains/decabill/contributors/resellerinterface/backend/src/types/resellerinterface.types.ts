export type FormValue =
  | string
  | number
  | boolean
  | readonly FormValue[]
  | { readonly [key: string]: FormValue | undefined };

export interface RiAnswer {
  state?: number;
  stateName?: string;
  stateParam?: string;
  [key: string]: unknown;
}

export interface RiDomain {
  domainID: number;
  domain: string;
  domainAce?: string;
  state?: string;
  subState?: string;
  cancellationDate?: string | null;
  transferLock?: boolean;
  whoisPrivacy?: boolean;
  nameserver?: Record<string, { nameserver?: string }[]>;
  dnssec?: Record<string, RiDnssec[]>;
}

export interface RiDnssec {
  type?: string;
  dnskeyFlag?: number | string | null;
  dnskeyAlgorithm?: number | string | null;
  dsTag?: number | string | null;
  dsAlgorithm?: number | string | null;
  dsHash?: number | string | null;
  key?: string | null;
}

export interface RiTldPrices {
  tld: string;
  products?: Record<string, { prices?: Record<string, { total?: { net?: string } }> }>;
}

export interface RiRecord {
  id: number;
  name?: string;
  ttl?: number;
  type: string;
  priority?: number | null;
  content?: string;
}
