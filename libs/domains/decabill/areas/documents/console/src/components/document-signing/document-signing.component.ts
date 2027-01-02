import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import {
  DOCUMENTS_AREA,
  type DocumentSigningConfirmation,
  type DocumentSigningField,
  type DocumentSigningPartySummary,
  type DocumentSigningResult,
  type DocumentSigningSession,
  type DocumentSigningTarget,
} from '@decabill/documents-api';
import { formatBillingDate, formatBillingDateTime } from '@forepath/decabill/frontend/ui-billing-format';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import {
  FpcAlertComponent,
  FpcBadgeComponent,
  FpcButtonComponent,
  FpcFormCheckComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcItemCardComponent,
  FpcModalComponent,
  FpcModalFooterDirective,
  FpcSpinnerComponent,
} from '@forepath/shared/frontend/ui-components';
import { saveFile } from '@forepath/shared/frontend/util-download';
import { liveReload } from '@forepath/shared/frontend/util-live';
import { MODAL_TRANSITION_MS } from '@forepath/shared/frontend/util-modal-flow';
import { filter } from 'rxjs';

import {
  documentFieldTypeIcon,
  documentFieldTypeLabel,
  documentPartyKindLabel,
  documentPartyStatusLabel,
  documentPartyStatusTone,
  documentStatusLabel,
  documentStatusTone,
} from '../../labels/document-signing.labels';
import { CustomerDocumentFilesFacade } from '../../state/customer-document-files/customer-document-files.facade';
import { type DocumentSigningOutcome } from '../../state/document-signing/document-signing.actions';
import { DocumentSigningFacade } from '../../state/document-signing/document-signing.facade';
import { SigningContentFacade } from '../../state/signing-content/signing-content.facade';
import { type PaperSignatureCapture } from '../../types/paper-signature.types';
import { DocumentSigningAction } from '../../types/signing-fields.types';
import { isSigningFieldMissing } from '../../utils/signing-fields.utils';
import { SigningForm } from '../../utils/signing-form.utils';
import { isConfirmationUsable, isSameSigningTarget } from '../../utils/signing-targets.utils';
import { SignaturePadComponent } from '../signature-pad/signature-pad.component';
import { SigningConfirmDialogComponent } from '../signing-confirm-dialog/signing-confirm-dialog.component';
import { SigningDeclineDialogComponent } from '../signing-decline-dialog/signing-decline-dialog.component';
import { SigningPaperDialogComponent } from '../signing-paper-dialog/signing-paper-dialog.component';
import { SigningViewerComponent } from '../signing-viewer/signing-viewer.component';

/**
 * Signing of one document by one party, shared by customers (`/documents/:id`), employees
 * (`/administration/documents/:id/sign`) and external signers (`/sign/:token`): the content PDF with the party's own
 * fields highlighted (click to fill), other parties' fields read-only, progress, location, consent and the
 * confirmation (account step-up or emailed code) before signing; declining with a reason; signing on paper (scan +
 * signature cropped in the browser) when the sender allows it.
 */
