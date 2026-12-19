import { createHash } from 'node:crypto';

import { runWithTenantId } from '@forepath/shared/backend';
import { PDFDocument, StandardFonts } from 'pdf-lib';

import { SigningKeyKind, SigningKeyOwnerType } from '../../signing/constants/signing.constants';
import type { SigningKeyEntity } from '../../signing/entities/signing-key.entity';
import { PdfSignatureVerificationService } from '../../signing/services/pdf-signature-verification.service';
import { PlatformPdfSealService } from '../../signing/services/platform-pdf-seal.service';
import { SigningKeysService } from '../../signing/services/signing-keys.service';
import { extractPdfSignatures } from '../../signing/utils/pdf-signature.util';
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
import type { DocumentEntity } from '../entities/document.entity';

import { DOCUMENT_COMPLETION_STALE_MS, DocumentCompletionService } from './document-completion.service';
import { DocumentProtocolService } from './document-protocol.service';
import { DocumentStampService } from './document-stamp.service';

const TENANT = 't1';
/** 1x1 PNG. */
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64',
);

type Row = Record<string, unknown>;

/** Matches TypeORM `where` objects with plain values and the operators the services use. */
function matches(row: Row, where: Row): boolean {
  return Object.entries(where).every(([key, expected]) => {
    const actual = row[key];
    const operator = expected as { _type?: string; _value?: unknown } | null;

    if (operator && typeof operator === 'object' && '_type' in operator) {
      switch (operator._type) {
        case 'lessThan':
          return actual instanceof Date && actual.getTime() < (operator._value as Date).getTime();
        case 'in':
          return (operator._value as unknown[]).includes(actual);
        case 'isNull':
          return actual === null || actual === undefined;
        default:
          throw new Error(`Unsupported operator ${operator._type}`);
      }
    }

    if (expected instanceof Date) {
      return actual instanceof Date && actual.getTime() === expected.getTime();
    }

    return actual === expected;
  });
}

function memoryRepository<T extends Row>(rows: T[]) {
  return {
    rows,
    find: jest.fn(async (options: { where: Row | Row[]; take?: number }) =>
      rows
        .filter((row) =>
          (Array.isArray(options.where) ? options.where : [options.where]).some((where) => matches(row, where)),
        )
        .slice(0, options.take ?? rows.length),
    ),
    findOne: jest.fn(async (options: { where: Row }) => rows.find((row) => matches(row, options.where)) ?? null),
    update: jest.fn(async (where: Row, patch: Row) => {
      const hit = rows.filter((row) => matches(row, where));

      for (const row of hit) Object.assign(row, patch);

      return { affected: hit.length };
    }),
  };
}

function memoryKeysRepository() {
  const rows: SigningKeyEntity[] = [];
  const active = (tenantId: string, kind: string, ownerType: string, ownerId: string | null) =>
    rows.find(
      (row) =>
        row.tenantId === tenantId &&
        row.kind === kind &&
        row.ownerType === ownerType &&
        (row.ownerId ?? null) === ownerId &&
        !row.retiredAt,
    ) ?? null;

  return {
    rows,
    findActive: async (t: string, k: string, o: string, id: string | null) => active(t, k, o, id),
    findById: async (t: string, id: string) => rows.find((r) => r.tenantId === t && r.id === id) ?? null,
    findByFingerprint: async (t: string, f: string) =>
      rows.find((r) => r.tenantId === t && r.fingerprint === f) ?? null,
    findTenantCas: async (t: string) => rows.filter((r) => r.tenantId === t && r.kind === SigningKeyKind.TENANT_CA),
    create: async (row: Omit<SigningKeyEntity, 'id' | 'createdAt' | 'retiredAt'>) => {
      const entity = { ...row, id: `k${rows.length + 1}`, createdAt: new Date(), retiredAt: null } as SigningKeyEntity;

      rows.push(entity);

      return entity;
    },
    retire: async (id: string) => {
      const row = rows.find((r) => r.id === id);

      if (row) row.retiredAt = new Date();
    },
  };
}

async function simplePdf(text: string, pages: number): Promise<Buffer> {
  const document = await PDFDocument.create();
  const font = await document.embedFont(StandardFonts.Helvetica);

  for (let index = 0; index < pages; index++) {
    document.addPage([595, 842]).drawText(`${text} ${index + 1}`, { x: 50, y: 780, size: 14, font });
  }

  return Buffer.from(await document.save());
}

const sha256 = (content: Buffer) => createHash('sha256').update(content).digest('hex');

