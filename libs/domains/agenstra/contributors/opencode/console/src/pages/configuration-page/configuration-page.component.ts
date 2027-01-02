import { ChangeDetectionStrategy, Component, signal, viewChild } from '@angular/core';
import { FpcButtonComponent, FpcModalComponent, FpcPageHeaderComponent } from '@forepath/shared/frontend/ui-components';

import { ConfigurationEditorComponent } from '../../components/configuration-editor/configuration-editor.component';
import { LayerFileEditorComponent } from '../../components/layer-file-editor/layer-file-editor.component';

/** Configuration for all workspaces. */
@Component({
  selector: 'opencode-configuration-page',
  imports: [
    ConfigurationEditorComponent,
    FpcButtonComponent,
    FpcModalComponent,
    FpcPageHeaderComponent,
    LayerFileEditorComponent,
  ],
  templateUrl: './configuration-page.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './configuration-page.component.scss',
})
export class ConfigurationPageComponent {
  readonly editor = viewChild(ConfigurationEditorComponent);

  readonly pageTitle = $localize`:@@opencode-agentConfigTitle:Agent configuration`;
  readonly modeToggleFallback = $localize`:@@opencode-switchToRaw:Switch to raw JSON`;
  readonly fileOpen = signal(false);
  readonly filePath = signal<string | null>(null);

  openFile(path: string): void {
    const wantedPath = path.trim();

    if (!wantedPath) return;

    this.filePath.set(wantedPath);
    this.fileOpen.set(true);
  }

  closeFile(): void {
    this.fileOpen.set(false);
    this.filePath.set(null);
  }
}
