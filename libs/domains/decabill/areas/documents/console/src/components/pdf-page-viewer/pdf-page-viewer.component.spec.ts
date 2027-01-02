import { TestBed } from '@angular/core/testing';

import { PdfPagesFacade } from '../../state/pdf-pages/pdf-pages.facade';

import { PdfPageViewerComponent } from './pdf-page-viewer.component';

describe('PdfPageViewerComponent', () => {
  beforeAll(() => {
    jest.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  });

  it('computes page sizes from the PDF at the requested width', async () => {
    const page = {
      getViewport: ({ scale }: { scale: number }) => ({ width: 595 * scale, height: 842 * scale }),
      render: () => ({ promise: Promise.resolve() }),
    };
    const loader = {
      open: jest
        .fn()
        .mockResolvedValue({ numPages: 2, getPage: jest.fn().mockResolvedValue(page), destroy: jest.fn() }),
    };

    TestBed.configureTestingModule({ providers: [{ provide: PdfPagesFacade, useValue: loader }] });

    const fixture = TestBed.createComponent(PdfPageViewerComponent);
    const rendered = jest.fn();

    fixture.componentInstance.pagesRendered.subscribe(rendered);
    fixture.componentRef.setInput('pageWidth', 595);
    fixture.componentRef.setInput('data', new Uint8Array([1, 2, 3]));
    fixture.detectChanges();
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve, 0));
    fixture.detectChanges();

    expect(loader.open).toHaveBeenCalled();
    expect(rendered).toHaveBeenCalledWith([
      { page: 1, width: 595, height: 842 },
      { page: 2, width: 595, height: 842 },
    ]);
    expect((fixture.nativeElement as HTMLElement).querySelectorAll('.pdf-viewer-page')).toHaveLength(2);
  });

  it('shows an error when the PDF cannot be opened', async () => {
    TestBed.configureTestingModule({
      providers: [{ provide: PdfPagesFacade, useValue: { open: jest.fn().mockRejectedValue(new Error('bad')) } }],
    });

    const fixture = TestBed.createComponent(PdfPageViewerComponent);

    fixture.componentRef.setInput('data', new Uint8Array([1]));
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve, 0));
    fixture.detectChanges();

    expect((fixture.nativeElement as HTMLElement).textContent).toContain('could not be displayed');
  });
});
