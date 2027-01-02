import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { EGRESS_NETWORK_PROTOCOLS } from '@forepath/agenstra/shared/util-opencode-config';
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

/** Exceptions for traffic that is not web traffic. */
@Component({
  selector: 'opencode-network-rules',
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
  templateUrl: './network-rules.component.html',
})
export class NetworkRulesComponent {
  protected readonly draft = inject(DraftStore);
  protected readonly lists = inject(ListsStore);
  protected readonly policy = inject(SecurityPolicyStore);
  protected readonly protocols = EGRESS_NETWORK_PROTOCOLS;
}
