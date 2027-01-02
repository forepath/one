import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import {
  DOCUMENT_AUTHORING_AREA,
  DOCUMENT_LANGUAGES,
  type DocumentLanguage,
  type DocumentTemplateResponse,
  type TemplateDefinition,
} from '@decabill/documents-api';
import { AuthenticationFacade } from '@forepath/identity/frontend';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import {
  FpcAlertComponent,
  FpcBadgeComponent,
  FpcButtonComponent,
  FpcCheckPickerComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcLabelComponent,
  FpcPageHeaderComponent,
  FpcPanelComponent,
  FpcPanelGridComponent,
  FpcSpinnerComponent,
  FpcSplitPaneComponent,
  FpcTabComponent,
  FpcTabGroupComponent,
  type FpcCheckPickerItem,
} from '@forepath/shared/frontend/ui-components';
import { saveFile } from '@forepath/shared/frontend/util-download';
import { liveReload } from '@forepath/shared/frontend/util-live';
import { distinctUntilChanged, map, pairwise } from 'rxjs';

import { DocumentDefinitionEditorComponent } from '../../components/document-definition-editor/document-definition-editor.component';
import { DocumentPreviewPaneComponent } from '../../components/document-preview-pane/document-preview-pane.component';
import { DocumentVersionsDialogComponent } from '../../components/document-versions-dialog/document-versions-dialog.component';
import { DraftConflictComponent } from '../../components/draft-conflict/draft-conflict.component';
import { UnsavedChangesDialogComponent } from '../../components/unsaved-changes-dialog/unsaved-changes-dialog.component';
import { documentAuthoringStatusLabel, documentVersionLabel } from '../../labels/document-authoring.labels';
import { documentLanguageLabel } from '../../labels/document-editor.labels';
import { AdminDocumentTemplatesFacade } from '../../state/admin-document-templates/admin-document-templates.facade';
import { DocumentTemplateFilesFacade } from '../../state/document-template-files/document-template-files.facade';
import { type DocumentUnsavedChanges } from '../../types/unsaved-changes.types';
import { documentAuthoringStatus } from '../../utils/document-authoring-status.utils';
import { addTemplateLanguage, removeTemplateLanguage } from '../../utils/document-editor.utils';
import { DraftComparison } from '../../utils/draft-comparison.utils';
import { documentRequestErrorMessage } from '../../utils/request-errors.utils';
import { UnsavedChangesPrompt } from '../../utils/unsaved-changes.utils';

interface TemplateDraft {
  name: string;
  description: string;
  definition: TemplateDefinition;
}

/** Editor of a template draft (`/administration/documents/templates/:id`): content per language, preview, publish. */
@Component({
  selector: 'framework-document-template-editor-page',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FormsModule,
    RouterLink,
    FpcAlertComponent,
    FpcBadgeComponent,
    FpcButtonComponent,
    FpcCheckPickerComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcLabelComponent,
    FpcPageHeaderComponent,
    FpcPanelComponent,
    FpcPanelGridComponent,
    FpcSpinnerComponent,
    FpcSplitPaneComponent,
    FpcTabComponent,
    FpcTabGroupComponent,
    DocumentDefinitionEditorComponent,
    DocumentPreviewPaneComponent,
    DocumentVersionsDialogComponent,
    DraftConflictComponent,
    UnsavedChangesDialogComponent,
  ],
  templateUrl: './document-template-editor-page.component.html',
  styleUrl: './document-template-editor-page.component.scss',
})
export class DocumentTemplateEditorPageComponent implements DocumentUnsavedChanges {
  readonly leavePrompt = new UnsavedChangesPrompt();

