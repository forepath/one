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

import { containersErrorMessage } from '../container-swarms.labels';
import { ContainerSwarmsService } from '../container-swarms.service';
import type { SwarmDetail, SwarmOptions } from '../container-swarms.types';
import { SwarmServersFieldsComponent, toAssignments } from '../swarm-servers-fields/swarm-servers-fields.component';

/** Adds servers to a swarm. */
@Component({
  selector: 'framework-swarm-nodes-modal',
  standalone: true,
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
  changeDetection: ChangeDetectionStrategy.Eager,
})
export class SwarmNodesModalComponent {
  private readonly service = inject(ContainerSwarmsService);
  private readonly destroyRef = inject(DestroyRef);

  readonly open = model(false);
  readonly swarm = input.required<SwarmDetail>();
  readonly adminMode = input(false);
  readonly saved = output<SwarmDetail>();

  readonly t = {
    title: $localize`:@@featureContainerSwarm-addServers:Add servers`,
    servers: $localize`:@@featureContainerSwarm-servers:Servers`,
    add: $localize`:@@featureContainerSwarm-add:Add`,
    hint: $localize`:@@featureContainerSwarm-addHint:Servers join on their own as soon as they are ready.`,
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
        this.service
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
    this.service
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
