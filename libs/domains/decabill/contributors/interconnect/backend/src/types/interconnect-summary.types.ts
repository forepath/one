/** Private network of a host (Network Manager detection), cached for the underlay choice of links. */
export interface InterconnectSummaryPrivateNetwork {
  interface: string;
  cidr: string;
  address: string | null;
  family: 'ipv4' | 'ipv6';
  providerMatch: boolean;
}