async function setup(language: 'en' | 'de' = 'de') {
  const keysRepository = memoryKeysRepository();
  const signingKeys = new SigningKeysService(keysRepository as never);
  const seal = new PlatformPdfSealService(signingKeys);
  const files = new Map<string, Buffer>();
  const fileStorage = {
    readFile: jest.fn(async (scope: string, key: string) => {
      const content = files.get(`${scope}:${key}`);

      if (!content) throw new Error(`missing ${scope}:${key}`);

      return content;
    }),
    writeFile: jest.fn(async (scope: string, key: string, content: Buffer) => {
      files.set(`${scope}:${key}`, content);
    }),
  };
  // The content PDF everyone signed: sealed at send, like the send service archives it.
  const content = await runWithTenantId(TENANT, () =>
    simplePdf('Agreement page', 2).then((pdf) => seal.sealOrThrow(pdf)),
  );

  files.set(`documentsSigned:${TENANT}/DOC-2026-00001/DOC-2026-00001-content.pdf`, content);
  files.set('documentSignatureImages:sig-customer.png', PNG);
  files.set('documentSignatureImages:sig-external.png', PNG);

  const document = {
    id: 'doc-1',
    tenantId: TENANT,
    number: 'DOC-2026-00001',
    title: 'Rahmenvertrag Müller & Söhne',
    language,
    status: DocumentStatus.IN_PROGRESS,
    definition: { roles: [], blocks: [] },
    frozenDefinition: {
      roles: [
        { key: 'client', label: language === 'de' ? 'Auftraggeber' : 'Client' },
        { key: 'witness', label: language === 'de' ? 'Zeuge' : 'Witness' },
      ],
      blocks: [],
    },
    contentStorageKey: `${TENANT}/DOC-2026-00001/DOC-2026-00001-content.pdf`,
    contentSha256: sha256(content),
    contentPageCount: 2,
    customerUserId: 'user-customer',
    sentAt: new Date('2026-12-01T09:00:00Z'),
    updatedAt: new Date('2026-12-02T09:00:00Z'),
  } as unknown as DocumentEntity;
  const customerKey = await signingKeys.getSignerKey(TENANT, SigningKeyOwnerType.USER, 'user-customer', {
    commonName: 'Jörg Müller',
    email: 'joerg@example.com',
  });
  const externalKey = await signingKeys.getSignerKey(TENANT, SigningKeyOwnerType.EXTERNAL_SIGNER, 'ext-1', {
    commonName: 'Ada External',
    email: 'ada@example.org',
  });
  const party = (id: string, roleKey: string | null, kind: DocumentPartyKind, extra: Row = {}) => ({
    id,
    tenantId: TENANT,
    documentId: 'doc-1',
    roleKey,
    kind,
    action: roleKey ? DocumentPartyAction.SIGN : DocumentPartyAction.CC,
    status: roleKey ? DocumentPartyStatus.SIGNED : DocumentPartyStatus.PENDING,
    signingOrder: 1,
    name: `${id} name`,
    email: `${id}@example.com`,
    ...extra,
  });
  const parties = memoryRepository<Row>([
    party('p-external', 'witness', DocumentPartyKind.EXTERNAL, { externalSignerId: 'ext-1', signingOrder: 2 }),
    party('p-customer', 'client', DocumentPartyKind.CUSTOMER, { userId: 'user-customer' }),
    party('p-copy', null, DocumentPartyKind.EXTERNAL),
  ]);
  const evidence = (id: string, partyId: string, key: typeof customerKey, extra: Row) => ({
    id,
    tenantId: TENANT,
    documentId: 'doc-1',
    partyId,
    signingKeyId: key.entity.id,
    certificateSerial: key.entity.certificateSerial,
    keyFingerprint: key.entity.fingerprint,
    contentSha256: document.contentSha256,
    signedHash: 'h',
    detachedSignature: 's',
    timeZone: 'Europe/Berlin',
    ipAddress: '203.0.113.7',
    userAgent: 'Mozilla/5.0',
    authMethod: DocumentSignerAuthMethod.EMAIL_CODE,
    consentText: 'I agree',
    consentVersion: 'c0ffee12',
    method: DocumentSignatureMethod.ELECTRONIC,
    ...extra,
  });
  const signatures = memoryRepository<Row>([
    evidence('11111111-aaaa-4bbb-8ccc-000000000001', 'p-customer', customerKey, {
      signerName: 'Jörg Müller',
      signerEmail: 'joerg@example.com',
      signatureImageStorageKey: 'sig-customer.png',
      location: 'München',
      authMethod: DocumentSignerAuthMethod.STEP_UP,
      // Signed after the key was issued (certificates are checked at the signing time).
      signedAt: new Date(Date.now() + 60_000),
    }),
    evidence('22222222-aaaa-4bbb-8ccc-000000000002', 'p-external', externalKey, {
      signerName: 'Ada External',
      signerEmail: 'ada@example.org',
      signatureImageStorageKey: 'sig-external.png',
      location: null,
      method: DocumentSignatureMethod.PAPER,
      signedAt: new Date(Date.now() + 120_000),
    }),
  ]);
  const fields = memoryRepository<Row>([
    {
      tenantId: TENANT,
      documentId: 'doc-1',
      fieldKey: 'sig_b1_client',
      type: DocumentFieldType.SIGNATURE,
      roleKey: 'client',
      areas: [{ page: 1, x: 0.1, y: 0.7, w: 0.3, h: 0.08 }],
    },
    {
      tenantId: TENANT,
      documentId: 'doc-1',
      fieldKey: 'sig_b1_witness',
      type: DocumentFieldType.SIGNATURE,
      roleKey: 'witness',
      areas: [{ page: 2, x: 0.55, y: 0.7, w: 0.3, h: 0.08 }],
    },
    {
      tenantId: TENANT,
      documentId: 'doc-1',
      fieldKey: 'f_city',
      type: DocumentFieldType.TEXT,
      roleKey: 'client',
      areas: [{ page: 1, x: 0.1, y: 0.5, w: 0.3, h: 0.03 }],
      value: 'Zürich – Straße Ω',
    },
    {
      tenantId: TENANT,
      documentId: 'doc-1',
      fieldKey: 'f_ok',
      type: DocumentFieldType.CHECKBOX,
      roleKey: 'client',
      areas: [{ page: 1, x: 0.1, y: 0.55, w: 0.03, h: 0.02 }],
      value: 'true',
    },
  ]);
  const documents = memoryRepository<Row>([document as unknown as Row]);
  const events = {
    append: jest.fn(async () => ({})),
    listForDocument: jest.fn(async () => [
      { type: DocumentEventType.SENT, createdAt: new Date('2026-12-01T09:00:00Z'), partyId: null },
      {
        type: DocumentEventType.SIGNED,
        createdAt: new Date('2026-12-02T10:00:00Z'),
        partyId: 'p-customer',
        ipAddress: '203.0.113.7',
      },
    ]),
  };
  const registry = {
    reserve: jest.fn(async () => ({ id: 'stored-final', shas: { short: 'a1b2c3d', long: 'a1b2c3d'.padEnd(40, '0') } })),
    registerFromBuffer: jest.fn(async () => ({})),
  };
  const renderer = {
    renderHtmlToPdf: jest.fn<ReturnType<typeof simplePdf>, [html: string]>(
      async () => await simplePdf('Protocol page', 1),
    ),
  };
  const protocol = new DocumentProtocolService(renderer as never);
  const notifications = { completed: jest.fn(async () => undefined) };
  const auditLog = { log: jest.fn(async () => undefined) };
  const search = { scheduleUpsert: jest.fn() };
  const service = new DocumentCompletionService(
    documents as never,
    parties as never,
    fields as never,
    signatures as never,
    events as never,
    fileStorage as never,
    registry as never,
    new DocumentStampService(),
    protocol,
    signingKeys,
    keysRepository as never,
    seal,
    notifications as never,
    auditLog as never,
    search as never,
  );

  return {
    service,
    document: document as unknown as Row,
    files,
    renderer,
    registry,
    notifications,
    events,
    auditLog,
    search,
    verifier: new PdfSignatureVerificationService(signingKeys),
    keysRepository,
  };
}

