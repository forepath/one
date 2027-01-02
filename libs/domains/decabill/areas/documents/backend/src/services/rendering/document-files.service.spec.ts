import { createHash } from 'node:crypto';

import {
  DocumentBlockType,
  type DocumentDefinition,
  DocumentEventType,
  DocumentFieldType,
  DocumentPartyKind,
  DocumentSignatureMethod,
  DocumentSignerAuthMethod,
} from '@decabill/documents-api';
import { PDFDocument, PDFName, PDFString, StandardFonts } from 'pdf-lib';

import { RECORDED_EVIDENCE, RECORDED_FILES } from '../../testing/document-files.testing';
import { documentContentStorageKey } from '../../utils/document-sending.utils';
import { canonicalSignaturePayload, computeSignedHash, consentVersion } from '../../utils/document-signing.utils';
import { mergePdfs, signedDocumentStorageKey } from '../../utils/signed-document.utils';

import { DocumentHtmlService } from './document-html.service';
import { DocumentProtocolService } from './document-protocol.service';
import { DocumentRenderService } from './document-render.service';
import { DocumentStampService } from './document-stamp.service';

/**
 * Signed files and their evidence have to stay byte for byte the same. The values below were recorded and only change
 * when the look of a document is changed on purpose.
 */
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64',
);
const ISSUER = {
  name: 'Issuer GmbH',
  vatId: 'DE123',
  addressLine1: 'Main 1',
  postalCode: '10115',
  city: 'Berlin',
  country: 'DE',
  email: 'info@issuer.example',
};
const SIGNED_AT = new Date('2026-12-19T13:05:00.000Z');
const sha256 = (content: Uint8Array | string): string => createHash('sha256').update(content).digest('hex');

/** Stands in for the browser: the text says what was rendered, and every field becomes a link as in the real one. */
async function renderHtmlToPdf(html: string): Promise<Uint8Array> {
  const document = await PDFDocument.create();
  const font = await document.embedFont(StandardFonts.Helvetica);
  const page = document.addPage([595.92, 842.88]);

  page.drawText(sha256(html), { x: 50, y: 400, size: 8, font });

  const hrefs = [...html.matchAll(/href="(https:\/\/doc-field\.invalid\/[^"]+)"/g)].map(([, href]) => href);
  const links = hrefs.map((href, index) =>
    document.context.obj({
      Type: 'Annot',
      Subtype: 'Link',
      Rect: [34, 700 - index * 40, 204, 730 - index * 40],
      A: { S: 'URI', URI: PDFString.of(href) },
    }),
  );

  page.node.set(PDFName.of('Annots'), document.context.obj(links));

  return await document.save();
}

const definition = (language: 'de' | 'en'): DocumentDefinition => ({
  roles: [
    { key: 'client', label: language === 'de' ? 'Auftraggeber' : 'Client' },
    { key: 'contractor', label: language === 'de' ? 'Auftragnehmer' : 'Contractor' },
  ],
  blocks: [
    {
      id: 'parties',
      type: DocumentBlockType.CONTRACT_PARTIES,
      entries: [
        { id: 'p1', label: 'A', source: { type: 'role', role: 'client' } },
        { id: 'p2', label: 'B', source: { type: 'issuer' } },
      ],
    },
    { id: 't1', type: DocumentBlockType.TEXT, markdown: '# Scope\n\nAgreed on [[text:client:place]] with *care*.' },
    { id: 'sig', type: DocumentBlockType.SIGNATURE, roles: ['client', 'contractor'] },
  ],
});

