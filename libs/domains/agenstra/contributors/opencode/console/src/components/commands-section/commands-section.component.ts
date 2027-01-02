import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  ReferenceComboboxComponent,
  type ReferenceComboboxLoader,
  type ReferenceComboboxOption,
} from '@forepath/agenstra/frontend/ui-reference-combobox';
import { FpcFormControlComponent } from '@forepath/shared/frontend/ui-components';
import { map } from 'rxjs';

import { toAgentOption } from '../../labels/agent-options.labels';
import { ConfigurationFacade } from '../../state/configuration/configuration.facade';
import { DraftStore } from '../configuration-editor/draft.store';
import { EditorContextStore } from '../configuration-editor/editor-context.store';
import { EntriesStore } from '../configuration-editor/entries.store';
import { ConfigurationMapListComponent } from '../configuration-map-list/configuration-map-list.component';
import { LockHeadingComponent } from '../lock-heading/lock-heading.component';
import { ProviderModelSelectComponent } from '../provider-model-select/provider-model-select.component';
import { ProvidersStore } from '../providers-section/providers.store';
import { SettingsRowComponent } from '../settings-row/settings-row.component';

/** Commands for the chat. */
@Component({
  selector: 'opencode-commands-section',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'agent-config-editor__section' },
  imports: [
    ConfigurationMapListComponent,
    FormsModule,
    FpcFormControlComponent,
    LockHeadingComponent,
    ProviderModelSelectComponent,
    ReferenceComboboxComponent,
    SettingsRowComponent,
  ],
  templateUrl: './commands-section.component.html',
})
export class CommandsSectionComponent {
  protected readonly context = inject(EditorContextStore);
  protected readonly draft = inject(DraftStore);
  protected readonly entries = inject(EntriesStore);
  protected readonly providers = inject(ProvidersStore);
  private readonly facade = inject(ConfigurationFacade);
  protected readonly commandEntries = computed(() => this.entries.mapEntries('commands', '/commands'));
  protected readonly agentOptions = computed<ReferenceComboboxOption[]>(() =>
    this.entries
      .mapEntries('agents', '/agents')
      .filter((entry) => !entry.deleted)
      .map((entry) => ({
        value: entry.key,
        detail: $localize`:@@opencode-commandAgentFromConfig:Defined in this configuration`,
      })),
  );
  /** The agents that run in an environment. The other levels have none. */
  protected readonly agentLoader = computed<ReferenceComboboxLoader | null>(() => {
    const clientId = this.context.clientId();
    const agentId = this.context.agentId();

    if (this.context.layer() !== 'agent' || !clientId || !agentId) return null;

    return () =>
      this.facade.listAgents(clientId, agentId).pipe(map((agents) => agents.map((agent) => toAgentOption(agent))));
  });
}
