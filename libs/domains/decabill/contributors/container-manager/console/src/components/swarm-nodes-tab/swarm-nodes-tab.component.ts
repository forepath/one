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

import { CONTAINER_MANAGER_TAB_ID } from '../../constants/container-manager.constants';
import { isDemoting, nodeState, roleLabels, serverName } from '../../labels/container-swarms.labels';
import { askNodeAction, nodeMenu } from '../../labels/swarm-node-actions.labels';
import { SwarmsFacade } from '../../state/swarms/swarms.facade';
import type { SwarmDetail, SwarmNode } from '../../types/container-swarms.types';
import type { NodeAction, NodeQuestion } from '../../types/swarm-node-actions.types';
import { SwarmActionsStore } from '../swarm-local-data-dialog/swarm-actions.store';
import { SwarmLocalDataDialogComponent } from '../swarm-local-data-dialog/swarm-local-data-dialog.component';
import { SwarmNodesModalComponent } from '../swarm-nodes-modal/swarm-nodes-modal.component';

/** Servers of a swarm with their role and state; servers are added and removed here. */
@Component({
  host: { class: 'd-flex flex-column flex-grow-1 min-h-0' },
  selector: 'decabill-swarm-nodes-tab',
  imports: [
    FpcButtonComponent,
    FpcConfirmDialogComponent,
    FpcDataTableComponent,
    FpcEmptyStateComponent,
    SwarmLocalDataDialogComponent,
    SwarmNodesModalComponent,
  ],
  providers: [SwarmActionsStore],
  templateUrl: './swarm-nodes-tab.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SwarmNodesTabComponent {
  private readonly facade = inject(SwarmsFacade);
  private readonly actions = inject(SwarmActionsStore);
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
    title: $localize`:@@container-manager-swarm-servers:Servers`,
    add: $localize`:@@container-manager-swarm-addServers:Add servers`,
    empty: $localize`:@@container-manager-swarm-noNodes:No servers yet.`,
    open: $localize`:@@container-manager-swarm-openServer:Open server`,
    demoting: $localize`:@@container-manager-swarm-demoting:still a manager`,
    leader: $localize`:@@container-manager-swarm-leader:leader`,
    active: $localize`:@@container-manager-swarm-availabilityActive:Takes containers`,
    drain: $localize`:@@container-manager-swarm-availabilityDrain:Drained`,
  };
  private readonly roles = roleLabels();

  readonly columns: FpcTableColumn<SwarmNode>[] = [
    { id: 'state', label: $localize`:@@container-manager-swarm-colState:State`, type: 'state', state: nodeState },
    {
      id: 'name',
      label: $localize`:@@container-manager-swarm-colServer:Server`,
      value: serverName,
      required: true,
    },
    {
      id: 'role',
      label: $localize`:@@container-manager-swarm-colRole:Role`,
      value: (node) => this.role(node),
    },
    {
      id: 'availability',
      label: $localize`:@@container-manager-swarm-colAvailability:Availability`,
      value: ({ availability }) => this.t[availability],
      priority: 2,
    },
    {
      id: 'tasks',
      label: $localize`:@@container-manager-swarm-colTasks:Containers`,
      value: ({ taskCount }) => taskCount,
      align: 'end',
      priority: 2,
    },
    {
      id: 'address',
      label: $localize`:@@container-manager-swarm-colAddress:Address`,
      value: ({ address }) => address ?? '-',
      mono: true,
      priority: 3,
    },
    {
      id: 'error',
      label: $localize`:@@container-manager-swarm-colError:Error`,
      value: ({ error }) => error ?? '',
      priority: 3,
    },
  ];
  readonly rowMenu = (node: SwarmNode): FpcMenuItem[] => [
    { id: 'open', label: this.t.open, icon: 'box-arrow-up-right' },
    ...(this.editable() ? nodeMenu(node, this.swarm()) : []),
  ];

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

  private role(node: SwarmNode): string {
    const note = isDemoting(node) ? this.t.demoting : node.leader ? this.t.leader : null;

    return note ? `${this.roles[node.role]} (${note})` : this.roles[node.role];
  }

  private run(node: SwarmNode, action: NodeAction): void {
    this.actions.runConfirmed(
      (confirm) => this.facade.nodeAction(this.swarm().id, node.id, action, this.adminMode(), confirm),
      { done: () => this.changed.emit() },
    );
  }
}