@Component({
  selector: 'framework-document-signing',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FormsModule,
    FpcAlertComponent,
    FpcBadgeComponent,
    FpcButtonComponent,
    FpcFormCheckComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcItemCardComponent,
    FpcModalComponent,
    FpcModalFooterDirective,
    FpcSpinnerComponent,
    SignaturePadComponent,
    SigningConfirmDialogComponent,
    SigningDeclineDialogComponent,
    SigningPaperDialogComponent,
    SigningViewerComponent,
  ],
  templateUrl: './document-signing.component.html',
  styleUrl: './document-signing.component.scss',
})
export class DocumentSigningComponent {
  private readonly facade = inject(DocumentSigningFacade);
  private readonly contents = inject(SigningContentFacade);
  private readonly files = inject(CustomerDocumentFilesFacade);
  private readonly destroyRef = inject(DestroyRef);
  private readonly notify = inject(NotifyService);
  /** Who signs (customer / employee account or external link token). */
  readonly target = input.required<DocumentSigningTarget>();
  /** Hosted by a page whose header already shows title, number, status and the downloads: no own header. */
  readonly embedded = input(false, { transform: booleanAttribute });
  /** The party signed, declined or uploaded a paper signature. */
  readonly finished = output<{ outcome: DocumentSigningOutcome; result: DocumentSigningResult }>();
  /** Title of the loaded document (hosts that show it in their page header). */
  readonly titleChange = output<string>();
  readonly session = toSignal(this.facade.session$, { initialValue: null as DocumentSigningSession | null });
  readonly loading = toSignal(this.facade.loading$, { initialValue: false });
  readonly loadError = toSignal(this.facade.loadError$, { initialValue: null as string | null });
  readonly codeSent = toSignal(this.facade.codeSent$, { initialValue: false });
  readonly confirmation = toSignal(this.facade.confirmation$, {
    initialValue: null as DocumentSigningConfirmation | null,
  });
  readonly submitting = toSignal(this.facade.submitting$, { initialValue: false });
  readonly outcome = toSignal(this.facade.outcome$, { initialValue: null as DocumentSigningOutcome | null });
  readonly result = toSignal(this.facade.result$, { initialValue: null as DocumentSigningResult | null });
  readonly error = toSignal(this.facade.error$, { initialValue: null as string | null });
  readonly content = signal<ArrayBuffer | null>(null);
  readonly contentError = signal(false);
  readonly downloading = signal(false);
  private readonly form = new SigningForm();
  readonly textValues = this.form.textValues;
  readonly checkedValues = this.form.checkedValues;
  readonly signatureImage = this.form.signatureImage;
  readonly location = this.form.location;
  readonly consent = signal(false);
  // Field dialog (signature pad / text input).
  readonly fieldDialogOpen = signal(false);
  readonly activeField = signal<DocumentSigningField | null>(null);
  readonly fieldDraftText = signal('');
  readonly fieldDraftImage = signal<string | null>(null);
  // Confirmation dialog.
  readonly confirmOpen = signal(false);
  readonly pendingAction = signal<DocumentSigningAction | null>(null);
  // Decline / paper dialogs.
  readonly declineOpen = signal(false);
  readonly declineReason = signal('');
  readonly paperOpen = signal(false);
  readonly paperCapture = signal<PaperSignatureCapture | null>(null);
  readonly fields = computed(() => this.session()?.fields ?? []);
  readonly ownFields = computed(() => this.fields().filter((field) => field.own));
  readonly canSign = computed(() => this.session()?.canSign === true && this.outcome() === null);
  readonly isPublic = computed(() => this.target().kind === 'public');
  readonly values = this.form.values;
  readonly missingFields = computed(() =>
    this.ownFields().filter((field) => isSigningFieldMissing(field, this.values())),
  );
  readonly requiredCount = computed(() => this.ownFields().filter((field) => field.required).length);
  readonly hasLocationField = computed(() => this.ownFields().some((field) => field.type === 'location'));
  readonly canSubmitSign = computed(
    () => this.canSign() && this.missingFields().length === 0 && this.consent() && !this.submitting(),
  );
  readonly canSubmitPaper = computed(
    () => this.canSign() && !!this.paperCapture() && this.consent() && !this.submitting(),
  );
  readonly otherParties = computed<DocumentSigningPartySummary[]>(() => {
    const session = this.session();

    return session ? session.parties.filter((party) => party.id !== session.party.id) : [];
  });
  readonly roleNames = computed(() => {
    const names = new Map<string, string>();

    for (const party of this.session()?.parties ?? []) {
      if (party.roleKey) names.set(party.roleKey, party.name);
    }

    return names;
  });
  readonly statusLabel = documentStatusLabel;
  readonly statusTone = documentStatusTone;
  readonly partyStatusLabel = documentPartyStatusLabel;
  readonly partyStatusTone = documentPartyStatusTone;
  readonly partyKindLabel = documentPartyKindLabel;
  readonly fieldTypeLabel = documentFieldTypeLabel;
  readonly fieldTypeIcon = documentFieldTypeIcon;
  readonly downloadContentLabel = $localize`:@@documents-signing-downloadContent:Download PDF`;
  readonly downloadFinalLabel = $localize`:@@documents-signing-downloadFinal:Download signed document`;
  readonly requiredMark = $localize`:@@documents-signing-required:required`;
  readonly optionalMark = $localize`:@@documents-signing-optional:optional`;
  readonly fieldDialogTitle = computed(() => {
    const field = this.activeField();

    return field ? this.fieldTypeLabel(field.type) : '';
  });

