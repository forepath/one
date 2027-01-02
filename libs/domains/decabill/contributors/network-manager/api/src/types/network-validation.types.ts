import type { NetworkFamily } from './network-firewall-rule.types';

export interface NetworkCidr {
  address: string;
  prefixLength: number;
  family: NetworkFamily;
  /** `address/prefixLength`. */
  cidr: string;
}

export type ValidationResult<T> = { value: T } | { error: string };
