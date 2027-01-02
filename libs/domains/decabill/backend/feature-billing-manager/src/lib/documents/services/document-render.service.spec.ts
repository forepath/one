import { FileStorageScope } from '@forepath/shared/backend/util-file-storage';
import { PDFArray, PDFDocument, PDFName, PDFString } from 'pdf-lib';

import { DocumentBlockType, DocumentFieldType, DocumentPartyKind } from '../constants/document.constants';
import type { DocumentDefinition, TemplateDefinition } from '../utils/document-definition.types';

import { DOCUMENT_FIELD_ANCHOR_PREFIX, fieldAnchorHref } from './document-markdown.renderer';
import {
  DocumentRenderService,
  extractFieldAreas,
  normalizePdfRect,
  splitRenderSegments,
  type DocumentRenderInput,
} from './document-render.service';

const A4 = { x: 0, y: 0, width: 595.92, height: 842.88 };
const SOURCE_FILE_ID = '11111111-1111-4111-8111-111111111111';

function addLink(document: PDFDocument, pageIndex: number, href: string, rect: [number, number, number, number]): void {
  const page = document.getPage(pageIndex);
  const annotation = document.context.register(
    document.context.obj({
      Type: 'Annot',
      Subtype: 'Link',
      Rect: rect,
      A: { S: 'URI', URI: PDFString.of(href) },
    }),
  );
  const existing = page.node.lookupMaybe(PDFName.of('Annots'), PDFArray);

  if (existing) {
    existing.push(annotation);
  } else {
    page.node.set(PDFName.of('Annots'), document.context.obj([annotation]));
  }
}

async function pdfWithPages(count: number): Promise<PDFDocument> {
  const document = await PDFDocument.create();

  for (let i = 0; i < count; i++) document.addPage([A4.width, A4.height]);

  return document;
}

/** Fake Chromium: one page per `page-break` + 1; every field anchor becomes a link annotation on the last page. */
async function fakeRender(html: string): Promise<Uint8Array> {
  const pages = (html.match(/class="page-break"/g)?.length ?? 0) + 1;
  const document = await pdfWithPages(pages);
  const hrefs = [...html.matchAll(/href="(https:\/\/doc-field\.invalid\/[^"]+)"/g)].map((match) => match[1]);

  hrefs.forEach((href, index) => {
    const top = 800 - index * 30;

    addLink(document, pages - 1, href, [34, top - 20, 204, top]);
  });
  addLink(document, 0, 'https://example.com/', [10, 10, 50, 20]);

  return await document.save();
}

function createService(overrides: { sourcePdf?: Uint8Array | null } = {}) {
  const htmlRenderer = { renderHtmlToPdf: jest.fn(fakeRender) };
  const fileStorage = { readFile: jest.fn(async () => Buffer.from(overrides.sourcePdf ?? new Uint8Array())) };
  const storedFiles = {
    findById: jest.fn(async () =>
      overrides.sourcePdf === null ? null : { id: SOURCE_FILE_ID, storageKey: 'tenant/source.pdf' },
    ),
  };
  const issuerConfig = {
    getConfig: jest.fn(() => ({
      name: 'Issuer GmbH',
      vatId: 'DE123',
      addressLine1: 'Main 1',
      postalCode: '10115',
      city: 'Berlin',
      country: 'DE',
      email: 'info@issuer.example',
    })),
  };
  const service = new DocumentRenderService(
    htmlRenderer as never,
    fileStorage as never,
    storedFiles as never,
    issuerConfig as never,
  );

  return { service, htmlRenderer, fileStorage, storedFiles };
}

const definition: DocumentDefinition = {
  roles: [
    { key: 'client', label: 'Client' },
    { key: 'contractor', label: 'Contractor' },
  ],
  blocks: [
    {
      id: 'parties',
      type: DocumentBlockType.CONTRACT_PARTIES,
      entries: [
        { id: 'p1', label: 'Client', source: { type: 'role', role: 'client' } },
        { id: 'p2', label: 'Contractor', source: { type: 'issuer' } },
        { id: 'p3', label: 'Witness', source: { type: 'custom', name: 'Wit <Ness>', addressLines: ['Line 1'] } },
      ],
    },
    { id: 't1', type: DocumentBlockType.TEXT, markdown: 'Agreed by [[initials:client:ini]] on [[date:client:d1?]]' },
    { id: 'pb', type: DocumentBlockType.PAGE_BREAK },
    { id: 'sig', type: DocumentBlockType.SIGNATURE, roles: ['client', 'contractor'] },
  ],
};
const baseInput: DocumentRenderInput = {
  definition,
  language: 'en',
  title: 'Service agreement',
  number: 'DOC-2026-00001',
  parties: [
    {
      roleKey: 'client',
      roleLabel: 'Client',
      name: 'Jane Doe',
      company: 'ACME Ltd',
      addressLines: ['Road 5', '12345 Town'],
      email: 'jane@example.com',
      kind: DocumentPartyKind.CUSTOMER,
    },
  ],
  documentIdShort: 'abc1234',
};

