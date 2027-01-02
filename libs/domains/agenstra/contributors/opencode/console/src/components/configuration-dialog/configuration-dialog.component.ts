import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';
import type { AssistantConfigurationDialog } from '@forepath/agenstra/frontend/util-contributor-host';
import { FpcModalComponent } from '@forepath/shared/frontend/ui-components';
import {
  hideModal,
  type ModalSwapState,
  restoreUnderlyingModal,
  swapToOverlayModal,
} from '@forepath/shared/frontend/util-modal-flow';

import { ConfigurationEditorComponent } from '../configuration-editor/configuration-editor.component';
import { LayerFileEditorComponent } from '../layer-file-editor/layer-file-editor.component';

/** Configuration of a workspace or an environment, and the files of the workspace on top of it. */
@Component({
  selector: 'opencode-configuration-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ConfigurationEditorComponent, FpcModalComponent, LayerFileEditorComponent],
  templateUrl: './configuration-dialog.component.html',
})
export class ConfigurationDialogComponent implements AssistantConfigurationDialog {
  readonly clientId = input.required<string>();
  readonly agentId = input<string | null>(null);

  readonly closed = output<void>();
  readonly fileOpened = output<string>();

  readonly configurationOpen = signal(true);
  readonly fileOpen = signal(false);
  readonly filePath = signal<string | null>(null);

  protected readonly layer = computed(() => (this.agentId() ? 'agent' : 'workspace'));
  protected readonly title = computed(() =>
    this.agentId()
      ? $localize`:@@opencode-environmentTitle:Environment agent configuration`
      : $localize`:@@opencode-workspaceTitle:Workspace agent configuration`,
  );

  /** The configuration waits behind the file as long as that is open. */
  private readonly swapState: ModalSwapState = { suspended: false };

  closeConfiguration(): void {
    if (this.swapState.suspended) return;

    this.configurationOpen.set(false);
    this.closed.emit();
  }

  /** Files of an environment exist in its container, those of the workspace only in the configuration. */
  openFile(path: string): void {
    const wantedPath = path.trim();

    if (!wantedPath) return;

    if (this.agentId()) {
      this.configurationOpen.set(false);
      this.fileOpened.emit(wantedPath);

      return;
    }

    this.filePath.set(wantedPath);
    swapToOverlayModal({
      underlyingOpen: this.configurationOpen,
      overlayOpen: this.fileOpen,
      swapState: this.swapState,
    });
  }

  closeFile(): void {
    hideModal(this.fileOpen);
    this.filePath.set(null);
    restoreUnderlyingModal({ underlyingOpen: this.configurationOpen, swapState: this.swapState });
  }
}
