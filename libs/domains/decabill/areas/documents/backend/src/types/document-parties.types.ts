import { DocumentPartyAction, DocumentPartyKind } from '@decabill/documents-api';

import type { DocumentPartyEntity } from '../entities/document-party.entity';

/** Party input (create / update / replace). */
export interface DocumentPartyInput {
  kind: DocumentPartyKind;
  action?: DocumentPartyAction;
  roleKey?: string | null;
  userId?: string;
  name?: string;
  email?: string;
  company?: string;
  addressLines?: string[];
  signingOrder?: number;
}

export type PartyLike = Pick<DocumentPartyEntity, 'roleKey' | 'action' | 'status' | 'kind'>;

export interface AddressSource {
  addressLine1?: string | null;
  addressLine2?: string | null;
  postalCode?: string | null;
  city?: string | null;
  country?: string | null;
}