  constructor() {
    // Somebody else has signed, or the document was withdrawn. External signers have no session for live updates.
    liveReload(
      computed(() => {
        const target = this.target();

        return target.kind === 'public' ? null : { area: DOCUMENTS_AREA, id: target.documentId };
      }),
      () => {
        if (!this.submitting() && this.outcome() === null) this.facade.reload(this.target(), true);
      },
    );
    effect(() => {
      const title = this.session()?.title;

      if (title) untracked(() => this.titleChange.emit(title));
    });

    // A new target opens its session and loads the content PDF.
    effect(() => {
      const target = this.target();

      untracked(() => {
        this.resetForm();
        this.facade.open(target);
        this.loadContent(target);
      });
    });
    let hasSession = false;

    // Prefills once a session is there: location from the profile city, names with the party name.
    effect(() => {
      const session = this.session();
      const isNew = !hasSession;

      hasSession = !!session;

      if (!session) return;

      untracked(() => this.form.prefill(session, isNew));
    });
    // A confirmation for a pending step closes the dialog and runs the step.
    effect(() => {
      const confirmation = this.confirmation();
      const action = untracked(() => this.pendingAction());

      if (!confirmation || !action) return;

      untracked(() => {
        this.pendingAction.set(null);
        this.confirmOpen.set(false);
        this.run(action, confirmation);
      });
    });
    // Tell the host when the party finished.
    this.facade.result$
      .pipe(
        filter((result): result is DocumentSigningResult => result !== null),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((result) => {
        const outcome = untracked(() => this.outcome());

        if (outcome) this.finished.emit({ outcome, result });
      });
  }

  readonly formatDate = (value: string | null): string => formatBillingDate(value);

  readonly formatDateTime = (value: string | null): string => formatBillingDateTime(value);

  // ---- Fields ----

  isMissing(field: DocumentSigningField): boolean {
    return field.own && isSigningFieldMissing(field, this.values());
  }

  ownFieldImage(field: DocumentSigningField): string | null {
    return this.form.imageOf(field);
  }

  /** Click / Enter on an own field: checkboxes toggle, the date is automatic, others open their dialog. */
  activateField(field: DocumentSigningField): void {
    if (!field.own || !this.canSign()) return;

    if (field.type === 'checkbox') {
      this.form.setChecked(field, !this.checkedValues()[field.key]);

      return;
    }

    if (field.type === 'date') return;

    this.activeField.set(field);
    this.fieldDraftText.set(this.form.textOf(field));
    this.fieldDraftImage.set(this.ownFieldImage(field));
    this.fieldDialogOpen.set(true);
  }

  applyField(): void {
    const field = this.activeField();

    if (!field) return;

    this.form.setField(field, this.fieldDraftText(), this.fieldDraftImage());
    this.fieldDialogOpen.set(false);
    this.activeField.set(null);
  }

  setChecked(field: DocumentSigningField, checked: boolean): void {
    this.form.setChecked(field, checked);
  }

  // ---- Actions ----

  /** Sign (electronic): confirms the signer first when needed. */
  startSign(): void {
    if (!this.canSubmitSign()) return;

    this.start('sign');
  }

  openDecline(): void {
    this.facade.clearError();
    this.declineOpen.set(true);
  }

  submitDecline(reason: string): void {
    this.declineReason.set(reason);
    // Accounts are signed in: no confirmation for declining. External signers confirm with their code.
    setTimeout(() => this.start('decline'), MODAL_TRANSITION_MS);
  }

  openPaper(): void {
    this.paperCapture.set(null);
    this.facade.clearError();
    this.paperOpen.set(true);
  }

  submitPaper(): void {
    if (!this.canSubmitPaper()) return;

    this.paperOpen.set(false);
    setTimeout(() => this.start('paper'), MODAL_TRANSITION_MS);
  }

  downloadContent(): void {
    const content = this.content();
    const session = this.session();

    if (!content || !session) return;

    saveFile(new Blob([content], { type: 'application/pdf' }), `${session.number}.pdf`);
  }

  /** Customers download the signed final PDF of completed documents. */
  downloadFinal(): void {
    const target = this.target();
    const session = this.session();

    if (target.kind !== 'customer' || !session) return;

    this.downloading.set(true);
    this.files
      .downloadFinal(target.documentId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (blob) => {
          this.downloading.set(false);
          saveFile(blob, `${session.number}-signed.pdf`);
        },
        error: () => {
          this.downloading.set(false);
          this.notify.error(
            $localize`:@@documents-signing-downloadFailed:The signed document could not be downloaded. Please try again.`,
          );
        },
      });
  }

