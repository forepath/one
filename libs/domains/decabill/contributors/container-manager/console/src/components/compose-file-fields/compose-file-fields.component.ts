import { ChangeDetectionStrategy, Component, computed, input, model } from '@angular/core';
import { CodeEditorDirective } from '@forepath/decabill/frontend/util-contributor-host';
import { FpcButtonComponent, FpcFormFieldComponent } from '@forepath/shared/frontend/ui-components';

import { maskEnvValues } from '../../utils/env-mask.utils';

/** Compose file and `.env` editors (compose projects of a server, stacks of a swarm). */
@Component({
  selector: 'decabill-compose-file-fields',
  imports: [FpcButtonComponent, FpcFormFieldComponent, CodeEditorDirective],
  templateUrl: './compose-file-fields.component.html',
  styleUrl: './compose-file-fields.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ComposeFileFieldsComponent {
  readonly yaml = model('');
  readonly env = model('');
  /** Values of the `.env` stay masked until revealed (keys and comments stay readable). */
  readonly envRevealed = model(false);
  readonly readOnly = input(false);
  readonly testIdPrefix = input('container-manager-compose');

  readonly showEnvLabel = $localize`:@@container-manager-showEnv:Show values`;
  readonly envHint = $localize`:@@container-manager-envFileHint:Variables for the compose file. Stored encrypted; empty removes the file.`;
  readonly noEnvText = $localize`:@@container-manager-noEnv:No .env file`;
  readonly maskedEnv = computed(() => maskEnvValues(this.env()));
}
