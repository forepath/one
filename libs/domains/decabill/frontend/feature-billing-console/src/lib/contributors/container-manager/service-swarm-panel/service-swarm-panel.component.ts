import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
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

import { contributorPageLink } from '../../contributor-ui.registry';
import { CONTAINER_SWARMS_PAGE_ID } from '../container-manager.constants';
import { nodeState, roleLabels, swarmStates } from '../swarms/container-swarms.labels';
import { ContainerSwarmsService } from '../swarms/container-swarms.service';
import type { ServiceSwarm, SwarmRole } from '../swarms/container-swarms.types';
import { SwarmActionRunner } from '../swarms/swarm-action-runner';
import { SwarmFormModalComponent } from '../swarms/swarm-form-modal/swarm-form-modal.component';
import { SwarmLocalDataDialogComponent } from '../swarms/swarm-local-data-dialog/swarm-local-data-dialog.component';
import { askNodeAction, nodeMenu, type NodeAction, type NodeQuestion } from '../swarms/swarm-node-actions';

/** Swarm of one server: its role and state, or creating and joining one (same operations as the Swarms page). */
@Component({
  host: { style: 'display: contents' },
  selector: 'framework-service-swarm-panel',
  standalone: true,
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
  providers: [SwarmActionRunner],
  templateUrl: './service-swarm-panel.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
})
export class ServiceSwarmPanelComponent {
  private readonly service = inject(ContainerSwarmsService);
  private readonly actions = inject(SwarmActionRunner);

  readonly subscriptionId = input.required<string>();
  readonly itemId = input.required<string>();
  readonly adminMode = input(false);
  readonly overview = input.required<ServiceSwarm>();
  /** The server is in a swarm that was set up outside of the console. */
  readonly foreign = input(false);
  readonly changed = output<void>();

  readonly t = {
    title: $localize`:@@featureContainerSwarm-groupSwarm:Swarm`,
    none: $localize`:@@featureContainerSwarm-serverNone:This server is not in a swarm. A swarm spreads the containers of its stacks over several servers.`,
    foreign: $localize`:@@featureContainerSwarm-reasonForeign:The server is in a swarm that was set up outside of the console`,
    noneJoinable: $localize`:@@featureContainerSwarm-noneJoinable:There is no swarm this server could join`,
    create: $localize`:@@featureContainerSwarm-create:Create swarm`,
    join: $localize`:@@featureContainerSwarm-join:Join swarm`,
    role: $localize`:@@featureContainerSwarm-colRole:Role`,
    details: $localize`:@@featureContainerSwarm-details:Details`,
    joinHint: $localize`:@@featureContainerSwarm-addHint:Servers join on their own as soon as they are ready.`,
    actions: $localize`:@@featureContainerSwarm-actions:Swarm actions`,
    active: $localize`:@@featureContainerSwarm-availabilityActive:Takes containers`,
    drain: $localize`:@@featureContainerSwarm-availabilityDrain:Drained`,
  };
  readonly roles = roleLabels();
  private readonly states = swarmStates();

  readonly busy = this.actions.busy;
  readonly createOpen = signal(false);
  readonly joinOpen = signal(false);
  readonly question = signal<NodeQuestion | null>(null);
  readonly questionOpen = signal(false);
  joinId = '';
  joinRole: SwarmRole = 'worker';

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
        label: $localize`:@@featureContainerSwarm-swarmState:State of the swarm`,
        value: this.states[swarm.state].label,
      },
      {
        key: 'state',
        label: $localize`:@@featureContainerSwarm-serverState:State of this server`,
        value: nodeState(node).label,
      },
      { key: 'role', label: this.t.role, value: this.roles[node.role] },
      {
        key: 'availability',
        label: $localize`:@@featureContainerSwarm-colAvailability:Availability`,
        value: this.t[node.availability],
      },
      {
        key: 'tasks',
        label: $localize`:@@featureContainerSwarm-tasksHere:Containers here`,
        value: node.taskCount,
      },
      {
        key: 'network',
        label: $localize`:@@featureContainerSwarm-network:Network`,
        value: swarm.networkName,
      },
      {
        key: 'address',
        label: $localize`:@@featureContainerSwarm-colAddress:Address`,
        value: node.address,
        mono: true,
      },
    ];
  });

  openJoin(): void {
    this.joinId = this.overview().joinable[0]?.id ?? '';
    this.joinRole = 'worker';
    this.joinOpen.set(true);
  }

  join(): void {
    if (!this.joinId) return;

    this.actions.run(
      this.service.addNodes(
        this.joinId,
        [{ subscriptionId: this.subscriptionId(), itemId: this.itemId(), role: this.joinRole }],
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
      (confirm) => this.service.nodeAction(swarm.id, node.id, action, this.adminMode(), confirm),
      { done: () => this.changed.emit() },
    );
  }
}
