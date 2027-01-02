import { InterconnectMemberEntity } from '../entities/interconnect-member.entity';

export type InterconnectMemberCreate = Pick<
  InterconnectMemberEntity,
  'networkId' | 'kind' | 'name' | 'role' | 'ipv4Address'
> &
  Partial<
    Pick<
      InterconnectMemberEntity,
      | 'id'
      | 'subscriptionId'
      | 'itemId'
      | 'ipv6Address'
      | 'publicKey'
      | 'endpointHost'
      | 'listenPort'
      | 'status'
      | 'syncStatus'
    >
  >;
