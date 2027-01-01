import { InterconnectBgpPeersRepository } from './interconnect-bgp-peers.repository';
import { InterconnectChangesRepository } from './interconnect-changes.repository';
import { InterconnectLinksRepository } from './interconnect-links.repository';
import { InterconnectMembersRepository } from './interconnect-members.repository';
import { InterconnectNetworkUsesRepository } from './interconnect-network-uses.repository';
import { InterconnectNetworksRepository } from './interconnect-networks.repository';
import { InterconnectPeeringsRepository } from './interconnect-peerings.repository';
import { InterconnectPolicyRulesRepository } from './interconnect-policy-rules.repository';
import { InterconnectSubnetsRepository } from './interconnect-subnets.repository';
import { InterconnectSummariesRepository } from './interconnect-summaries.repository';
import { InterconnectUlaRepository } from './interconnect-ula.repository';

/** Every Interconnect repository (providers of the contributor module). */
export const INTERCONNECT_REPOSITORIES = [
  InterconnectNetworksRepository,
  InterconnectMembersRepository,
  InterconnectLinksRepository,
  InterconnectSubnetsRepository,
  InterconnectPolicyRulesRepository,
  InterconnectNetworkUsesRepository,
  InterconnectBgpPeersRepository,
  InterconnectPeeringsRepository,
  InterconnectChangesRepository,
  InterconnectUlaRepository,
  InterconnectSummariesRepository,
];
