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
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import {
  type AdminDocumentDeliveryChannel,
  type AdminDocumentDetail,
  type AdminDocumentLink,
  type AdminDocumentLinkInput,
  type AdminDocumentParty,
  DOCUMENT_LANGUAGES,
  DOCUMENT_VOID_REASON_MAX_LENGTH,
  type DocumentLanguage,
  DOCUMENTS_AREA,
  type ReplaceAdminDocumentPartyDto,
} from '@decabill/documents-api';
import { AuthenticationFacade } from '@forepath/identity/frontend';
import { NotifyService, watchMutationFeedback } from '@forepath/shared/frontend/data-access-notification-center';
import {
  FpcAlertComponent,
  FpcBadgeComponent,
  FpcButtonComponent,
  FpcConfirmDialogComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcItemCardComponent,
  FpcPageHeaderComponent,
  FpcSpinnerComponent,
  FpcSplitPaneComponent,
  FpcTabComponent,
  FpcTabGroupComponent,
} from '@forepath/shared/frontend/ui-components';
import { saveFile } from '@forepath/shared/frontend/util-download';
import { liveReload } from '@forepath/shared/frontend/util-live';
import { debounceTime, distinctUntilChanged, map, pairwise, skip, type Observable } from 'rxjs';

import { DocumentActivityTableComponent } from '../../components/document-activity-table/document-activity-table.component';
import { DocumentContentViewerComponent } from '../../components/document-content-viewer/document-content-viewer.component';
import { DocumentDefinitionEditorComponent } from '../../components/document-definition-editor/document-definition-editor.component';
import { DocumentLinksTableComponent } from '../../components/document-links-table/document-links-table.component';
import { DocumentPaperDialogComponent } from '../../components/document-paper-dialog/document-paper-dialog.component';
import { DocumentPartiesTableComponent } from '../../components/document-parties-table/document-parties-table.component';
import { DocumentPreviewPaneComponent } from '../../components/document-preview-pane/document-preview-pane.component';
import { DocumentReplacePartyDialogComponent } from '../../components/document-replace-party-dialog/document-replace-party-dialog.component';
import { DocumentSettingsFormComponent } from '../../components/document-settings-form/document-settings-form.component';
import { DraftConflictComponent } from '../../components/draft-conflict/draft-conflict.component';
import { UnsavedChangesDialogComponent } from '../../components/unsaved-changes-dialog/unsaved-changes-dialog.component';
import { adminDocumentStatusLabel, adminDocumentBadgeColor } from '../../labels/admin-documents.labels';
import { documentActionFeedback, documentDetailTexts } from '../../labels/document-detail.labels';
import { documentLanguageLabel } from '../../labels/document-editor.labels';
import { AdminDocumentsFacade } from '../../state/admin-documents/admin-documents.facade';
import { DocumentFilesFacade } from '../../state/document-files/document-files.facade';
import { DocumentPreviewFacade } from '../../state/document-preview/document-preview.facade';
import { DocumentSigningFacade } from '../../state/document-signing/document-signing.facade';
import { type DocumentDraft } from '../../types/document-drafts.types';
import { DocumentDetailTab } from '../../types/document-pages.types';
import { type PaperSignatureCapture } from '../../types/paper-signature.types';
import { type DocumentUnsavedChanges } from '../../types/unsaved-changes.types';
import {
  documentDraftOf,
  draftFieldsOf,
  draftOfFields,
  partyDraftInvalid,
  partyInputOf,
  settingsInputOf,
} from '../../utils/document-drafts.utils';
import { documentToEditorDefinition, editorToDocumentDefinition, roleLabel } from '../../utils/document-editor.utils';
import {
  findOwnSigningParty,
  findSuggestedCustomer,
  paperFieldsOf,
  suggestedPartyOf,
} from '../../utils/document-parties.utils';
import { DraftComparison } from '../../utils/draft-comparison.utils';
import { documentRequestErrorMessage } from '../../utils/request-errors.utils';
import { browserTimeZone } from '../../utils/signing-fields.utils';
import { UnsavedChangesPrompt } from '../../utils/unsaved-changes.utils';

/**
 * A document (`/administration/documents/:id`): drafts are edited here (content with live preview, parties,
 * settings) and sent for signature; sent documents show the signing progress, the content PDF with its fields and
 * the evidence, and offer void, resend, replace, paper signatures and the delivery of the signed copy.
 */
