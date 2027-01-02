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
  type BuildingBlockContent,
  DOCUMENT_AUTHORING_AREA,
  DOCUMENT_LANGUAGES,
  type DocumentBuildingBlockResponse,
  type DocumentLanguage,
  type DocumentLocalizedRole,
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
  FpcFormSwitchComponent,
  FpcLabelComponent,
  FpcPageHeaderComponent,
  FpcPanelComponent,
  FpcPanelGridComponent,
  FpcSpinnerComponent,
  FpcTabComponent,
  FpcTabGroupComponent,
  type FpcCheckPickerItem,
} from '@forepath/shared/frontend/ui-components';
import { liveReload } from '@forepath/shared/frontend/util-live';
import { distinctUntilChanged, map, pairwise } from 'rxjs';

import { DocumentRolesEditorComponent } from '../../components/document-roles-editor/document-roles-editor.component';
import { DocumentTextEditorComponent } from '../../components/document-text-editor/document-text-editor.component';
import { DocumentVersionsDialogComponent } from '../../components/document-versions-dialog/document-versions-dialog.component';
import { DraftConflictComponent } from '../../components/draft-conflict/draft-conflict.component';
import { UnsavedChangesDialogComponent } from '../../components/unsaved-changes-dialog/unsaved-changes-dialog.component';
import { documentAuthoringStatusLabel, documentVersionLabel } from '../../labels/document-authoring.labels';
import { documentLanguageLabel } from '../../labels/document-editor.labels';
import { AdminDocumentBlocksFacade } from '../../state/admin-document-blocks/admin-document-blocks.facade';
import { type DocumentUnsavedChanges } from '../../types/unsaved-changes.types';
import { documentAuthoringStatus } from '../../utils/document-authoring-status.utils';
import { addBuildingBlockLanguage, removeBuildingBlockLanguage, roleLabel } from '../../utils/document-editor.utils';
import { DraftComparison } from '../../utils/draft-comparison.utils';
import { UnsavedChangesPrompt } from '../../utils/unsaved-changes.utils';

interface BuildingBlockDraft {
  name: string;
  category: string;
  locked: boolean;
  content: BuildingBlockContent;
}

/** Editor of a building block draft (`/administration/documents/building-blocks/:id`). */
@Component({
  selector: 'framework-document-building-block-editor-page',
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
    FpcFormSwitchComponent,
    FpcLabelComponent,
    FpcPageHeaderComponent,
    FpcPanelComponent,
    FpcPanelGridComponent,
    FpcSpinnerComponent,
    FpcTabComponent,
    FpcTabGroupComponent,
    DocumentRolesEditorComponent,
    DocumentTextEditorComponent,
    DocumentVersionsDialogComponent,
    DraftConflictComponent,
    UnsavedChangesDialogComponent,
  ],
  templateUrl: './document-building-block-editor-page.component.html',
  styleUrl: './document-building-block-editor-page.component.scss',
})
export class DocumentBuildingBlockEditorPageComponent implements DocumentUnsavedChanges {
  readonly leavePrompt = new UnsavedChangesPrompt();

