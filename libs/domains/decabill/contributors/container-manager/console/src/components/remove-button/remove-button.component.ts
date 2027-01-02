import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { FpcButtonComponent } from '@forepath/shared/frontend/ui-components';

import { ownerTitle } from '../../labels/container-resources.labels';
import type { ContainerManagerOwner, ContainerManagerRemovableType } from '../../types/container-manager.types';
import { ContainerActionsStore } from '../container-manager-tab/container-actions.store';
import { ContainerManagerTabStore } from '../container-manager-tab/container-manager-tab.store';

/** Removes an image, a volume or a network after a question. While something uses it, the button says so. */
@Component({
  selector: 'decabill-container-remove-button',
  imports: [FpcButtonComponent],
  templateUrl: './remove-button.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RemoveButtonComponent {
  protected readonly tab = inject(ContainerManagerTabStore);
  protected readonly actions = inject(ContainerActionsStore);

  readonly type = input.required<ContainerManagerRemovableType>();
  readonly id = input.required<string>();
  readonly name = input.required<string>();
  readonly inUse = input(false);
  readonly owner = input<ContainerManagerOwner | null | undefined>(null);

  protected readonly removeLabel = $localize`:@@container-manager-remove:Remove`;
  protected readonly title = computed(() => {
    const owner = this.owner();

    if (owner) return ownerTitle(owner);

    return this.inUse()
      ? $localize`:@@container-manager-inUseHint:In use by containers: remove or recreate them first`
      : this.removeLabel;
  });
}
