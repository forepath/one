import { PDFArray, PDFDocument, PDFName, PDFString } from 'pdf-lib';

import { fieldAnchorHref } from '../document-markdown.utils';

import { extractFieldAreas, normalizePdfRect } from './pdf-drawing.utils';

const A4 = { x: 0, y: 0, width: 595.92, height: 842.88 };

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
