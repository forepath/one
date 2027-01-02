import { TestBed } from '@angular/core/testing';

import { PdfPagesFacade } from '../../state/pdf-pages/pdf-pages.facade';
import { clampCropBox, cropBoxAround } from '../../utils/paper-signature-capture.utils';

import { PaperSignatureCaptureComponent } from './paper-signature-capture.component';

describe('PaperSignatureCaptureComponent', () => {
  it('positions crop boxes around field areas with a margin', () => {
    const box = cropBoxAround({ page: 2, x: 0.5, y: 0.5, w: 0.2, h: 0.1 });

    expect(box.page).toBe(2);
    expect(box.x).toBeCloseTo(0.47);
    expect(box.y).toBeCloseTo(0.465);
    expect(box.w).toBeCloseTo(0.26);
    expect(box.h).toBeCloseTo(0.17);
    expect(cropBoxAround(undefined, 3).page).toBe(3);
  });

  it('keeps boxes inside the page', () => {
    expect(clampCropBox({ page: 1, x: 0.95, y: -0.2, w: 0.3, h: 0.001 })).toEqual({
      page: 1,
      x: 0.7,
      y: 0,
      w: 0.3,
      h: 0.02,
    });
  });

  it('rejects unsupported or too large scans', async () => {
    TestBed.configureTestingModule({
      imports: [PaperSignatureCaptureComponent],
      providers: [{ provide: PdfPagesFacade, useValue: { open: jest.fn() } }],
    });

    const fixture = TestBed.createComponent(PaperSignatureCaptureComponent);
    const component = fixture.componentInstance;
    const emitted: unknown[] = [];

    component.captureChange.subscribe((value) => emitted.push(value));
    fixture.componentRef.setInput('fields', [
      { key: 's', type: 'initials', roleKey: 'r', required: true, areas: [], value: null, own: true },
    ]);
    fixture.detectChanges();

    expect(component.needsInitials()).toBe(true);
    expect(component.kinds()).toEqual(['signature', 'initials']);

    await component.load(new File(['x'], 'scan.gif', { type: 'image/gif' }));
    expect(component.fileError()).toContain('PDF, JPEG or PNG');
    expect(component.file()).toBeNull();
    expect(emitted).toContain(null);
  });

  it('renders a PDF scan page and crops on load', async () => {
    const context = {
      fillRect: jest.fn(),
      drawImage: jest.fn(),
      clearRect: jest.fn(),
      putImageData: jest.fn(),
      getImageData: (_x: number, _y: number, w: number, h: number) => ({
        width: w,
        height: h,
        data: new Uint8ClampedArray(Math.max(1, w * h) * 4).fill(255),
      }),
    };
    const getContext = jest
      .spyOn(HTMLCanvasElement.prototype, 'getContext')
      .mockReturnValue(context as unknown as CanvasRenderingContext2D);
    const toDataUrl = jest
      .spyOn(HTMLCanvasElement.prototype, 'toDataURL')
      .mockReturnValue('data:image/png;base64,AA==');
    const page = {
      getViewport: ({ scale }: { scale: number }) => ({ width: 100 * scale, height: 141 * scale }),
      render: jest.fn().mockReturnValue({ promise: Promise.resolve() }),
    };
    const open = jest.fn().mockResolvedValue({
      numPages: 2,
      getPage: jest.fn().mockResolvedValue(page),
      destroy: jest.fn().mockResolvedValue(undefined),
    });

    TestBed.configureTestingModule({
      imports: [PaperSignatureCaptureComponent],
      providers: [{ provide: PdfPagesFacade, useValue: { open } }],
    });

    const fixture = TestBed.createComponent(PaperSignatureCaptureComponent);
    const component = fixture.componentInstance;
    const emitted: unknown[] = [];

    component.captureChange.subscribe((value) => emitted.push(value));
    fixture.detectChanges();

    const scan = new File([new Uint8Array([37, 80, 68, 70])], 'scan.pdf', { type: 'application/pdf' });

    Object.defineProperty(scan, 'arrayBuffer', { value: () => Promise.resolve(new ArrayBuffer(4)) });
    await component.load(scan);

    expect(open).toHaveBeenCalled();
    expect(component.file()).toBe(scan);
    expect(component.pageCount()).toBe(2);
    expect(page.render).toHaveBeenCalled();
    expect(component.previews().signature).toBe('data:image/png;base64,AA==');
    expect(component.complete()).toBe(true);
    expect(emitted.at(-1)).toEqual({ scan, signatureImage: 'data:image/png;base64,AA==', initialsImage: null });
    getContext.mockRestore();
    toDataUrl.mockRestore();
  });
});
