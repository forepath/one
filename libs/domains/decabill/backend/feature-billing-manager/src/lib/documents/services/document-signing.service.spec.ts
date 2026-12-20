import { createHash } from 'crypto';

import { BadRequestException, ConflictException } from '@nestjs/common';

import { SigningKeyKind, SigningKeyOwnerType } from '../../signing/constants/signing.constants';
import type { SigningKeyEntity } from '../../signing/entities/signing-key.entity';
import { SigningKeysService } from '../../signing/services/signing-keys.service';
import { importSigningKey, verifyDetachedRaw } from '../../signing/utils/signing-crypto.util';
import {
  DocumentEventType,
  DocumentFieldType,
  DocumentPartyAction,
  DocumentPartyKind,
  DocumentPartyStatus,
  DocumentSignatureMethod,
  DocumentSignerAuthMethod,
  DocumentStatus,
} from '../constants/document.constants';
import type { DocumentFieldEntity } from '../entities/document-field.entity';
import type { DocumentPartyEntity } from '../entities/document-party.entity';
import type { DocumentSignatureEntity } from '../entities/document-signature.entity';
import type { DocumentEntity } from '../entities/document.entity';
import type { ExternalSignerEntity } from '../entities/external-signer.entity';
import type { DocumentSigningTransaction } from '../repositories/document-party-signing.repository';

import { DocumentSignerAuthService } from './document-signer-auth.service';
import { DocumentSigningService } from './document-signing.service';
import { computeSignedHash, hashSigningToken } from './document-signing.utils';

/** The value, failing the test when it is missing (instead of a non-null assertion). */
function required<T>(value: T | null | undefined): T {
  if (value === null || value === undefined) throw new Error('Expected a value');

  return value;
}

const CONTENT = Buffer.from('%PDF-1.7 frozen content');
const CONTENT_SHA = createHash('sha256').update(CONTENT).digest('hex');

function makePng(width: number, height: number): Buffer {
  const ihdr = Buffer.alloc(25);

  ihdr.writeUInt32BE(13, 0);
  ihdr.write('IHDR', 4, 'ascii');
  ihdr.writeUInt32BE(width, 8);
  ihdr.writeUInt32BE(height, 12);

  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    ihdr,
    Buffer.from([0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82]),
  ]);
}

/** Deep copy keeping Dates and Buffers of this realm. */
function clone<T>(value: T): T {
  if (value === null || typeof value !== 'object') return value;

  if (value instanceof Date) return new Date(value.getTime()) as T;

  if (Buffer.isBuffer(value)) return Buffer.from(value) as T;

  if (Array.isArray(value)) return value.map((entry) => clone(entry)) as T;

  return Object.fromEntries(Object.entries(value).map(([key, entry]) => [key, clone(entry)])) as T;
}

/** In-memory signing repository: copies on read / write, rollback on failed transactions, unique evidence per party. */
class FakeSigningRepository {
  documents: DocumentEntity[] = [];
  parties: DocumentPartyEntity[] = [];
  fields: DocumentFieldEntity[] = [];
  signatures: DocumentSignatureEntity[] = [];
  events: Array<{ type: DocumentEventType; partyId?: string | null; details?: Record<string, unknown> | null }> = [];

  findDocument = jest.fn(async (id: string) => clone(this.documents.find((d) => d.id === id) ?? null));
  findParty = jest.fn(async (documentId: string, id: string) =>
    clone(this.parties.find((p) => p.id === id && p.documentId === documentId) ?? null),
  );
  findPartyByTokenHash = jest.fn(async (hash: string) =>
    clone(this.parties.find((p) => p.accessTokenHash === hash) ?? null),
  );
  listParties = jest.fn(async (documentId: string) => clone(this.parties.filter((p) => p.documentId === documentId)));
  listFields = jest.fn(async (documentId: string) => clone(this.fields.filter((f) => f.documentId === documentId)));
  updateParty = jest.fn(async (id: string, patch: Partial<DocumentPartyEntity>) => {
    Object.assign(required(this.parties.find((p) => p.id === id)), clone(patch));
  });
  registerFailedCodeAttempt = jest.fn(async (id: string, max: number) => {
    const party = required(this.parties.find((p) => p.id === id));

    party.otpFailedAttempts = (party.otpFailedAttempts ?? 0) + 1;

    if (party.otpFailedAttempts >= max) {
      party.otpCode = null;
      party.otpExpiresAt = null;
    }

    return party.otpFailedAttempts;
  });
  clearAccess = jest.fn(async (documentId: string) => {
    for (const party of this.parties.filter((p) => p.documentId === documentId)) {
      Object.assign(party, {
        accessTokenHash: null,
        accessTokenExpiresAt: null,
        otpCode: null,
        otpExpiresAt: null,
        otpFailedAttempts: 0,
        confirmationTokenHash: null,
        confirmationExpiresAt: null,
        confirmationMethod: null,
      });
    }
  });
  clearPartyAccess = jest.fn(async (id: string) => {
    Object.assign(required(this.parties.find((p) => p.id === id)), {
      accessTokenHash: null,
      confirmationTokenHash: null,
    });
  });
  appendEvent = jest.fn(async (input: { type: DocumentEventType; partyId?: string | null }) => {
    this.events.push(input);
  });
  findDueReminderDocumentIds = jest.fn(async () => this.documents.map((d) => d.id));
  findExpiredDocumentIds = jest.fn(async () => this.documents.map((d) => d.id));

