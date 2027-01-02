import {
  Directive,
  inject,
  input,
  inputBinding,
  type OnInit,
  ViewContainerRef,
  type WritableSignal,
} from '@angular/core';

import { LINKED_DOCUMENTS } from '../constants/document-fields.tokens';

/**
 * The documents of a record, with a way to link more:
 * `<ng-container decabillLinkedDocuments linkType="customer_profile" [targetId]="id" />`.
 */
@Directive({ selector: 'ng-container[decabillLinkedDocuments]' })
export class LinkedDocumentsDirective implements OnInit {
  private readonly component = inject(LINKED_DOCUMENTS);
  private readonly container = inject(ViewContainerRef);

  /** Kind of record, as the documents name it. */
  readonly linkType = input.required<string>();
  readonly targetId = input.required<string>();
  /** Dialog around the list. It closes while a document is opened. */
  readonly hostModalOpen = input<WritableSignal<boolean> | null>(null);
  /** The list lies in a dialog, so its own dialogs open above that one. */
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
