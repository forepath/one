import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';

import { AdminDocumentsService } from '../../services/admin-documents.service';
import type { DocumentDraft } from '../../types/document-drafts.types';

import { DocumentPreviewFacade } from './document-preview.facade';

describe('DocumentPreviewFacade', () => {
  const preview = jest.fn();
  const draft = {
    title: ' Agreement ',
    language: 'en',
    definition: { title: {}, roles: [], blocks: [] },
    parties: [],
    settings: {},
  } as unknown as DocumentDraft;
  let service: DocumentPreviewFacade;

  beforeEach(() => {
    jest.clearAllMocks();
    TestBed.configureTestingModule({
      providers: [DocumentPreviewFacade, { provide: AdminDocumentsService, useValue: { preview } }],
    });
    service = TestBed.inject(DocumentPreviewFacade);
  });

  it('shows the PDF and remembers which draft it shows', async () => {
    const bytes = new ArrayBuffer(2);

    preview.mockReturnValue(of({ arrayBuffer: () => Promise.resolve(bytes) }));
    service.load('d1', draft);
    expect(service.loading()).toBe(true);
    await Promise.resolve();
    await Promise.resolve();

    expect(preview).toHaveBeenCalledWith('d1', expect.objectContaining({ title: 'Agreement', language: 'en' }));
    expect(service.pdf()).toBe(bytes);
    expect(service.snapshot()).toBe(JSON.stringify(draft));
    expect(service.loading()).toBe(false);
  });

  it('shows why there is no preview', () => {
    preview.mockReturnValue(throwError(() => ({ error: { message: 'No parties' } })));
    service.load('d1', draft);

    expect(service.error()).toBe('No parties');
    expect(service.loading()).toBe(false);
  });
});
