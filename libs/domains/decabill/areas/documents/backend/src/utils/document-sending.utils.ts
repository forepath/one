import { type DocumentDefinition, DocumentPartyAction } from '@decabill/documents-api';

import type { DocumentPartyEntity } from '../entities/document-party.entity';
import type { RenderParty } from '../types/document-render.types';

import { activeParties } from './party-rules.utils';

/** Archive key of a document's files (`{tenant}/{number}/{number}-content.pdf`). */
export function documentContentStorageKey(tenantId: string, number: string): string {
  return `${tenantId}/${number}/${number}-content.pdf`;
}

/** Parties the renderer prints (contract parties, names under signature lines). */
export function renderPartiesOf(definition: DocumentDefinition, parties: DocumentPartyEntity[]): RenderParty[] {
  const labels = new Map((definition.roles ?? []).map((role) => [role.key, role.label]));

  return activeParties(parties)
    .filter((party) => party.action === DocumentPartyAction.SIGN && party.roleKey)
    .map((party) => ({
      roleKey: party.roleKey as string,
      roleLabel: labels.get(party.roleKey as string) ?? (party.roleKey as string),
      name: party.name,
      company: party.company ?? null,
      addressLines: party.addressLines ?? null,
      email: party.email,
      kind: party.kind,
    }));
}
