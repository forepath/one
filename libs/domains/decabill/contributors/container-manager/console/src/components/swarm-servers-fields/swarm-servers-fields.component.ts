import { booleanAttribute, ChangeDetectionStrategy, Component, computed, input, model } from '@angular/core';
import {
  FpcCheckPickerComponent,
  FpcFormFieldComponent,
  type FpcCheckPickerItem,
} from '@forepath/shared/frontend/ui-components';

import { reasonLabels, serverName } from '../../labels/container-swarms.labels';
import type { SwarmOptions } from '../../types/container-swarms.types';
import { eligibleServers } from '../../utils/swarm-servers-fields.utils';

/** Picks servers (item ids) and which of them are managers. */
@Component({
  selector: 'decabill-swarm-servers-fields',
  imports: [FpcCheckPickerComponent, FpcFormFieldComponent],
  templateUrl: './swarm-servers-fields.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SwarmServersFieldsComponent {
  readonly options = input<SwarmOptions | null>(null);
  readonly networkId = input('');
  /** The first server of a new swarm becomes its manager. */
  readonly needsManager = input(false, { transform: booleanAttribute });
  readonly disabled = input(false, { transform: booleanAttribute });
  readonly selected = model<string[]>([]);
  readonly managers = model<string[]>([]);

  private readonly reasons = reasonLabels();
  readonly t = {
    servers: $localize`:@@container-manager-swarm-servers:Servers`,
    managers: $localize`:@@container-manager-swarm-managers:Managers`,
    searchServers: $localize`:@@container-manager-swarm-searchServers:Search servers`,
    noServers: $localize`:@@container-manager-swarm-noServers:No server is left that could join.`,
    managersHint: $localize`:@@container-manager-swarm-managersHint:Managers control the swarm; one, three or five are recommended.`,
    managerMissing: $localize`:@@container-manager-swarm-managerMissing:The swarm starts once it has a manager.`,
  };

  readonly serverItems = computed((): FpcCheckPickerItem[] =>
    eligibleServers(this.options(), this.networkId()).map((server) => ({
      id: server.itemId,
      label: serverName(server),
      hint: server.missing.map((reason) => this.reasons[reason]).join(', ') || null,
      code: server.subscriptionNumber,
    })),
  );
  readonly managerItems = computed(() =>
    this.serverItems()
      .filter(({ id }) => this.selected().includes(id))
      .map(({ id, label }) => ({ id, label })),
  );
  readonly managersHint = computed(() =>
    this.needsManager() && this.managers().length === 0 ? this.t.managerMissing : this.t.managersHint,
  );

  selectServers(ids: string[]): void {
    this.selected.set(ids);

    const managers = this.managers().filter((id) => ids.includes(id));

    this.managers.set(managers.length === 0 && this.needsManager() && ids[0] ? [ids[0]] : managers);
  }
}