describe('normalizePdfRect', () => {
  it('converts PDF points (origin bottom left) into normalized areas (origin top left)', () => {
    const area = normalizePdfRect([68.25, 756.63, 239.25, 809.13], A4, 2);

    expect(area.page).toBe(2);
    expect(area.x).toBeCloseTo(68.25 / A4.width, 5);
    expect(area.y).toBeCloseTo((A4.height - 809.13) / A4.height, 5);
    expect(area.w).toBeCloseTo((239.25 - 68.25) / A4.width, 5);
    expect(area.h).toBeCloseTo((809.13 - 756.63) / A4.height, 5);
  });

  it('accepts any corner order, clamps to the page and honours media box offsets', () => {
    expect(normalizePdfRect([200, 100, 100, 50], A4, 1)).toEqual(normalizePdfRect([100, 50, 200, 100], A4, 1));

    const clamped = normalizePdfRect([-10, -10, 700, 900], A4, 1);

    expect(clamped).toEqual({ page: 1, x: 0, y: 0, w: 1, h: 1 });

    const offset = normalizePdfRect([110, 120, 210, 220], { x: 10, y: 20, width: 200, height: 400 }, 1);

    expect(offset).toEqual({ page: 1, x: 0.5, y: 0.5, w: 0.5, h: 0.25 });
  });
});

describe('extractFieldAreas', () => {
  it('reads field anchors per page with the page offset and strips only them', async () => {
    const document = await pdfWithPages(2);

    addLink(document, 0, fieldAnchorHref('f1'), [34, 700, 204, 751]);
    addLink(document, 1, fieldAnchorHref('sig_b_client'), [34, 100, 210, 151]);
    addLink(document, 1, 'https://example.com/', [1, 1, 2, 2]);

    const areas = extractFieldAreas(document, 3);

    expect(Object.keys(areas).sort()).toEqual(['f1', 'sig_b_client']);
    expect(areas['f1'][0].page).toBe(4);
    expect(areas['sig_b_client'][0].page).toBe(5);
    expect(areas['sig_b_client'][0].y).toBeCloseTo((A4.height - 151) / A4.height, 5);
    expect(document.getPage(0).node.lookupMaybe(PDFName.of('Annots'), PDFArray)).toBeUndefined();
    expect(document.getPage(1).node.lookupMaybe(PDFName.of('Annots'), PDFArray)?.size()).toBe(1);
  });
});

describe('splitRenderSegments', () => {
  it('splits around uploaded PDFs and trims page breaks at segment edges', () => {
    const segments = splitRenderSegments([
      { id: 'a', type: DocumentBlockType.PAGE_BREAK },
      { id: 'b', type: DocumentBlockType.TEXT, markdown: 'x' },
      { id: 'c', type: DocumentBlockType.PAGE_BREAK },
      { id: 'pdf', type: DocumentBlockType.PDF, storedFileId: SOURCE_FILE_ID, pageCount: 1, fields: [] },
      { id: 'd', type: DocumentBlockType.PAGE_BREAK },
    ]);

    expect(segments.map((segment) => segment.kind)).toEqual(['html', 'pdf']);
    expect(segments[0].kind === 'html' && segments[0].blocks.map((block) => block.id)).toEqual(['b']);
  });
});

