import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import type { PageTabSubject } from '@forepath/decabill/frontend/util-contributor-host';

import { ContributorTabComponent } from '../../service-detail-page/contributor-tab/contributor-tab.component';
import { CONTRIBUTOR_PAGE_TABS } from '../contributor-ui.types';

/** A tab that one contributor adds to the detail page of another one. */
@Component({
  selector: 'framework-contributor-page-tab',
  imports: [ContributorTabComponent],
  templateUrl: './contributor-page-tab.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex-grow-1 min-h-0 d-flex flex-column' },
})
export class ContributorPageTabComponent {
  private readonly tabs = inject(CONTRIBUTOR_PAGE_TABS);

  readonly pageId = input.required<string>();
  readonly tabId = input.required<string>();
  readonly recordId = input.required<string>();
  readonly adminMode = input(false);
  readonly subject = input<PageTabSubject>({});

  readonly tab = computed(() => this.tabs[this.pageId()]?.find(({ id }) => id === this.tabId()));
  readonly tabInputs = computed<Record<string, unknown>>(() => {
    const record = { recordId: this.recordId(), adminMode: this.adminMode() };

    return this.tab()?.toInputs?.({ ...record, ...this.subject() }) ?? record;
  });
}
