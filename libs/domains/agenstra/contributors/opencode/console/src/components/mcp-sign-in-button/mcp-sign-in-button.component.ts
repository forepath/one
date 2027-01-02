import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { FpcButtonComponent } from '@forepath/shared/frontend/ui-components';

import { mcpApplyingLabel } from '../../labels/mcp-status.labels';
import { McpRuntimeStore } from '../mcp-runtime/mcp-runtime.store';

/** Starts the sign-in to an MCP server. */
@Component({
  selector: 'opencode-mcp-sign-in-button',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FpcButtonComponent],
  templateUrl: './mcp-sign-in-button.component.html',
})
export class McpSignInButtonComponent {
  readonly entryKey = input.required<string>();
  protected readonly runtime = inject(McpRuntimeStore);
  protected readonly title = computed(() => {
    if (this.runtime.mcpAuthConnected(this.entryKey())) {
      return $localize`:@@opencode-mcpAuthConnected:Connected, no authentication needed`;
    }

    return this.runtime.mcpConfigApplying() ? mcpApplyingLabel() : $localize`:@@opencode-mcpAuthStart:Authenticate`;
  });
}