@Component({
  selector: 'framework-document-detail-page',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FormsModule,
    RouterLink,
    FpcAlertComponent,
    FpcBadgeComponent,
    FpcButtonComponent,
    FpcConfirmDialogComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcItemCardComponent,
    FpcPageHeaderComponent,
    FpcSpinnerComponent,
    FpcSplitPaneComponent,
    FpcTabComponent,
    FpcTabGroupComponent,
    DocumentActivityTableComponent,
    DocumentContentViewerComponent,
    DocumentDefinitionEditorComponent,
    DocumentLinksTableComponent,
    DocumentPaperDialogComponent,
    DocumentPartiesTableComponent,
    DocumentReplacePartyDialogComponent,
    DocumentPreviewPaneComponent,
    DocumentSettingsFormComponent,
    DraftConflictComponent,
    UnsavedChangesDialogComponent,
  ],
  providers: [DocumentPreviewFacade],
  templateUrl: './document-detail-page.component.html',
  styleUrl: './document-detail-page.component.scss',
})
export class DocumentDetailPageComponent implements DocumentUnsavedChanges {
  private readonly facade = inject(AdminDocumentsFacade);
  private readonly files = inject(DocumentFilesFacade);
  private readonly signingFacade = inject(DocumentSigningFacade);
  private readonly authFacade = inject(AuthenticationFacade);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly notify = inject(NotifyService);
  readonly preview = inject(DocumentPreviewFacade);

  readonly leavePrompt = new UnsavedChangesPrompt();
  readonly id = toSignal(this.route.paramMap.pipe(map((params) => params.get('id') ?? '')), {
    initialValue: this.route.snapshot.paramMap.get('id') ?? '',
  });
  private readonly selected = toSignal(this.facade.getSelected$(), { initialValue: null });
  readonly document = computed<AdminDocumentDetail | null>(() => {
    const selected = this.selected();

    return selected && selected.id === this.id() ? selected : null;
  });
  readonly loadingDetail = toSignal(this.facade.getLoadingDetail$(), { initialValue: false });
  readonly saving = toSignal(this.facade.getSaving$(), { initialValue: false });
  readonly acting = toSignal(this.facade.getActing$(), { initialValue: false });
  /** Load failure (page top); failed saves and actions are toasted. */
  readonly error = toSignal(this.facade.getError$(), { initialValue: null });
  private readonly isConflict = toSignal(this.facade.getIsConflict$(), { initialValue: false });
  private readonly mutationError = toSignal(this.facade.getMutationError$(), { initialValue: null });
  private readonly user = toSignal(this.authFacade.user$, { initialValue: null });
  readonly paperSubmitting = toSignal(this.signingFacade.submitting$, { initialValue: false });
  readonly paperError = toSignal(this.signingFacade.error$, { initialValue: null });

  readonly tab = signal<DocumentDetailTab>('content');
  readonly draft = signal<DocumentDraft | null>(null);
  private pendingSnapshot: string | null = null;

  readonly content = signal<ArrayBuffer | null>(null);

  readonly voidOpen = signal(false);
  readonly voidReason = signal('');
  readonly deleteOpen = signal(false);
  readonly sendOpen = signal(false);
  readonly replaceOpen = signal(false);
  readonly replaceTarget = signal<AdminDocumentParty | null>(null);
  readonly paperOpen = signal(false);
  readonly paperTarget = signal<AdminDocumentParty | null>(null);

