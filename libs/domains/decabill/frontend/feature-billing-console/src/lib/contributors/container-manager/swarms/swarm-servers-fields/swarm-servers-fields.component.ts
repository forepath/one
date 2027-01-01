import { booleanAttribute, ChangeDetectionStrategy, Component, computed, input, model } from '@angular/core';
import {
  FpcCheckPickerComponent,
  FpcFormFieldComponent,
  type FpcCheckPickerItem,
} from '@forepath/shared/frontend/ui-components';

import { reasonLabels, serverName } from '../container-swarms.labels';
import type { SwarmNodeAssignment, SwarmOptions, SwarmServerOption } from '../container-swarms.types';

/** Servers that can become part of a swarm in the given network. */
export function eligibleServers(options: SwarmOptions | null, networkId: string): SwarmServerOption[] {
  return (options?.servers ?? []).filter(
    (server) => server.swarmId === null && (options?.canAddMembers || server.networkIds.includes(networkId)),
  );
}

export function toAssignments(
  options: SwarmOptions | null,
  selected: readonly string[],
  managers: readonly string[],
): SwarmNodeAssignment[] {
  return (options?.servers ?? [])
    .filter(({ itemId }) => selected.includes(itemId))
    .map(({ subscriptionId, itemId }) => ({
      subscriptionId,
      itemId,
      role: managers.includes(itemId) ? 'manager' : 'worker',
    }));
}

/** Picks servers (item ids) and which of them are managers. */
@Component({
  selector: 'framework-swarm-servers-fields',
  standalone: true,
  imports: [FpcCheckPickerComponent, FpcFormFieldComponent],
  templateUrl: './swarm-servers-fields.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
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
    servers: $localize`:@@featureContainerSwarm-servers:Servers`,
    managers: $localize`:@@featureContainerSwarm-managers:Managers`,
    searchServers: $localize`:@@featureContainerSwarm-searchServers:Search servers`,
    noServers: $localize`:@@featureContainerSwarm-noServers:No server is left that could join.`,
    managersHint: $localize`:@@featureContainerSwarm-managersHint:Managers control the swarm; one, three or five are recommended.`,
    managerMissing: $localize`:@@featureContainerSwarm-managerMissing:The swarm starts once it has a manager.`,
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
