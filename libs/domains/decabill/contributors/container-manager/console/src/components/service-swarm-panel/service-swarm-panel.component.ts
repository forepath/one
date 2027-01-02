import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { CONTAINER_SWARMS_PAGE_ID } from '@decabill/container-manager-api';
import { contributorPageLink } from '@forepath/decabill/frontend/util-contributor-host';
import {
  FpcAlertComponent,
  FpcButtonComponent,
  FpcButtonGroupComponent,
  FpcConfirmDialogComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcItemCardComponent,
  FpcKeyValueDirective,
  FpcKeyValueListComponent,
  FpcModalComponent,
  FpcModalFooterDirective,
  FpcPanelComponent,
  type FpcKeyValueItem,
  type FpcMenuItem,
} from '@forepath/shared/frontend/ui-components';

import { nodeState, roleLabels, swarmStates } from '../../labels/container-swarms.labels';
import { askNodeAction, nodeMenu } from '../../labels/swarm-node-actions.labels';
import { SwarmsFacade } from '../../state/swarms/swarms.facade';
import type { ServiceSwarm, SwarmRole } from '../../types/container-swarms.types';
import type { NodeAction, NodeQuestion } from '../../types/swarm-node-actions.types';
import { SwarmFormModalComponent } from '../swarm-form-modal/swarm-form-modal.component';
import { SwarmActionsStore } from '../swarm-local-data-dialog/swarm-actions.store';
import { SwarmLocalDataDialogComponent } from '../swarm-local-data-dialog/swarm-local-data-dialog.component';

/** Swarm of one server: its role and state, or creating and joining one (same operations as the Swarms page). */
@Component({
  host: { style: 'display: contents' },
  selector: 'decabill-service-swarm-panel',
  imports: [
    FormsModule,
    FpcAlertComponent,
    FpcButtonComponent,
    FpcButtonGroupComponent,
    FpcConfirmDialogComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcItemCardComponent,
    FpcKeyValueDirective,
    FpcKeyValueListComponent,
    FpcModalComponent,
    FpcModalFooterDirective,
    FpcPanelComponent,
    RouterLink,
    SwarmFormModalComponent,
    SwarmLocalDataDialogComponent,
  ],
  providers: [SwarmActionsStore],
  templateUrl: './service-swarm-panel.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ServiceSwarmPanelComponent {
  private readonly facade = inject(SwarmsFacade);
  private readonly actions = inject(SwarmActionsStore);

  readonly subscriptionId = input.required<string>();
  readonly itemId = input.required<string>();
  readonly adminMode = input(false);
  readonly overview = input.required<ServiceSwarm>();
  /** The server is in a swarm that was set up outside of the console. */
  readonly foreign = input(false);
  readonly changed = output<void>();

  readonly t = {
    title: $localize`:@@container-manager-swarm-groupSwarm:Swarm`,
    none: $localize`:@@container-manager-swarm-serverNone:This server is not in a swarm. A swarm spreads the containers of its stacks over several servers.`,
    foreign: $localize`:@@container-manager-swarm-reasonForeign:The server is in a swarm that was set up outside of the console`,
    noneJoinable: $localize`:@@container-manager-swarm-noneJoinable:There is no swarm this server could join`,
    create: $localize`:@@container-manager-swarm-create:Create swarm`,
    join: $localize`:@@container-manager-swarm-join:Join swarm`,
    role: $localize`:@@container-manager-swarm-colRole:Role`,
    details: $localize`:@@container-manager-swarm-details:Details`,
    joinHint: $localize`:@@container-manager-swarm-addHint:Servers join on their own as soon as they are ready.`,
    actions: $localize`:@@container-manager-swarm-actions:Swarm actions`,
    active: $localize`:@@container-manager-swarm-availabilityActive:Takes containers`,
    drain: $localize`:@@container-manager-swarm-availabilityDrain:Drained`,
  };
  readonly roles = roleLabels();
  private readonly states = swarmStates();

  readonly busy = this.actions.busy;
  readonly createOpen = signal(false);
  readonly joinOpen = signal(false);
  readonly question = signal<NodeQuestion | null>(null);
  readonly questionOpen = signal(false);
  readonly joinId = signal('');
  readonly joinRole = signal<SwarmRole>('worker');

  readonly swarmLink = computed(() => [
    ...contributorPageLink(this.adminMode() ? 'admin' : 'customer', CONTAINER_SWARMS_PAGE_ID),
    this.overview().swarm?.id ?? '',
  ]);
  readonly menu = computed((): FpcMenuItem[] => {
    const { swarm, node } = this.overview();

    return swarm && node ? nodeMenu(node, swarm) : [];
  });
  readonly facts = computed((): FpcKeyValueItem[] => {
    const { swarm, node } = this.overview();

    if (!swarm || !node) return [];

    return [
      { key: 'swarm', label: this.t.title },
      {
        key: 'swarmState',
        label: $localize`:@@container-manager-swarm-swarmState:State of the swarm`,
        value: this.states[swarm.state].label,
      },
      {
        key: 'state',
        label: $localize`:@@container-manager-swarm-serverState:State of this server`,
        value: nodeState(node).label,
      },
      { key: 'role', label: this.t.role, value: this.roles[node.role] },
      {
        key: 'availability',
        label: $localize`:@@container-manager-swarm-colAvailability:Availability`,
        value: this.t[node.availability],
      },
      {
        key: 'tasks',
        label: $localize`:@@container-manager-swarm-tasksHere:Containers here`,
        value: node.taskCount,
      },
      {
        key: 'network',
        label: $localize`:@@container-manager-swarm-network:Network`,
        value: swarm.networkName,
      },
      {
        key: 'address',
        label: $localize`:@@container-manager-swarm-colAddress:Address`,
        value: node.address,
        mono: true,
      },
    ];
  });

  openJoin(): void {
    this.joinId.set(this.overview().joinable[0]?.id ?? '');
    this.joinRole.set('worker');
    this.joinOpen.set(true);
  }

  join(): void {
    if (!this.joinId()) return;

    this.actions.run(
      this.facade.addNodes(
        this.joinId(),
        [{ subscriptionId: this.subscriptionId(), itemId: this.itemId(), role: this.joinRole() }],
        this.adminMode(),
      ),
      {
        done: () => {
          this.joinOpen.set(false);
          this.changed.emit();
        },
      },
    );
  }

  act(id: string): void {
    const { swarm, node } = this.overview();

    if (!swarm || !node) return;

    const question = askNodeAction(node, id as NodeAction, swarm);

    if (question) {
      this.question.set(question);
      this.questionOpen.set(true);
    } else {
      this.run(id as NodeAction);
    }
  }

  confirm(): void {
    const question = this.question();

    if (question) this.run(question.action);
  }

  private run(action: NodeAction): void {
    const { swarm, node } = this.overview();

    if (!swarm || !node) return;

    this.actions.runConfirmed(
      (confirm) => this.facade.nodeAction(swarm.id, node.id, action, this.adminMode(), confirm),
      { done: () => this.changed.emit() },
    );
  }
}
