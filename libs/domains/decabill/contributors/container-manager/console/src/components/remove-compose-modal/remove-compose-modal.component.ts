import { ChangeDetectionStrategy, Component, computed, effect, input, model, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  FpcButtonComponent,
  FpcFormCheckComponent,
  FpcItemCardComponent,
  FpcModalComponent,
  FpcModalFooterDirective,
} from '@forepath/shared/frontend/ui-components';

import type { ContainerManagerComposeProject } from '../../types/container-manager.types';

/** Asks before a compose project is removed, and whether its data goes with it. */
@Component({
  selector: 'decabill-container-remove-compose-modal',
  imports: [
    FormsModule,
    FpcButtonComponent,
    FpcFormCheckComponent,
    FpcItemCardComponent,
    FpcModalComponent,
    FpcModalFooterDirective,
  ],
  templateUrl: './remove-compose-modal.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RemoveComposeModalComponent {
  readonly open = model(false);
  readonly project = input<ContainerManagerComposeProject | null>(null);
  /** Whether the volumes are deleted as well. */
  readonly confirmed = output<boolean>();

  protected readonly title = $localize`:@@container-manager-removeCompose:Remove project`;
  protected readonly withVolumes = signal(false);
  /** Add-on that the project is left over from. */
  protected readonly leftOver = computed(() => {
    const owner = this.project()?.owner;

    return owner?.leftOver ? owner : null;
  });

  constructor() {
    // Never deletes data because of an earlier answer.
    effect(() => {
      if (this.open()) this.withVolumes.set(false);
    });
  }
}
