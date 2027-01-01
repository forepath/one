import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import {
  DocumentVerificationFacade,
  type DocumentIdLookupResult,
  type DocumentVerificationResult,
  type DocumentVerificationSignature,
  type DocumentVerificationVerdict,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { formatBillingDateTime } from '@forepath/decabill/frontend/ui-billing-format';
import {
  IdentityAuthLegalLinksComponent,
  IdentityAuthMarkStackComponent,
  IdentityAuthMascotComponent,
} from '@forepath/identity/frontend';
import {
  FpcAlertComponent,
  FpcBadgeComponent,
  FpcButtonComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcSectionColumnComponent,
  FpcSectionRowComponent,
  FpcTabComponent,
  FpcTabGroupComponent,
  type FpcAlertVariant,
} from '@forepath/shared/frontend/ui-components';

/** Printed Document IDs: 7 characters (letters and digits). */
export const DOCUMENT_ID_PATTERN = /^[A-Za-z0-9]{7}$/;
/** Largest file the page sends (the server enforces its own limit). */
export const VERIFY_MAX_BYTES = 25 * 1024 * 1024;

export type VerifyMode = 'file' | 'id';

export function verdictVariant(verdict: DocumentVerificationVerdict): FpcAlertVariant {
  switch (verdict) {
    case 'authentic':
      return 'success';
    case 'unknown':
      return 'warning';
    default:
      return 'danger';
  }
}

export function verdictMessage(verdict: DocumentVerificationVerdict): string {
  switch (verdict) {
    case 'authentic':
      return $localize`:@@featureDocumentVerify-verdictAuthentic:The document is authentic: it was issued here and has not been changed since.`;
    case 'modified':
      return $localize`:@@featureDocumentVerify-verdictModified:The document was changed after it was signed. Do not rely on its content.`;
    case 'invalid':
      return $localize`:@@featureDocumentVerify-verdictInvalid:The signatures of the document are not valid.`;
    default:
      return $localize`:@@featureDocumentVerify-verdictUnknown:The document is not known here. It was not issued by this service or it is not the original file.`;
  }
}

export function signatureKindLabel(signature: DocumentVerificationSignature): string {
  switch (signature.kind) {
    case 'platform_seal':
      return $localize`:@@featureDocumentVerify-kindSeal:Seal`;
    case 'signer':
      return $localize`:@@featureDocumentVerify-kindSigner:Signer`;
    default:
      return $localize`:@@featureDocumentVerify-kindOther:Other signature`;
  }
}

/**
 * Public verification (`/verify`): upload a PDF (hashed and checked against the registry and its signatures, not
 * stored) or enter the Document ID printed on it. `?documentId=` (QR code of the protocol pages) looks it up at once.
 */
@Component({
  selector: 'framework-document-verify-page',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FormsModule,
    NgTemplateOutlet,
    IdentityAuthLegalLinksComponent,
    IdentityAuthMarkStackComponent,
    IdentityAuthMascotComponent,
    FpcSectionRowComponent,
    FpcSectionColumnComponent,
    FpcAlertComponent,
    FpcBadgeComponent,
    FpcButtonComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcTabComponent,
    FpcTabGroupComponent,
  ],
  templateUrl: './verify-page.component.html',
  styleUrl: './verify-page.component.scss',
})
export class DocumentVerifyPageComponent implements OnInit {
  private readonly facade = inject(DocumentVerificationFacade);
  private readonly route = inject(ActivatedRoute);

  readonly verifying = toSignal(this.facade.verifying$, { initialValue: false });
  readonly fileResult = toSignal(this.facade.fileResult$, { initialValue: null as DocumentVerificationResult | null });
  readonly fileName = toSignal(this.facade.fileName$, { initialValue: null as string | null });
  readonly lookupResult = toSignal(this.facade.lookupResult$, { initialValue: null as DocumentIdLookupResult | null });
  readonly error = toSignal(this.facade.error$, { initialValue: null as string | null });

  readonly mode = signal<VerifyMode>('file');
  readonly file = signal<File | null>(null);
  readonly fileError = signal<string | null>(null);
  readonly documentId = signal('');

  readonly fileTabLabel = $localize`:@@featureDocumentVerify-tabFile:Upload file`;
  readonly idTabLabel = $localize`:@@featureDocumentVerify-tabId:Document ID`;
  readonly validLabel = $localize`:@@featureDocumentVerify-signatureValid:Valid`;
  readonly invalidLabel = $localize`:@@featureDocumentVerify-signatureInvalid:Invalid`;
  readonly verdictVariant = verdictVariant;
  readonly verdictMessage = verdictMessage;
  readonly kindLabel = signatureKindLabel;
  readonly formatDateTime = (value: string | null | undefined) => formatBillingDateTime(value ?? null);

  lookupFoundMessage(lookup: DocumentIdLookupResult): string {
    const registered = this.formatDateTime(lookup.registeredAt);
    const found = $localize`:@@featureDocumentVerify-lookupFound:Document ID ${lookup.documentId ?? ''}:documentId: is registered here (registered ${registered}:registeredAt:).`;

    return lookup.signed
      ? `${found} ${$localize`:@@featureDocumentVerify-lookupSigned:The registry entry is sealed.`}`
      : found;
  }

  ngOnInit(): void {
    this.facade.reset();

    const documentId = this.route.snapshot.queryParamMap.get('documentId')?.trim();

    if (documentId) {
      this.mode.set('id');
      this.documentId.set(documentId);

      if (DOCUMENT_ID_PATTERN.test(documentId)) this.facade.lookup(documentId);
    }
  }

  setMode(mode: string | null): void {
    this.mode.set(mode === 'id' ? 'id' : 'file');
  }

  onFileSelected(event: Event): void {
    const file = (event.target as HTMLInputElement).files?.[0] ?? null;

    this.fileError.set(null);
    this.file.set(null);

    if (!file) return;

    if (file.size > VERIFY_MAX_BYTES) {
      this.fileError.set($localize`:@@featureDocumentVerify-fileTooLarge:The file is too large to verify.`);

      return;
    }

    this.file.set(file);
  }

  verifyFile(): void {
    const file = this.file();

    if (file && !this.verifying()) this.facade.verifyFile(file);
  }

  isDocumentIdValid(): boolean {
    return DOCUMENT_ID_PATTERN.test(this.documentId().trim());
  }

  lookup(): void {
    if (this.isDocumentIdValid() && !this.verifying()) this.facade.lookup(this.documentId().trim());
  }
}
