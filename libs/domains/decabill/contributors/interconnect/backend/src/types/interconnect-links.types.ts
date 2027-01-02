import { InterconnectLinkEntity } from '../entities/interconnect-link.entity';

export type InterconnectLinkCreate = Pick<
  InterconnectLinkEntity,
  'networkId' | 'memberAId' | 'memberBId' | 'transport' | 'underlay' | 'interfaceName'
> &
  Partial<
    Pick<
      InterconnectLinkEntity,
      | 'id'
      | 'peeringId'
      | 'endpointA'
      | 'endpointB'
      | 'portA'
      | 'portB'
      | 'vni'
      | 'greKey'
      | 'pskEnabled'
      | 'transportPinned'
      | 'underlayPinned'
      | 'endpointPinA'
      | 'endpointPinB'
      | 'pskGeneration'
    >
  >;
