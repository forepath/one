import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { FpcFormControlComponent } from '@forepath/shared/frontend/ui-components';

import type { ConfigMapEntryView } from '../../types/editor.types';
import { EntriesStore } from '../configuration-editor/entries.store';
import { SecretsStore } from '../configuration-editor/secrets.store';
import { McpServersStore } from '../mcp-section/mcp-servers.store';
import { SettingsRowComponent } from '../settings-row/settings-row.component';

/** How a remote server is signed in to with OAuth. */
@Component({
  selector: 'opencode-mcp-oauth-fields',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'agent-config-editor__section' },
  imports: [FormsModule, FpcFormControlComponent, SettingsRowComponent],
  templateUrl: './mcp-oauth-fields.component.html',
})
export class McpOauthFieldsComponent {
  readonly entryKey = input.required<string>();
  readonly entry = input.required<ConfigMapEntryView>();
  protected readonly secrets = inject(SecretsStore);
  protected readonly entries = inject(EntriesStore);
  protected readonly servers = inject(McpServersStore);
}
