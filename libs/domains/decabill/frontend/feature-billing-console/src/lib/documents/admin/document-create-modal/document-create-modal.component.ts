import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  input,
  model,
  output,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import {
  ADMIN_DOCUMENT_LINK_TYPES,
  AdminDocumentSourcesService,
  AdminDocumentsFacade,
  AdminDocumentTemplatesService,
  DOCUMENT_LANGUAGES,
  DOCUMENT_UPLOAD_MAX_BYTES,
  type AdminDocumentLinkInput,
  type AdminDocumentLinkType,
  type CreateAdminDocumentDto,
  type DocumentLanguage,
  type DocumentSourceUploadResult,
  type DocumentTemplateListItem,
  type DocumentTemplateVersionResponse,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import {
  FpcAlertComponent,
  FpcButtonComponent,
  FpcFormCheckComponent,
  FpcFormCheckGroupComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcItemCardComponent,
  FpcModalComponent,
  FpcModalFooterDirective,
} from '@forepath/shared/frontend/ui-components';
import { filter, skip } from 'rxjs';

import { documentRequestErrorMessage } from '../../authoring/document-authoring.util';
import { documentLanguageLabel } from '../../editor/document-editor.model';
import { adminDocumentLinkTypeLabel } from '../document-labels';

export type DocumentCreateSource = 'blank' | 'template' | 'upload';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A valid link (known type, UUID target) or `null`. */
export function documentCreateLink(
  linkType: string | null | undefined,
  targetId: string | null | undefined,
): AdminDocumentLinkInput | null {
  return linkType &&
    (ADMIN_DOCUMENT_LINK_TYPES as readonly string[]).includes(linkType) &&
    targetId &&
    UUID_PATTERN.test(targetId)
    ? { linkType: linkType as AdminDocumentLinkType, targetId }
    : null;
}

/**
 * "New document" dialog: blank, from a published template version in one of its languages, or from an uploaded PDF;
 * with `linkType` / `targetId` the document is linked to that object. Hosted by the documents list (header plus,
 * `?new=1&linkType=&targetId=&templateId=`) and by the "Documents" sections of linked objects. After creation it opens
 * the document's detail page, which suggests the customer of a customer-owned link as party.
 */
@Component({
  selector: 'framework-document-create-modal',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FormsModule,
    FpcAlertComponent,
    FpcButtonComponent,
    FpcFormCheckComponent,
    FpcFormCheckGroupComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcItemCardComponent,
    FpcModalComponent,
    FpcModalFooterDirective,
  ],
  templateUrl: './document-create-modal.component.html',
})
export class DocumentCreateModalComponent {
  private readonly facade = inject(AdminDocumentsFacade);
  private readonly templates = inject(AdminDocumentTemplatesService);
  private readonly sources = inject(AdminDocumentSourcesService);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly notify = inject(NotifyService);

  readonly open = model(false);
  readonly linkType = input<string | null>(null);
  readonly targetId = input<string | null>(null);
  /** Preselects a template (its newest published version). */
  readonly templateId = input<string | null>(null);
  /** The dialog closed (cancel or after creation). */
  readonly closed = output<void>();
  /** A document was created (emitted before the detail page opens). */
  readonly created = output<string>();

  readonly creating = toSignal(this.facade.getCreating$(), { initialValue: false });
  /** Failure of the create (inline in this dialog). */
  readonly error = toSignal(this.facade.getMutationError$(), { initialValue: null });

  readonly source = signal<DocumentCreateSource>('blank');
  readonly title = signal('');
  readonly language = signal<DocumentLanguage | ''>('');
  readonly templateOptions = signal<DocumentTemplateListItem[]>([]);
  readonly templatesLoading = signal(false);
  readonly templateIdValue = signal('');
  readonly versions = signal<DocumentTemplateVersionResponse[]>([]);
  readonly versionId = signal('');
  readonly upload = signal<DocumentSourceUploadResult | null>(null);
  readonly uploading = signal(false);
  readonly uploadError = signal<string | null>(null);

  readonly link = computed(() => documentCreateLink(this.linkType(), this.targetId()));
  readonly languages = DOCUMENT_LANGUAGES.map((language) => ({ id: language, label: documentLanguageLabel(language) }));
  readonly version = computed(() => this.versions().find((entry) => entry.id === this.versionId()) ?? null);
  readonly versionLanguages = computed(() =>
    (this.version()?.languages ?? []).map((language) => ({ id: language, label: documentLanguageLabel(language) })),
  );
  readonly canCreate = computed(() => {
    if (this.creating()) return false;

    switch (this.source()) {
      case 'blank':
        return true;
      case 'template':
        return !!this.version() && !!this.language();
      case 'upload':
        return !!this.upload() && !this.uploading();
    }
  });