async function createFiles(language: 'de' | 'en') {
  const html: string[] = [];
  const renderer = {
    renderHtmlToPdf: async (source: string) => {
      html.push(source);

      return await renderHtmlToPdf(source);
    },
  };
  const render = new DocumentRenderService(
    renderer as never,
    {} as never,
    {} as never,
    new DocumentHtmlService({ getConfig: () => ISSUER } as never),
  );
  const content = await render.renderContent({
    definition: definition(language),
    language,
    title: 'Rahmenvertrag Müller & Söhne',
    number: 'DOC-2026-00001',
    parties: [
      {
        roleKey: 'client',
        roleLabel: 'Client',
        name: 'Jörg Müller',
        company: 'Müller & Söhne',
        addressLines: ['Weg 5', '12345 Ort'],
        email: 'joerg@example.com',
        kind: DocumentPartyKind.CUSTOMER,
      },
    ],
    documentIdShort: 'abc1234',
  });
  const stamped = await new DocumentStampService().stamp({
    contentPdf: content.pdf,
    language,
    signatures: [
      {
        roleKey: 'client',
        signerName: 'Jörg Müller',
        signedAt: SIGNED_AT,
        timeZone: 'Europe/Berlin',
        location: 'München',
        method: DocumentSignatureMethod.ELECTRONIC,
        signatureIdShort: '1a2b3c4d',
        keyFingerprintShort: 'sha256:0123456789abcdef',
        signatureImage: PNG,
      },
    ],
    fields: Object.entries(content.fieldAreas).map(([fieldKey, areas]) => ({
      fieldKey,
      type: fieldKey === 'place' ? DocumentFieldType.TEXT : DocumentFieldType.SIGNATURE,
      roleKey: fieldKey.includes('contractor') ? 'contractor' : 'client',
      areas,
      value: fieldKey === 'place' ? 'Zürich – Straße Ω' : null,
    })),
  });
  const protocol = await new DocumentProtocolService(
    renderer as never,
    { getTenantCertificateName: () => 'Decabill' } as never,
    { getBranding: () => ({ accentColor: '#1f3a73', logoDataUri: null }) } as never,
    { getConfig: () => ISSUER } as never,
  ).render({
    language,
    title: 'Rahmenvertrag Müller & Söhne',
    number: 'DOC-2026-00001',
    documentIdShort: 'a1b2c3d',
    verifyUrl: 'https://console.example/verify?documentId=a1b2c3d',
    contentSha256: sha256(content.pdf),
    contentPages: content.pageCount,
    templateLabel: 'TPL-000012 v3 (Vertrag)',
    buildingBlocks: ['TBB-000001 v2'],
    sentAt: new Date('2026-12-01T09:00:00.000Z'),
    completedAt: new Date('2026-12-20T10:00:00.000Z'),
    signatures: [
      {
        partyId: 'party-1',
        roleLabel: 'Auftraggeber',
        kind: DocumentPartyKind.CUSTOMER,
        accountNumber: 'C-1',
        name: 'Jörg Müller',
        email: 'joerg@example.com',
        signedAt: SIGNED_AT,
        timeZone: 'Europe/Berlin',
        location: 'München',
        method: DocumentSignatureMethod.ELECTRONIC,
        authMethod: DocumentSignerAuthMethod.EMAIL_CODE,
        ipAddress: '203.0.113.7',
        userAgent: 'Mozilla/5.0',
        signatureId: '1a2b3c4d-0000-4000-8000-000000000000',
        keyFingerprint: 'sha256:0123456789abcdef',
        certificateSerial: '01',
        consentVersion: 'c0ffee12',
        signatureImage: PNG,
      },
    ],
    copies: [{ name: 'Copy', email: 'copy@example.com' }],
    events: [
      { type: DocumentEventType.SENT, at: new Date('2026-12-01T09:00:00.000Z') },
      { type: DocumentEventType.SIGNED, at: SIGNED_AT, partyName: 'Jörg Müller', ipAddress: '203.0.113.7' },
    ],
  });
  const final = await mergePdfs(stamped, protocol, 'Rahmenvertrag Müller & Söhne', language);

  return {
    html: html.map(sha256),
    content: sha256(content.pdf),
    fieldAreas: content.fieldAreas,
    stamped: sha256(stamped),
    protocol: sha256(protocol),
    final: sha256(final),
  };
}

describe('files of signed documents', () => {
  jest.setTimeout(60_000);

  beforeEach(() => {
    jest.useFakeTimers({
      now: new Date('2026-12-20T10:00:00.000Z'),
      doNotFake: ['nextTick', 'setImmediate', 'setTimeout'],
    });
    jest.spyOn(Math, 'random').mockReturnValue(0.5);
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it.each(['de', 'en'] as const)('have the same bytes as before (%s)', async (language) => {
    expect(await createFiles(language)).toEqual(RECORDED_FILES[language]);
  });

  it('have the same evidence as before', () => {
    const input = {
      documentId: 'doc-1',
      partyId: 'party-1',
      contentSha256: 'c'.repeat(64),
      method: DocumentSignatureMethod.ELECTRONIC,
      fields: { place: 'Zürich', sig_sig_client: 'signed', a: '1' },
      signatureImageSha256: 'd'.repeat(64),
      signedAt: SIGNED_AT,
    };

    expect({
      payload: canonicalSignaturePayload(input),
      hash: computeSignedHash(input),
      paper: computeSignedHash({
        ...input,
        method: DocumentSignatureMethod.PAPER,
        initialsImageSha256: 'e'.repeat(64),
        paperScanSha256: 'f'.repeat(64),
      }),
      consent: consentVersion('I agree to sign electronically.'),
    }).toEqual(RECORDED_EVIDENCE);
  });

  it('lie in the same places as before', () => {
    expect(documentContentStorageKey('tenant-1', 'DOC-2026-00001')).toBe(
      'tenant-1/DOC-2026-00001/DOC-2026-00001-content.pdf',
    );
    expect(signedDocumentStorageKey('tenant-1', 'DOC-2026-00001')).toBe(
      'tenant-1/DOC-2026-00001/DOC-2026-00001-signed.pdf',
    );
  });
});