  readonly previewStale = computed(
    () => !!this.preview.pdf() && this.preview.snapshot() !== JSON.stringify(this.draft()),
  );
  readonly isDraft = computed(() => this.document()?.status === 'draft');
  readonly comparison = new DraftComparison({
    draft: this.draft,
    entry: computed(() => (this.isDraft() ? this.document() : null)),
    saving: this.saving,
    draftOf: documentDraftOf,
    fieldsOf: draftFieldsOf,
    fromFields: draftOfFields,
  });
  readonly dirty = computed(() => this.isDraft() && this.comparison.isDirty());
  readonly statusLabel = computed(() => {
    const document = this.document();

    return document ? adminDocumentStatusLabel(document.status) : '';
  });
  readonly statusColor = computed(() => {
    const document = this.document();

    return document ? adminDocumentBadgeColor(document.status) : 'secondary';
  });
  readonly roleOptions = computed(() => {
    const draft = this.draft();

    return draft
      ? draft.definition.roles.map((role) => ({ key: role.key, label: roleLabel(role, draft.language) }))
      : [];
  });
  readonly sentRoles = computed(
    () => this.document()?.frozenDefinition?.roles ?? this.document()?.definition.roles ?? [],
  );
  readonly sendProblems = computed(() => (this.isDraft() ? (this.document()?.sendProblems ?? []) : []));
  readonly partiesInvalid = computed(() => (this.draft()?.parties ?? []).some((party) => partyDraftInvalid(party)));
  readonly canSend = computed(
    () => this.isDraft() && !this.dirty() && this.sendProblems().length === 0 && !this.acting() && !this.saving(),
  );
  readonly canSave = computed(() => this.dirty() && !this.saving() && !this.partiesInvalid());
  /** The signed-in employee has to sign this document. */
  readonly mySigningParty = computed(() => findOwnSigningParty(this.document(), this.user()?.id));
  /** A customer of a customer-owned link who is not a party yet. */
  readonly suggestedCustomer = computed(() => findSuggestedCustomer(this.document(), this.draft()));
  readonly paperFields = computed(() => paperFieldsOf(this.document(), this.paperTarget()));
  readonly languages = DOCUMENT_LANGUAGES.map((language) => ({ id: language, label: documentLanguageLabel(language) }));
  readonly texts = documentDetailTexts();
  readonly voidReasonMax = DOCUMENT_VOID_REASON_MAX_LENGTH;

  constructor() {
    // The edits stay. If somebody else has changed the same, the page says so.
    liveReload(
      computed(() => ({ area: DOCUMENTS_AREA, id: this.id() })),
      () => this.facade.load(this.id(), true),
    );
    effect(() => {
      const id = this.id();

      if (id) untracked(() => this.facade.load(id));
    });

    // Seeds the local draft per document and status (later responses do not overwrite edits in progress).
    let seededFor: string | null = null;

    effect(() => {
      const document = this.document();
      const key = document ? `${document.id}:${document.status}` : null;

      if (!document || key === seededFor) return;

      seededFor = key;
      untracked(() => this.seed(document));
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
          this.notify.success($localize`:@@documents-admin-savedToast:Document saved.`);
        }
      });

    // Saves and the actions (send, void, resend, replace, links, deliver, delete) show no inline error.
    for (const loading$ of [this.facade.getSaving$(), this.facade.getActing$()]) {
      watchMutationFeedback({
        loading$,
        error$: this.facade.getMutationError$(),
        notify: this.notify,
        destroyRef: this.destroyRef,
      });
    }

    // The store keeps the last action: only a change while this page is open is toasted.
    this.facade
      .getLastAction$()
      .pipe(skip(1), takeUntilDestroyed(this.destroyRef))
      .subscribe((action) => {
        const message = documentActionFeedback(action);

        if (message) this.notify.success(message);
      });

    this.facade
      .getDeletedId$()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((id) => {
        if (id && id === this.id()) {
          this.comparison.markSaved(JSON.stringify(this.draft()));
          this.notify.success($localize`:@@documents-admin-deletedToast:Document deleted.`);
          void this.router.navigate(['/administration/documents']);
        }
      });

    // Paper upload done: close the dialog and reload the document.
    this.signingFacade.submitting$
      .pipe(distinctUntilChanged(), pairwise(), takeUntilDestroyed(this.destroyRef))
      .subscribe(([was, is]) => {
        if (was && !is && this.paperOpen() && !this.paperError()) {
          this.paperOpen.set(false);
          this.notify.success($localize`:@@documents-admin-paperRecordedToast:The paper signature was recorded.`);
          this.facade.load(this.id());
        }
      });

