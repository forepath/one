import { CommonModule } from '@angular/common';
import { Component, signal, viewChild, ChangeDetectionStrategy } from '@angular/core';
import { AgentConfigEditorComponent } from '@forepath/agenstra/frontend/feature-agent-config';
import { FpcButtonComponent, FpcModalComponent, FpcPageHeaderComponent } from '@forepath/shared/frontend/ui-components';

import { LayerFileIdeComponent } from '../layer-file-ide/layer-file-ide.component';

@Component({
  selector: 'framework-agent-config-admin',
  standalone: true,
  imports: [
    CommonModule,
    FpcButtonComponent,
    FpcPageHeaderComponent,
    FpcModalComponent,
    AgentConfigEditorComponent,
    LayerFileIdeComponent,
  ],
  templateUrl: './opencode-config-admin.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './opencode-config-admin.component.scss',
})
export class AgentConfigAdminComponent {
  readonly editor = viewChild(AgentConfigEditorComponent);

  readonly pageTitle = $localize`:@@featureAgentConsole-agentConfigTitle:Agent configuration`;
  readonly modeToggleFallback = $localize`:@@featureAgentConfig-switchToRaw:Switch to raw JSON`;
  readonly layerFileOpen = signal(false);
  readonly layerFilePath = signal<string | null>(null);

  onSave(): void {
    this.editor()?.onSave();
  }

  onToggleMode(): void {
    this.editor()?.toggleMode();
  }

  onEditPathFile(path: string): void {
    const trimmed = path.trim();

    if (!trimmed) {
      return;
    }

    this.layerFilePath.set(trimmed);
    this.layerFileOpen.set(true);
  }

  closeLayerFile(): void {
    this.layerFileOpen.set(false);
    this.layerFilePath.set(null);
  }
}
