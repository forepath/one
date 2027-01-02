import { Directive, inject, input, inputBinding, type OnInit, ViewContainerRef } from '@angular/core';

import { PAGE_TABS } from '../constants/host-services.tokens';
import type { PageTabSubject } from '../types/page-tab.types';

/**
 * Shows a tab that another contributor adds to this page:
 * `<ng-container decabillPageTab pageId="swarms" [tabId]="tab.id" [recordId]="id()" [adminMode]="adminMode" />`.
 */
@Directive({ selector: 'ng-container[decabillPageTab]' })
export class PageTabDirective implements OnInit {
  private readonly tabs = inject(PAGE_TABS);
  private readonly container = inject(ViewContainerRef);

  readonly pageId = input.required<string>();
  readonly tabId = input.required<string>();
  readonly recordId = input.required<string>();
  readonly adminMode = input(false);
  /** More about the record, for pages whose tabs need it. */
  readonly subject = input<PageTabSubject | null>(null);

  ngOnInit(): void {
    this.container.createComponent(this.tabs.view, {
      bindings: [
        inputBinding('pageId', this.pageId),
        inputBinding('tabId', this.tabId),
        inputBinding('recordId', this.recordId),
        inputBinding('adminMode', this.adminMode),
        ...(this.subject() ? [inputBinding('subject', this.subject)] : []),
      ],
    });
  }
}
