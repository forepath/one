import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { FpcFormControlComponent } from '@forepath/shared/frontend/ui-components';

import { NETWORK_KEYS, WEBSEARCH_PROVIDERS } from '../../constants/editor.constants';
import { agentConfigDefaultOptionLabel } from '../../labels/configuration-options.labels';
import { isPlainObject, readPath } from '../../utils/config-path.utils';
import { isWebsearchOn } from '../../utils/websearch.utils';
import { DraftStore } from '../configuration-editor/draft.store';
import { SecretsStore } from '../configuration-editor/secrets.store';
import { SettingsRowComponent } from '../settings-row/settings-row.component';

/** Search in the web, and the proxy of an environment. */
@Component({
  selector: 'opencode-websearch-section',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'agent-config-editor__section' },
  imports: [FormsModule, FpcFormControlComponent, SettingsRowComponent],
  templateUrl: './websearch-section.component.html',
})
export class WebsearchSectionComponent {
  protected readonly draft = inject(DraftStore);
  protected readonly secrets = inject(SecretsStore);
  protected readonly networkKeys = NETWORK_KEYS;
  protected readonly searchProviders = WEBSEARCH_PROVIDERS;
  protected readonly defaultOptionLabel = agentConfigDefaultOptionLabel();
  protected readonly websearchEnabled = computed(() => isWebsearchOn(this.draft.getDisplayPath('websearch')));
  protected readonly isWebsearchDirty = computed(
    () =>
      !!this.draft.baselineSnapshot() &&
      isWebsearchOn(readPath(this.draft.baselineConfig(), 'websearch')) !==
        isWebsearchOn(this.draft.getPath('websearch')),
  );

  protected setWebsearchEnabled(enabled: boolean): void {
    if (this.draft.isLocked('/websearch')) return;

    if (!enabled) this.draft.patchPath('websearch', false);
    else if (!isPlainObject(this.draft.getPath('websearch'))) this.draft.patchPath('websearch', { provider: 'exa' });
  }

  protected setWebsearchProvider(provider: string): void {
    if (!this.draft.isLocked('/websearch')) this.draft.patchPath('websearch', { provider });
  }
}
