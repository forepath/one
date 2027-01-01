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
  AdminDocumentsFacade,
  AdminDocumentsService,
  DOCUMENT_LANGUAGES,
  DOCUMENT_VOID_REASON_MAX_LENGTH,
  DocumentSigningFacade,
  type AdminDocumentAction,
  type AdminDocumentDeliveryChannel,
  type AdminDocumentDetail,
  type AdminDocumentLink,
  type AdminDocumentLinkInput,
  type AdminDocumentParty,
  type AdminDocumentPartyKind,
  type DocumentLanguage,
  type DocumentSigningField,
  type TemplateDefinition,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { AuthenticationFacade } from '@forepath/identity/frontend';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import { watchMutationFeedback } from '@forepath/shared/frontend/data-access-notification-center';
import {
  FpcAlertComponent,
  FpcBadgeComponent,
  FpcButtonComponent,
  FpcConfirmDialogComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcItemCardComponent,
  FpcModalComponent,
  FpcModalFooterDirective,
  FpcPageHeaderComponent,
  FpcSpinnerComponent,
  FpcSplitPaneComponent,
  FpcTabComponent,
  FpcTabGroupComponent,
} from '@forepath/shared/frontend/ui-components';
import { saveFile } from '@forepath/shared/frontend/util-download';
import { debounceTime, distinctUntilChanged, map, pairwise, skip, type Observable } from 'rxjs';

import { BillingAdminUserSelectComponent } from '../../../billing-admin-user-select/billing-admin-user-select.component';
import { documentRequestErrorMessage } from '../../authoring/document-authoring.util';
import { UnsavedChangesPrompt, type DocumentUnsavedChanges } from '../../authoring/unsaved-changes/unsaved-changes';
import { UnsavedChangesDialogComponent } from '../../authoring/unsaved-changes-dialog/unsaved-changes-dialog.component';
import {
  PaperSignatureCaptureComponent,
  type PaperSignatureCapture,
} from '../../document-signing/paper-signature-capture/paper-signature-capture.component';
import { DocumentDefinitionEditorComponent } from '../../editor/document-definition-editor/document-definition-editor.component';
import {
  documentLanguageLabel,
  documentToEditorDefinition,
  editorToDocumentDefinition,
  roleLabel,
} from '../../editor/document-editor.model';
import { DocumentPreviewPaneComponent } from '../../editor/document-preview-pane/document-preview-pane.component';
import { adminDocumentPartyKindLabel, adminDocumentStatusLabel, adminDocumentStatusTone } from '../document-labels';

import { DocumentActivityTableComponent } from './document-activity-table/document-activity-table.component';
import { DocumentContentViewerComponent } from './document-content-viewer/document-content-viewer.component';
import {
  partyDraftInvalid,
  partyDraftsOf,
  partyInputOf,
  settingsDraftOf,
  settingsInputOf,
  type DocumentPartyDraft,
  type DocumentSettingsDraft,
} from './document-detail.model';
import { DocumentLinksTableComponent } from './document-links-table/document-links-table.component';
import { DocumentPartiesTableComponent } from './document-parties-table/document-parties-table.component';
import { DocumentSettingsFormComponent } from './document-settings-form/document-settings-form.component';

export type DocumentDetailTab = 'content' | 'parties' | 'links' | 'settings' | 'activity';

interface DocumentDraft {
  title: string;
  language: DocumentLanguage;
  /** Editor shape with exactly one language. */
  definition: TemplateDefinition;
  parties: DocumentPartyDraft[];
  settings: DocumentSettingsDraft;
}

interface ReplaceForm {
  kind: AdminDocumentPartyKind;
  userId: string;
  name: string;
  email: string;
  reason: string;
}

