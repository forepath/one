import { InterconnectNetworkEntity } from '../entities/interconnect-network.entity';

export type InterconnectNetworkCreate = Pick<
  InterconnectNetworkEntity,
  'userId' | 'name' | 'ipv4Cidr' | 'ipv6Cidr' | 'mode' | 'defaultTransport' | 'defaultPolicy'
> &
  Partial<Pick<InterconnectNetworkEntity, 'id' | 'description' | 'mtu' | 'asn' | 'ospfArea' | 'bfd'>>;
