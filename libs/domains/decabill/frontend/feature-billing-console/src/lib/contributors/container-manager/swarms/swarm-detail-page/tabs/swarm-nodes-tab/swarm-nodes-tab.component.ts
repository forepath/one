import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal } from '@angular/core';
import { Router } from '@angular/router';
import {
  FpcButtonComponent,
  FpcConfirmDialogComponent,
  FpcDataTableComponent,
  FpcEmptyStateComponent,
  type FpcMenuItem,
  type FpcTableColumn,
} from '@forepath/shared/frontend/ui-components';

import { CONTAINER_MANAGER_TAB_ID } from '../../../../container-manager.constants';
import { isDemoting, nodeState, roleLabels, serverName } from '../../../container-swarms.labels';
import { ContainerSwarmsService } from '../../../container-swarms.service';
import type { SwarmDetail, SwarmNode } from '../../../container-swarms.types';
import { SwarmActionRunner } from '../../../swarm-action-runner';
import { SwarmLocalDataDialogComponent } from '../../../swarm-local-data-dialog/swarm-local-data-dialog.component';
import { askNodeAction, nodeMenu, type NodeAction, type NodeQuestion } from '../../../swarm-node-actions';
import { SwarmNodesModalComponent } from '../../../swarm-nodes-modal/swarm-nodes-modal.component';

/** Servers of a swarm with their role and state; servers are added and removed here. */
@Component({
  host: { class: 'd-flex flex-column flex-grow-1 min-h-0' },
  selector: 'framework-swarm-nodes-tab',
  standalone: true,
  imports: [
    FpcButtonComponent,
    FpcConfirmDialogComponent,
    FpcDataTableComponent,
    FpcEmptyStateComponent,
    SwarmLocalDataDialogComponent,
    SwarmNodesModalComponent,
  ],
  providers: [SwarmActionRunner],
  templateUrl: './swarm-nodes-tab.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
})
export class SwarmNodesTabComponent {
  private readonly service = inject(ContainerSwarmsService);
  private readonly actions = inject(SwarmActionRunner);
  private readonly router = inject(Router);

  readonly swarm = input.required<SwarmDetail>();
  readonly adminMode = input(false);
  readonly editable = input(true);
  readonly changed = output<void>();

  readonly busy = this.actions.busy;
  readonly addOpen = signal(false);
  readonly question = signal<(NodeQuestion & { node: SwarmNode }) | null>(null);
  readonly questionOpen = signal(false);
  readonly nodes = computed(() => this.swarm().nodes);

  readonly t = {
    title: $localize`:@@featureContainerSwarm-servers:Servers`,
    add: $localize`:@@featureContainerSwarm-addServers:Add servers`,
    empty: $localize`:@@featureContainerSwarm-noNodes:No servers yet.`,
    open: $localize`:@@featureContainerSwarm-openServer:Open server`,
    demoting: $localize`:@@featureContainerSwarm-demoting:still a manager`,
    leader: $localize`:@@featureContainerSwarm-leader:leader`,
    active: $localize`:@@featureContainerSwarm-availabilityActive:Takes containers`,
    drain: $localize`:@@featureContainerSwarm-availabilityDrain:Drained`,
  };
  private readonly roles = roleLabels();

  readonly columns: FpcTableColumn<SwarmNode>[] = [
    { id: 'state', label: $localize`:@@featureContainerSwarm-colState:State`, type: 'state', state: nodeState },
    {
      id: 'name',
      label: $localize`:@@featureContainerSwarm-colServer:Server`,
      value: serverName,
      required: true,
    },
    {
      id: 'role',
      label: $localize`:@@featureContainerSwarm-colRole:Role`,
      value: (node) => this.role(node),
    },
    {
      id: 'availability',
      label: $localize`:@@featureContainerSwarm-colAvailability:Availability`,
      value: ({ availability }) => this.t[availability],
      priority: 2,
    },
    {
      id: 'tasks',
      label: $localize`:@@featureContainerSwarm-colTasks:Containers`,
      value: ({ taskCount }) => taskCount,
      align: 'end',
      priority: 2,
    },
    {
      id: 'address',
      label: $localize`:@@featureContainerSwarm-colAddress:Address`,
      value: ({ address }) => address ?? '-',
      mono: true,
      priority: 3,
    },
    {
      id: 'error',
      label: $localize`:@@featureContainerSwarm-colError:Error`,
      value: ({ error }) => error ?? '',
      priority: 3,
    },
  ];
  readonly rowMenu = (node: SwarmNode): FpcMenuItem[] => [
    { id: 'open', label: this.t.open, icon: 'box-arrow-up-right' },
    ...(this.editable() ? nodeMenu(node, this.swarm()) : []),
  ];

  private role(node: SwarmNode): string {
    const note = isDemoting(node) ? this.t.demoting : node.leader ? this.t.leader : null;

    return note ? `${this.roles[node.role]} (${note})` : this.roles[node.role];
  }

  openServer({ subscriptionId, itemId }: SwarmNode): void {
    void this.router.navigate([
      this.adminMode() ? '/administration/subscriptions' : '/subscriptions',
      subscriptionId,
      'services',
      itemId,
      CONTAINER_MANAGER_TAB_ID,
    ]);
  }

  onRowAction(node: SwarmNode, action: string): void {
    if (action === 'open') {
      this.openServer(node);

      return;
    }

    const question = askNodeAction(node, action as NodeAction, this.swarm());

    if (question) {
      this.question.set({ ...question, node });
      this.questionOpen.set(true);
    } else {
      this.run(node, action as NodeAction);
    }
  }

  confirm(): void {
    const question = this.question();

    if (question) this.run(question.node, question.action);
  }

  private run(node: SwarmNode, action: NodeAction): void {
    this.actions.runConfirmed(
      (confirm) => this.service.nodeAction(this.swarm().id, node.id, action, this.adminMode(), confirm),
      { done: () => this.changed.emit() },
    );
  }
}
