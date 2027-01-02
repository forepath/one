import { ChangeDetectionStrategy, Component, effect, input, model, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  FpcButtonComponent,
  FpcFormCheckComponent,
  FpcItemCardComponent,
  FpcModalComponent,
  FpcModalFooterDirective,
} from '@forepath/shared/frontend/ui-components';

import type { ContainerManagerComposeDeployOptions } from '../../types/container-manager.types';

/** Asks how a compose project is deployed again. */
@Component({
  selector: 'decabill-container-redeploy-modal',
  imports: [
    FormsModule,
    FpcButtonComponent,
    FpcFormCheckComponent,
    FpcItemCardComponent,
    FpcModalComponent,
    FpcModalFooterDirective,
  ],
  templateUrl: './redeploy-modal.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RedeployModalComponent {
  readonly open = model(false);
  readonly name = input('');
  readonly confirmed = output<ContainerManagerComposeDeployOptions>();

  protected readonly title = $localize`:@@container-manager-redeploy:Redeploy`;
  protected readonly pull = signal(false);
  protected readonly renewVolumes = signal(false);

  constructor() {
    // The options start unset every time.
    effect(() => {
      if (!this.open()) return;

      this.pull.set(false);
      this.renewVolumes.set(false);
    });
  }

  protected submit(): void {
    this.confirmed.emit({ pull: this.pull(), renewVolumes: this.renewVolumes() });
  }
}
