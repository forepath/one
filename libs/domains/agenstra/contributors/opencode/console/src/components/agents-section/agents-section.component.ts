import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { FpcFormControlComponent } from '@forepath/shared/frontend/ui-components';

import { AGENT_MODES } from '../../constants/editor.constants';
import { agentConfigAgentModeLabel, agentConfigDefaultOptionLabel } from '../../labels/configuration-options.labels';
import { DraftStore } from '../configuration-editor/draft.store';
import { EntriesStore } from '../configuration-editor/entries.store';
import { ConfigurationMapListComponent } from '../configuration-map-list/configuration-map-list.component';
import { LockHeadingComponent } from '../lock-heading/lock-heading.component';
import { ProviderModelSelectComponent } from '../provider-model-select/provider-model-select.component';
import { ProvidersStore } from '../providers-section/providers.store';
import { SettingsRowComponent } from '../settings-row/settings-row.component';

/** Agents of the configuration. */
@Component({
  selector: 'opencode-agents-section',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'agent-config-editor__section' },
  imports: [
    ConfigurationMapListComponent,
    FormsModule,
    FpcFormControlComponent,
    LockHeadingComponent,
    ProviderModelSelectComponent,
    SettingsRowComponent,
  ],
  templateUrl: './agents-section.component.html',
})
export class AgentsSectionComponent {
  protected readonly draft = inject(DraftStore);
  protected readonly entries = inject(EntriesStore);
  protected readonly providers = inject(ProvidersStore);
  protected readonly agentEntries = computed(() => this.entries.mapEntries('agents', '/agents'));
  protected readonly agentModes = AGENT_MODES;
  protected readonly defaultOptionLabel = agentConfigDefaultOptionLabel();
  protected readonly agentModeLabel = agentConfigAgentModeLabel;
}
