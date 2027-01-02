import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';

import { findComposeRef } from '../../utils/container-resources.utils';
import { ContainerManagerTabStore } from '../container-manager-tab/container-manager-tab.store';

/** Name of a compose project, as a link when it is listed. */
@Component({
  selector: 'decabill-container-compose-link',
  imports: [],
  templateUrl: './compose-link.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ComposeLinkComponent {
  protected readonly tab = inject(ContainerManagerTabStore);

  readonly name = input<string | null | undefined>();

  protected readonly ref = computed(() => findComposeRef(this.tab.resources(), this.name()));
}
