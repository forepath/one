import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  effect,
  inject,
  input,
  model,
  output,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  FpcAlertComponent,
  FpcButtonComponent,
  FpcEmptyStateComponent,
  FpcItemCardComponent,
  FpcModalComponent,
  FpcModalFooterDirective,
} from '@forepath/shared/frontend/ui-components';

import { containersErrorMessage } from '../../labels/container-swarms.labels';
import { SwarmsFacade } from '../../state/swarms/swarms.facade';
import type { SwarmDetail, SwarmOptions } from '../../types/container-swarms.types';
import { toAssignments } from '../../utils/swarm-servers-fields.utils';
import { SwarmServersFieldsComponent } from '../swarm-servers-fields/swarm-servers-fields.component';

/** Adds servers to a swarm. */
@Component({
  selector: 'decabill-swarm-nodes-modal',
  imports: [
    FpcAlertComponent,
    FpcButtonComponent,
    FpcEmptyStateComponent,
    FpcItemCardComponent,
    FpcModalComponent,
    FpcModalFooterDirective,
    SwarmServersFieldsComponent,
  ],
  templateUrl: './swarm-nodes-modal.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SwarmNodesModalComponent {
  private readonly facade = inject(SwarmsFacade);
  private readonly destroyRef = inject(DestroyRef);

  readonly open = model(false);
  readonly swarm = input.required<SwarmDetail>();
  readonly adminMode = input(false);
  readonly saved = output<SwarmDetail>();

  readonly t = {
    title: $localize`:@@container-manager-swarm-addServers:Add servers`,
    servers: $localize`:@@container-manager-swarm-servers:Servers`,
    add: $localize`:@@container-manager-swarm-add:Add`,
    hint: $localize`:@@container-manager-swarm-addHint:Servers join on their own as soon as they are ready.`,
  };

  readonly options = signal<SwarmOptions | null>(null);
  readonly selected = signal<string[]>([]);
  readonly managers = signal<string[]>([]);
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);

  constructor() {
    effect(() => {
      if (!this.open()) return;

      untracked(() => {
        this.options.set(null);
        this.selected.set([]);
        this.managers.set([]);
        this.error.set(null);
        this.facade
          .options(this.adminMode(), this.swarm().userId)
          .pipe(takeUntilDestroyed(this.destroyRef))
          .subscribe({
            next: (options) => this.options.set(options),
            error: (error: unknown) => this.error.set(containersErrorMessage(error)),
          });
      });
    });
  }

  save(): void {
    if (this.busy() || this.selected().length === 0) return;

    this.busy.set(true);
    this.error.set(null);
    this.facade
      .addNodes(this.swarm().id, toAssignments(this.options(), this.selected(), this.managers()), this.adminMode())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (detail) => {
          this.busy.set(false);
          this.open.set(false);
          this.saved.emit(detail);
        },
        error: (error: unknown) => {
          this.busy.set(false);
          this.error.set(containersErrorMessage(error));
        },
      });
  }
}
