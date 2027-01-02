import {
  DocumentFieldType,
  DocumentPartyAction,
  DocumentPartyKind,
  DocumentSignatureMethod,
} from '@decabill/documents-api';

import type { DocumentPartyEntity } from '../entities/document-party.entity';
import type { DocumentEntity } from '../entities/document.entity';
import type { ExternalSignerEntity } from '../entities/external-signer.entity';
import { DocumentDeadlinesService } from '../services/signing/document-deadlines.service';
import { DocumentInvitationsService } from '../services/signing/document-invitations.service';
import { DocumentSignerAuthService } from '../services/signing/document-signer-auth.service';
import { DocumentSigningSessionsService } from '../services/signing/document-signing-sessions.service';
import { DocumentSigningService } from '../services/signing/document-signing.service';

import { FakeSigningRepository } from './signing-repository.testing';
import { CONTENT, clone, createSigning, document, field, makePng, party, required } from './signing-rows.testing';

export interface SigningFixture {
  repository: FakeSigningRepository;
  notifications: Record<string, jest.Mock>;
  completion: { complete: jest.Mock };
  signing: ReturnType<typeof createSigning>;
  fileStorage: { readFile: jest.Mock; writeFile: jest.Mock };
  externalSigners: { rows: ExternalSignerEntity[]; getOrCreate: jest.Mock };
  invitations: DocumentInvitationsService;
  sessions: DocumentSigningSessionsService;
  deadlines: DocumentDeadlinesService;
  service: DocumentSigningService;
  stored: (id: string) => DocumentPartyEntity;
  doc: () => DocumentEntity;
  /** Asks for a code and enters it. */
  confirm: (partyId: string) => Promise<string>;
  signAs: (
    partyId: string,
    overrides?: Record<string, unknown>,
  ) => ReturnType<DocumentSigningService['recordSignature']>;
}

/** The signing services on a repository in memory: one document, an employee, an external signer and a copy. */
export function createSigningFixture(): SigningFixture {
  const repository = new FakeSigningRepository();
  const signing = createSigning();
  const notifications: Record<string, jest.Mock> = {
    partyInvited: jest.fn(),
    partyReminded: jest.fn(),
    signingCode: jest.fn(),
    partyViewed: jest.fn(),
    partySigned: jest.fn(),
    partyDeclined: jest.fn(),
    expired: jest.fn(),
  };
  const completion = { complete: jest.fn() };
  const fileStorage = { readFile: jest.fn(async () => CONTENT), writeFile: jest.fn() };
  const storedFiles = {
    registerFromBuffer: jest.fn(async (input: { storageKey: string }) => ({ id: `sf:${input.storageKey}` })),
  };
  const rows: ExternalSignerEntity[] = [];
  const externalSigners = {
    rows,
    getOrCreate: jest.fn(async (email: string, name: string) => {
      const normalized = email.trim().toLowerCase();
      let row = rows.find((r) => r.email === normalized);

      if (!row) {
        row = { id: `ext-${rows.length + 1}`, email: normalized, name } as ExternalSignerEntity;
        rows.push(row);
      }

      return row;
    }),
  };
  const signerAuth = new DocumentSignerAuthService(
    repository as never,
    notifications as never,
    { findByIdForTenant: jest.fn(async () => null) } as never,
    { canConfirm: jest.fn(async () => false), assertConfirmed: jest.fn() },
  );
  const auditLog = { log: jest.fn() };
  const invitations = new DocumentInvitationsService(
    repository as never,
    notifications as never,
    completion as never,
    {
      getFrontendUrlForTenant: () => 'https://console.example',
    } as never,
  );
  const sessions = new DocumentSigningSessionsService(
    repository as never,
    notifications as never,
    fileStorage as never,
    { localizedSetting: jest.fn(() => ''), defaultLanguage: jest.fn(() => 'en') } as never,
    { findByUserId: jest.fn(async () => ({ city: 'Berlin' })) } as never,
    { findByUserId: jest.fn(async () => ({ city: 'Hamburg' })) } as never,
  );
  const deadlines = new DocumentDeadlinesService(
    repository as never,
    notifications as never,
    invitations,
    auditLog as never,
  );
  const service = new DocumentSigningService(
    repository as never,
    sessions,
    invitations,
    signerAuth,
    notifications as never,
    signing as never,
    externalSigners as never,
    fileStorage as never,
    storedFiles as never,
    auditLog as never,
  );

  repository.documents = [document()];
  repository.parties = [
    party({
      id: 'emp',
      kind: DocumentPartyKind.EMPLOYEE,
      userId: 'u-emp',
      roleKey: 'issuer',
      name: 'Erika Employee',
      email: 'erika@example.com',
      signingOrder: 1,
    }),
    party({
      id: 'ext',
      kind: DocumentPartyKind.EXTERNAL,
      roleKey: 'client',
      name: 'Max Extern',
      email: ' Max@Example.com ',
      signingOrder: 2,
    }),
    party({
      id: 'cc',
      kind: DocumentPartyKind.EXTERNAL,
      action: DocumentPartyAction.CC,
      roleKey: null,
      name: 'Copy',
      email: 'cc@example.com',
      signingOrder: 1,
    }),
  ];
  repository.fields = [
    field({ id: 'f1', fieldKey: 'sig_b1_issuer', type: DocumentFieldType.SIGNATURE, roleKey: 'issuer' }),
    field({ id: 'f2', fieldKey: 'date_issuer', type: DocumentFieldType.DATE, roleKey: 'issuer' }),
    field({ id: 'f3', fieldKey: 'loc_issuer', type: DocumentFieldType.LOCATION, roleKey: 'issuer' }),
    field({ id: 'f4', fieldKey: 'agree_client', type: DocumentFieldType.CHECKBOX, roleKey: 'client' }),
    field({ id: 'f5', fieldKey: 'sig_b1_client', type: DocumentFieldType.SIGNATURE, roleKey: 'client' }),
    field({ id: 'f6', fieldKey: 'note_client', type: DocumentFieldType.TEXT, roleKey: 'client', required: false }),
  ];

  const stored = (id: string): DocumentPartyEntity => required(repository.parties.find((p) => p.id === id));
  const doc = (): DocumentEntity => repository.documents[0];

  /** Real code flow: request (code captured from the notification) and verify -> confirmation token. */
  async function confirm(partyId: string): Promise<string> {
    await signerAuth.requestCode(doc(), clone(stored(partyId)), stored(partyId).email);

    const code = required(notifications.signingCode.mock.calls.at(-1))[2] as string;

    return (await signerAuth.verifyCode(doc(), clone(stored(partyId)), code)).confirmationToken;
  }

  async function signAs(
    partyId: string,
    overrides: Record<string, unknown> = {},
  ): ReturnType<DocumentSigningService['recordSignature']> {
    const confirmationToken = await confirm(partyId);

    return await service.recordSignature({
      document: clone(doc()),
      party: clone(stored(partyId)),
      method: DocumentSignatureMethod.ELECTRONIC,
      confirmationToken,
      fields: {},
      signatureImage: makePng(400, 120),
      location: 'Munich',
      timeZone: 'Europe/Berlin',
      consent: true,
      meta: { ipAddress: '203.0.113.7', userAgent: 'jest' },
      ...overrides,
    });
  }

  return {
    repository,
    notifications,
    completion,
    signing,
    fileStorage,
    externalSigners,
    invitations,
    sessions,
    deadlines,
    service,
    stored,
    doc,
    confirm,
    signAs,
  };
}