  private readonly facade = inject(AdminDocumentBlocksFacade);
  private readonly authFacade = inject(AuthenticationFacade);
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);
  private readonly notify = inject(NotifyService);

  readonly id = toSignal(this.route.paramMap.pipe(map((params) => params.get('id') ?? '')), {
    initialValue: this.route.snapshot.paramMap.get('id') ?? '',
  });
  private readonly selected = toSignal(this.facade.getSelected$(), { initialValue: null });
  readonly block = computed<DocumentBuildingBlockResponse | null>(() => {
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

  readonly draft = signal<BuildingBlockDraft | null>(null);
  readonly language = signal<DocumentLanguage>('en');
  readonly versionsOpen = signal(false);
  private pendingSnapshot: string | null = null;

  readonly comparison = new DraftComparison({
    draft: this.draft,
    entry: this.block,
    saving: this.saving,
    draftOf: ({ name, category, locked, content }: DocumentBuildingBlockResponse): BuildingBlockDraft => ({
      name,
      category: category ?? '',
      locked,
      content,
    }),
    fieldsOf: (draft) => draft,
    fromFields: (fields) => fields,
  });
  readonly dirty = this.comparison.isDirty;
  readonly languages = computed(() => this.draft()?.content.languages ?? []);
  readonly languageItems: FpcCheckPickerItem[] = DOCUMENT_LANGUAGES.map((language) => ({
    id: language,
    label: documentLanguageLabel(language),
  }));
  readonly roleOptions = computed(() =>
    (this.draft()?.content.roles ?? []).map((role) => ({ key: role.key, label: roleLabel(role, this.language()) })),
  );
  readonly statusLabel = computed(() => {
    const block = this.block();

    return block ? documentAuthoringStatusLabel(documentAuthoringStatus(block)) : '';
  });
  readonly versionLabel = computed(() => documentVersionLabel(this.block()?.currentVersion ?? 0));
  readonly validationErrors = computed(() => this.block()?.validationErrors ?? []);
  readonly canPublish = computed(
    () =>
      this.isAdmin() &&
      !!this.block() &&
      !this.block()?.archivedAt &&
      !this.dirty() &&
      !this.saving() &&
      !this.publishing() &&
      this.validationErrors().length === 0 &&
      (this.block()?.currentVersion === 0 || !!this.block()?.hasUnpublishedChanges),
  );

  readonly backLabel = $localize`:@@documents-editor-backToBlocks:Back to building blocks`;
  readonly versionsLabel = $localize`:@@documents-authoring-versions:Versions`;
  readonly publishLabel = $localize`:@@documents-authoring-publish:Publish`;
  readonly saveLabel = $localize`:@@documents-authoring-save:Save`;
  readonly unsavedLabel = $localize`:@@documents-authoring-unsaved:Unsaved changes`;
  readonly detailsTitle = $localize`:@@documents-editor-blockDetails:Building block`;
  readonly languagesLabel = $localize`:@@documents-editor-languages:Languages`;
  readonly lockedLabel = $localize`:@@documents-blocks-locked:Locked in documents`;
  readonly placeholdersLabel = $localize`:@@documents-editor-rolePlaceholders:Role placeholders`;
  readonly textLabel = $localize`:@@documents-editor-textBlockLabel:Text`;
  readonly validationTitle = $localize`:@@documents-authoring-validationTitle:Before publishing`;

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

    let seededFor: string | null = null;

    effect(() => {
      const block = this.block();

      if (!block || seededFor === block.id) return;

      seededFor = block.id;
      untracked(() => this.seed(block));
    });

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
          this.notify.success($localize`:@@documents-authoring-blockSavedToast:Building block saved.`);
        }
      });

    this.facade
      .getPublishing$()
      .pipe(distinctUntilChanged(), pairwise(), takeUntilDestroyed(this.destroyRef))
      .subscribe(([was, is]) => {
        if (was && !is && !this.mutationError())
          this.notify.success($localize`:@@documents-authoring-blockPublishedToast:Building block published.`);
      });
  }

  canDeactivate(): boolean | Promise<boolean> {
    return this.leavePrompt.confirmLeave(this.dirty());
  }

  languageLabel(language: DocumentLanguage): string {
    return documentLanguageLabel(language);
  }

  patch(patch: Partial<BuildingBlockDraft>): void {
    this.draft.update((draft) => (draft ? { ...draft, ...patch } : draft));
  }

  patchContent(patch: Partial<BuildingBlockContent>): void {
    const draft = this.draft();

    if (draft) this.patch({ content: { ...draft.content, ...patch } });
  }

  setTitle(title: string): void {
    const content = this.draft()?.content;

    if (content) this.patchContent({ title: { ...content.title, [this.language()]: title } });
  }

  setMarkdown(markdown: string): void {
    const content = this.draft()?.content;

    if (content) this.patchContent({ markdown: { ...content.markdown, [this.language()]: markdown } });
  }

  setRoles(roles: DocumentLocalizedRole[]): void {
    this.patchContent({ roles });
  }

  setLanguages(ids: string[]): void {
    const draft = this.draft();

    if (!draft) return;

    const wanted = ids.filter((id): id is DocumentLanguage => (DOCUMENT_LANGUAGES as readonly string[]).includes(id));

    if (wanted.length === 0) return;

    let content = draft.content;

    for (const language of wanted) content = addBuildingBlockLanguage(content, language, this.language());

    for (const language of content.languages) {
      if (!wanted.includes(language)) content = removeBuildingBlockLanguage(content, language);
    }

    this.patch({ content });

    if (!content.languages.includes(this.language())) this.language.set(content.languages[0]);
  }

  selectLanguage(language: string | null): void {
    if (language && this.languages().includes(language as DocumentLanguage)) {
      this.language.set(language as DocumentLanguage);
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
        category: draft.category.trim() || null,
        locked: draft.locked,
        content: draft.content,
      },
      this.comparison.version(),
    );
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

  private seed(block: DocumentBuildingBlockResponse): void {
    this.comparison.start(block);
    this.language.set(block.content.languages[0] ?? 'en');
  }
}