  inDocumentTransaction = jest.fn(
    async <T>(documentId: string, work: (tx: DocumentSigningTransaction) => Promise<T>) => {
      const snapshot = clone({
        documents: this.documents,
        parties: this.parties,
        fields: this.fields,
        signatures: this.signatures,
        events: this.events,
      });
      const document = clone(this.documents.find((d) => d.id === documentId) ?? null);

      if (!document) {
        return null;
      }

      const replace = <E extends { id: string }>(list: E[], entity: E) => {
        const index = list.findIndex((entry) => entry.id === entity.id);

        list[index] = clone(entity);
      };
      const tx: DocumentSigningTransaction = {
        document,
        lockParty: async (id) => clone(this.parties.find((p) => p.id === id && p.documentId === documentId) ?? null),
        listParties: async () => clone(this.parties.filter((p) => p.documentId === documentId)),
        listFields: async () => clone(this.fields.filter((f) => f.documentId === documentId)),
        saveDocument: async (entity) => {
          replace(this.documents, entity);

          return entity;
        },
        saveParty: async (entity) => {
          replace(this.parties, entity);

          return entity;
        },
        saveFields: async (entities) => entities.forEach((entity) => replace(this.fields, entity)),
        insertSignature: async (row) => {
          if (this.signatures.some((s) => s.partyId === row.partyId)) {
            throw new Error('duplicate key value violates unique constraint "uq_billing_document_signatures_party"');
          }

          const entity = { ...row, id: `sig-${this.signatures.length + 1}`, documentId } as DocumentSignatureEntity;

          this.signatures.push(clone(entity));

          return entity;
        },
        appendEvent: async (input) => {
          this.events.push(input);
        },
        clearAccess: async () => this.clearAccess(documentId),
      };

      try {
        return await work(tx);
      } catch (error) {
        Object.assign(this, snapshot);
        throw error;
      }
    },
  );
}

function signingKeysRepository() {
  const rows: SigningKeyEntity[] = [];
  const active = (t: string, k: string, o: string, id: string | null) =>
    rows.find(
      (r) => r.tenantId === t && r.kind === k && r.ownerType === o && (r.ownerId ?? null) === id && !r.retiredAt,
    ) ?? null;

  return {
    rows,
    findActive: jest.fn(async (t: string, k: string, o: string, id: string | null) => active(t, k, o, id)),
    findById: jest.fn(async (t: string, id: string) => rows.find((r) => r.tenantId === t && r.id === id) ?? null),
    findByFingerprint: jest.fn(async () => null),
    findTenantCas: jest.fn(async (t: string) =>
      rows.filter((r) => r.tenantId === t && r.kind === SigningKeyKind.TENANT_CA),
    ),
    create: jest.fn(async (row: Omit<SigningKeyEntity, 'id' | 'createdAt' | 'retiredAt'>) => {
      const entity = { ...row, id: `k${rows.length + 1}`, createdAt: new Date(), retiredAt: null } as SigningKeyEntity;

      rows.push(entity);

      return entity;
    }),
    retire: jest.fn(async () => undefined),
  };
}

