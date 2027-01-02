import {
  DOCUMENT_MAX_PARTIES,
  type DocumentDefinition,
  DocumentPartyAction,
  DocumentPartyStatus,
} from '@decabill/documents-api';

import type { PartyLike } from '../types/document-parties.types';

import type { CollectedDocumentField } from './document-definition.utils';

/** Active (not replaced) parties. */
export function activeParties<T extends PartyLike>(parties: T[]): T[] {
  return parties.filter((party) => party.status !== DocumentPartyStatus.REPLACED);
}

/**
 * Party rules checked on every save: signers have a known role and each role has at most one signer; copy recipients
 * have no role.
 */
export function partyRuleErrors(definition: DocumentDefinition, parties: PartyLike[]): string[] {
  const errors: string[] = [];
  const roles = new Set((definition?.roles ?? []).map((role) => role.key));
  const taken = new Set<string>();
  const active = activeParties(parties);

  if (active.length > DOCUMENT_MAX_PARTIES) {
    errors.push(`at most ${DOCUMENT_MAX_PARTIES} parties`);
  }

  active.forEach((party, index) => {
    const where = `party ${index + 1}`;

    if (party.action === DocumentPartyAction.CC) {
      if (party.roleKey) errors.push(`${where}: copy recipients have no role`);

      return;
    }

    if (!party.roleKey) errors.push(`${where}: a signer needs a role`);
    else if (!roles.has(party.roleKey)) errors.push(`${where}: unknown role "${party.roleKey}"`);
    else if (taken.has(party.roleKey)) errors.push(`${where}: role "${party.roleKey}" already has a signer`);
    else taken.add(party.roleKey);
  });

  return errors;
}

/**
 * Additional rules for sending: at least one signer, every role with fields has exactly one signer and every signer
 * has at least one field to fill.
 */
export function partySendErrors(fields: CollectedDocumentField[], parties: PartyLike[]): string[] {
  const errors: string[] = [];
  const signers = activeParties(parties).filter((party) => party.action === DocumentPartyAction.SIGN);
  const fieldRoles = new Set(fields.map((field) => field.role));
  const signerRoles = signers.map((party) => party.roleKey).filter((role): role is string => Boolean(role));

  if (!signers.length) errors.push('at least one signer is required');

  for (const role of fieldRoles) {
    const count = signerRoles.filter((key) => key === role).length;

    if (count !== 1) errors.push(`role "${role}" needs exactly one signer (has ${count})`);
  }

  for (const role of new Set(signerRoles)) {
    if (!fieldRoles.has(role)) errors.push(`role "${role}" has no field to sign`);
  }

  return errors;
}
