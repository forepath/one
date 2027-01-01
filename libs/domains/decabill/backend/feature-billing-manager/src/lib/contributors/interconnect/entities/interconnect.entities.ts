import { InterconnectBgpPeerEntity } from './interconnect-bgp-peer.entity';
import { InterconnectChangeEntity } from './interconnect-change.entity';
import { InterconnectLinkEntity } from './interconnect-link.entity';
import { InterconnectMemberEntity } from './interconnect-member.entity';
import { InterconnectNetworkUseEntity } from './interconnect-network-use.entity';
import { InterconnectNetworkEntity } from './interconnect-network.entity';
import { InterconnectPeeringEntity } from './interconnect-peering.entity';
import { InterconnectPolicyRuleEntity } from './interconnect-policy-rule.entity';
import { InterconnectSubnetEntity } from './interconnect-subnet.entity';
import { InterconnectSummaryEntity } from './interconnect-summary.entity';
import { InterconnectUlaEntity } from './interconnect-ula.entity';

/** Every Interconnect entity (TypeOrmModule.forFeature of the contributor module). */
export const INTERCONNECT_ENTITIES = [
  InterconnectNetworkEntity,
  InterconnectMemberEntity,
  InterconnectLinkEntity,
  InterconnectSubnetEntity,
  InterconnectPolicyRuleEntity,
  InterconnectNetworkUseEntity,
  InterconnectBgpPeerEntity,
  InterconnectPeeringEntity,
  InterconnectChangeEntity,
  InterconnectUlaEntity,
  InterconnectSummaryEntity,
];