  readonly modalTitle = $localize`:@@featureDocumentsCreate-title:New document`;
  readonly templateLabel = $localize`:@@featureDocumentsCreate-template:Template`;
  readonly sourceOptions: { id: DocumentCreateSource; label: string }[] = [
    { id: 'blank', label: $localize`:@@featureDocumentsCreate-blank:Empty document` },
    { id: 'template', label: this.templateLabel },
    { id: 'upload', label: $localize`:@@featureDocumentsCreate-upload:Uploaded PDF` },
  ];
  readonly automaticLanguageLabel = $localize`:@@featureDocumentsCreate-languageAuto:Language of the first party`;
  readonly uploadFailedText = $localize`:@@featureDocumentsEditor-uploadFailed:The PDF could not be uploaded.`;
  readonly tooLargeText = $localize`:@@featureDocumentsEditor-pdfTooLarge:The PDF is larger than 15 MiB.`;
  readonly notPdfText = $localize`:@@featureDocumentsEditor-notPdf:Only PDF files can be used.`;

  /** Templates are loaded once, on the first open. */
  private templatesLoaded = false;

  constructor() {
    // Every open starts from a fresh form (the preselected template applies again).
    effect(() => {
      if (!this.open()) return;

      untracked(() => this.reset());
    });

    this.facade
      .getLastCreatedId$()
      .pipe(
        skip(1),
        filter((id): id is string => !!id),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((id) => {
        // Several hosts may share the facade (documents list, linked documents): only the open dialog navigates.
        if (!this.open()) return;

        this.created.emit(id);
        this.open.set(false);
        this.notify.success($localize`:@@featureDocumentsCreate-createdToast:Document created.`);
        void this.router.navigate(['/administration/documents', id]);
      });
  }

  linkedText(): string {
    const link = this.link();
    const type = link ? adminDocumentLinkTypeLabel(link.linkType) : '';

    return $localize`:@@featureDocumentsCreate-linked:The document will be linked to this object (${type}:type:).`;
  }

  selectSource(source: string | null): void {
    if (source === 'blank' || source === 'template' || source === 'upload') this.source.set(source);
  }

  selectTemplate(templateId: string): void {
    this.templateIdValue.set(templateId);
    this.versions.set([]);
    this.versionId.set('');

    if (!templateId) return;

    this.templates.listVersions(templateId).subscribe((versions) => {
      const sorted = [...versions].sort((a, b) => b.version - a.version);

      this.versions.set(sorted);
      this.selectVersion(sorted[0]?.id ?? '');
    });
  }

  selectVersion(versionId: string): void {
    this.versionId.set(versionId);

    const languages = this.version()?.languages ?? [];
    const current = this.language();

    if (!current || !languages.includes(current)) this.language.set(languages[0] ?? '');
  }

  onFileSelected(event: Event): void {
    const element = event.target as HTMLInputElement;
    const file = element.files?.[0];

    element.value = '';

    if (file) this.uploadFile(file);
  }

  uploadFile(file: File): void {
    this.uploadError.set(null);

    if (file.size > DOCUMENT_UPLOAD_MAX_BYTES) {
      this.uploadError.set(this.tooLargeText);

      return;
    }

    if (file.type && file.type !== 'application/pdf') {
      this.uploadError.set(this.notPdfText);

      return;
    }

    this.uploading.set(true);
    this.sources.upload(file).subscribe({
      next: (result) => {
        this.uploading.set(false);
        this.upload.set(result);

        if (!this.title().trim()) this.title.set(result.fileName.replace(/\.pdf$/i, ''));
      },
      error: (error: unknown) => {
        this.uploading.set(false);
        this.uploadError.set(documentRequestErrorMessage(error, this.uploadFailedText));
      },
    });
  }

  submit(): void {
    if (!this.canCreate()) return;

    const link = this.link();
    const dto: CreateAdminDocumentDto = {
      ...(this.title().trim() ? { title: this.title().trim() } : {}),
      ...(this.language() ? { language: this.language() as DocumentLanguage } : {}),
      ...(link ? { links: [link] } : {}),
    };

    if (this.source() === 'template') dto.templateVersionId = this.versionId();

    if (this.source() === 'upload') dto.sourceStoredFileId = this.upload()?.storedFileId;

    this.facade.create(dto);
  }

  private reset(): void {
    this.title.set('');
    this.language.set('');
    this.upload.set(null);
    this.uploading.set(false);
    this.uploadError.set(null);
    this.versions.set([]);
    this.versionId.set('');
    this.templateIdValue.set('');
    this.source.set('blank');

    if (!this.templatesLoaded) this.loadTemplates();

    const templateId = this.templateId();

    if (templateId && UUID_PATTERN.test(templateId)) {
      this.source.set('template');
      this.selectTemplate(templateId);
    }
  }

  private loadTemplates(): void {
    this.templatesLoaded = true;
    this.templatesLoading.set(true);
    this.templates.list({ limit: 200, offset: 0 }).subscribe({
      next: (page) => {
        this.templatesLoading.set(false);
        this.templateOptions.set(page.items.filter((item) => item.currentVersion > 0 && !item.archivedAt));
      },
      error: () => {
        this.templatesLoaded = false;
        this.templatesLoading.set(false);
      },
    });
  }
}
