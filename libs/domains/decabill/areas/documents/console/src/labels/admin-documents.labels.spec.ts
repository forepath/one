import { DOCUMENT_LINK_TYPES } from '@decabill/documents-api';

import { ADMIN_DOCUMENT_STATUSES } from '../constants/documents.constants';

import {
  adminDocumentAuthMethodLabel,
  adminDocumentEventLabel,
  adminDocumentLinkTypeLabel,
  adminDocumentMethodLabel,
  adminDocumentPartyActionLabel,
  adminDocumentPartyKindLabel,
  adminDocumentPartyStatusColor,
  adminDocumentPartyStatusLabel,
  adminDocumentState,
} from './admin-documents.labels';

describe('document-labels', () => {
  it('names every status and link type differently', () => {
    const states = ADMIN_DOCUMENT_STATUSES.map((status) => adminDocumentState(status));
    const links = DOCUMENT_LINK_TYPES.map((type) => adminDocumentLinkTypeLabel(type));

    expect(new Set(states.map(({ label }) => label)).size).toBe(ADMIN_DOCUMENT_STATUSES.length);
    expect(states.every(({ tone, icon }) => tone && icon)).toBe(true);
    expect(new Set(links).size).toBe(DOCUMENT_LINK_TYPES.length);
  });

  it('names the parties and what they do', () => {
    expect((['employee', 'customer', 'external'] as const).map((kind) => adminDocumentPartyKindLabel(kind))).toEqual([
      'Employee',
      'Customer',
      'External',
    ]);
    expect([adminDocumentPartyActionLabel('sign'), adminDocumentPartyActionLabel('cc')]).toEqual([
      'Signs',
      'Receives a copy',
    ]);

    const statuses = ['pending', 'invited', 'viewed', 'signed', 'declined', 'replaced'] as const;

    expect(
      statuses.map((status) => [adminDocumentPartyStatusLabel(status), adminDocumentPartyStatusColor(status)]),
    ).toEqual([
      ['Waiting', 'info'],
      ['Invited', 'warning'],
      ['Viewed', 'warning'],
      ['Signed', 'success'],
      ['Declined', 'danger'],
      ['Replaced', 'secondary'],
    ]);
  });

  it('names how somebody signed and what happened', () => {
    expect([adminDocumentMethodLabel('paper'), adminDocumentMethodLabel('electronic')]).toEqual([
      'On paper',
      'Electronic',
    ]);
    expect(adminDocumentAuthMethodLabel('email_code')).toBe('Email code');
    expect(adminDocumentEventLabel('party_replaced')).toBe('Party replaced');
    expect(adminDocumentEventLabel('delivered')).toBe('Copy sent');
  });
});
