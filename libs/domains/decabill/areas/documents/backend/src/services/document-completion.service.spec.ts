import { createHash } from 'node:crypto';

import {
  DocumentEventType,
  DocumentFieldType,
  DocumentPartyAction,
  DocumentPartyKind,
  DocumentPartyStatus,
  DocumentSignatureMethod,
  DocumentSignerAuthMethod,
  DocumentStatus,
} from '@decabill/documents-api';
import type { SigningApi, SignPdfInput } from '@decabill/signing-api';
import { runWithTenantId } from '@forepath/shared/backend/util-http-context';
import { PDFDocument, StandardFonts } from 'pdf-lib';

import { DOCUMENT_COMPLETION_STALE_MS } from '../constants/document-completion.constants';
import type { DocumentEntity } from '../entities/document.entity';
import { DocumentCompletionRepository } from '../repositories/document-completion.repository';

import { DocumentCompletionService } from './document-completion.service';
import { DocumentProtocolDetailsService } from './rendering/document-protocol-details.service';
import { DocumentProtocolService } from './rendering/document-protocol.service';
import { DocumentStampService } from './rendering/document-stamp.service';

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

/** Marks a PDF at its end instead of signing it, so the order can be read from the file. */
function createSigning() {
  const mark = (pdf: Buffer, text: string): Buffer => Buffer.concat([pdf, Buffer.from(`% ${text}\n`)]);

  return {
    signPdf: jest.fn(async (pdf: Buffer, { keyId }: SignPdfInput) => mark(pdf, `signed with ${keyId}`)),
    sealOrThrow: jest.fn<ReturnType<SigningApi<Buffer>['sealOrThrow']>, Parameters<SigningApi<Buffer>['sealOrThrow']>>(
      async (pdf) => mark(pdf, 'sealed'),
    ),
    getTenantCertificateName: () => 'Decabill',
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
  const signing = createSigning();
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
    simplePdf('Agreement page', 2).then((pdf) => signing.sealOrThrow(pdf)),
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
  const evidence = (id: string, partyId: string, keyId: string, extra: Row) => ({
    id,
    tenantId: TENANT,
    documentId: 'doc-1',
    partyId,
    signingKeyId: keyId,
    certificateSerial: '01',
    keyFingerprint: `sha256:${keyId}`,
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
    evidence('11111111-aaaa-4bbb-8ccc-000000000001', 'p-customer', 'key-customer', {
      signerName: 'Jörg Müller',
      signerEmail: 'joerg@example.com',
      signatureImageStorageKey: 'sig-customer.png',
      location: 'München',
      authMethod: DocumentSignerAuthMethod.STEP_UP,
      signedAt: new Date(Date.now() + 60_000),
    }),
    evidence('22222222-aaaa-4bbb-8ccc-000000000002', 'p-external', 'key-external', {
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
  const protocol = new DocumentProtocolService(renderer as never, signing as never);
  const notifications = { completed: jest.fn(async () => undefined) };
  const auditLog = { log: jest.fn(async () => undefined) };
  const search = { scheduleUpsert: jest.fn() };
  const records = new DocumentCompletionRepository(
    documents as never,
    parties as never,
    fields as never,
    signatures as never,
  );
  const delivery = { sendPreferredLetter: jest.fn(async () => undefined) };
  const service = new DocumentCompletionService(
    records,
    events as never,
    fileStorage as never,
    registry as never,
    new DocumentStampService(),
    protocol,
    new DocumentProtocolDetailsService(records, events as never),
    signing as never,
    notifications as never,
    auditLog as never,
    { getFrontendUrlForTenant: () => 'https://console.example' } as never,
    search as never,
    delivery,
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
    signing,
    signatures,
    parties,
    delivery,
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

    // Each signer signs with the key of that signer's evidence, in signing order, and the seal comes last.
    expect(final.toString('latin1')).toMatch(/% signed with key-customer\n% signed with key-external\n% sealed\n$/);

    const [customer, external] = ctx.signing.signPdf.mock.calls.map(([, input]) => input);

    expect(customer).toEqual({
      tenantId: TENANT,
      keyId: 'key-customer',
      fallback: {
        type: 'user',
        ownerId: 'user-customer',
        subject: { commonName: 'Jörg Müller', email: 'joerg@example.com' },
      },
      signature: {
        fieldName: 'Signer-1',
        name: 'Jörg Müller',
        reason: 'Signed DOC-2026-00001',
        location: 'München',
        contactInfo: 'joerg@example.com',
        signingTime: ctx.signatures.rows[0].signedAt,
      },
    });
    expect(external).toMatchObject({
      keyId: 'key-external',
      fallback: { type: 'external_signer', ownerId: 'ext-1' },
      signature: { fieldName: 'Signer-2', name: 'Ada External', location: undefined },
    });
    expect(ctx.signing.sealOrThrow).toHaveBeenLastCalledWith(expect.any(Buffer), {
      tenantId: TENANT,
      documentId: 'a1b2c3d',
      reason: 'Document seal DOC-2026-00001 (Document ID a1b2c3d)',
      signingTime: ctx.document.completedAt,
    });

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
    expect(ctx.delivery.sendPreferredLetter).toHaveBeenCalledWith({
      id: 'doc-1',
      number: 'DOC-2026-00001',
      customerUserId: 'user-customer',
    });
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

    ctx.parties.rows[0].status = DocumentPartyStatus.INVITED;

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
    expect(await runWithTenantId(TENANT, () => ctx.service.listStuckIds(new Date()))).toEqual([]);

    const later = new Date(Date.now() + DOCUMENT_COMPLETION_STALE_MS + 1000);

    expect(await runWithTenantId(TENANT, () => ctx.service.listStuckIds(later))).toEqual(['doc-1']);
  });

  it('does nothing for completed documents', async () => {
    const ctx = await setup();

    ctx.document.status = DocumentStatus.COMPLETED;

    await runWithTenantId(TENANT, () => ctx.service.complete('doc-1'));
    expect(ctx.renderer.renderHtmlToPdf).not.toHaveBeenCalled();
  });
});
