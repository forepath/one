import { TestBed } from '@angular/core/testing';
import { type TemplateBlock } from '@decabill/documents-api';
import { of } from 'rxjs';

import { AdminDocumentSourcesService } from '../../services/admin-document-sources.service';
import { PdfPagesFacade } from '../../state/pdf-pages/pdf-pages.facade';

import { DocumentPdfBlockEditorComponent } from './document-pdf-block-editor.component';

type PdfBlock = Extract<TemplateBlock, { type: 'pdf' }>;

describe('DocumentPdfBlockEditorComponent', () => {
  let sources: { upload: jest.Mock; download: jest.Mock };

  function create(block: PdfBlock) {
    sources = {
      upload: jest.fn(() =>
        of({
          storedFileId: 's-de',
          pageCount: 2,
          fileName: 'a.pdf',
          suggestedFields: [{ type: 'signature', page: 2, x: 0.1, y: 0.8, w: 0.3, h: 0.05, name: 'Sig1' }],
        }),
      ),
      download: jest.fn(() => of(new ArrayBuffer(8))),
    };
    TestBed.configureTestingModule({
      providers: [
        { provide: AdminDocumentSourcesService, useValue: sources },
        { provide: PdfPagesFacade, useValue: { open: jest.fn(() => new Promise(() => undefined)) } },
      ],
    });

    const fixture = TestBed.createComponent(DocumentPdfBlockEditorComponent);
    const emitted: TemplateBlock[] = [];

    fixture.componentRef.setInput('block', block);
    fixture.componentRef.setInput('language', 'de');
    fixture.componentRef.setInput('roles', [{ key: 'client', label: 'Client' }]);
    fixture.componentInstance.blockChange.subscribe((value) => emitted.push(value));
    fixture.detectChanges();

    return { fixture, emitted, element: fixture.nativeElement as HTMLElement };
  }

  it('uploads the PDF of the active language and turns existing signature fields into fields', () => {
    const { fixture, emitted, element } = create({ id: 'b1', type: 'pdf', files: {}, fields: [] });

    expect(element.querySelector('[data-testid="doc-pdf-missing"]')?.textContent).toContain('German');

    fixture.componentInstance.upload(new File(['%PDF'], 'a.pdf', { type: 'application/pdf' }));

    expect(sources.upload).toHaveBeenCalled();
    expect(emitted[0]).toEqual(
      expect.objectContaining({
        files: { de: { storedFileId: 's-de', pageCount: 2 } },
        fields: [expect.objectContaining({ type: 'signature', role: 'client', page: 2, required: true })],
      }),
    );
  });

  it('rejects files that are not PDFs or too large, with the reason', () => {
    const { fixture, element } = create({ id: 'b1', type: 'pdf', files: {}, fields: [] });
    const component = fixture.componentInstance;
    const big = new File(['x'], 'big.pdf', { type: 'application/pdf' });
    const drop = (file: File): void => {
      const event = Object.assign(new Event('drop', { cancelable: true }), { dataTransfer: { files: [file] } });

      element.querySelector('fpc-file-drop')?.dispatchEvent(event);
    };

    Object.defineProperty(big, 'size', { value: 16 * 1024 * 1024 });
    drop(new File(['x'], 'a.png', { type: 'image/png' }));
    expect(component.error()).toBe(component.notPdfText);

    drop(big);
    expect(component.error()).toBe(component.tooLargeText);
    expect(sources.upload).not.toHaveBeenCalled();
  });

  it('loads the file of the active language and warns about different page counts', () => {
    const { element } = create({
      id: 'b1',
      type: 'pdf',
      files: { en: { storedFileId: 's-en', pageCount: 3 }, de: { storedFileId: 's-de', pageCount: 2 } },
      fields: [],
    });

    expect(sources.download).toHaveBeenCalledWith('s-de');
    expect(element.querySelector('[data-testid="doc-pdf-page-mismatch"]')).not.toBeNull();
  });
});
