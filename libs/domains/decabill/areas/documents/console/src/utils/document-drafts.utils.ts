import type { AdminDocumentDetail, AdminDocumentPartyInput, AdminDocumentSettings } from '@decabill/documents-api';

import type {
  DocumentDraft,
  DocumentDraftFields,
  DocumentPartyDraft,
  DocumentSettingsDraft,
} from '../types/document-drafts.types';

import { documentToEditorDefinition } from './document-editor.utils';

export function partyDraftsOf(document: AdminDocumentDetail): DocumentPartyDraft[] {
  return document.parties
    .filter((party) => party.status !== 'replaced')
    .map((party) => ({
      kind: party.kind,
      action: party.action,
      roleKey: party.roleKey,
      userId: party.userId ?? '',
      name: party.name,
      email: party.email,
      company: party.company ?? '',
      address: (party.addressLines ?? []).join('\n'),
      signingOrder: party.signingOrder,
    }));
}

export function partyInputOf(party: DocumentPartyDraft): AdminDocumentPartyInput {
  const base: AdminDocumentPartyInput = {
    kind: party.kind,
    action: party.action,
    roleKey: party.action === 'sign' ? party.roleKey : null,
    signingOrder: party.signingOrder || 1,
  };

  if (party.kind === 'external') {
    return {
      ...base,
      name: party.name.trim(),
      email: party.email.trim(),
      ...(party.company.trim() ? { company: party.company.trim() } : {}),
      ...(addressLinesOf(party.address).length > 0 ? { addressLines: addressLinesOf(party.address) } : {}),
    };
  }

  return { ...base, userId: party.userId };
}

export function settingsDraftOf(document: AdminDocumentDetail): DocumentSettingsDraft {
  return {
    message: document.message ?? '',
    expiresOn: document.expiresAt ? document.expiresAt.slice(0, 10) : '',
    reminderFirstDays: document.reminderFirstDays,
    reminderIntervalDays: document.reminderIntervalDays,
    allowPaper: document.allowPaper,
    sharedWithCustomer: document.sharedWithCustomer,
  };
}

/** Settings as sent (expiry at the end of the chosen day, UTC). */
export function settingsInputOf(settings: DocumentSettingsDraft): AdminDocumentSettings {
  return {
    message: settings.message.trim() || null,
    expiresAt: settings.expiresOn ? `${settings.expiresOn}T23:59:59.000Z` : null,
    reminderFirstDays: settings.reminderFirstDays || null,
    reminderIntervalDays: settings.reminderIntervalDays || null,
    allowPaper: settings.allowPaper,
    sharedWithCustomer: settings.sharedWithCustomer,
  };
}

/** Problems of the parties the draft editor can tell at once (the server's send check has the final word). */
export function partyDraftInvalid(party: DocumentPartyDraft): boolean {
  if (party.kind === 'external') {
    return !party.name.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(party.email.trim());
  }

  return !party.userId;
}

/** Non-empty, trimmed lines of a multi-line address. */
export function addressLinesOf(address: string): string[] {
  return address
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
}

/** An empty party for the "Add party" dialog: the next role nobody signs yet, else a copy. */
export function newPartyDraft(parties: readonly DocumentPartyDraft[], roleKeys: readonly string[]): DocumentPartyDraft {
  const taken = new Set(parties.map((party) => party.roleKey));
  const role = roleKeys.find((key) => !taken.has(key)) ?? roleKeys[0] ?? null;

  return {
    kind: 'customer',
    action: role ? 'sign' : 'cc',
    roleKey: role,
    userId: '',
    name: '',
    email: '',
    company: '',
    address: '',
    signingOrder: 1,
  };
}

/** What is edited of a saved document. */
export function documentDraftOf(document: AdminDocumentDetail): DocumentDraft {
  return {
    title: document.title,
    language: document.language,
    definition: documentToEditorDefinition(document.definition, document.language, document.title),
    parties: partyDraftsOf(document),
    settings: settingsDraftOf(document),
  };
}

/** The editor keeps the title in the definition as well. It only counts once. */
export function draftFieldsOf({ settings, ...draft }: DocumentDraft): DocumentDraftFields {
  return { ...draft, definition: { ...draft.definition, title: {} }, ...settings };
}

export function draftOfFields({
  title,
  language,
  definition,
  parties,
  ...settings
}: DocumentDraftFields): DocumentDraft {
  return { title, language, definition: { ...definition, title: { [language]: title } }, parties, settings };
}
