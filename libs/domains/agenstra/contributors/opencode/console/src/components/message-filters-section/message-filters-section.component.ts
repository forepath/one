import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MESSAGE_FILTER_ACTIONS, MESSAGE_FILTER_DIRECTIONS } from '@forepath/agenstra/shared/util-opencode-config';
import {
  FpcBadgeComponent,
  FpcButtonComponent,
  FpcEmptyStateComponent,
  FpcFormControlComponent,
  FpcListComponent,
  FpcListItemComponent,
} from '@forepath/shared/frontend/ui-components';

import { DraftStore } from '../configuration-editor/draft.store';
import { ListsStore } from '../configuration-editor/lists.store';
import { SecurityPolicyStore } from '../egress-section/security-policy.store';
import { LockHeadingComponent } from '../lock-heading/lock-heading.component';
import { SettingsRowComponent } from '../settings-row/settings-row.component';

/** Rules for messages, with what the levels above say, and a way to try them. */
@Component({
  selector: 'opencode-message-filters-section',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'agent-config-editor__section' },
  imports: [
    FormsModule,
    FpcBadgeComponent,
    FpcButtonComponent,
    FpcEmptyStateComponent,
    FpcFormControlComponent,
    FpcListComponent,
    FpcListItemComponent,
    LockHeadingComponent,
    SettingsRowComponent,
  ],
  templateUrl: './message-filters-section.component.html',
})
export class MessageFiltersSectionComponent {
  protected readonly draft = inject(DraftStore);
  protected readonly lists = inject(ListsStore);
  protected readonly policy = inject(SecurityPolicyStore);
  protected readonly directions = MESSAGE_FILTER_DIRECTIONS;
  protected readonly actions = MESSAGE_FILTER_ACTIONS;
}
