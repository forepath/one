import { Directive, inject, input, inputBinding, type OnInit, ViewContainerRef } from '@angular/core';

import { REFERENCE_SUMMARY } from '../constants/profile-fields.tokens';

/**
 * The references printed on a document, or nothing:
 * `<ng-container decabillReferenceSummary [references]="invoice.customerReferences" />`.
 */
@Directive({ selector: 'ng-container[decabillReferenceSummary]' })
export class ReferenceSummaryDirective<References> implements OnInit {
  private readonly component = inject(REFERENCE_SUMMARY);
  private readonly container = inject(ViewContainerRef);

  readonly references = input.required<References | null | undefined>();
  readonly heading = input<string | null>(null);

  ngOnInit(): void {
    this.container.createComponent(this.component, {
      bindings: [inputBinding('references', this.references), inputBinding('heading', this.heading)],
    });
  }
}
