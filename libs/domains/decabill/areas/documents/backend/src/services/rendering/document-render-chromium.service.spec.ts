import { writeFileSync } from 'node:fs';

import { DocumentBlockType, DocumentPartyKind } from '@decabill/documents-api';
import { type Browser, chromium } from 'playwright';

import { DocumentHtmlService } from './document-html.service';
import { DocumentRenderService } from './document-render.service';

/**
 * Opt-in check of the field area measurement with real Chromium (Playwright):
 * `DOCUMENT_RENDER_CHROMIUM=1 [DOCUMENT_RENDER_CHROMIUM_PATH=/path/to/chrome-headless-shell] npx jest ... document-render.chromium`
 * Uses the renderer's PDF options (A4, 12 mm margins, JavaScript off). `DOCUMENT_RENDER_OUT=/dir` writes the PDFs.
 */

const enabled = process.env['DOCUMENT_RENDER_CHROMIUM'] === '1';
const describeIf = enabled ? describe : describe.skip;
const MM_PER_PAGE_WIDTH = 210;
const MM_PER_PAGE_HEIGHT = 297;

describeIf('DocumentRenderService with Chromium', () => {
  let browser: Browser;

  beforeAll(async () => {
    browser = await chromium.launch({
      headless: true,
      args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'],
      executablePath: process.env['DOCUMENT_RENDER_CHROMIUM_PATH'] || undefined,
    });
  }, 60_000);

  afterAll(async () => {
    await browser?.close();
  });

  async function renderHtmlToPdf(html: string): Promise<Uint8Array> {
    const context = await browser.newContext({ javaScriptEnabled: false });

    try {
      const page = await context.newPage();

      // No network in tests (fonts fall back).
      await page.route('**/*', (route) =>
        route.request().url().startsWith('data:') ? route.continue() : route.abort('blockedbyclient'),
      );
      await page.setContent(html, { waitUntil: 'load' });

      return new Uint8Array(
        await page.pdf({
          format: 'A4',
          printBackground: true,
          margin: { top: '12mm', right: '12mm', bottom: '12mm', left: '12mm' },
        }),
      );
    } finally {
      await context.close();
    }
  }

  it('measures field boxes per page, also after page breaks and long text', async () => {
    const service = new DocumentRenderService(
      { renderHtmlToPdf } as never,
      {} as never,
      { findOne: jest.fn() } as never,
      new DocumentHtmlService(),
    );
    const filler = Array.from({ length: 60 }, (_, i) => `Paragraph ${i + 1} of the long text.`).join('\n\n');
    const result = await service.renderContent({
      definition: {
        roles: [
          { key: 'client', label: 'Client' },
          { key: 'contractor', label: 'Contractor' },
        ],
        blocks: [
          { id: 't1', type: DocumentBlockType.TEXT, markdown: 'Initials [[initials:client:ini]] here.' },
          { id: 'pb', type: DocumentBlockType.PAGE_BREAK },
          { id: 't2', type: DocumentBlockType.TEXT, markdown: `Page two [[date:client:d1]]\n\n${filler}` },
          { id: 'sig', type: DocumentBlockType.SIGNATURE, roles: ['client', 'contractor'] },
        ],
      },
      language: 'en',
      title: 'Measured',
      number: 'DOC-2026-00009',
      parties: [{ roleKey: 'client', roleLabel: 'Client', name: 'Jane', kind: DocumentPartyKind.EXTERNAL }],
      documentIdShort: 'abc1234',
    });

    expect(result.pageCount).toBeGreaterThanOrEqual(3);
    expect(result.fieldAreas['ini']).toHaveLength(1);
    expect(result.fieldAreas['ini'][0].page).toBe(1);
    expect(result.fieldAreas['d1'][0].page).toBe(2);

    // Initials box: 20 x 10 mm (anchor box incl. its margin tolerance).
    const ini = result.fieldAreas['ini'][0];

    expect(ini.w * MM_PER_PAGE_WIDTH).toBeGreaterThan(19);
    expect(ini.w * MM_PER_PAGE_WIDTH).toBeLessThan(22);
    expect(ini.h * MM_PER_PAGE_HEIGHT).toBeGreaterThan(9);
    expect(ini.h * MM_PER_PAGE_HEIGHT).toBeLessThan(12);
    // Inside the printable area (12 mm margins).
    expect(ini.x * MM_PER_PAGE_WIDTH).toBeGreaterThanOrEqual(11.5);
    expect(ini.y * MM_PER_PAGE_HEIGHT).toBeGreaterThanOrEqual(11.5);

    // Signature row after the long text: both boxes on the same (last) page, never split.
    const client = result.fieldAreas['sig_sig_client'];
    const contractor = result.fieldAreas['sig_sig_contractor'];

    expect(client).toHaveLength(1);
    expect(contractor).toHaveLength(1);
    expect(client[0].page).toBe(contractor[0].page);
    expect(client[0].page).toBe(result.pageCount);
    expect(client[0].w * MM_PER_PAGE_WIDTH).toBeGreaterThan(60);
    expect(client[0].h * MM_PER_PAGE_HEIGHT).toBeGreaterThan(17);
    expect((client[0].y + client[0].h) * MM_PER_PAGE_HEIGHT).toBeLessThanOrEqual(297 - 11.5);
  }, 60_000);

  it('renders a specimen with parties, fields and signature rows', async () => {
    const service = new DocumentRenderService(
      { renderHtmlToPdf } as never,
      {} as never,
      { findOne: jest.fn() } as never,
      new DocumentHtmlService({
        getConfig: () => ({
          name: 'Issuer GmbH',
          vatId: 'DE123456789',
          addressLine1: 'Hauptstraße 1',
          postalCode: '10115',
          city: 'Berlin',
          country: 'DE',
          email: 'info@issuer.example',
        }),
      } as never),
    );
    const result = await service.renderSpecimen(
      {
        languages: ['de'],
        title: { de: 'Dienstleistungsvertrag' },
        roles: [
          { key: 'client', label: { de: 'Auftraggeber' } },
          { key: 'contractor', label: { de: 'Auftragnehmer' } },
        ],
        blocks: [
          {
            id: 'parties',
            type: DocumentBlockType.CONTRACT_PARTIES,
            entries: [
              { id: 'p1', label: { de: 'Auftraggeber' }, source: { type: 'role', role: 'client' } },
              { id: 'p2', label: { de: 'Auftragnehmer' }, source: { type: 'issuer' } },
            ],
          },
          {
            id: 't1',
            type: DocumentBlockType.TEXT,
            markdown: {
              de: '## § 1 Gegenstand\n\nDer Auftragnehmer erbringt für **{{customer.company}}** Leistungen gemäß Angebot {{offer.number}}.\n\nBestellnummer: [[text:client:ref?]] Kürzel: [[initials:client:ini]] [[checkbox:client:agb]] AGB akzeptiert.\n\n| Leistung | Preis |\n|---|---|\n| Betrieb | 100 EUR |',
            },
          },
          { id: 'sig', type: DocumentBlockType.SIGNATURE, roles: ['client', 'contractor'] },
        ],
      },
      'de',
      () => undefined,
      {
        documentIdShort: 'a1b2c3d',
        number: 'TPL-000001 v1',
        specimenNotice: 'Muster der Vorlage TPL-000001 (Version 1).',
      },
    );

    expect(Object.keys(result.fieldAreas).sort()).toEqual([
      'agb',
      'ini',
      'ref',
      'sig_sig_client',
      'sig_sig_contractor',
    ]);

    if (process.env['DOCUMENT_RENDER_OUT']) {
      writeFileSync(`${process.env['DOCUMENT_RENDER_OUT']}/specimen-de.pdf`, result.pdf);
    }
  }, 60_000);
});
