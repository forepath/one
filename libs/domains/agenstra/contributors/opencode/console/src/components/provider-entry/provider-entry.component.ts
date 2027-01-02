import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { FpcFormControlComponent } from '@forepath/shared/frontend/ui-components';

import type { ConfigMapEntryView } from '../../types/editor.types';
import { AllowDenyStore } from '../configuration-editor/allow-deny.store';
import { DraftStore } from '../configuration-editor/draft.store';
import { EntriesStore } from '../configuration-editor/entries.store';
import { SecretsStore } from '../configuration-editor/secrets.store';
import { ProvidersStore } from '../providers-section/providers.store';
import { SecretKeysComponent } from '../secret-keys/secret-keys.component';
import { SettingsRowComponent } from '../settings-row/settings-row.component';

/** Credentials and models of one provider. */
@Component({
  selector: 'opencode-provider-entry',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'agent-config-editor__section' },
  imports: [FormsModule, FpcFormControlComponent, SecretKeysComponent, SettingsRowComponent],
  templateUrl: './provider-entry.component.html',
})
export class ProviderEntryComponent {
  readonly entryKey = input.required<string>();
  readonly entry = input.required<ConfigMapEntryView>();
  protected readonly draft = inject(DraftStore);
  protected readonly secrets = inject(SecretsStore);
  protected readonly allowDeny = inject(AllowDenyStore);
  protected readonly entries = inject(EntriesStore);
  protected readonly providers = inject(ProvidersStore);
}
