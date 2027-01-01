import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import {
  DocumentSigningFacade,
  DocumentSigningService,
  DocumentsService,
  type DocumentSigningConfirmation,
  type DocumentSigningField,
  type DocumentSigningOutcome,
  type DocumentSigningPartySummary,
  type DocumentSigningResult,
  type DocumentSigningSession,
  type DocumentSigningTarget,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { formatBillingDate, formatBillingDateTime } from '@forepath/decabill/frontend/ui-billing-format';
import {
  IdentitySecondFactorPromptComponent,
  normalizeSecondFactorCode,
  isSecondFactorCodeComplete,
  type Login2faMethod,
  type SecondFactorChallenge,
  type WebAuthnAssertion,
} from '@forepath/identity/frontend';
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
  FpcOtpInputComponent,
  FpcSpinnerComponent,
} from '@forepath/shared/frontend/ui-components';
import { saveFile } from '@forepath/shared/frontend/util-download';
import { MODAL_TRANSITION_MS } from '@forepath/shared/frontend/util-modal-flow';
import { filter } from 'rxjs';

import { PdfPageViewerComponent } from '../shared/pdf-page-viewer/pdf-page-viewer.component';
import { SignaturePadComponent } from '../shared/signature-pad/signature-pad.component';

import {
  PaperSignatureCaptureComponent,
  type PaperSignatureCapture,
} from './paper-signature-capture/paper-signature-capture.component';
import {
  browserTimeZone,
  documentFieldTypeIcon,
  documentFieldTypeLabel,
  documentPartyKindLabel,
  documentPartyStatusLabel,
  documentPartyStatusTone,
  documentStatusLabel,
  documentStatusTone,
  isSigningFieldMissing,
  signingFieldPayload,
  type SigningFieldValues,
} from './signing-ui';

/** Signing step that needs the signer's confirmation first. */
export type DocumentSigningAction = 'sign' | 'decline' | 'paper';

/** Widest rendering of the content PDF (CSS pixels). */
const MAX_VIEWER_WIDTH = 900;
const MIN_VIEWER_WIDTH = 280;

function sameTarget(a: DocumentSigningTarget | null, b: DocumentSigningTarget | null): boolean {
  if (!a || !b || a.kind !== b.kind) return false;

  return a.kind === 'public'
    ? a.token === (b as { token: string }).token
    : a.documentId === (b as { documentId: string }).documentId;
}

/** The confirmation can still be used (a minute of slack for the request). */
export function isConfirmationUsable(confirmation: DocumentSigningConfirmation | null, now = Date.now()): boolean {
  return !!confirmation && Date.parse(confirmation.expiresAt) - 60_000 > now;
}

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
    FpcOtpInputComponent,
    FpcSpinnerComponent,
    IdentitySecondFactorPromptComponent,
    PaperSignatureCaptureComponent,
    PdfPageViewerComponent,
    SignaturePadComponent,
  ],
  templateUrl: './document-signing.component.html',
  styleUrl: './document-signing.component.scss',
})
export class DocumentSigningComponent {
  private readonly facade = inject(DocumentSigningFacade);
  private readonly signingService = inject(DocumentSigningService);
  private readonly documentsService = inject(DocumentsService);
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

  private readonly viewerHost = viewChild<ElementRef<HTMLElement>>('viewerHost');

  readonly session = toSignal(this.facade.session$, { initialValue: null as DocumentSigningSession | null });
  readonly loading = toSignal(this.facade.loading$, { initialValue: false });
  readonly loadError = toSignal(this.facade.loadError$, { initialValue: null as string | null });
  readonly requestingCode = toSignal(this.facade.requestingCode$, { initialValue: false });
  readonly codeSent = toSignal(this.facade.codeSent$, { initialValue: false });
  readonly confirming = toSignal(this.facade.confirming$, { initialValue: false });
  readonly confirmation = toSignal(this.facade.confirmation$, {
    initialValue: null as DocumentSigningConfirmation | null,
  });
  readonly challenge = toSignal(this.facade.secondFactorChallenge$, {
    initialValue: null as SecondFactorChallenge | null,
  });
  readonly submitting = toSignal(this.facade.submitting$, { initialValue: false });
  readonly outcome = toSignal(this.facade.outcome$, { initialValue: null as DocumentSigningOutcome | null });
  readonly result = toSignal(this.facade.result$, { initialValue: null as DocumentSigningResult | null });
  readonly error = toSignal(this.facade.error$, { initialValue: null as string | null });
  readonly message = toSignal(this.facade.message$, { initialValue: null as string | null });

