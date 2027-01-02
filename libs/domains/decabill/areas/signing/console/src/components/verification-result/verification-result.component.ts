import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { formatBillingDateTime } from '@forepath/decabill/frontend/ui-billing-format';
import { FpcAlertComponent, FpcBadgeComponent } from '@forepath/shared/frontend/ui-components';

import {
  describeLookup,
  describeSignatureKind,
  describeVerificationVerdict,
  VERIFICATION_VERDICT_VARIANTS,
} from '../../labels/document-verification.labels';
import { DocumentVerificationFacade } from '../../state/document-verification/document-verification.facade';

/** What the last check of a file or a document id has shown. */
@Component({
  selector: 'decabill-verification-result',
  imports: [FpcAlertComponent, FpcBadgeComponent],
  templateUrl: './verification-result.component.html',
  styleUrl: './verification-result.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class VerificationResultComponent {
  protected readonly facade = inject(DocumentVerificationFacade);

  protected readonly validLabel = $localize`:@@signing-verify-signatureValid:Valid`;
  protected readonly invalidLabel = $localize`:@@signing-verify-signatureInvalid:Invalid`;
  protected readonly variants = VERIFICATION_VERDICT_VARIANTS;
  protected readonly describeVerdict = describeVerificationVerdict;
  protected readonly describeKind = describeSignatureKind;
  protected readonly describeLookup = describeLookup;
  protected readonly formatDate = formatBillingDateTime;
}
