import {
  ChangeDetectionStrategy,
  Component,
  computed,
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
import { FormsModule } from '@angular/forms';
import {
  FpcAlertComponent,
  FpcButtonComponent,
  FpcEmptyStateComponent,
  FpcFormCheckComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcItemCardComponent,
  FpcModalComponent,
  FpcModalFooterDirective,
} from '@forepath/shared/frontend/ui-components';
import type { Subscription } from 'rxjs';

import { containersErrorMessage, recoveryRefusalText } from '../../container-swarms.labels';
import { ContainerSwarmsService } from '../../container-swarms.service';
import type { SwarmRecovery } from '../../container-swarms.types';
import { SwarmActionRunner } from '../../swarm-action-runner';

/** Starts a swarm again whose managers lost their majority. The servers are asked each time the dialog opens. */
@Component({
  selector: 'framework-swarm-recovery-modal',
  standalone: true,
  imports: [
    FormsModule,
    FpcAlertComponent,
    FpcButtonComponent,
    FpcEmptyStateComponent,
    FpcFormCheckComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcItemCardComponent,
    FpcModalComponent,
    FpcModalFooterDirective,
  ],
  providers: [SwarmActionRunner],
  templateUrl: './swarm-recovery-modal.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
})
export class SwarmRecoveryModalComponent {
  private readonly service = inject(ContainerSwarmsService);
  private readonly actions = inject(SwarmActionRunner);
  private readonly destroyRef = inject(DestroyRef);

  readonly open = model(false);
  readonly swarmId = input.required<string>();
  readonly adminMode = input(false);
  readonly saved = output<void>();

  readonly t = {
    title: $localize`:@@featureContainerSwarm-recover:Recover swarm`,
    asking: $localize`:@@featureContainerSwarm-recoveryAsking:The servers are being asked.`,
    managers: $localize`:@@featureContainerSwarm-recoveryManagers:Managers`,
    node: $localize`:@@featureContainerSwarm-recoveryNode:Start again with`,
    choose: $localize`:@@featureContainerSwarm-volumeChoose:Please choose`,
    silent: $localize`:@@featureContainerSwarm-recoverySilent:These managers do not answer and are given up:`,
    lost: $localize`:@@featureContainerSwarm-recoveryLost:This manager becomes the only one. Changes it did not get before the others were lost may be missing. All stacks are deployed again as they are saved here.`,
    restart: $localize`:@@featureContainerSwarm-recoveryRestart:Docker on this server restarts, and with it all its containers, also those outside the swarm. They are off for up to about a minute. Volumes stay, and services with local data wait for the server that has it.`,
    rejoin: $localize`:@@featureContainerSwarm-recoveryRejoin:The other managers join again as soon as they answer.`,
    last: $localize`:@@featureContainerSwarm-recoveryLast:If you can start the missing managers, do that instead: the swarm then goes on without losing anything.`,
    confirmed: $localize`:@@featureContainerSwarm-recoveryConfirmed:The managers that do not answer are off or lost, not only cut off from the network`,
    started: $localize`:@@featureContainerSwarm-recoveryStarted:The swarm is being recovered.`,
  };
  readonly busy = this.actions.busy;
  readonly recovery = signal<SwarmRecovery | null>(null);
  readonly loading = signal(false);
  readonly error = signal<string | null>(null);
  readonly nodeId = signal('');
  readonly confirmed = signal(false);
  /** Why there is nothing to start here. */
  readonly refusal = computed(() => {
    const reason = this.recovery()?.reason;

    return this.error() ?? (reason ? recoveryRefusalText(reason) : null);
  });
  readonly silent = computed(() =>
    (this.recovery()?.managers ?? [])
      .filter(({ answers }) => !answers)
      .map(({ name }) => name)
      .join(', '),
  );
  private request?: Subscription;

  constructor() {
    effect(() => {
      if (this.open()) untracked(() => this.ask());
      else untracked(() => this.request?.unsubscribe());
    });
  }

  recover(): void {
    const confirm = this.recovery()?.managers.find(({ nodeId }) => nodeId === this.nodeId())?.confirm;

    if (!confirm || !this.nodeId() || !this.confirmed()) return;

    this.actions.run(this.service.recover(this.swarmId(), this.nodeId(), confirm, this.adminMode()), {
      success: this.t.started,
      done: () => {
        this.open.set(false);
        this.saved.emit();
      },
      failed: (error) => this.changed(error),
    });
  }

  private ask(): void {
    this.request?.unsubscribe();
    this.show(null);
    this.error.set(null);
    this.loading.set(true);
    this.request = this.service
      .recovery(this.swarmId(), this.adminMode())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (recovery) => {
          this.loading.set(false);
          this.show(recovery);
        },
        error: (error: unknown) => {
          this.loading.set(false);
          this.error.set(containersErrorMessage(error));
        },
      });
  }

  private show(recovery: SwarmRecovery | null): void {
    const candidates = recovery?.managers.filter(({ candidate }) => candidate) ?? [];

    this.recovery.set(recovery);
    this.nodeId.set(candidates.length === 1 ? (candidates[0]?.nodeId ?? '') : '');
    this.confirmed.set(false);
  }

  /** Other managers answer by now: what was confirmed does not apply any more. */
  private changed(error: unknown): void {
    const body = (error as { error?: { code?: string; recovery?: SwarmRecovery } } | null)?.error;

    if (body?.recovery) this.show(body.recovery);
    else if (body?.code === 'CONTAINER_SWARM_RECOVERY_REFUSED') this.ask();
  }
}
