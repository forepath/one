import { NgTemplateOutlet } from '@angular/common';
import { Component, input, ChangeDetectionStrategy } from '@angular/core';
import type { DocumentTermsInput } from '@decabill/documents-api';
import { FpcItemCardComponent } from '@forepath/shared/frontend/ui-components';

import { formatDeliveryTermsLabel, formatPaymentTermsLabel } from '../../labels/document-terms.labels';
import { DocumentTermsSummaryLayout } from '../../types/delivery-terms-option.types';

/** Read-only payment / delivery terms for invoice, offer and plan details. Renders nothing when no terms are set. */
@Component({
  selector: 'framework-document-terms-summary',
  standalone: true,
  imports: [NgTemplateOutlet, FpcItemCardComponent],
  templateUrl: './document-terms-summary.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './document-terms-summary.component.scss',
})
export class DocumentTermsSummaryComponent {
  readonly terms = input<DocumentTermsInput | null | undefined>(null);
  readonly layout = input<DocumentTermsSummaryLayout>('card');

  get paymentTermsLabel(): string | undefined {
    return formatPaymentTermsLabel(this.terms()?.paymentDueDays);
  }

  get deliveryTermsLabel(): string | undefined {
    return formatDeliveryTermsLabel({
      deliveryTermsCode: this.terms()?.deliveryTermsCode ?? null,
      deliveryTermsPlace: this.terms()?.deliveryTermsPlace ?? null,
      deliveryTermsText: this.terms()?.deliveryTermsText ?? null,
    });
  }

  get hasTerms(): boolean {
    return Boolean(this.paymentTermsLabel || this.deliveryTermsLabel);
  }
}