  private readonly facade = inject(AdminDocumentTemplatesFacade);
  private readonly files = inject(DocumentTemplateFilesFacade);
  private readonly authFacade = inject(AuthenticationFacade);
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);
  private readonly notify = inject(NotifyService);

  readonly id = toSignal(this.route.paramMap.pipe(map((params) => params.get('id') ?? '')), {
    initialValue: this.route.snapshot.paramMap.get('id') ?? '',
  });
  private readonly selected = toSignal(this.facade.getSelected$(), { initialValue: null });
  readonly template = computed<DocumentTemplateResponse | null>(() => {
    const selected = this.selected();

    return selected && selected.id === this.id() ? selected : null;
  });
  readonly loadingDetail = toSignal(this.facade.getLoadingDetail$(), { initialValue: false });
  readonly saving = toSignal(this.facade.getSaving$(), { initialValue: false });
  readonly publishing = toSignal(this.facade.getPublishing$(), { initialValue: false });
  private readonly loadError = toSignal(this.facade.getError$(), { initialValue: null });
  private readonly isConflict = toSignal(this.facade.getIsConflict$(), { initialValue: false });
  private readonly mutationError = toSignal(this.facade.getMutationError$(), { initialValue: null });
  /** The editor is the open form: load failures and failed saves / publishes stay inline above it. */
  readonly error = computed(() => this.loadError() ?? this.mutationError());
  readonly versions = toSignal(this.facade.getVersions$(), { initialValue: [] });
  readonly versionsLoading = toSignal(this.facade.getVersionsLoading$(), { initialValue: false });
  readonly isAdmin = toSignal(this.authFacade.canAccessAdminOnlyAdministration$, { initialValue: false });

  readonly draft = signal<TemplateDraft | null>(null);
  readonly language = signal<DocumentLanguage>('en');
  readonly versionsOpen = signal(false);
  private pendingSnapshot: string | null = null;
  private afterSave: 'preview' | null = null;

  readonly preview = signal<ArrayBuffer | null>(null);
  readonly previewLanguage = signal<DocumentLanguage | null>(null);
  readonly previewSnapshot = signal('');
  readonly previewLoading = signal(false);
  readonly previewError = signal<string | null>(null);

  readonly comparison = new DraftComparison({
    draft: this.draft,
    entry: this.template,
    saving: this.saving,
    draftOf: ({ name, description, definition }: DocumentTemplateResponse): TemplateDraft => ({
      name,
      description: description ?? '',
      definition,
    }),
    fieldsOf: (draft) => draft,
    fromFields: (fields) => fields,
  });
  readonly dirty = this.comparison.isDirty;
  readonly previewStale = computed(
    () =>
      !!this.preview() &&
      (this.previewLanguage() !== this.language() || this.previewSnapshot() !== JSON.stringify(this.draft())),
  );
  readonly languages = computed(() => this.draft()?.definition.languages ?? []);
  readonly languageItems: FpcCheckPickerItem[] = DOCUMENT_LANGUAGES.map((language) => ({
    id: language,
    label: documentLanguageLabel(language),
  }));
  readonly statusLabel = computed(() => {
    const template = this.template();

    return template ? documentAuthoringStatusLabel(documentAuthoringStatus(template)) : '';
  });
  readonly versionLabel = computed(() => documentVersionLabel(this.template()?.currentVersion ?? 0));
  readonly validationErrors = computed(() => this.template()?.validationErrors ?? []);
  readonly canPublish = computed(
    () =>
      this.isAdmin() &&
      !!this.template() &&
      !this.template()?.archivedAt &&
      !this.dirty() &&
      !this.saving() &&
      !this.publishing() &&
      this.validationErrors().length === 0 &&
      (this.template()?.currentVersion === 0 || !!this.template()?.hasUnpublishedChanges),
  );

  readonly backLabel = $localize`:@@documents-editor-backToTemplates:Back to templates`;
  readonly versionsLabel = $localize`:@@documents-authoring-versions:Versions`;
  readonly publishLabel = $localize`:@@documents-authoring-publish:Publish`;
  readonly saveLabel = $localize`:@@documents-authoring-save:Save`;
  readonly unsavedLabel = $localize`:@@documents-authoring-unsaved:Unsaved changes`;
  readonly detailsTitle = $localize`:@@documents-editor-templateDetails:Template`;
  readonly languagesLabel = $localize`:@@documents-editor-languages:Languages`;
  readonly previewFailedText = $localize`:@@documents-editor-previewFailed:The preview could not be created.`;
  readonly specimenFailedText = $localize`:@@documents-authoring-specimenFailed:The specimen could not be downloaded.`;
  readonly validationTitle = $localize`:@@documents-authoring-validationTitle:Before publishing`;
  readonly splitLabel = $localize`:@@documents-editor-resizePreview:Resize preview`;

  constructor() {
    // The edits stay. If somebody else has changed the same, the page says so.
    liveReload(
      computed(() => ({ area: DOCUMENT_AUTHORING_AREA, id: this.id() })),
      () => this.facade.load(this.id()),
    );
    effect(() => {
      const id = this.id();

      if (id) untracked(() => this.facade.load(id));
    });

    // Seeds the local draft once per template (later server responses do not overwrite edits in progress).
    let seededFor: string | null = null;

    effect(() => {
      const template = this.template();

      if (!template || seededFor === template.id) return;

      seededFor = template.id;
      untracked(() => this.seed(template));
    });

    // A finished save marks the saved state and runs what waited for it (preview).
    this.facade
      .getSaving$()
      .pipe(distinctUntilChanged(), pairwise(), takeUntilDestroyed(this.destroyRef))
      .subscribe(([was, is]) => {
        if (!was || is) return;

        const pending = this.pendingSnapshot;

        this.pendingSnapshot = null;

        if (this.isConflict()) this.comparison.isOpen.set(true);
        else if (pending !== null && !this.mutationError()) {
          this.comparison.markSaved(pending);

          // A save that only runs ahead of the preview is not announced.
          if (this.afterSave !== 'preview')
            this.notify.success($localize`:@@documents-authoring-templateSavedToast:Template saved.`);

          if (this.afterSave === 'preview' || this.preview()) this.loadPreview();
        }

        this.afterSave = null;
      });

    this.facade
      .getPublishing$()
      .pipe(distinctUntilChanged(), pairwise(), takeUntilDestroyed(this.destroyRef))
      .subscribe(([was, is]) => {
        if (was && !is && !this.mutationError())
          this.notify.success($localize`:@@documents-authoring-templatePublishedToast:Template published.`);
      });
  }

  canDeactivate(): boolean | Promise<boolean> {
    return this.leavePrompt.confirmLeave(this.dirty());
  }

  languageLabel(language: DocumentLanguage): string {
    return documentLanguageLabel(language);
  }

  patch(patch: Partial<TemplateDraft>): void {
    this.draft.update((draft) => (draft ? { ...draft, ...patch } : draft));
  }

  setTitle(title: string): void {
    const draft = this.draft();

    if (!draft) return;

    this.patch({ definition: { ...draft.definition, title: { ...draft.definition.title, [this.language()]: title } } });
  }

  setDefinition(definition: TemplateDefinition): void {
    this.patch({ definition });
  }

  setLanguages(ids: string[]): void {
    const draft = this.draft();

    if (!draft) return;

    let definition = draft.definition;
    const wanted = ids.filter((id): id is DocumentLanguage => (DOCUMENT_LANGUAGES as readonly string[]).includes(id));

    if (wanted.length === 0) return;

    for (const language of wanted) definition = addTemplateLanguage(definition, language, this.language());

    for (const language of definition.languages) {
      if (!wanted.includes(language)) definition = removeTemplateLanguage(definition, language);
    }

    this.patch({ definition });

    if (!definition.languages.includes(this.language())) this.language.set(definition.languages[0]);
  }

  selectLanguage(language: string | null): void {
    if (language && this.languages().includes(language as DocumentLanguage)) {
      this.language.set(language as DocumentLanguage);

      if (!this.dirty() && this.preview()) this.loadPreview();
    }
  }

  save(): void {
    const draft = this.draft();
    const id = this.id();

    if (!draft || !id || this.saving()) return;

    this.pendingSnapshot = JSON.stringify(draft);
    this.facade.update(
      id,
      {
        name: draft.name.trim(),
        description: draft.description.trim() || null,
        definition: draft.definition,
      },
      this.comparison.version(),
    );
  }

  /** Refreshes the preview (saves the draft first when it changed: the preview renders the saved draft). */
  refreshPreview(): void {
    if (this.dirty()) {
      this.afterSave = 'preview';
      this.save();

      return;
    }

    this.loadPreview();
  }

  publish(): void {
    const id = this.id();

    if (id && this.canPublish()) this.facade.publish(id);
  }

  openVersions(): void {
    const id = this.id();

    if (!id) return;

    this.facade.loadVersions(id);
    this.versionsOpen.set(true);
  }

  downloadSpecimen(event: { versionId: string; language: DocumentLanguage }): void {
    const id = this.id();
    const version = this.versions().find((entry) => entry.id === event.versionId);

    this.files.downloadSpecimen(id, event.versionId, event.language).subscribe({
      next: (blob) =>
        saveFile(blob, `${version?.number ?? 'template'}-v${version?.version ?? ''}-${event.language}.pdf`),
      error: (error: unknown) => this.notify.error(documentRequestErrorMessage(error, this.specimenFailedText)),
    });
  }

  private seed(template: DocumentTemplateResponse): void {
    this.comparison.start(template);
    this.language.set(template.definition.languages[0] ?? 'en');
    this.loadPreview();
  }

  private loadPreview(): void {
    const id = this.id();
    const language = this.language();
    const snapshot = JSON.stringify(this.draft());

    if (!id) return;

    this.previewLoading.set(true);
    this.previewError.set(null);
    this.files.preview(id, language).subscribe({
      next: (blob) => {
        void blob.arrayBuffer().then((bytes) => {
          this.preview.set(bytes);
          this.previewLanguage.set(language);
          this.previewSnapshot.set(snapshot);
          this.previewLoading.set(false);
        });
      },
      error: (error: unknown) => {
        this.previewLoading.set(false);
        this.previewError.set(documentRequestErrorMessage(error, this.previewFailedText));
      },
    });
  }
}