describe('DocumentCompletionService', () => {
  jest.setTimeout(60_000);

  it('produces a final PDF with stamps, protocol pages, one embedded signature per signer and the seal', async () => {
    const ctx = await setup('de');

    await runWithTenantId(TENANT, () => ctx.service.complete('doc-1'));

    const finalKey = `${TENANT}/DOC-2026-00001/DOC-2026-00001-signed.pdf`;
    const final = ctx.files.get(`documentsSigned:${finalKey}`) as Buffer;

    expect(final).toBeDefined();
    expect(ctx.document).toEqual(
      expect.objectContaining({
        status: DocumentStatus.COMPLETED,
        finalStorageKey: finalKey,
        finalStoredFileId: 'stored-final',
        finalSha256: sha256(final),
      }),
    );
    expect(ctx.registry.reserve).toHaveBeenCalledWith(TENANT, 'documentsSigned', finalKey);
    expect(ctx.registry.registerFromBuffer).toHaveBeenCalledWith(
      expect.objectContaining({ scope: 'documentsSigned', storageKey: finalKey, content: final }),
    );

    // Content pages (2) + protocol page (1).
    expect((await PDFDocument.load(final)).getPageCount()).toBe(3);

    const verification = await ctx.verifier.verify(final, TENANT);

    expect(verification.signatures.map((signature) => signature.error ?? 'ok')).toEqual(['ok', 'ok', 'ok']);
    expect(verification.verdict).toBe('valid');
    expect(verification.signatures.map((signature) => [signature.keyKind, signature.signerName])).toEqual([
      [SigningKeyKind.SIGNER, 'Jörg Müller'],
      [SigningKeyKind.SIGNER, 'Ada External'],
      [SigningKeyKind.PLATFORM_SEAL, expect.any(String)],
    ]);
    // Each signer signature uses the key of that signer's evidence, in signing order.
    const signerKeys = ctx.keysRepository.rows.filter((row) => row.kind === SigningKeyKind.SIGNER);

    expect(verification.signatures[0].certificateFingerprint).toBe(signerKeys[0].fingerprint);
    expect(verification.signatures[1].certificateFingerprint).toBe(signerKeys[1].fingerprint);
    expect(extractPdfSignatures(final)[0].reason).toBe('Signed DOC-2026-00001');

    // The protocol carries the Document ID of the final file and its verify link.
    const html = ctx.renderer.renderHtmlToPdf.mock.calls[0][0] as string;

    expect(html).toContain('<html lang="de">');
    expect(html).toContain('Signaturprotokoll');
    expect(html).toContain('a1b2c3d');
    expect(html).toMatch(/\/verify\?documentId(=|&#x3D;)a1b2c3d/);
    expect(html).toContain('Plattformsiegel von Decabill');
    expect(html).toContain('Auftraggeber (Kunde)');
    expect(html).toContain('Externer Unterzeichner');
    expect(html).toContain('Auf Papier unterschrieben (Scan archiviert)');
    expect(html).toContain('Kontopasswort und zweiter Faktor');
    expect(html).toContain('p-copy name');
    expect(html).toContain('Zur Unterschrift versendet');
    expect(html).toContain('data:image/png;base64,');

    expect(ctx.events.append).toHaveBeenCalledWith(
      expect.objectContaining({ documentId: 'doc-1', type: DocumentEventType.COMPLETED }),
    );
    expect(ctx.auditLog.log).toHaveBeenCalledWith(
      expect.objectContaining({ process: 'document.complete', level: 'info' }),
    );
    expect(ctx.search.scheduleUpsert).toHaveBeenCalledWith(
      'documents',
      expect.objectContaining({ id: 'doc-1', number: 'DOC-2026-00001', status: 'completed' }),
    );
    expect(ctx.notifications.completed).toHaveBeenCalledWith(expect.objectContaining({ id: 'doc-1' }));
  });

  it('renders the protocol in English for English documents', async () => {
    const ctx = await setup('en');

    await runWithTenantId(TENANT, () => ctx.service.complete('doc-1'));

    const html = ctx.renderer.renderHtmlToPdf.mock.calls[0][0] as string;

    expect(html).toContain('<html lang="en">');
    expect(html).toContain('Signature protocol');
    expect(html).toContain('Client (Customer)');
    expect(html).toContain('Signed on paper (scan archived)');
  });

  it('refuses to complete while signatures are missing', async () => {
    const ctx = await setup();
    const parties = (ctx.service as unknown as { parties: { rows: Row[] } }).parties;

    parties.rows[0].status = DocumentPartyStatus.INVITED;

    await expect(runWithTenantId(TENANT, () => ctx.service.complete('doc-1'))).rejects.toThrow(
      'Every signer must sign before the document is completed',
    );
    expect(ctx.document.status).toBe(DocumentStatus.IN_PROGRESS);
  });

  it('keeps the document completing when the content PDF does not match its hash (retried by the job)', async () => {
    const ctx = await setup();

    ctx.document.contentSha256 = '0'.repeat(64);

    await expect(runWithTenantId(TENANT, () => ctx.service.complete('doc-1'))).rejects.toThrow(
      'does not match its recorded SHA-256',
    );
    expect(ctx.document.status).toBe(DocumentStatus.COMPLETING);
    expect(ctx.auditLog.log).toHaveBeenCalledWith(expect.objectContaining({ level: 'error' }));

    // A fresh claim is held by the failed run; only a stale one is taken over.
    await runWithTenantId(TENANT, () => ctx.service.complete('doc-1'));
    expect(ctx.renderer.renderHtmlToPdf).toHaveBeenCalledTimes(0);
    expect(await runWithTenantId(TENANT, () => ctx.service.findStuckDocumentIds(new Date()))).toEqual([]);

    const later = new Date(Date.now() + DOCUMENT_COMPLETION_STALE_MS + 1000);

    expect(await runWithTenantId(TENANT, () => ctx.service.findStuckDocumentIds(later))).toEqual(['doc-1']);
  });

  it('does nothing for completed documents', async () => {
    const ctx = await setup();

    ctx.document.status = DocumentStatus.COMPLETED;

    await runWithTenantId(TENANT, () => ctx.service.complete('doc-1'));
    expect(ctx.renderer.renderHtmlToPdf).not.toHaveBeenCalled();
  });
});