  readonly content = signal<ArrayBuffer | null>(null);
  readonly contentError = signal(false);
  readonly viewerWidth = signal(720);
  readonly downloading = signal(false);

  // Values of the own fields.
  readonly textValues = signal<Record<string, string>>({});
  readonly checkedValues = signal<Record<string, boolean>>({});
  readonly signatureImage = signal<string | null>(null);
  readonly initialsImage = signal<string | null>(null);
  readonly location = signal('');
  readonly consent = signal(false);

  // Field dialog (signature pad / text input).
  readonly fieldDialogOpen = signal(false);
  readonly activeField = signal<DocumentSigningField | null>(null);
  readonly fieldDraftText = signal('');
  readonly fieldDraftImage = signal<string | null>(null);

  // Confirmation dialog.
  readonly confirmOpen = signal(false);
  readonly pendingAction = signal<DocumentSigningAction | null>(null);
  readonly password = signal('');
  readonly secondFactorMethod = signal<Login2faMethod | null>(null);
  readonly secondFactorCode = signal('');
  readonly emailCode = signal('');

  // Decline / paper dialogs.
  readonly declineOpen = signal(false);
  readonly declineReason = signal('');
  readonly paperOpen = signal(false);
  readonly paperCapture = signal<PaperSignatureCapture | null>(null);

  readonly fields = computed(() => this.session()?.fields ?? []);
  readonly ownFields = computed(() => this.fields().filter((field) => field.own));
  readonly canSign = computed(() => this.session()?.canSign === true && this.outcome() === null);
  readonly isPublic = computed(() => this.target().kind === 'public');
  readonly values = computed<SigningFieldValues>(() => ({
    text: this.textValues(),
    checked: this.checkedValues(),
    signatureImage: this.signatureImage(),
    initialsImage: this.initialsImage(),
    location: this.location(),
  }));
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
  readonly todayLabel = formatBillingDate(new Date());

  readonly statusLabel = documentStatusLabel;
  readonly statusTone = documentStatusTone;
  readonly partyStatusLabel = documentPartyStatusLabel;
  readonly partyStatusTone = documentPartyStatusTone;
  readonly partyKindLabel = documentPartyKindLabel;
  readonly fieldTypeLabel = documentFieldTypeLabel;
  readonly fieldTypeIcon = documentFieldTypeIcon;
  readonly formatDate = (value: string | null) => formatBillingDate(value);
  readonly formatDateTime = (value: string | null) => formatBillingDateTime(value);

  readonly downloadContentLabel = $localize`:@@featureDocumentSigning-downloadContent:Download PDF`;
  readonly downloadFinalLabel = $localize`:@@featureDocumentSigning-downloadFinal:Download signed document`;
  readonly requiredMark = $localize`:@@featureDocumentSigning-required:required`;
  readonly optionalMark = $localize`:@@featureDocumentSigning-optional:optional`;
  readonly confirmTitle = $localize`:@@featureDocumentSigning-confirmTitle:Confirm your identity`;
  readonly declineTitle = $localize`:@@featureDocumentSigning-declineTitle:Decline document`;
  readonly paperTitle = $localize`:@@featureDocumentSigning-paperTitle:Sign on paper`;
  readonly codeAriaLabel = $localize`:@@featureDocumentSigning-codeLabel:Confirmation code`;
  readonly declineReasonLabel = $localize`:@@featureDocumentSigning-declineReason:Reason`;
  readonly fieldDialogTitle = computed(() => {
    const field = this.activeField();

    return field ? this.fieldTypeLabel(field.type) : '';
  });