function document(overrides: Partial<DocumentEntity> = {}): DocumentEntity {
  return {
    id: 'doc-1',
    tenantId: 'default',
    number: 'DOC-2026-00001',
    title: 'Contract',
    language: 'en',
    status: DocumentStatus.IN_PROGRESS,
    contentStorageKey: 'default/DOC-2026-00001/DOC-2026-00001-content.pdf',
    contentSha256: CONTENT_SHA,
    contentPageCount: 2,
    expiresAt: new Date(Date.now() + 10 * 86_400_000),
    reminderFirstDays: 3,
    reminderIntervalDays: 5,
    nextReminderAt: null,
    allowPaper: true,
    ...overrides,
  } as DocumentEntity;
}

function party(overrides: Partial<DocumentPartyEntity>): DocumentPartyEntity {
  return {
    documentId: 'doc-1',
    tenantId: 'default',
    action: DocumentPartyAction.SIGN,
    status: DocumentPartyStatus.PENDING,
    signingOrder: 1,
    otpFailedAttempts: 0,
    createdAt: new Date(),
    ...overrides,
  } as DocumentPartyEntity;
}

function field(overrides: Partial<DocumentFieldEntity>): DocumentFieldEntity {
  return {
    documentId: 'doc-1',
    tenantId: 'default',
    required: true,
    blockId: 'b1',
    areas: [{ page: 1, x: 0.1, y: 0.8, w: 0.3, h: 0.07 }],
    value: null,
    filledAt: null,
    ...overrides,
  } as DocumentFieldEntity;
}

