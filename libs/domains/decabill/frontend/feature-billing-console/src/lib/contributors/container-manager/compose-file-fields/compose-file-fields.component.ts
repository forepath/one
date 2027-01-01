import { ChangeDetectionStrategy, Component, computed, input, model } from '@angular/core';
import { FpcButtonComponent, FpcFormFieldComponent } from '@forepath/shared/frontend/ui-components';

import { MonacoEditorWrapperComponent } from '../../../monaco-editor-wrapper/monaco-editor-wrapper.component';
import { maskEnvValues } from '../container-manager-tab/container-manager-tab.utils';

/** Compose file and `.env` editors (compose projects of a server, stacks of a swarm). */
@Component({
  selector: 'framework-compose-file-fields',
  standalone: true,
  imports: [FpcButtonComponent, FpcFormFieldComponent, MonacoEditorWrapperComponent],
  templateUrl: './compose-file-fields.component.html',
  styleUrl: './compose-file-fields.component.scss',
  changeDetection: ChangeDetectionStrategy.Eager,
})
export class ComposeFileFieldsComponent {
  readonly yaml = model('');
  readonly env = model('');
  /** Values of the `.env` stay masked until revealed (keys and comments stay readable). */
  readonly envRevealed = model(false);
  readonly readOnly = input(false);
  readonly testIdPrefix = input('container-manager-compose');

  readonly showEnvLabel = $localize`:@@featureContainerManager-showEnv:Show values`;
  readonly envHint = $localize`:@@featureContainerManager-envFileHint:Variables for the compose file. Stored encrypted; empty removes the file.`;
  readonly noEnvText = $localize`:@@featureContainerManager-noEnv:No .env file`;
  readonly maskedEnv = computed(() => maskEnvValues(this.env()));
}
