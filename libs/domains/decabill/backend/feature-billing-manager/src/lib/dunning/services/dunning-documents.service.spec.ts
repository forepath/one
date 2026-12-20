import { PDFDocument } from 'pdf-lib';

import { BillingOutputLanguageService } from '../../services/billing-output-language.service';
import { DunningInterestRule } from '../constants/dunning.constants';

import { DunningDocumentsService } from './dunning-documents.service';

async function onePagePdf(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();

  doc.addPage();

  return await doc.save();
}

describe('DunningDocumentsService output language', () => {
  const env = process.env;
  const invoiceTemplate = {
    resolveBranding: jest.fn(() => ({ accentColor: '#111111', logoDataUri: null })),
    buildIssuerAddress: jest.fn(() => ({ name: 'Issuer GmbH', lines: ['Weg 1'], vatId: 'DE123' })),
    buildBuyerAddress: jest.fn(() => ({ name: 'Acme', lines: ['Rue 2'] })),
    buildPaymentDetails: jest.fn(() => ({ iban: 'DE02120300000000202051' })),
  };
  const htmlRenderer = { renderHtmlToPdf: jest.fn() };
  const fileStorage = { writeFile: jest.fn(), readFile: jest.fn() };
  const storedFileRegistry = { isSigningEnabled: jest.fn(() => false), registerFromBuffer: jest.fn() };
  const issuerConfig = { getConfig: jest.fn(() => ({ name: 'Issuer GmbH', iban: 'DE02120300000000202051' })) };
  const customerProfiles = { findByUserId: jest.fn(async () => null) };
  const notices = { findByCaseId: jest.fn(async (): Promise<unknown[]> => []), update: jest.fn() };
  const invoiceService = { getStoredPdfKey: jest.fn(async () => 'key') };
  const invoicePdfService = { readPdf: jest.fn(async () => Buffer.from(await onePagePdf())) };
  const outputLanguage = new BillingOutputLanguageService({} as never, {} as never);
  const service = new DunningDocumentsService(
    invoiceTemplate as never,
    htmlRenderer as never,
    fileStorage as never,
    storedFileRegistry as never,
    issuerConfig as never,
    customerProfiles as never,
    notices as never,
    invoiceService as never,
    invoicePdfService as never,
    outputLanguage,
  );
  const invoice = {
    id: 'inv-1',
    userId: 'user-1',
    invoiceNumber: 'INV-1',
    currency: 'EUR',
    totalGross: 1234.5,
    issuedAt: new Date('2026-10-01T10:00:00Z'),
    dueDate: '2026-10-15',
    paymentReference: null,
  };
  const notice = (language: string | null) => ({
    id: 'notice-1',
    caseId: 'case-1',
    invoiceId: 'inv-1',
    userId: 'user-1',
    level: 2,
    levelName: language === 'de' ? 'Mahnung' : 'Dunning notice',
    number: 'DUN-1',
    noticeDate: '2026-12-01',
    deadline: '2026-12-11',
    principalDue: 1234.5,
    interestAmount: 12.34,
    feesAmount: 0,
    flatFeeAmount: 40,
    chargesOpen: 52.34,
    totalDue: 1286.84,
    interestDetails: {
      rule: DunningInterestRule.DE_BGB_288,
      defaultSince: '2026-11-01',
      segments: [
        { from: '2026-11-01', to: '2026-11-30', days: 30, principal: 1234.5, ratePercent: 10.27, amount: 12.34 },
      ],
    },
    introText: 'Intro',
    closingText: 'Closing',
    pdfStorageKey: null,
    language,
  });

  beforeEach(async () => {
    jest.clearAllMocks();
    process.env = { ...env };
    htmlRenderer.renderHtmlToPdf.mockResolvedValue(await onePagePdf());
  });

  afterAll(() => {
    process.env = env;
  });

  const renderedHtml = (): string => htmlRenderer.renderHtmlToPdf.mock.calls[0][0] as string;

  it('renders a notice in its frozen language (German labels, dates and amounts)', async () => {
    notices.findByCaseId.mockResolvedValueOnce([notice('de')] as never);
    await service.ensureNoticePdf(notice('de') as never, { invoice: invoice as never, dunningCase: {} as never });

    const html = renderedHtml();

    expect(html).toContain('<html lang="de">');
    expect(html).toContain('Mahnungsnummer');
    expect(html).toContain('Zahlbar bis');
    expect(html).toContain('11.12.2026');
    expect(html).toContain('Rechnungsbetrag 1.234,50 EUR, offen');
    expect(html).toContain('Verzugszinsen');
    expect(html).toContain('Pauschale nach § 288 Abs. 5 BGB');
    expect(html).toContain('01.11.2026 bis 30.11.2026');
    expect(html).toContain('10,27 %');
    expect(html).toContain('Verzugszinsen nach § 288 BGB');
    expect(html).toContain('USt-IdNr.: DE123');
    expect(html).not.toContain('Notice number');
    expect(fileStorage.writeFile).toHaveBeenCalled();
  });

  it('renders notices issued before multi-language outputs in English', async () => {
    notices.findByCaseId.mockResolvedValueOnce([notice(null)] as never);
    await service.ensureNoticePdf(notice(null) as never, { invoice: invoice as never, dunningCase: {} as never });

    const html = renderedHtml();

    expect(html).toContain('<html lang="en">');
    expect(html).toContain('Notice number');
    expect(html).toContain('11 Dec 2026');
    expect(html).toContain('Invoice total 1,234.50 EUR, outstanding');
    expect(html).toContain('Flat fee (§ 288 (5) BGB)');
    expect(html).toContain('01 Nov 2026 to 30 Nov 2026');
    expect(html).toContain('Default interest under § 288 BGB');
  });

  it('builds the collection case file in the language frozen on the case', async () => {
    await service.buildCaseFile({
      collectionCase: {
        number: 'COL-1',
        userId: 'user-1',
        handedOverAt: new Date('2026-12-15T09:00:00Z'),
        principalAmount: 1234.5,
        chargesAmount: 52.34,
        language: 'de',
      } as never,
      invoice: invoice as never,
      dunningCase: { defaultSince: '2026-11-01', flatFeeApplied: true, customerType: 'business' } as never,
      notices: [
        { ...notice('de'), sentAt: new Date('2026-12-01T10:00:00Z'), sentVia: 'letter' },
        { ...notice('de'), number: 'DUN-2', sentAt: null, sentVia: null },
      ] as never,
      settlements: [{ occurredAt: new Date('2026-11-20T00:00:00Z'), type: 'payment', amount: 100 }] as never,
    });

    const html = renderedHtml();

    expect(html).toContain('<html lang="de">');
    expect(html).toContain('Forderungsaufstellung (Inkasso)');
    expect(html).toContain('Geschäftskunde (Unternehmer)');
    expect(html).toContain('01.12.2026 (Brief)');
    expect(html).toContain('nicht versendet');
    expect(html).toContain('Zahlung');
    expect(html).toContain('Die Pauschale von 80,00 EUR (§ 288 Abs. 5 BGB)');
    expect(html).toContain('Gesamtforderung');
  });
});
