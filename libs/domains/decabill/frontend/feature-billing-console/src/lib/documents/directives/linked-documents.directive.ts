import {
  Directive,
  inject,
  input,
  inputBinding,
  type OnInit,
  ViewContainerRef,
  type WritableSignal,
} from '@angular/core';
import type { DocumentLinkType } from '@decabill/documents-api';
import { LINKED_DOCUMENTS } from '@forepath/decabill/frontend/util-contributor-host';

/**
 * Documents that are linked to a record:
 * `<ng-container frameworkLinkedDocuments linkType="offer" [targetId]="offer.id" />`.
 */
@Directive({ selector: 'ng-container[frameworkLinkedDocuments]' })
export class LinkedDocumentsDirective implements OnInit {
  private readonly component = inject(LINKED_DOCUMENTS);
  private readonly container = inject(ViewContainerRef);

  readonly linkType = input.required<DocumentLinkType>();
  readonly targetId = input.required<string>();
  readonly hostModalOpen = input<WritableSignal<boolean> | null>(null);
  readonly nested = input(true);

  ngOnInit(): void {
    this.container.createComponent(this.component, {
      bindings: [
        inputBinding('linkType', this.linkType),
        inputBinding('targetId', this.targetId),
        inputBinding('hostModalOpen', this.hostModalOpen),
        inputBinding('nested', this.nested),
      ],
    });
  }
}