const STAFF_ROLES: readonly string[] = ['admin', 'manager'];
const CUSTOMER_ROLES: readonly string[] = ['user'];
const BADGE_COLORS = {
  success: 'success',
  warning: 'warning',
  danger: 'danger',
  info: 'info',
  neutral: 'secondary',
  primary: 'primary',
  dark: 'dark',
} as const;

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
    FpcModalComponent,
    FpcModalFooterDirective,
    FpcPageHeaderComponent,
    FpcSpinnerComponent,
    FpcSplitPaneComponent,
    FpcTabComponent,
    FpcTabGroupComponent,
    BillingAdminUserSelectComponent,
    DocumentActivityTableComponent,
    DocumentContentViewerComponent,
    DocumentDefinitionEditorComponent,
    DocumentLinksTableComponent,
    DocumentPartiesTableComponent,
    DocumentPreviewPaneComponent,
    DocumentSettingsFormComponent,
    PaperSignatureCaptureComponent,
    UnsavedChangesDialogComponent,
  ],
  templateUrl: './document-detail-page.component.html',
  styleUrl: './document-detail-page.component.scss',
})
export class DocumentDetailPageComponent implements DocumentUnsavedChanges {
  private readonly facade = inject(AdminDocumentsFacade);
  private readonly service = inject(AdminDocumentsService);
  private readonly signingFacade = inject(DocumentSigningFacade);
  private readonly authFacade = inject(AuthenticationFacade);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly notify = inject(NotifyService);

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
  private readonly mutationError = toSignal(this.facade.getMutationError$(), { initialValue: null });
  private readonly user = toSignal(this.authFacade.user$, { initialValue: null });
  readonly paperSubmitting = toSignal(this.signingFacade.submitting$, { initialValue: false });
  readonly paperError = toSignal(this.signingFacade.error$, { initialValue: null });

  readonly tab = signal<DocumentDetailTab>('content');
  readonly draft = signal<DocumentDraft | null>(null);
  private readonly savedSnapshot = signal('');
  private pendingSnapshot: string | null = null;

  readonly preview = signal<ArrayBuffer | null>(null);
  readonly previewSnapshot = signal('');
  readonly previewLoading = signal(false);
  readonly previewError = signal<string | null>(null);
  readonly content = signal<ArrayBuffer | null>(null);

  readonly voidOpen = signal(false);
  readonly voidReason = signal('');
  readonly deleteOpen = signal(false);
  readonly sendOpen = signal(false);
  readonly replaceOpen = signal(false);
  readonly replaceTarget = signal<AdminDocumentParty | null>(null);
  readonly replaceForm = signal<ReplaceForm>({ kind: 'external', userId: '', name: '', email: '', reason: '' });
  readonly paperOpen = signal(false);
  readonly paperTarget = signal<AdminDocumentParty | null>(null);
  readonly paperCapture = signal<PaperSignatureCapture | null>(null);

