import { DocumentPartyAction, DocumentPartyStatus } from '@decabill/documents-api';

import type { DocumentPartyEntity } from '../entities/document-party.entity';
import type { DocumentPartyCounts } from '../types/documents-events.types';

/** Signer counters of the webhook payloads (replaced parties do not count). */
export function documentPartyCounts(parties: readonly DocumentPartyEntity[]): DocumentPartyCounts {
  const active = parties.filter((party) => party.status !== DocumentPartyStatus.REPLACED);
  const signers = active.filter((party) => party.action === DocumentPartyAction.SIGN);

  return {
    signers: signers.length,
    signed: signers.filter((party) => party.status === DocumentPartyStatus.SIGNED).length,
    copyRecipients: active.length - signers.length,
  };
}