  constructor() {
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
    // Prefills once a session is there: location from the profile city, names with the party name.
    effect(() => {
      const session = this.session();

      if (!session) return;

      untracked(() => {
        if (!this.location() && session.locationSuggestion) {
          this.location.set(session.locationSuggestion);
        }

        const names: Record<string, string> = {};

        for (const field of session.fields) {
          if (field.own && field.type === 'name' && !this.textValues()[field.key]) {
            names[field.key] = field.value ?? session.party.name;
          }
        }

        if (Object.keys(names).length) this.textValues.update((values) => ({ ...names, ...values }));
      });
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
    // The PDF follows the width of its column (phones included).
    effect((onCleanup) => {
      const host = this.viewerHost()?.nativeElement;

      if (!host || typeof ResizeObserver === 'undefined') return;

      const observer = new ResizeObserver(([entry]) => {
        const width = Math.floor(entry?.contentRect.width ?? 0);

        if (width > 0) {
          const next = Math.max(MIN_VIEWER_WIDTH, Math.min(MAX_VIEWER_WIDTH, width));

          if (Math.abs(next - this.viewerWidth()) >= 8) this.viewerWidth.set(next);
        }
      });

      observer.observe(host);
      onCleanup(() => observer.disconnect());
    });
  }

  // ---- Fields ----

  fieldsOnPage(page: number): Array<{ field: DocumentSigningField; area: DocumentSigningField['areas'][number] }> {
    return this.fields().flatMap((field) =>
      field.areas.filter((area) => area.page === page).map((area) => ({ field, area })),
    );
  }

  isMissing(field: DocumentSigningField): boolean {
    return field.own && isSigningFieldMissing(field, this.values());
  }

  /** What an own field shows (value preview), or null for the type label. */
  ownFieldText(field: DocumentSigningField): string | null {
    switch (field.type) {
      case 'date':
        return this.todayLabel;
      case 'location':
        return this.textValues()[field.key]?.trim() || this.location().trim() || null;
      case 'checkbox':
        return null;
      default:
        return this.textValues()[field.key]?.trim() || null;
    }
  }

  ownFieldImage(field: DocumentSigningField): string | null {
    if (field.type === 'signature') return this.signatureImage();

    if (field.type === 'initials') return this.initialsImage();

    return null;
  }

  /** Read-only value of another party's (or an already signed) field. */
  otherFieldText(field: DocumentSigningField): string {
    if (field.type === 'checkbox') return field.value === 'true' ? '\u2713' : '';

    if (field.value) return field.value;

    return this.roleNames().get(field.roleKey) ?? field.roleKey;
  }

  otherFieldLabel(field: DocumentSigningField): string {
    const owner = this.roleNames().get(field.roleKey) ?? field.roleKey;

    return $localize`:@@featureDocumentSigning-otherFieldAria:${this.fieldTypeLabel(field.type)}:type: of ${owner}:owner:`;
  }

  ownFieldAriaLabel(field: DocumentSigningField): string {
    const state = this.isMissing(field) ? this.requiredMark : $localize`:@@featureDocumentSigning-fieldFilled:filled`;

    return `${this.fieldTypeLabel(field.type)} (${state})`;
  }

  /** Click / Enter on an own field: checkboxes toggle, the date is automatic, others open their dialog. */
  activateField(field: DocumentSigningField): void {
    if (!field.own || !this.canSign()) return;

    if (field.type === 'checkbox') {
      this.checkedValues.update((values) => ({ ...values, [field.key]: !values[field.key] }));

      return;
    }

    if (field.type === 'date') return;

    this.activeField.set(field);
    this.fieldDraftText.set(
      field.type === 'location'
        ? this.textValues()[field.key] || this.location()
        : (this.textValues()[field.key] ?? ''),
    );
    this.fieldDraftImage.set(this.ownFieldImage(field));
    this.fieldDialogOpen.set(true);
  }

  applyField(): void {
    const field = this.activeField();

    if (!field) return;

    if (field.type === 'signature') {
      this.signatureImage.set(this.fieldDraftImage());
    } else if (field.type === 'initials') {
      this.initialsImage.set(this.fieldDraftImage());
    } else {
      const text = this.fieldDraftText();

      this.textValues.update((values) => ({ ...values, [field.key]: text }));

      // The first place entered also becomes the signing location (stamp).
      if (field.type === 'location' && !this.location().trim()) this.location.set(text.trim());
    }

    this.fieldDialogOpen.set(false);
    this.activeField.set(null);
  }

  setChecked(field: DocumentSigningField, checked: boolean): void {
    this.checkedValues.update((values) => ({ ...values, [field.key]: checked }));
  }

  // ---- Actions ----

  /** Sign (electronic): confirms the signer first when needed. */
  startSign(): void {
    if (!this.canSubmitSign()) return;

    this.start('sign');
  }

  openDecline(): void {
    this.declineReason.set('');
    this.facade.clearError();
    this.declineOpen.set(true);
  }

  submitDecline(): void {
    if (!this.declineReason().trim()) return;

    this.declineOpen.set(false);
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
    this.documentsService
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
            $localize`:@@featureDocumentSigning-downloadFailed:The signed document could not be downloaded. Please try again.`,
          );
        },
      });
  }

  facadeClearError(): void {
    this.facade.clearError();
  }

  // ---- Confirmation ----

  requestCode(): void {
    this.emailCode.set('');
    this.facade.requestCode(this.target());
  }

  submitConfirmation(): void {
    const session = this.session();

    if (!session || this.confirming()) return;

    if (this.isPublic() || session.confirmation === 'email_code') {
      const code = this.emailCode().replace(/\s+/g, '').toUpperCase();

      if (code.length < 6) return;

      this.facade.confirm(this.target(), { code });
      this.emailCode.set('');

      return;
    }

    if (!this.password()) return;

    const challenge = this.challenge();
    const method = this.secondFactorMethod();
    const code = this.secondFactorCode().trim();

    if (challenge && method && method !== 'webauthn') {
      if (!isSecondFactorCodeComplete(method, code)) return;

      this.facade.confirm(this.target(), {
        currentPassword: this.password(),
        code: normalizeSecondFactorCode(method, code),
        method,
      });
    } else {
      this.facade.confirm(this.target(), { currentPassword: this.password() });
    }

    // Second-factor codes are single use.
    this.secondFactorCode.set('');
  }

  /** A security key / passkey answered the step-up. */
  onAssertion(assertion: WebAuthnAssertion): void {
    this.facade.confirm(this.target(), {
      currentPassword: this.password(),
      method: 'webauthn',
      webauthn: assertion,
    });
  }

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
    this.password.set('');
    this.secondFactorCode.set('');
    this.secondFactorMethod.set(null);
    this.emailCode.set('');
    this.facade.clearError();
    this.confirmOpen.set(true);

    if (this.usesEmailCode() && !this.codeSent()) {
      this.facade.requestCode(this.target());
    }
  }

  private run(action: DocumentSigningAction, confirmation: DocumentSigningConfirmation | null): void {
    const target = this.target();
    const ownFields = this.ownFields();
    const location = this.location().trim();

    if (action === 'sign') {
      this.facade.sign(target, {
        confirmationToken: confirmation?.confirmationToken ?? '',
        fields: signingFieldPayload(ownFields, this.values()),
        ...(this.signatureImage() ? { signatureImage: this.signatureImage() as string } : {}),
        ...(this.initialsImage() ? { initialsImage: this.initialsImage() as string } : {}),
        ...(location ? { location } : {}),
        timeZone: browserTimeZone(),
        consent: true,
      });
    } else if (action === 'decline') {
      this.facade.decline(target, {
        reason: this.declineReason().trim(),
        ...(confirmation ? { confirmationToken: confirmation.confirmationToken } : {}),
      });
    } else {
      const capture = this.paperCapture();

      if (!capture) return;

      this.facade.uploadPaper(target, {
        scan: capture.scan,
        signatureImage: capture.signatureImage,
        initialsImage: capture.initialsImage,
        confirmationToken: confirmation?.confirmationToken ?? null,
        fields: signingFieldPayload(ownFields, this.values()),
        location: location || null,
        timeZone: browserTimeZone(),
        consent: true,
      });
    }
  }

  private loadContent(target: DocumentSigningTarget): void {
    this.content.set(null);
    this.contentError.set(false);
    this.signingService
      .getContent(target)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (bytes) => {
          if (sameTarget(this.target(), target)) this.content.set(bytes);
        },
        error: () => this.contentError.set(true),
      });
  }

  private resetForm(): void {
    this.textValues.set({});
    this.checkedValues.set({});
    this.signatureImage.set(null);
    this.initialsImage.set(null);
    this.location.set('');
    this.consent.set(false);
    this.pendingAction.set(null);
    this.paperCapture.set(null);
    this.declineReason.set('');
  }
}
