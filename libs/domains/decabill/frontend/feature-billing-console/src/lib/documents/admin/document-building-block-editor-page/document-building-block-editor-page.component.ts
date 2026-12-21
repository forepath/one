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
  AdminDocumentBlocksFacade,
  DOCUMENT_LANGUAGES,
  type BuildingBlockContent,
  type DocumentBuildingBlockResponse,
  type DocumentLanguage,
  type DocumentLocalizedRole,
} from '@forepath/decabill/frontend/data-access-billing-console';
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
import { distinctUntilChanged, map, pairwise } from 'rxjs';

import {
  documentAuthoringStatus,
  documentAuthoringStatusLabel,
  documentVersionLabel,
} from '../../authoring/document-authoring.util';
import { DocumentVersionsDialogComponent } from '../../authoring/document-versions-dialog/document-versions-dialog.component';
import { UnsavedChangesPrompt, type DocumentUnsavedChanges } from '../../authoring/unsaved-changes/unsaved-changes';
import { UnsavedChangesDialogComponent } from '../../authoring/unsaved-changes-dialog/unsaved-changes-dialog.component';
import {
  addBuildingBlockLanguage,
  documentLanguageLabel,
  removeBuildingBlockLanguage,
  roleLabel,
} from '../../editor/document-editor.model';
import { DocumentRolesEditorComponent } from '../../editor/document-roles-editor/document-roles-editor.component';
import { DocumentTextEditorComponent } from '../../editor/document-text-editor/document-text-editor.component';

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
  private readonly mutationError = toSignal(this.facade.getMutationError$(), { initialValue: null });
  /** The editor is the open form: load failures and failed saves / publishes stay inline above it. */
  readonly error = computed(() => this.loadError() ?? this.mutationError());
  readonly versions = toSignal(this.facade.getVersions$(), { initialValue: [] });
  readonly versionsLoading = toSignal(this.facade.getVersionsLoading$(), { initialValue: false });
  readonly isAdmin = toSignal(this.authFacade.canAccessAdminOnlyAdministration$, { initialValue: false });

  readonly draft = signal<BuildingBlockDraft | null>(null);
  readonly language = signal<DocumentLanguage>('en');
  readonly versionsOpen = signal(false);
  private readonly savedSnapshot = signal('');
  private pendingSnapshot: string | null = null;

  readonly dirty = computed(() => {
    const draft = this.draft();

    return !!draft && JSON.stringify(draft) !== this.savedSnapshot();
  });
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

  readonly backLabel = $localize`:@@featureDocumentsEditor-backToBlocks:Back to building blocks`;
  readonly versionsLabel = $localize`:@@featureDocumentsAuthoring-versions:Versions`;
  readonly publishLabel = $localize`:@@featureDocumentsAuthoring-publish:Publish`;
  readonly saveLabel = $localize`:@@featureDocumentsAuthoring-save:Save`;
  readonly unsavedLabel = $localize`:@@featureDocumentsAuthoring-unsaved:Unsaved changes`;
  readonly detailsTitle = $localize`:@@featureDocumentsEditor-blockDetails:Building block`;
  readonly languagesLabel = $localize`:@@featureDocumentsEditor-languages:Languages`;
  readonly lockedLabel = $localize`:@@featureDocumentsBlocks-locked:Locked in documents`;
  readonly placeholdersLabel = $localize`:@@featureDocumentsEditor-rolePlaceholders:Role placeholders`;
  readonly textLabel = $localize`:@@featureDocumentsEditor-textBlockLabel:Text`;
  readonly validationTitle = $localize`:@@featureDocumentsAuthoring-validationTitle:Before publishing`;

  constructor() {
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

        if (pending !== null && !this.mutationError()) {
          this.savedSnapshot.set(pending);
          this.notify.success($localize`:@@featureDocumentsAuthoring-blockSavedToast:Building block saved.`);
        }
      });

    this.facade
      .getPublishing$()
      .pipe(distinctUntilChanged(), pairwise(), takeUntilDestroyed(this.destroyRef))
      .subscribe(([was, is]) => {
        if (was && !is && !this.mutationError())
          this.notify.success($localize`:@@featureDocumentsAuthoring-blockPublishedToast:Building block published.`);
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
    this.facade.update(id, {
      name: draft.name.trim(),
      category: draft.category.trim() || null,
      locked: draft.locked,
      content: draft.content,
    });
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
    const draft: BuildingBlockDraft = {
      name: block.name,
      category: block.category ?? '',
      locked: block.locked,
      content: block.content,
    };

    this.draft.set(draft);
    this.savedSnapshot.set(JSON.stringify(draft));
    this.language.set(block.content.languages[0] ?? 'en');
  }
}