describe('DocumentRenderService.renderContent', () => {
  it('renders the content PDF with measured field areas, parties and footer', async () => {
    const { service, htmlRenderer } = createService();
    const result = await service.renderContent(baseInput);
    const html = htmlRenderer.renderHtmlToPdf.mock.calls[0][0] as string;

    expect(result.pageCount).toBe(2);
    expect(Object.keys(result.fieldAreas).sort()).toEqual(['d1', 'ini', 'sig_sig_client', 'sig_sig_contractor']);
    expect(result.fieldAreas['ini'][0].page).toBe(2);

    // Party details: role party, issuer, custom (escaped).
    expect(html).toContain('ACME Ltd');
    expect(html).toContain('Jane Doe');
    expect(html).toContain('12345 Town');
    expect(html).toContain('Issuer GmbH');
    expect(html).toContain('VAT ID: DE123');
    expect(html).toContain('Wit &lt;Ness&gt;');
    expect(html).toContain('Service agreement');
    expect(html).toContain('No. DOC-2026-00001');
    expect(html).toContain(`href="${DOCUMENT_FIELD_ANCHOR_PREFIX}sig_sig_contractor"`);
    expect(html).not.toContain('class="watermark"');

    const output = await PDFDocument.load(result.pdf);
    // Field anchors removed, other links kept.
    const annots = output.getPage(1).node.lookupMaybe(PDFName.of('Annots'), PDFArray);

    expect(annots?.size() ?? 0).toBe(0);
    expect(output.getPage(0).node.lookupMaybe(PDFName.of('Annots'), PDFArray)?.size()).toBe(1);
    expect(output.getTitle()).toBe('Service agreement (DOC-2026-00001)');
  });

  it('prints German labels for German documents', async () => {
    const { service, htmlRenderer } = createService();

    await service.renderContent({ ...baseInput, language: 'de' });

    const html = htmlRenderer.renderHtmlToPdf.mock.calls[0][0] as string;

    expect(html).toContain('lang="de"');
    expect(html).toContain('Nr. DOC-2026-00001');
    expect(html).toContain('Vertragsparteien');
    expect(html).toContain('USt-IdNr.: DE123');
  });

  it('merges uploaded PDF pages at their position with the definition areas', async () => {
    const source = await pdfWithPages(2);
    const { service, fileStorage } = createService({ sourcePdf: await source.save() });
    const result = await service.renderContent({
      ...baseInput,
      definition: {
        roles: definition.roles,
        blocks: [
          { id: 't1', type: DocumentBlockType.TEXT, markdown: 'Intro [[name:client:n1]]' },
          {
            id: 'pdf',
            type: DocumentBlockType.PDF,
            storedFileId: SOURCE_FILE_ID,
            pageCount: 2,
            fields: [
              {
                id: 'pf1',
                type: DocumentFieldType.SIGNATURE,
                role: 'client',
                required: true,
                page: 2,
                x: 0.1,
                y: 0.8,
                w: 0.3,
                h: 0.05,
              },
            ],
          },
          { id: 'sig', type: DocumentBlockType.SIGNATURE, roles: ['contractor'] },
        ],
      },
    });

    expect(fileStorage.readFile).toHaveBeenCalledWith(FileStorageScope.documentSources, 'tenant/source.pdf');
    expect(result.pageCount).toBe(4);
    expect(result.fieldAreas['n1'][0].page).toBe(1);
    expect(result.fieldAreas['pf1']).toEqual([{ page: 3, x: 0.1, y: 0.8, w: 0.3, h: 0.05 }]);
    expect(result.fieldAreas['sig_sig_contractor'][0].page).toBe(4);
  });

  it('fails for documents whose uploaded PDF is missing', async () => {
    const { service } = createService({ sourcePdf: null });

    await expect(
      service.renderContent({
        ...baseInput,
        definition: {
          roles: [],
          blocks: [{ id: 'pdf', type: DocumentBlockType.PDF, storedFileId: SOURCE_FILE_ID, pageCount: 1, fields: [] }],
        },
      }),
    ).rejects.toThrow('Uploaded PDF not found');
  });
});

describe('DocumentRenderService.renderSpecimen', () => {
  const template: TemplateDefinition = {
    languages: ['en', 'de'],
    title: { en: 'Agreement', de: 'Vereinbarung' },
    roles: [{ key: 'client', label: { en: 'Client', de: 'Auftraggeber' } }],
    blocks: [
      {
        id: 't1',
        type: DocumentBlockType.TEXT,
        markdown: {
          en: 'Between {{customer.company}} [[text:client:ref?]]',
          de: 'Zwischen {{customer.company}} [[text:client:ref?]]',
        },
      },
      { id: 'bb', type: DocumentBlockType.BUILDING_BLOCK, buildingBlockId: SOURCE_FILE_ID, roleMap: { a: 'client' } },
      { id: 'sig', type: DocumentBlockType.SIGNATURE, roles: ['client'] },
      {
        id: 'pdf',
        type: DocumentBlockType.PDF,
        files: {
          en: { storedFileId: SOURCE_FILE_ID, pageCount: 1 },
          de: { storedFileId: SOURCE_FILE_ID, pageCount: 1 },
        },
        fields: [],
      },
    ],
  };

  it('shows variables as placeholders, labelled boxes and a watermark (de)', async () => {
    const { service, htmlRenderer } = createService({ sourcePdf: null });
    const resolver = jest.fn(() => 'Block text [[signature:client:bb_s]]');
    const result = await service.renderSpecimen(template, 'de', resolver, {
      documentIdShort: 'zzz9999',
      number: 'TPL-000001 v1',
      specimenNotice: 'Muster',
    });
    const html = htmlRenderer.renderHtmlToPdf.mock.calls[0][0] as string;

    expect(resolver).toHaveBeenCalledWith(expect.objectContaining({ id: 'bb' }));
    expect(html).toContain('Vereinbarung');
    expect(html).toContain('<span class="doc-variable">[customer.company]</span>');
    expect(html).toContain('Text (Auftraggeber) (optional)');
    expect(html).toContain('Unterschrift (Auftraggeber)');
    expect(html).toContain('MUSTER');
    expect(Object.keys(result.fieldAreas).sort()).toEqual(['bb_s', 'ref', 'sig_sig_client']);
    // Missing upload in a draft preview: placeholder page instead of an error.
    expect(htmlRenderer.renderHtmlToPdf.mock.calls[1][0]).toContain('Hochgeladenes PDF nicht verfügbar');
  });

  it('fails on a missing upload when strict (publishing)', async () => {
    const { service } = createService({ sourcePdf: null });

    await expect(service.renderSpecimen(template, 'en', () => 'x', { strictSources: true })).rejects.toThrow(
      'Uploaded PDF not found',
    );
  });
});
