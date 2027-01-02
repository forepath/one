import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { FpcFormControlComponent } from '@forepath/shared/frontend/ui-components';

import { MCP_TYPES } from '../../constants/editor.constants';
import type { ConfigMapEntryView } from '../../types/editor.types';
import { AllowDenyStore } from '../configuration-editor/allow-deny.store';
import { DraftStore } from '../configuration-editor/draft.store';
import { EditorContextStore } from '../configuration-editor/editor-context.store';
import { EntriesStore } from '../configuration-editor/entries.store';
import { McpOauthFieldsComponent } from '../mcp-oauth-fields/mcp-oauth-fields.component';
import { McpRuntimeStatusComponent } from '../mcp-runtime-status/mcp-runtime-status.component';
import { McpServersStore } from '../mcp-section/mcp-servers.store';
import { SecretKeysComponent } from '../secret-keys/secret-keys.component';
import { SettingsRowComponent } from '../settings-row/settings-row.component';

/** Settings of one MCP server. */
@Component({
  selector: 'opencode-mcp-entry',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'agent-config-editor__section' },
  imports: [
    FormsModule,
    FpcFormControlComponent,
    McpOauthFieldsComponent,
    McpRuntimeStatusComponent,
    SecretKeysComponent,
    SettingsRowComponent,
  ],
  templateUrl: './mcp-entry.component.html',
})
export class McpEntryComponent {
  readonly entryKey = input.required<string>();
  readonly entry = input.required<ConfigMapEntryView>();
  protected readonly context = inject(EditorContextStore);
  protected readonly draft = inject(DraftStore);
  protected readonly allowDeny = inject(AllowDenyStore);
  protected readonly entries = inject(EntriesStore);
  protected readonly servers = inject(McpServersStore);
  protected readonly types = MCP_TYPES;
}
