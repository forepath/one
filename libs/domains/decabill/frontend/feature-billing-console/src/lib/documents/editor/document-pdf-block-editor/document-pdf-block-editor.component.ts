import { ChangeDetectionStrategy, Component, computed, effect, inject, input, output, signal } from '@angular/core';
import {
  AdminDocumentSourcesService,
  DOCUMENT_UPLOAD_MAX_BYTES,
  type DocumentLanguage,
  type DocumentSourceUploadResult,
  type PdfFieldDefinition,
  type TemplateBlock,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { FpcAlertComponent, FpcButtonComponent, FpcSpinnerComponent } from '@forepath/shared/frontend/ui-components';

import { documentLanguageLabel, newEditorId } from '../document-editor.model';
import type { DocumentEditorRoleOption } from '../document-text-editor/document-text-editor.component';
import { DocumentPdfFieldsEditorComponent } from '../pdf-fields-editor/pdf-fields-editor.component';

type PdfBlock = Extract<TemplateBlock, { type: 'pdf' }>;

/**
 * An uploaded PDF inside a document or template: upload (one file per language in templates, same page count) and the
 * fields drawn on its pages (shared by all languages).
 */
@Component({
  selector: 'framework-document-pdf-block-editor',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FpcAlertComponent, FpcButtonComponent, FpcSpinnerComponent, DocumentPdfFieldsEditorComponent],
  templateUrl: './document-pdf-block-editor.component.html',
})
export class DocumentPdfBlockEditorComponent {
  private readonly sources = inject(AdminDocumentSourcesService);

  readonly block = input.required<PdfBlock>();
  readonly language = input.required<DocumentLanguage>();
  readonly roles = input<readonly DocumentEditorRoleOption[]>([]);
  readonly disabled = input(false);
  readonly blockChange = output<TemplateBlock>();

  readonly uploading = signal(false);
  readonly error = signal<string | null>(null);
  readonly bytes = signal<ArrayBuffer | null>(null);
  readonly file = computed(() => this.block().files[this.language()] ?? null);
  /** Languages whose file has another page count than the active one. */
  readonly pageCountMismatch = computed(() => {
    const files = this.block().files;
    const counts = new Set(Object.values(files).map((file) => file?.pageCount));

    return counts.size > 1;
  });

  readonly uploadLabel = $localize`:@@featureDocumentsEditor-uploadPdf:Upload PDF`;
  readonly replaceLabel = $localize`:@@featureDocumentsEditor-replacePdf:Replace PDF`;
  readonly tooLargeText = $localize`:@@featureDocumentsEditor-pdfTooLarge:The PDF is larger than 15 MiB.`;
  readonly notPdfText = $localize`:@@featureDocumentsEditor-notPdf:Only PDF files can be used.`;
  readonly uploadFailedText = $localize`:@@featureDocumentsEditor-uploadFailed:The PDF could not be uploaded.`;
  readonly mismatchText = $localize`:@@featureDocumentsEditor-pageCountMismatch:The PDFs of the languages have different page counts; every language needs the same pages.`;

  private loadedId: string | null = null;

  constructor() {
    effect(() => {
      const id = this.file()?.storedFileId ?? null;

      if (id === this.loadedId) return;

      this.loadedId = id;
      this.bytes.set(null);

      if (id) {
        this.sources.download(id).subscribe({
          next: (bytes) => {
            if (this.loadedId === id) this.bytes.set(bytes);
          },
          error: () => this.error.set(this.uploadFailedText),
        });
      }
    });
  }

  missingFileText(): string {
    return $localize`:@@featureDocumentsEditor-pdfMissingLanguage:No PDF for ${documentLanguageLabel(this.language())}:language: yet.`;
  }

  onFileSelected(event: Event): void {
    const inputElement = event.target as HTMLInputElement;
    const file = inputElement.files?.[0];

    inputElement.value = '';

    if (file) this.upload(file);
  }

  upload(file: File): void {
    this.error.set(null);

    if (file.size > DOCUMENT_UPLOAD_MAX_BYTES) {
      this.error.set(this.tooLargeText);

      return;
    }

    if (file.type && file.type !== 'application/pdf') {
      this.error.set(this.notPdfText);

      return;
    }

    this.uploading.set(true);
    this.sources.upload(file).subscribe({
      next: (result) => {
        this.uploading.set(false);
        this.applyUpload(result);
      },
      error: () => {
        this.uploading.set(false);
        this.error.set(this.uploadFailedText);
      },
    });
  }

  onFieldsChange(fields: PdfFieldDefinition[]): void {
    this.blockChange.emit({ ...this.block(), fields });
  }

  /** Stores the uploaded file for the active language; existing signature fields of the PDF become fields. */
  private applyUpload(result: DocumentSourceUploadResult): void {
    const block = this.block();
    const firstRole = this.roles()[0]?.key;
    const suggested: PdfFieldDefinition[] =
      block.fields.length === 0 && firstRole
        ? (result.suggestedFields ?? []).map((field) => ({
            id: newEditorId('f'),
            type: field.type,
            role: firstRole,
            required: true,
            page: field.page,
            x: field.x,
            y: field.y,
            w: field.w,
            h: field.h,
          }))
        : [];

    this.blockChange.emit({
      ...block,
      files: { ...block.files, [this.language()]: { storedFileId: result.storedFileId, pageCount: result.pageCount } },
      fields: [...block.fields, ...suggested].filter((field) => field.page <= result.pageCount),
    });
  }
}