describe('DocumentSigningService', () => {
  let repository: FakeSigningRepository;
  let keysRepository: ReturnType<typeof signingKeysRepository>;
  let notifications: Record<string, jest.Mock>;
  let completion: { complete: jest.Mock };
  let fileStorage: { readFile: jest.Mock; writeFile: jest.Mock };
  let storedFiles: { registerFromBuffer: jest.Mock };
  let externalSigners: { getOrCreate: jest.Mock; rows: ExternalSignerEntity[] };
  let signerAuth: DocumentSignerAuthService;
  let service: DocumentSigningService;

  beforeEach(() => {
    repository = new FakeSigningRepository();
    keysRepository = signingKeysRepository();
    notifications = {
      partyInvited: jest.fn(),
      partyReminded: jest.fn(),
      signingCode: jest.fn(),
      partyViewed: jest.fn(),
      partySigned: jest.fn(),
      partyDeclined: jest.fn(),
      expired: jest.fn(),
    };
    completion = { complete: jest.fn() };
    fileStorage = { readFile: jest.fn(async () => CONTENT), writeFile: jest.fn() };
    storedFiles = {
      registerFromBuffer: jest.fn(async (input: { storageKey: string }) => ({ id: `sf:${input.storageKey}` })),
    };
    const rows: ExternalSignerEntity[] = [];

    externalSigners = {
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
    signerAuth = new DocumentSignerAuthService(
      repository as never,
      notifications as never,
      { findByIdForTenant: jest.fn(async () => null) } as never,
      { get: jest.fn(() => null) } as never,
    );
    service = new DocumentSigningService(
      repository as never,
      signerAuth,
      notifications as never,
      completion as never,
      new SigningKeysService(keysRepository as never),
      externalSigners as never,
      fileStorage as never,
      storedFiles as never,
      { localizedSetting: jest.fn(() => ''), defaultLanguage: jest.fn(() => 'en') } as never,
      { log: jest.fn() } as never,
      { findByUserId: jest.fn(async () => ({ city: 'Berlin' })) } as never,
      { findByUserId: jest.fn(async () => ({ city: 'Hamburg' })) } as never,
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
  });

  const stored = (id: string) => required(repository.parties.find((p) => p.id === id));
  const doc = () => repository.documents[0];

  /** Real code flow: request (code captured from the notification) and verify -> confirmation token. */
  async function confirm(partyId: string): Promise<string> {
    await signerAuth.requestCode(doc(), clone(stored(partyId)), stored(partyId).email);

    const code = required(notifications.signingCode.mock.calls.at(-1))[2] as string;

    return (await signerAuth.verifyCode(doc(), clone(stored(partyId)), code)).confirmationToken;
  }

  async function signAs(partyId: string, overrides: Record<string, unknown> = {}) {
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

  it('invites the first tier only (copies never) and schedules the first reminder', async () => {
    await service.startSigning('doc-1');

    expect(stored('emp').status).toBe(DocumentPartyStatus.INVITED);
    expect(stored('ext').status).toBe(DocumentPartyStatus.PENDING);
    expect(stored('cc').status).toBe(DocumentPartyStatus.PENDING);
    expect(notifications.partyInvited).toHaveBeenCalledTimes(1);
    expect(notifications.partyInvited.mock.calls[0][2]).toBeUndefined();
    expect(required(doc().nextReminderAt).getTime()).toBeGreaterThan(Date.now() + 2.9 * 86_400_000);
  });

  it('rejects starting documents that are not in progress', async () => {
    repository.documents[0].status = DocumentStatus.DRAFT;

    await expect(service.startSigning('doc-1')).rejects.toBeInstanceOf(ConflictException);
  });

  it('signs with evidence and a verifiable detached signature, fills fields and invites the next tier', async () => {
    await service.startSigning('doc-1');

    const result = await signAs('emp');

    expect(result).toEqual(
      expect.objectContaining({ partyStatus: DocumentPartyStatus.SIGNED, documentStatus: DocumentStatus.IN_PROGRESS }),
    );

    const evidence = repository.signatures[0];

    expect(evidence).toEqual(
      expect.objectContaining({
        partyId: 'emp',
        contentSha256: CONTENT_SHA,
        authMethod: DocumentSignerAuthMethod.EMAIL_CODE,
        method: DocumentSignatureMethod.ELECTRONIC,
        ipAddress: '203.0.113.7',
        userAgent: 'jest',
        timeZone: 'Europe/Berlin',
        location: 'Munich',
        signerName: 'Erika Employee',
        signatureImageStoredFileId: 'sf:default/DOC-2026-00001/emp-signature.png',
      }),
    );
    expect(evidence.consentText).toContain('electronically');
    expect(evidence.consentVersion).toHaveLength(16);

    // The signer key (owned by the account) signed the evidence hash.
    const key = required(keysRepository.rows.find((row) => row.id === evidence.signingKeyId));

    expect(key.ownerType).toBe(SigningKeyOwnerType.USER);
    expect(key.ownerId).toBe('u-emp');

    const material = await importSigningKey({ publicKeySpki: key.publicKey, certificatePem: key.certificatePem });
    const fields = repository.fields.filter((f) => f.roleKey === 'issuer');
    const recomputed = computeSignedHash({
      documentId: 'doc-1',
      partyId: 'emp',
      contentSha256: CONTENT_SHA,
      method: DocumentSignatureMethod.ELECTRONIC,
      fields: { sig_b1_issuer: 'signed', date_issuer: required(fields[1].value), loc_issuer: 'Munich' },
      signatureImageSha256: createHash('sha256').update(makePng(400, 120)).digest('hex'),
      signedAt: evidence.signedAt,
    });

    expect(recomputed).toBe(evidence.signedHash);
    await expect(
      verifyDetachedRaw(material.publicKey, Buffer.from(evidence.signedHash, 'hex'), evidence.detachedSignature),
    ).resolves.toBe(true);
    await expect(
      verifyDetachedRaw(material.publicKey, Buffer.from('0'.repeat(64), 'hex'), evidence.detachedSignature),
    ).resolves.toBe(false);

    // Date auto-filled with the signing date (document language), location from the request.
    expect(fields[1].value).toMatch(/^\d{1,2} [A-Z][a-z]{2} \d{4}$/);
    expect(fields[2].value).toBe('Munich');
    expect(fields[0].filledAt).toBeInstanceOf(Date);

    // Next tier: the external party gets a hashed link token and an invitation with the link.
    expect(stored('ext').status).toBe(DocumentPartyStatus.INVITED);
    expect(stored('ext').accessTokenHash).toMatch(/^[0-9a-f]{64}$/);

    const link = required(notifications.partyInvited.mock.calls.at(-1))[2] as string;
    const token = link.split('/sign/')[1];

    expect(hashSigningToken(token)).toBe(stored('ext').accessTokenHash);
    expect(notifications.partySigned).toHaveBeenCalledTimes(1);
    expect(completion.complete).not.toHaveBeenCalled();
  });

  it('completes after the last signer (status COMPLETING) with the external signer identity key', async () => {
    await service.startSigning('doc-1');
    await signAs('emp');

    const result = await signAs('ext', { fields: { agree_client: true, note_client: ' ok ' } });

    expect(result.documentStatus).toBe(DocumentStatus.COMPLETING);
    expect(doc().nextReminderAt).toBeNull();
    expect(completion.complete).toHaveBeenCalledWith('doc-1');
    expect(externalSigners.getOrCreate).toHaveBeenCalledWith(' Max@Example.com ', 'Max Extern');
    expect(stored('ext').externalSignerId).toBe('ext-1');

    const key = required(keysRepository.rows.find((row) => row.id === repository.signatures[1].signingKeyId));

    expect(key.ownerType).toBe(SigningKeyOwnerType.EXTERNAL_SIGNER);
    expect(required(repository.fields.find((f) => f.fieldKey === 'agree_client')).value).toBe('true');
    expect(required(repository.fields.find((f) => f.fieldKey === 'note_client')).value).toBe('ok');
  });

  it('keeps the document COMPLETING when completion fails (retried by the job)', async () => {
    repository.parties = repository.parties.filter((p) => p.id === 'emp');
    completion.complete.mockRejectedValue(new Error('render failed'));
    await service.startSigning('doc-1');

    await expect(signAs('emp')).resolves.toEqual(
      expect.objectContaining({ documentStatus: DocumentStatus.COMPLETING }),
    );
    expect(doc().status).toBe(DocumentStatus.COMPLETING);
  });

  it('signs a party only once and uses every confirmation token once', async () => {
    await service.startSigning('doc-1');

    const input = {
      method: DocumentSignatureMethod.ELECTRONIC,
      signatureImage: makePng(10, 10),
      location: 'Berlin',
      timeZone: 'UTC',
      consent: true,
      meta: {},
    };
    const token = await confirm('emp');
    const partyCopy = clone(stored('emp'));
    // Two concurrent submissions with the same confirmation: exactly one signature.
    const results = await Promise.allSettled([
      service.recordSignature({ ...input, confirmationToken: token, document: clone(doc()), party: clone(partyCopy) }),
      service.recordSignature({ ...input, confirmationToken: token, document: clone(doc()), party: clone(partyCopy) }),
    ]);

    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect((results.find((r) => r.status === 'rejected') as PromiseRejectedResult).reason).toBeInstanceOf(
      ConflictException,
    );
    expect(repository.signatures).toHaveLength(1);
    expect(stored('emp').confirmationTokenHash).toBeNull();

    // Later attempts (fresh copies) are refused as well.
    await expect(
      service.recordSignature({
        ...input,
        confirmationToken: token,
        document: clone(doc()),
        party: clone(stored('emp')),
      }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(repository.signatures).toHaveLength(1);
  });

  it('rejects missing or wrong confirmations, missing consent and pending tiers', async () => {
    await service.startSigning('doc-1');

    const base = {
      document: clone(doc()),
      method: DocumentSignatureMethod.ELECTRONIC,
      signatureImage: makePng(10, 10),
      timeZone: 'UTC',
      consent: true,
      meta: {},
    };

    await expect(
      service.recordSignature({ ...base, party: clone(stored('emp')), confirmationToken: 'x'.repeat(43) }),
    ).rejects.toThrow('confirmation is invalid');

    const token = await confirm('emp');

    await expect(
      service.recordSignature({ ...base, party: clone(stored('emp')), confirmationToken: token, consent: false }),
    ).rejects.toThrow('consent');
    await expect(
      service.recordSignature({
        ...base,
        party: clone(stored('emp')),
        confirmationToken: token,
        timeZone: 'Nowhere/City',
      }),
    ).rejects.toThrow('timeZone');
    // Tier 2 is not active yet.
    await expect(
      service.recordSignature({ ...base, party: clone(stored('ext')), confirmationToken: token }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(repository.signatures).toHaveLength(0);
  });

  it('validates field values (unknown keys, required signature image and checkbox, text length)', async () => {
    await service.startSigning('doc-1');
    await signAs('emp');

    await expect(signAs('ext', { fields: { agree_client: true, sig_b1_issuer: 'x' } })).rejects.toThrow(
      'Unknown field',
    );
    await expect(signAs('ext', { fields: { agree_client: false } })).rejects.toThrow('must be checked');
    await expect(signAs('ext', { fields: { agree_client: true }, signatureImage: null })).rejects.toThrow(
      'signatureImage is required',
    );
    await expect(signAs('ext', { fields: { agree_client: true, note_client: 'x'.repeat(501) } })).rejects.toThrow(
      'must not exceed 500',
    );
    await expect(signAs('ext', { fields: { agree_client: 'yes' } })).rejects.toBeInstanceOf(BadRequestException);
  });

  it('refuses to sign when the archived content no longer matches its hash', async () => {
    await service.startSigning('doc-1');
    fileStorage.readFile.mockResolvedValue(Buffer.from('tampered'));

    await expect(signAs('emp')).rejects.toThrow('content changed');
    expect(repository.signatures).toHaveLength(0);
  });

  it('rejects voided, declined and expired documents', async () => {
    await service.startSigning('doc-1');

    for (const status of [DocumentStatus.VOIDED, DocumentStatus.DECLINED, DocumentStatus.EXPIRED]) {
      const token = await confirm('emp');

      repository.documents[0].status = status;
      await expect(
        service.recordSignature({
          document: clone(doc()),
          party: clone(stored('emp')),
          method: DocumentSignatureMethod.ELECTRONIC,
          confirmationToken: token,
          signatureImage: makePng(10, 10),
          timeZone: 'UTC',
          consent: true,
          meta: {},
        }),
      ).rejects.toBeInstanceOf(ConflictException);
      repository.documents[0].status = DocumentStatus.IN_PROGRESS;
    }
  });

  it('records a paper signature uploaded by an employee (no signer confirmation, uploader recorded)', async () => {
    await service.startSigning('doc-1');

    const result = await service.recordSignature({
      document: clone(doc()),
      party: clone(stored('emp')),
      method: DocumentSignatureMethod.PAPER,
      employeeUploadUserId: 'u-admin',
      signatureImage: makePng(300, 100),
      paperScan: { buffer: Buffer.from('%PDF-1.4 scan'), type: 'application/pdf' },
      location: 'Berlin',
      timeZone: 'Europe/Berlin',
      consent: false,
      meta: {},
    });

    expect(result.partyStatus).toBe(DocumentPartyStatus.SIGNED);
    expect(repository.signatures[0]).toEqual(
      expect.objectContaining({
        method: DocumentSignatureMethod.PAPER,
        authMethod: DocumentSignerAuthMethod.EMPLOYEE_UPLOAD,
        uploadedByUserId: 'u-admin',
        paperScanStorageKey: 'default/DOC-2026-00001/emp-paper.pdf',
      }),
    );
    expect(repository.signatures[0].consentText).toContain('employee');
    expect(repository.events.map((e) => e.type)).toEqual(
      expect.arrayContaining([DocumentEventType.PAPER_UPLOADED, DocumentEventType.SIGNED]),
    );
    expect(fileStorage.writeFile).toHaveBeenCalledWith(
      'documentPaperScans',
      'default/DOC-2026-00001/emp-paper.pdf',
      expect.any(Buffer),
    );
  });

  it('requires the scan and the cropped signature for paper signatures', async () => {
    await service.startSigning('doc-1');

    await expect(
      service.recordSignature({
        document: clone(doc()),
        party: clone(stored('emp')),
        method: DocumentSignatureMethod.PAPER,
        employeeUploadUserId: 'u-admin',
        signatureImage: makePng(300, 100),
        location: 'Berlin',
        timeZone: 'UTC',
        consent: false,
        meta: {},
      }),
    ).rejects.toThrow('scan is required');
  });

  it('declines: terminal for the document, every access revoked', async () => {
    await service.startSigning('doc-1');
    await signAs('emp');

    const token = await confirm('ext');

    await expect(
      service.decline({
        document: clone(doc()),
        party: clone(stored('ext')),
        reason: 'Wrong terms',
        requireConfirmation: true,
        confirmationToken: null,
        meta: {},
      }),
    ).rejects.toThrow('confirmation is invalid');

    const result = await service.decline({
      document: clone(doc()),
      party: clone(stored('ext')),
      reason: ' Wrong terms ',
      requireConfirmation: true,
      confirmationToken: token,
      meta: {},
    });

    expect(result.documentStatus).toBe(DocumentStatus.DECLINED);
    expect(stored('ext')).toEqual(
      expect.objectContaining({
        status: DocumentPartyStatus.DECLINED,
        declineReason: 'Wrong terms',
        accessTokenHash: null,
      }),
    );
    expect(doc().declinedAt).toBeInstanceOf(Date);
    expect(repository.parties.every((p) => !p.accessTokenHash && !p.confirmationTokenHash)).toBe(true);
    expect(notifications.partyDeclined).toHaveBeenCalledTimes(1);
  });

  it('marks invited parties as viewed when they open the session', async () => {
    await service.startSigning('doc-1');

    const session = await service.getSession(
      clone(doc()),
      clone(stored('emp')),
      clone(repository.parties),
      'email_code',
      {},
    );

    expect(session.canSign).toBe(true);
    expect(session.party.status).toBe(DocumentPartyStatus.VIEWED);
    expect(session.locationSuggestion).toBe('Hamburg');
    expect(session.fields.filter((f) => f.own).map((f) => f.key)).toEqual([
      'sig_b1_issuer',
      'date_issuer',
      'loc_issuer',
    ]);
    expect(session.parties.map((p) => p.id)).toEqual(['emp', 'ext']);
    expect(stored('emp').status).toBe(DocumentPartyStatus.VIEWED);
    expect(notifications.partyViewed).toHaveBeenCalledTimes(1);
  });

  it('resolves the actionable account party and hides drafts', async () => {
    await service.startSigning('doc-1');

    await expect(service.resolveAccountParty('doc-1', 'u-emp', DocumentPartyKind.EMPLOYEE)).resolves.toEqual(
      expect.objectContaining({ party: expect.objectContaining({ id: 'emp' }) }),
    );
    await expect(service.resolveAccountParty('doc-1', 'u-emp', DocumentPartyKind.CUSTOMER)).rejects.toThrow(
      'Document not found',
    );
    await expect(service.resolveAccountParty('doc-1', 'someone', DocumentPartyKind.EMPLOYEE)).rejects.toThrow(
      'Document not found',
    );
    repository.documents[0].status = DocumentStatus.DRAFT;
    await expect(service.resolveAccountParty('doc-1', 'u-emp', DocumentPartyKind.EMPLOYEE)).rejects.toThrow(
      'Document not found',
    );
  });

  it('re-invites an active party with a fresh link and leaves later tiers pending', async () => {
    repository.parties[0].signingOrder = 3;
    await service.startSigning('doc-1');

    const first = stored('ext').accessTokenHash;

    await expect(service.reinviteParty('doc-1', 'ext')).resolves.toEqual({ invited: true });
    expect(stored('ext').accessTokenHash).not.toBe(first);
    await expect(service.reinviteParty('doc-1', 'emp')).resolves.toEqual({ invited: false });
    expect(stored('emp').status).toBe(DocumentPartyStatus.PENDING);
  });

  it('reminds the invited signers of the active tier with fresh links and reschedules', async () => {
    repository.parties[0].signingOrder = 3;
    await service.startSigning('doc-1');
    repository.documents[0].nextReminderAt = new Date(Date.now() - 1000);

    const before = stored('ext').accessTokenHash;

    await expect(service.remind('doc-1')).resolves.toBe(1);
    expect(notifications.partyReminded).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'doc-1' }),
      expect.objectContaining({ id: 'ext' }),
      expect.stringContaining('/sign/'),
    );
    expect(stored('ext').accessTokenHash).not.toBe(before);
    expect(stored('ext').lastRemindedAt).toBeInstanceOf(Date);
    expect(required(doc().nextReminderAt).getTime()).toBeGreaterThan(Date.now() + 4.9 * 86_400_000);
    // Not due anymore.
    await expect(service.remind('doc-1')).resolves.toBe(0);
  });

  it('expires documents past their expiry and revokes access', async () => {
    await service.startSigning('doc-1');
    await signAs('emp');

    await expect(service.expire('doc-1')).resolves.toBe(false);
    repository.documents[0].expiresAt = new Date(Date.now() - 1000);
    await expect(service.expire('doc-1')).resolves.toBe(true);
    expect(doc().status).toBe(DocumentStatus.EXPIRED);
    expect(stored('ext').accessTokenHash).toBeNull();
    expect(notifications.expired).toHaveBeenCalledTimes(1);
    await expect(service.expire('doc-1')).resolves.toBe(false);
  });

  it('invalidates access of a document and of one party', async () => {
    repository.parties[1].accessTokenHash = 'a'.repeat(64);
    await service.invalidatePartyAccess('ext');
    expect(stored('ext').accessTokenHash).toBeNull();
    await service.invalidateAccess('doc-1');
    expect(repository.clearAccess).toHaveBeenCalledWith('doc-1');
  });
});
