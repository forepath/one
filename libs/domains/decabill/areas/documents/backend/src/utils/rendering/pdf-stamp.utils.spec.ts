import { PDFDocument, PDFName, StandardFonts } from 'pdf-lib';

import { clamp01, copyDocumentInfo, fitText, pageOf, toBox } from './pdf-stamp.utils';

describe('pdf-stamp.utils', () => {
  it('finds pages by their number, starting at 1', async () => {
    const document = await PDFDocument.create();
    const first = document.addPage([100, 200]);

    document.addPage([100, 200]);
    expect(pageOf(document, 1)).toBe(first);
    expect(pageOf(document, 0)).toBe(first);
    expect(pageOf(document, 3)).toBeUndefined();
  });

  it('turns shares of the page into points from the lower left corner', async () => {
    const page = (await PDFDocument.create()).addPage([100, 200]);

    expect(toBox(page, { page: 1, x: 0.1, y: 0.25, w: 0.5, h: 0.5 })).toEqual({ x: 10, y: 50, w: 50, h: 100 });
    expect([clamp01(-1), clamp01(2), clamp01(Number.NaN)]).toEqual([0, 1, 0]);
  });

  it('shortens text that does not fit', async () => {
    const font = await (await PDFDocument.create()).embedFont(StandardFonts.Helvetica);

    expect(fitText(font, 'short', 6, 200)).toBe('short');
    expect(fitText(font, 'a very long name of a signer', 6, 40)).toMatch(/^a very.*…$/);
    expect(fitText(font, 'x', 6, 1)).toBe('');
  });

  it('keeps title and language of the content', async () => {
    const source = await PDFDocument.create();
    const target = await PDFDocument.create();

    source.setTitle('Contract');
    source.setLanguage('de');
    copyDocumentInfo(source, target);
    expect(target.getTitle()).toBe('Contract');
    expect(String(target.catalog.get(PDFName.of('Lang')))).toContain('de');
  });
});
