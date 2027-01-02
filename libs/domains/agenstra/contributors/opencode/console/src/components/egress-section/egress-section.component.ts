import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { EGRESS_MODES } from '@forepath/agenstra/shared/util-opencode-config';
import {
  FpcAlertComponent,
  FpcBadgeComponent,
  FpcFormControlComponent,
  FpcFormTextDirective,
} from '@forepath/shared/frontend/ui-components';

import { egressFlagRows, egressListRows } from '../../labels/egress.labels';
import { DraftStore } from '../configuration-editor/draft.store';
import { EditorContextStore } from '../configuration-editor/editor-context.store';
import { ValuesStore } from '../configuration-editor/values.store';
import { NetworkRulesComponent } from '../network-rules/network-rules.component';
import { SettingsRowComponent } from '../settings-row/settings-row.component';

import { SecurityPolicyStore } from './security-policy.store';

/** Which addresses an environment may reach. */
@Component({
  selector: 'opencode-egress-section',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'agent-config-editor__section' },
  imports: [
    DatePipe,
    FormsModule,
    FpcAlertComponent,
    FpcBadgeComponent,
    FpcFormControlComponent,
    FpcFormTextDirective,
    NetworkRulesComponent,
    SettingsRowComponent,
  ],
  templateUrl: './egress-section.component.html',
})
export class EgressSectionComponent {
  protected readonly context = inject(EditorContextStore);
  protected readonly draft = inject(DraftStore);
  protected readonly values = inject(ValuesStore);
  protected readonly policy = inject(SecurityPolicyStore);
  protected readonly modes = EGRESS_MODES;
  protected readonly flags = egressFlagRows();
  protected readonly destinationLists = egressListRows();
}
