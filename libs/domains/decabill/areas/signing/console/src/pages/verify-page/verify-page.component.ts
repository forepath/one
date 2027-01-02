import { ChangeDetectionStrategy, Component, computed, inject, type OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import {
  IdentityAuthLegalLinksComponent,
  IdentityAuthMarkStackComponent,
  IdentityAuthMascotComponent,
} from '@forepath/identity/frontend';
import {
  FpcButtonComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcSectionColumnComponent,
  FpcSectionRowComponent,
  FpcTabComponent,
  FpcTabGroupComponent,
} from '@forepath/shared/frontend/ui-components';

import { VerificationResultComponent } from '../../components/verification-result/verification-result.component';
import { DOCUMENT_ID_PATTERN, VERIFY_MAX_BYTES } from '../../constants/document-verification.constants';
import { DocumentVerificationFacade } from '../../state/document-verification/document-verification.facade';

/**
 * Public page where everybody can check a document: with the file, which is not stored, or with the document id that is
 * printed on it. The QR code on a document opens the page with `?documentId=` and the id is checked at once.
 */
@Component({
  selector: 'decabill-verify-page',
  imports: [
    FormsModule,
    FpcButtonComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcSectionColumnComponent,
    FpcSectionRowComponent,
    FpcTabComponent,
    FpcTabGroupComponent,
    IdentityAuthLegalLinksComponent,
    IdentityAuthMarkStackComponent,
    IdentityAuthMascotComponent,
    VerificationResultComponent,
  ],
  templateUrl: './verify-page.component.html',
  styleUrl: './verify-page.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class VerifyPageComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  protected readonly facade = inject(DocumentVerificationFacade);

  protected readonly fileTabLabel = $localize`:@@signing-verify-tabFile:Upload file`;
  protected readonly idTabLabel = $localize`:@@signing-verify-tabId:Document ID`;
  protected readonly mode = signal<'file' | 'id'>('file');
  protected readonly file = signal<File | null>(null);
  protected readonly fileError = signal<string | null>(null);
  protected readonly documentId = signal('');
  protected readonly isDocumentIdValid = computed(() => DOCUMENT_ID_PATTERN.test(this.documentId().trim()));

  ngOnInit(): void {
    this.facade.reset();

    const documentId = this.route.snapshot.queryParamMap.get('documentId')?.trim();

    if (!documentId) return;

    this.mode.set('id');
    this.documentId.set(documentId);

    if (this.isDocumentIdValid()) this.facade.lookup(documentId);
  }

  protected setMode(mode: string | null): void {
    this.mode.set(mode === 'id' ? 'id' : 'file');
  }

  protected selectFile(event: Event): void {
    const file = (event.target as HTMLInputElement).files?.[0] ?? null;
    const isTooLarge = (file?.size ?? 0) > VERIFY_MAX_BYTES;

    this.file.set(isTooLarge ? null : file);
    this.fileError.set(isTooLarge ? $localize`:@@signing-verify-fileTooLarge:The file is too large to verify.` : null);
  }

  protected verifyFile(): void {
    const file = this.file();

    if (file && !this.facade.isVerifying()) this.facade.verifyFile(file);
  }

  protected lookup(): void {
    if (this.isDocumentIdValid() && !this.facade.isVerifying()) this.facade.lookup(this.documentId().trim());
  }
}
