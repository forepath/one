import { createHash } from 'node:crypto';

import { ConflictException } from '@nestjs/common';

import {
  INTERCONNECT_ADDRESS_CONFLICT_CODE,
  INTERCONNECT_PEERING_NO_PROPOSAL_CODE,
} from '../constants/interconnect-codes.constants';
import type { InterconnectNetworkEntity } from '../entities/interconnect-network.entity';

import { cidrsOverlap } from './validation/interconnect-cidr.utils';

/** SHA-256 (hex) of an invitation token: only the hash is stored. */
export function hashPeeringToken(token: string): string {
  return createHash('sha256').update(token, 'utf8').digest('hex');
}

export function noProposal(): ConflictException {
  return new ConflictException({
    message: 'The other side has no open prefix proposal',
    code: INTERCONNECT_PEERING_NO_PROPOSAL_CODE,
  });
}

/** Prefixes of one side never overlap the other side's prefixes or (when given) the other network's overlay. */
export function assertNoCrossOverlap(
  prefixes: readonly string[],
  otherPrefixes: readonly string[],
  otherNetwork: InterconnectNetworkEntity | null,
): void {
  const taken = [
    ...otherPrefixes,
    ...(otherNetwork ? [otherNetwork.ipv4Cidr, ...(otherNetwork.ipv6Cidr ? [otherNetwork.ipv6Cidr] : [])] : []),
  ];

  for (const prefix of prefixes) {
    const conflict = taken.find((other) => cidrsOverlap(other, prefix));

    if (conflict) {
      throw new ConflictException({
        message: `The prefix ${prefix} overlaps ${conflict} of the other network`,
        code: INTERCONNECT_ADDRESS_CONFLICT_CODE,
      });
    }
  }
}