  facadeClearError(): void {
    this.facade.clearError();
  }

  // ---- Confirmation ----

  cancelConfirmation(): void {
    this.pendingAction.set(null);
  }

  usesEmailCode(): boolean {
    return this.isPublic() || this.session()?.confirmation === 'email_code';
  }

  private start(action: DocumentSigningAction): void {
    const needsConfirmation = action !== 'decline' || this.isPublic();
    const confirmation = this.confirmation();

    if (!needsConfirmation) {
      this.run(action, null);

      return;
    }

    if (isConfirmationUsable(confirmation)) {
      this.run(action, confirmation);

      return;
    }

    if (confirmation) this.facade.clearConfirmation();

    this.pendingAction.set(action);
    this.facade.clearError();
    this.confirmOpen.set(true);

    if (this.usesEmailCode() && !this.codeSent()) {
      this.facade.requestCode(this.target());
    }
  }

  private run(action: DocumentSigningAction, confirmation: DocumentSigningConfirmation | null): void {
    const target = this.target();
    const common = this.form.toRequest(this.ownFields());
    const location = this.location().trim();
    const { signatureImage, initialsImage } = this.values();

    if (action === 'sign') {
      this.facade.sign(target, {
        ...common,
        confirmationToken: confirmation?.confirmationToken ?? '',
        ...(signatureImage ? { signatureImage } : {}),
        ...(initialsImage ? { initialsImage } : {}),
        ...(location ? { location } : {}),
      });
    } else if (action === 'decline') {
      this.facade.decline(target, {
        reason: this.declineReason(),
        ...(confirmation ? { confirmationToken: confirmation.confirmationToken } : {}),
      });
    } else {
      const capture = this.paperCapture();

      if (!capture) return;

      this.facade.uploadPaper(target, {
        ...common,
        scan: capture.scan,
        signatureImage: capture.signatureImage,
        initialsImage: capture.initialsImage,
        confirmationToken: confirmation?.confirmationToken ?? null,
        location: location || null,
      });
    }
  }

  private loadContent(target: DocumentSigningTarget): void {
    this.content.set(null);
    this.contentError.set(false);
    this.contents
      .getContent(target)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (bytes) => {
          if (isSameSigningTarget(this.target(), target)) this.content.set(bytes);
        },
        error: () => this.contentError.set(true),
      });
  }

  private resetForm(): void {
    this.form.reset();
    this.consent.set(false);
    this.pendingAction.set(null);
    this.paperCapture.set(null);
    this.declineReason.set('');
  }
}
