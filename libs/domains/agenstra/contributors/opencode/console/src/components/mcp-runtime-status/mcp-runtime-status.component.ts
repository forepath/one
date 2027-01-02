import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  FpcAlertComponent,
  FpcButtonComponent,
  FpcFormControlComponent,
} from '@forepath/shared/frontend/ui-components';

import { mcpApplyingLabel, mcpStatusLabel } from '../../labels/mcp-status.labels';
import { McpRuntimeStore } from '../mcp-runtime/mcp-runtime.store';
import { SettingsRowComponent } from '../settings-row/settings-row.component';

/** How a running MCP server is doing, and the end of the sign-in to it. */
@Component({
  selector: 'opencode-mcp-runtime-status',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'agent-config-editor__section' },
  imports: [FormsModule, FpcAlertComponent, FpcButtonComponent, FpcFormControlComponent, SettingsRowComponent],
  templateUrl: './mcp-runtime-status.component.html',
})
export class McpRuntimeStatusComponent {
  readonly entryKey = input.required<string>();
  protected readonly runtime = inject(McpRuntimeStore);
  protected readonly statusLabel = mcpStatusLabel;
  protected readonly applyingLabel = mcpApplyingLabel();
}
