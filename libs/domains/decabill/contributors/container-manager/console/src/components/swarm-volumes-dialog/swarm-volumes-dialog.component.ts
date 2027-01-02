import { ChangeDetectionStrategy, Component, computed, input, linkedSignal } from '@angular/core';
import type { SwarmStackVolume, SwarmVolumesQuestion } from '@decabill/container-manager-api';

import { SwarmStackVolumesModalComponent } from '../swarm-stack-volumes-modal/swarm-stack-volumes-modal.component';

const NO_VOLUMES: readonly SwarmStackVolume[] = [];

/** Lets other add-ons ask about the volumes of a stack that they deploy. Open while there is a question. */
@Component({
  selector: 'decabill-container-swarm-volumes-dialog',
  imports: [SwarmStackVolumesModalComponent],
  templateUrl: './swarm-volumes-dialog.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SwarmVolumesDialogComponent {
  readonly context = input<SwarmVolumesQuestion | null>(null);

  /** Stays the same while only the error or the progress change, so that the answers are kept. */
  protected readonly volumes = computed(() => this.context()?.volumes ?? NO_VOLUMES);

  /** Still there while the dialog fades out. */
  protected readonly saveLabel = linkedSignal<SwarmVolumesQuestion | null, string>({
    source: this.context,
    computation: (context, previous) => context?.saveLabel ?? previous?.value ?? '',
  });

  protected closeUnlessOpen(isOpen: boolean): void {
    if (!isOpen) this.context()?.close();
  }
}