    // Live preview of the draft (debounced; unsaved state is rendered, not stored).
    toObservable(computed(() => (this.isDraft() && this.tab() === 'content' ? JSON.stringify(this.draft()) : null)))
      .pipe(debounceTime(1200), distinctUntilChanged(), takeUntilDestroyed(this.destroyRef))
      .subscribe((snapshot) => {
        if (snapshot && snapshot !== this.preview.snapshot()) this.refreshPreview();
      });
  }

  canDeactivate(): boolean | Promise<boolean> {
    return this.leavePrompt.confirmLeave(this.dirty());
  }

  selectTab(tab: string | null): void {
    if (tab === 'content' || tab === 'parties' || tab === 'links' || tab === 'settings' || tab === 'activity') {
      this.tab.set(tab);
    }
  }

  patch(patch: Partial<DocumentDraft>): void {
    this.draft.update((draft) => (draft ? { ...draft, ...patch } : draft));
  }

  setLanguage(language: DocumentLanguage): void {
    const draft = this.draft();

    if (!draft || draft.language === language) return;

    const single = editorToDocumentDefinition(draft.definition, draft.language).definition;

    this.patch({ language, definition: documentToEditorDefinition(single, language, draft.title) });
  }

  addSuggestedCustomer(): void {
    const draft = this.draft();
    const userId = this.suggestedCustomer();

    if (!draft || !userId) return;

    this.patch({ parties: [...draft.parties, suggestedPartyOf(draft, userId)] });
    this.tab.set('parties');
  }

  save(): void {
    const draft = this.draft();
    const id = this.id();

    if (!draft || !id || !this.canSave()) return;

    this.pendingSnapshot = JSON.stringify(draft);
    this.facade.update(
      id,
      {
        title: draft.title.trim() || undefined,
        language: draft.language,
        definition: editorToDocumentDefinition(draft.definition, draft.language).definition,
        parties: draft.parties.map(partyInputOf),
        ...settingsInputOf(draft.settings),
      },
      this.comparison.version(),
    );
  }

  confirmSend(): void {
    if (this.canSend()) this.facade.send(this.id());
  }

  openVoid(): void {
    this.voidReason.set('');
    this.voidOpen.set(true);
  }

  confirmVoid(): void {
    const reason = this.voidReason().trim();

    if (reason) this.facade.void(this.id(), reason);
  }

  confirmDelete(): void {
    this.facade.delete(this.id());
  }

  deliver(channel: AdminDocumentDeliveryChannel): void {
    this.facade.deliver(this.id(), channel);
  }

  print(): void {
    this.files.print(this.id(), 'final').subscribe({
      next: () => this.notify.success(this.texts.printQueuedText),
      error: (error: unknown) => this.notify.error(documentRequestErrorMessage(error, this.texts.downloadFailedText)),
    });
  }

  downloadContent(): void {
    const document = this.document();

    if (document) this.download(this.files.downloadContent(document.id), `${document.number}.pdf`);
  }

  downloadFinal(): void {
    const document = this.document();

    if (document) this.download(this.files.downloadFinal(document.id), `${document.number}-signed.pdf`);
  }

  openSigning(): void {
    void this.router.navigate(['/administration/documents', this.id(), 'sign']);
  }

  resend(party: AdminDocumentParty): void {
    this.facade.resend(this.id(), party.id);
  }

  openReplace(party: AdminDocumentParty): void {
    this.replaceTarget.set(party);
    this.replaceOpen.set(true);
  }

  replaceParty(replacement: ReplaceAdminDocumentPartyDto): void {
    const party = this.replaceTarget();

    if (party) this.facade.replaceParty(this.id(), party.id, replacement);
  }

  openPaper(party: AdminDocumentParty): void {
    this.paperTarget.set(party);
    this.paperOpen.set(true);
  }

  submitPaper({ scan, signatureImage, initialsImage }: PaperSignatureCapture): void {
    const party = this.paperTarget();

    if (!party) return;

    this.signingFacade.uploadPaper(
      { kind: 'employee', documentId: this.id() },
      { scan, signatureImage, initialsImage, timeZone: browserTimeZone() },
      party.id,
    );
  }

  addLink(link: AdminDocumentLinkInput): void {
    this.facade.addLink(this.id(), link);
  }

  removeLink(link: AdminDocumentLink): void {
    this.facade.removeLink(this.id(), link.id);
  }

  /** Reloads the document (table refresh buttons); edits in progress stay in the local draft. */
  reload(): void {
    const id = this.id();

    if (id) this.facade.load(id);
  }

  refreshPreview(): void {
    const draft = this.draft();

    if (draft && this.isDraft()) this.preview.load(this.id(), draft);
  }

  private seed(document: AdminDocumentDetail): void {
    this.comparison.start(document);

    if (document.status !== 'draft' && (document.hasFinal || document.hasContent)) {
      // Completed documents show the final signed PDF (stamps, protocol pages); others the content PDF with fields.
      (document.hasFinal ? this.files.downloadFinal(document.id) : this.files.downloadContent(document.id)).subscribe({
        next: (blob) => void blob.arrayBuffer().then((bytes) => this.content.set(bytes)),
        error: () => this.content.set(null),
      });
    }
  }

  private download(source: Observable<Blob>, fileName: string): void {
    source.subscribe({
      next: (blob) => saveFile(blob, fileName),
      error: (error: unknown) => this.notify.error(documentRequestErrorMessage(error, this.texts.downloadFailedText)),
    });
  }
}
