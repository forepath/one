import { INTERCONNECT_MAX_COMMENT_LENGTH } from '../constants/interconnect-limits.constants';
import type { InterconnectPolicyRuleInput } from '../types/interconnect-mutations.types';
import type { InterconnectPolicyRow } from '../types/interconnect-views.types';
import type {
  InterconnectMember,
  InterconnectPolicy,
  InterconnectPolicyEndpointKind,
  InterconnectPolicyProtocol,
  InterconnectSubnet,
} from '../types/interconnect.types';

import { looksLikeCidr, looksLikePortRange } from './interconnect-inputs.utils';

export function newPolicyRow(): InterconnectPolicyRow {
  return {
    action: 'allow',
    protocol: 'any',
    port: '',
    sourceKind: 'any',
    sourceRef: '',
    destinationKind: 'any',
    destinationRef: '',
    comment: '',
  };
}

export function toPolicyRows(policy: InterconnectPolicy | null): InterconnectPolicyRow[] {
  return (policy?.rules ?? []).map((rule) => ({
    action: rule.action,
    protocol: rule.protocol,
    port: rule.port ?? '',
    sourceKind: rule.sourceKind,
    sourceRef: rule.sourceRef ?? '',
    destinationKind: rule.destinationKind,
    destinationRef: rule.destinationRef ?? '',
    comment: rule.comment ?? '',
  }));
}

export function portAllowed(protocol: InterconnectPolicyProtocol): boolean {
  return protocol === 'tcp' || protocol === 'udp';
}

export function endpointValid(
  kind: InterconnectPolicyEndpointKind,
  ref: string,
  context: { memberIds: ReadonlySet<string>; subnetIds: ReadonlySet<string> },
): boolean {
  switch (kind) {
    case 'any':
      return true;
    case 'member':
      return context.memberIds.has(ref);
    case 'subnet':
      return context.subnetIds.has(ref);
    case 'cidr':
      return looksLikeCidr(ref);
  }
}

export function policyRowValid(
  row: InterconnectPolicyRow,
  context: { memberIds: ReadonlySet<string>; subnetIds: ReadonlySet<string> },
): boolean {
  return (
    looksLikePortRange(row.port) &&
    (portAllowed(row.protocol) || !row.port.trim()) &&
    endpointValid(row.sourceKind, row.sourceRef.trim(), context) &&
    endpointValid(row.destinationKind, row.destinationRef.trim(), context) &&
    row.comment.length <= INTERCONNECT_MAX_COMMENT_LENGTH
  );
}

/** Request rules of the editor rows (refs only where the kind needs one, ports only for TCP / UDP). */
export function toPolicyInput(rows: readonly InterconnectPolicyRow[]): InterconnectPolicyRuleInput[] {
  return rows.map((row) => ({
    action: row.action,
    protocol: row.protocol,
    ...(portAllowed(row.protocol) && row.port.trim() ? { port: row.port.trim() } : {}),
    sourceKind: row.sourceKind,
    ...(row.sourceKind !== 'any' ? { sourceRef: row.sourceRef.trim() } : {}),
    destinationKind: row.destinationKind,
    ...(row.destinationKind !== 'any' ? { destinationRef: row.destinationRef.trim() } : {}),
    ...(row.comment.trim() ? { comment: row.comment.trim() } : {}),
  }));
}

/** Readable side of a policy rule (member name, subnet CIDR, CIDR or "Any"). */
export function policyEndpointLabel(
  kind: InterconnectPolicyEndpointKind,
  ref: string | null,
  members: readonly InterconnectMember[],
  subnets: readonly InterconnectSubnet[],
  anyLabel: string,
): string {
  switch (kind) {
    case 'any':
      return anyLabel;
    case 'member':
      return members.find((member) => member.id === ref)?.name ?? ref ?? '-';
    case 'subnet':
      return subnets.find((subnet) => subnet.id === ref)?.cidr ?? ref ?? '-';
    case 'cidr':
      return ref ?? '-';
  }
}