  readonly previewStale = computed(() => !!this.preview() && this.previewSnapshot() !== JSON.stringify(this.draft()));
  readonly isDraft = computed(() => this.document()?.status === 'draft');
  readonly dirty = computed(() => {
    const draft = this.draft();

    return this.isDraft() && !!draft && JSON.stringify(draft) !== this.savedSnapshot();
  });
  readonly statusLabel = computed(() => {
    const document = this.document();

    return document ? adminDocumentStatusLabel(document.status) : '';
  });
  readonly statusColor = computed(() => {
    const document = this.document();

    return document ? BADGE_COLORS[adminDocumentStatusTone(document.status)] : 'secondary';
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
  readonly mySigningParty = computed(() => {
    const document = this.document();
    const userId = this.user()?.id;

    return document?.status === 'in_progress' && userId
      ? (document.parties.find(
          (party) =>
            party.kind === 'employee' &&
            party.userId === userId &&
            (party.status === 'invited' || party.status === 'viewed'),
        ) ?? null)
      : null;
  });
  /** A customer of a customer-owned link who is not a party yet. */
  readonly suggestedCustomer = computed(() => {
    const document = this.document();
    const draft = this.draft();

    return this.isDraft() &&
      document?.customerUserId &&
      draft &&
      !draft.parties.some((party) => party.userId === document.customerUserId)
      ? document.customerUserId
      : null;
  });
  readonly paperFields = computed<DocumentSigningField[]>(() => {
    const party = this.paperTarget();

    return (this.document()?.fields ?? []).map((field) => ({
      key: field.fieldKey,
      type: field.type,
      roleKey: field.roleKey,
      required: field.required,
      areas: field.areas,
      value: null,
      own: !!party && field.roleKey === party.roleKey,
    }));
  });
  /** Success toast of a document action (send, void, resend, replace, deliver). */
  private actionFeedback(action: AdminDocumentAction | null): string | null {
    switch (action) {
      case 'send':
        return $localize`:@@featureDocumentsAdmin-feedbackSent:The document was sent for signature.`;
      case 'void':
        return $localize`:@@featureDocumentsAdmin-feedbackVoided:The document was voided.`;
      case 'resend':
        return $localize`:@@featureDocumentsAdmin-feedbackResent:The invitation was sent again.`;
      case 'replace':
        return $localize`:@@featureDocumentsAdmin-feedbackReplaced:The party was replaced.`;
      case 'deliver':
        return $localize`:@@featureDocumentsAdmin-feedbackDelivered:The signed copy is queued in the spooler.`;
      default:
        return null;
    }
  }
  readonly languages = DOCUMENT_LANGUAGES.map((language) => ({ id: language, label: documentLanguageLabel(language) }));
  readonly replaceKinds = (['customer', 'employee', 'external'] as const).map((kind) => ({
    id: kind,
    label: adminDocumentPartyKindLabel(kind),
  }));
  readonly voidReasonMax = DOCUMENT_VOID_REASON_MAX_LENGTH;
  readonly voidReasonLabel = $localize`:@@featureDocumentsAdmin-voidReason:Reason`;

  readonly backLabel = $localize`:@@featureDocumentsCreate-back:Back to documents`;
  readonly saveLabel = $localize`:@@featureDocumentsAuthoring-save:Save`;
  readonly unsavedLabel = $localize`:@@featureDocumentsAuthoring-unsaved:Unsaved changes`;
  readonly sendLabel = $localize`:@@featureDocumentsAdmin-send:Send for signature`;
  readonly sendTitle = $localize`:@@featureDocumentsAdmin-sendTitle:Send for signature?`;
  readonly sendMessage = $localize`:@@featureDocumentsAdmin-sendMessage:The content is frozen and the first signers are invited. The document cannot be changed afterwards.`;
  readonly voidLabel = $localize`:@@featureDataList-void:Void`;
  readonly voidTitle = $localize`:@@featureDocumentsAdmin-voidTitle:Void document?`;
  readonly voidMessage = $localize`:@@featureDocumentsAdmin-voidMessage:The signing links stop working and every party is told. This cannot be undone.`;
  readonly deleteLabel = $localize`:@@featureDataList-delete:Delete`;
  readonly deleteTitle = $localize`:@@featureDocumentsAdmin-deleteTitle:Delete draft?`;
  readonly deleteMessage = $localize`:@@featureDocumentsAdmin-deleteMessage:The draft and its links are removed.`;
  readonly contentPdfLabel = $localize`:@@featureDocumentsAdmin-downloadContent:Download content PDF`;
  readonly signedPdfLabel = $localize`:@@featureDocumentsAdmin-downloadSigned:Download signed PDF`;
  readonly emailCopyLabel = $localize`:@@featureDocumentsAdmin-deliverEmail:Send the signed copy by email`;
  readonly letterCopyLabel = $localize`:@@featureDocumentsAdmin-deliverLetter:Send the signed copy by letter`;
  readonly printLabel = $localize`:@@featureDocumentsAdmin-print:Print the signed PDF (spooler)`;
  readonly printQueuedText = $localize`:@@featureDocumentsAdmin-printQueued:The printout is queued in the spooler.`;
  readonly signLabel = $localize`:@@featureDocumentsAdmin-signNow:Sign now`;
  readonly signHint = $localize`:@@featureDocumentsAdmin-signHint:You are asked to sign this document.`;
  readonly suggestCustomerText = $localize`:@@featureDocumentsAdmin-suggestCustomer:The linked customer is not a party yet.`;
  readonly addCustomerLabel = $localize`:@@featureDocumentsAdmin-addCustomer:Add as signer`;
  readonly problemsTitle = $localize`:@@featureDocumentsAdmin-problemsTitle:Before sending`;
  readonly tabsLabel = $localize`:@@featureDocumentsAdmin-tabs:Document sections`;
  readonly contentTab = $localize`:@@featureDocumentsAdmin-tabContent:Content`;
  readonly partiesTab = $localize`:@@featureDocumentsAdmin-parties:Parties`;
  readonly linksTab = $localize`:@@featureDocumentsAdmin-links:Links`;
  readonly settingsTab = $localize`:@@featureDocumentsAdmin-settings:Settings`;
  readonly activityTab = $localize`:@@featureDocumentsAdmin-activity:Activity`;
  readonly previewFailedText = $localize`:@@featureDocumentsEditor-previewFailed:The preview could not be created.`;
  readonly downloadFailedText = $localize`:@@featureDocumentsAdmin-downloadFailed:The PDF could not be downloaded.`;
  readonly replaceTitle = $localize`:@@featureDocumentsAdmin-replace:Replace party`;
  readonly paperTitle = $localize`:@@featureDocumentsAdmin-uploadPaper:Upload paper signature`;
  readonly splitLabel = $localize`:@@featureDocumentsEditor-resizePreview:Resize preview`;

  constructor() {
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

        if (pending !== null && !this.mutationError()) {
          this.savedSnapshot.set(pending);
          this.notify.success($localize`:@@featureDocumentsAdmin-savedToast:Document saved.`);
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
        const message = this.actionFeedback(action);

        if (message) this.notify.success(message);
      });

    this.facade
      .getDeletedId$()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((id) => {
        if (id && id === this.id()) {
          this.savedSnapshot.set(JSON.stringify(this.draft()));
          this.notify.success($localize`:@@featureDocumentsAdmin-deletedToast:Document deleted.`);
          void this.router.navigate(['/administration/documents']);
        }
      });

    // Paper upload done: close the dialog and reload the document.
    this.signingFacade.submitting$
      .pipe(distinctUntilChanged(), pairwise(), takeUntilDestroyed(this.destroyRef))
      .subscribe(([was, is]) => {
        if (was && !is && this.paperOpen() && !this.paperError()) {
          this.paperOpen.set(false);
          this.notify.success($localize`:@@featureDocumentsAdmin-paperRecordedToast:The paper signature was recorded.`);
          this.facade.load(this.id());
        }
      });

    // Live preview of the draft (debounced; unsaved state is rendered, not stored).
    toObservable(computed(() => (this.isDraft() && this.tab() === 'content' ? JSON.stringify(this.draft()) : null)))
      .pipe(debounceTime(1200), distinctUntilChanged(), takeUntilDestroyed(this.destroyRef))
      .subscribe((snapshot) => {
        if (snapshot && snapshot !== this.previewSnapshot()) this.loadPreview();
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

    const taken = new Set(draft.parties.map((party) => party.roleKey));
    const role = draft.definition.roles.find((entry) => !taken.has(entry.key))?.key ?? null;

    this.patch({
      parties: [
        ...draft.parties,
        {
          kind: 'customer',
          action: role ? 'sign' : 'cc',
          roleKey: role,
          userId,
          name: '',
          email: '',
          company: '',
          address: '',
          signingOrder: 1,
        },
      ],
    });
    this.tab.set('parties');
  }

  save(): void {
    const draft = this.draft();
    const id = this.id();

    if (!draft || !id || !this.canSave()) return;

    this.pendingSnapshot = JSON.stringify(draft);
    this.facade.update(id, {
      title: draft.title.trim() || undefined,
      language: draft.language,
      definition: editorToDocumentDefinition(draft.definition, draft.language).definition,
      parties: draft.parties.map(partyInputOf),
      ...settingsInputOf(draft.settings),
    });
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
    this.service.spoolPdf(this.id(), 'final').subscribe({
      next: () => this.notify.success(this.printQueuedText),
      error: (error: unknown) => this.notify.error(documentRequestErrorMessage(error, this.downloadFailedText)),
    });
  }

  downloadContent(): void {
    const document = this.document();

    if (document) this.download(this.service.downloadContent(document.id), `${document.number}.pdf`);
  }

  downloadFinal(): void {
    const document = this.document();

    if (document) this.download(this.service.downloadFinal(document.id), `${document.number}-signed.pdf`);
  }

  openSigning(): void {
    void this.router.navigate(['/administration/documents', this.id(), 'sign']);
  }

  resend(party: AdminDocumentParty): void {
    this.facade.resend(this.id(), party.id);
  }

  openReplace(party: AdminDocumentParty): void {
    this.replaceTarget.set(party);
    this.replaceForm.set({ kind: party.kind, userId: '', name: '', email: '', reason: '' });
    this.replaceOpen.set(true);
  }

  patchReplace(patch: Partial<ReplaceForm>): void {
    this.replaceForm.update((form) => ({ ...form, ...patch }));
  }

  replaceRoles(kind: AdminDocumentPartyKind): readonly string[] {
    return kind === 'employee' ? STAFF_ROLES : CUSTOMER_ROLES;
  }

  replaceValid(): boolean {
    const form = this.replaceForm();

    return form.kind === 'external'
      ? !!form.name.trim() && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())
      : !!form.userId;
  }

  submitReplace(): void {
    const party = this.replaceTarget();
    const form = this.replaceForm();

    if (!party || !this.replaceValid()) return;

    this.facade.replaceParty(this.id(), party.id, {
      kind: form.kind,
      ...(form.kind === 'external' ? { name: form.name.trim(), email: form.email.trim() } : { userId: form.userId }),
      ...(form.reason.trim() ? { reason: form.reason.trim() } : {}),
    });
    this.replaceOpen.set(false);
  }

  openPaper(party: AdminDocumentParty): void {
    this.paperTarget.set(party);
    this.paperCapture.set(null);
    this.paperOpen.set(true);
  }

  submitPaper(): void {
    const party = this.paperTarget();
    const capture = this.paperCapture();

    if (!party || !capture) return;

    this.signingFacade.uploadPaper(
      { kind: 'employee', documentId: this.id() },
      {
        scan: capture.scan,
        signatureImage: capture.signatureImage,
        initialsImage: capture.initialsImage,
        timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      },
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
    this.loadPreview();
  }

  private seed(document: AdminDocumentDetail): void {
    const draft: DocumentDraft = {
      title: document.title,
      language: document.language,
      definition: documentToEditorDefinition(document.definition, document.language, document.title),
      parties: partyDraftsOf(document),
      settings: settingsDraftOf(document),
    };

    this.draft.set(draft);
    this.savedSnapshot.set(JSON.stringify(draft));

    if (document.status !== 'draft' && (document.hasFinal || document.hasContent)) {
      // Completed documents show the final signed PDF (stamps, protocol pages); others the content PDF with fields.
      (document.hasFinal
        ? this.service.downloadFinal(document.id)
        : this.service.downloadContent(document.id)
      ).subscribe({
        next: (blob) => void blob.arrayBuffer().then((bytes) => this.content.set(bytes)),
        error: () => this.content.set(null),
      });
    }
  }

  private loadPreview(): void {
    const draft = this.draft();
    const id = this.id();

    if (!draft || !id || !this.isDraft()) return;

    const snapshot = JSON.stringify(draft);

    this.previewLoading.set(true);
    this.previewError.set(null);
    this.service
      .preview(id, {
        title: draft.title.trim() || undefined,
        language: draft.language,
        definition: editorToDocumentDefinition(draft.definition, draft.language).definition,
      })
      .subscribe({
        next: (blob) =>
          void blob.arrayBuffer().then((bytes) => {
            this.preview.set(bytes);
            this.previewSnapshot.set(snapshot);
            this.previewLoading.set(false);
          }),
        error: (error: unknown) => {
          this.previewLoading.set(false);
          this.previewError.set(documentRequestErrorMessage(error, this.previewFailedText));
        },
      });
  }

  private download(source: Observable<Blob>, fileName: string): void {
    source.subscribe({
      next: (blob) => saveFile(blob, fileName),
      error: (error: unknown) => this.notify.error(documentRequestErrorMessage(error, this.downloadFailedText)),
    });
  }
}
