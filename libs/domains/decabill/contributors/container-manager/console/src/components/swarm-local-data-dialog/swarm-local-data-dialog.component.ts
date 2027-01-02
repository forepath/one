import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { FpcConfirmDialogComponent } from '@forepath/shared/frontend/ui-components';

import { affectedVolumeText } from '../../labels/container-swarm-volumes.labels';

import { SwarmActionsStore } from './swarm-actions.store';

/** Lists the services with local data an action stops (uses the runner of its host component). */
@Component({
  selector: 'decabill-swarm-local-data-dialog',
  imports: [FpcConfirmDialogComponent],
  templateUrl: './swarm-local-data-dialog.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SwarmLocalDataDialogComponent {
  private readonly actions = inject(SwarmActionsStore);

  readonly t = {
    title: $localize`:@@container-manager-swarm-localDataTitle:Services with local data stop`,
    text: $localize`:@@container-manager-swarm-localDataText:The data of these services is on one server and does not move. They do not start on another server, and stay stopped until this server is back and takes containers.`,
    changed: $localize`:@@container-manager-swarm-localDataChanged:The affected services have changed in the meantime. Check the list again.`,
    confirm: $localize`:@@container-manager-swarm-localDataConfirm:Continue anyway`,
  };
  readonly open = computed(() => this.actions.localData() !== null);
  readonly message = computed(() =>
    this.actions.localData()?.changed ? `${this.t.changed} ${this.t.text}` : this.t.text,
  );
  readonly lines = computed(() =>
    (this.actions.localData()?.volumes ?? []).map((volume) => ({ id: volume.id, text: affectedVolumeText(volume) })),
  );

  close(open: boolean): void {
    if (!open) this.actions.localData.set(null);
  }

  confirm(): void {
    const question = this.actions.localData();

    this.actions.localData.set(null);
    question?.confirm();
  }
}
