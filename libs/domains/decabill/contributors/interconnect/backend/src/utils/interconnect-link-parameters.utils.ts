import {
  INTERCONNECT_DEFAULT_MTU,
  INTERCONNECT_MIN_MTU,
  INTERCONNECT_TRANSPORT_OVERHEAD,
} from '../constants/interconnect-ranges.constants';
import type { InterconnectLinkEntity } from '../entities/interconnect-link.entity';
import type { InterconnectMemberKind, InterconnectTransport } from '../types/interconnect-model.types';
import type { LinkPskGenerations } from '../types/interconnect-topology.types';

import { isUnencryptedTransport } from './validation/interconnect-peers.utils';

/** Fields whose change rebuilds a link on the hosts (new pre-shared key generation). */
export function linkRebuildKey(link: InterconnectLinkEntity): string {
  return JSON.stringify([link.transport, link.underlay, link.endpointA, link.endpointB]);
}

/** External devices only speak WireGuard; servers use the network's (or the link's) transport. */
export function resolveLinkTransport(
  defaultTransport: InterconnectTransport,
  aKind: InterconnectMemberKind,
  bKind: InterconnectMemberKind,
  override?: InterconnectTransport | null,
): InterconnectTransport {
  if (aKind === 'external' || bKind === 'external') return 'wireguard';

  return override ?? defaultTransport;
}

/**
 * MTU of a link: the network's MTU or the transport default, lowered to fit the underlay (e.g. 1450 on provider
 * private networks), never below 1280.
 */
export function linkMtu(
  transport: InterconnectTransport,
  context: { networkMtu?: number | null; underlayMtu?: number | null; family?: 'ipv4' | 'ipv6' } = {},
): number {
  const base = context.networkMtu ?? INTERCONNECT_DEFAULT_MTU[transport];
  const overhead = INTERCONNECT_TRANSPORT_OVERHEAD[transport][context.family ?? 'ipv4'];
  const fitted = context.underlayMtu ? Math.min(base, context.underlayMtu - overhead) : base;

  return Math.max(INTERCONNECT_MIN_MTU, fitted);
}

/** Response flag of a link: traffic crosses the underlay unencrypted. */
export function linkIsUnencrypted(transport: InterconnectTransport): boolean {
  return isUnencryptedTransport(transport);
}

/** Next key generation, above everything either end applied (rotation: both ends get a new key). */
export function nextPskGeneration(link: Omit<LinkPskGenerations, 'pskEnabled'>): number {
  return Math.max(link.pskAppliedA, link.pskAppliedB, link.pskGeneration) + 1;
}

/**
 * Rebuilding a link rotates its pre-shared key (decision): a server-to-server link with a key gets a new generation.
 * Links to external devices keep theirs (the device holds the key from the browser; rotate it explicitly there).
 * Returns true when the generation changed.
 */
export function rotatePskOnRebuild(
  link: LinkPskGenerations,
  aKind: InterconnectMemberKind,
  bKind: InterconnectMemberKind,
): boolean {
  if (!link.pskEnabled || aKind === 'external' || bKind === 'external') return false;

  link.pskGeneration = nextPskGeneration(link);

  return true;
}
