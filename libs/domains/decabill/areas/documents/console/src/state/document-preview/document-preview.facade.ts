import { inject, Injectable, signal } from '@angular/core';

import { AdminDocumentsService } from '../../services/admin-documents.service';
import type { DocumentDraft } from '../../types/document-drafts.types';
import { editorToDocumentDefinition } from '../../utils/document-editor.utils';
import { documentRequestErrorMessage } from '../../utils/request-errors.utils';

/** The PDF of a draft with edits that are not saved. One for each page. */
@Injectable()
export class DocumentPreviewFacade {
  private readonly documents = inject(AdminDocumentsService);

  readonly pdf = signal<ArrayBuffer | null>(null);
  /** The draft that the PDF shows, as JSON. */
  readonly snapshot = signal('');
  readonly loading = signal(false);
  readonly error = signal<string | null>(null);

  load(id: string, draft: DocumentDraft): void {
    if (!id) return;

    const snapshot = JSON.stringify(draft);

    this.loading.set(true);
    this.error.set(null);
    this.documents
      .preview(id, {
        title: draft.title.trim() || undefined,
        language: draft.language,
        definition: editorToDocumentDefinition(draft.definition, draft.language).definition,
      })
      .subscribe({
        next: (blob) =>
          void blob.arrayBuffer().then((bytes) => {
            this.pdf.set(bytes);
            this.snapshot.set(snapshot);
            this.loading.set(false);
          }),
        error: (error: unknown) => {
          this.loading.set(false);
          this.error.set(
            documentRequestErrorMessage(
              error,
              $localize`:@@documents-editor-previewFailed:The preview could not be created.`,
            ),
          );
        },
      });
  }
}
