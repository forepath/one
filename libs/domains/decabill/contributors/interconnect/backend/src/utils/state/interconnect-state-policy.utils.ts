import type { DesiredMember, DesiredNetworkUse, DesiredSubnet } from '../../types/interconnect-desired-state.types';
import type { HostNetworkUse, InterconnectOwnedRule } from '../../types/interconnect-host-state.types';
import type { InterconnectPolicyRuleSpec } from '../../types/interconnect-validation.types';

import { collapseCidrs, memberAddresses } from './interconnect-state-addresses.utils';

/**
 * What the uses of its networks mean for one server: `local` when it takes part itself (its ports are open for the
 * other members of the use and closed on every mesh interface), `forwards` when it passes on traffic between them.
 */
export function hostNetworkUses(
  uses: readonly DesiredNetworkUse[],
  local: DesiredMember,
  membersById: ReadonlyMap<string, DesiredMember>,
  interfaces: readonly string[],
  forwards: boolean,
): HostNetworkUse[] {
  return uses.flatMap((use) => {
    if (use.networkId !== local.networkId || interfaces.length === 0) return [];

    const takesPart = use.memberIds.includes(local.id);
    // Docker and the like only talk over the IPv4 address: IPv6 stays closed.
    const members = collapseCidrs(
      use.memberIds.flatMap((id) => {
        const member = membersById.get(id);

        return member ? [`${member.ipv4Address}/32`] : [];
      }),
    );

    if (members.length === 0 || (!takesPart && !forwards)) return [];

    return [
      {
        module: use.moduleKey,
        members,
        ports: use.ports.map((port) => ({ ...port })),
        interfaces: [...new Set(interfaces)],
        local: takesPart,
        forwards,
      },
    ];
  });
}

export function resolvePolicyRef(
  kind: InterconnectPolicyRuleSpec['sourceKind'],
  ref: string | null,
  membersById: ReadonlyMap<string, DesiredMember>,
  subnetsById: ReadonlyMap<string, DesiredSubnet>,
): string[] | null | 'unresolved' {
  switch (kind) {
    case 'any':
      return null;

    case 'member': {
      const member = ref ? membersById.get(ref) : undefined;

      return member ? memberAddresses(member) : 'unresolved';
    }

    case 'subnet': {
      const subnet = ref ? subnetsById.get(ref) : undefined;

      return subnet ? [subnet.cidr] : 'unresolved';
    }

    default:
      return ref ? [ref] : 'unresolved';
  }
}

export function meshInterfaceOpening(
  ref: string,
  chain: 'input' | 'forward',
  inInterface: string,
  outInterface: string | null,
): InterconnectOwnedRule {
  return {
    ref,
    chain,
    action: 'allow',
    protocol: 'any',
    portFrom: null,
    portTo: null,
    source: null,
    family: 'both',
    inInterface,
    outInterface,
    comment: 'Interconnect mesh',
  };
}
