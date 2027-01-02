import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { CUSTOM_MCP_ALLOW_DENY_TOKEN } from '@forepath/agenstra/shared/util-opencode-mcp-servers';
import {
  FpcButtonComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcInputGroupComponent,
} from '@forepath/shared/frontend/ui-components';

import { CatalogTypeaheadComponent } from '../catalog-typeahead/catalog-typeahead.component';
import { McpSearchStore } from '../catalog-typeahead/mcp-search.store';
import { AllowDenyStore } from '../configuration-editor/allow-deny.store';
import { DraftStore } from '../configuration-editor/draft.store';
import { EditorContextStore } from '../configuration-editor/editor-context.store';
import { EntriesStore } from '../configuration-editor/entries.store';
import { LocksStore } from '../configuration-editor/locks.store';
import { ValuesStore } from '../configuration-editor/values.store';
import { ConfigurationMapListComponent } from '../configuration-map-list/configuration-map-list.component';
import { LockHeadingComponent } from '../lock-heading/lock-heading.component';
import { McpEntryComponent } from '../mcp-entry/mcp-entry.component';
import { McpSignInButtonComponent } from '../mcp-sign-in-button/mcp-sign-in-button.component';
import { SettingsRowComponent } from '../settings-row/settings-row.component';

import { McpServersStore } from './mcp-servers.store';

/** MCP servers and which of them may be used. */
@Component({
  selector: 'opencode-mcp-section',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'agent-config-editor__section' },
  imports: [
    CatalogTypeaheadComponent,
    ConfigurationMapListComponent,
    FormsModule,
    FpcButtonComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcInputGroupComponent,
    LockHeadingComponent,
    McpEntryComponent,
    McpSignInButtonComponent,
    SettingsRowComponent,
  ],
  templateUrl: './mcp-section.component.html',
})
export class McpSectionComponent {
  protected readonly context = inject(EditorContextStore);
  protected readonly draft = inject(DraftStore);
  protected readonly allowDeny = inject(AllowDenyStore);
  protected readonly values = inject(ValuesStore);
  protected readonly locks = inject(LocksStore);
  protected readonly entries = inject(EntriesStore);
  protected readonly servers = inject(McpServersStore);
  protected readonly mcpSearch = inject(McpSearchStore);
  protected readonly customToken = CUSTOM_MCP_ALLOW_DENY_TOKEN;

  protected toggleCustomServer(): void {
    const closed = !this.servers.isCustomMcpMode();

    this.servers.toggleCustomMcpMode();

    if (closed && this.servers.isCustomMcpMode()) this.mcpSearch.clear('servers');
  }
}
