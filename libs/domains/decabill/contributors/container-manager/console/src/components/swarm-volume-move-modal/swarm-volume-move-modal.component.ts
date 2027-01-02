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
import { RouterLink } from '@angular/router';
import {
  FpcAlertComponent,
  FpcButtonComponent,
  FpcDatePipe,
  FpcFormCheckComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcItemCardComponent,
  FpcModalComponent,
  FpcModalFooterDirective,
} from '@forepath/shared/frontend/ui-components';
import { NOTIFY } from '@forepath/shared/frontend/util-contributor-ui';

import { containersErrorMessage, serverName } from '../../labels/container-swarms.labels';
import { SwarmWorkloadsFacade } from '../../state/swarm-workloads/swarm-workloads.facade';
import type { SwarmRestoredVolume, SwarmVolume, SwarmVolumeMove } from '../../types/container-swarm-volumes.types';
import type { SwarmDetail } from '../../types/container-swarms.types';

/** Cancelling is an action of its own. */
type MoveData = Exclude<SwarmVolumeMove['data'], 'current'>;

/** Pins a volume to another server. No data is transferred: it was restored there before, or the volume starts empty. */
@Component({
  selector: 'decabill-swarm-volume-move-modal',
  imports: [
    FormsModule,
    FpcAlertComponent,
    FpcButtonComponent,
    FpcDatePipe,
    FpcFormCheckComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcItemCardComponent,
    FpcModalComponent,
    FpcModalFooterDirective,
    RouterLink,
  ],
  templateUrl: './swarm-volume-move-modal.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SwarmVolumeMoveModalComponent {
  private readonly facade = inject(SwarmWorkloadsFacade);
  private readonly notify = inject(NOTIFY);
  private readonly destroyRef = inject(DestroyRef);

  readonly open = model(false);
  readonly swarm = input.required<SwarmDetail>();
  readonly volume = input.required<SwarmVolume | null>();
  readonly adminMode = input(false);
  readonly saved = output<SwarmVolume[]>();

  readonly t = {
    title: $localize`:@@container-manager-swarm-volumeMove:Move to another server`,
    text: $localize`:@@container-manager-swarm-volumeMoveText:Data is not transferred. Scale the services to 0, create a backup, restore it as a volume on the new server and then move the volume here. The old data stays on the old server and never starts again.`,
    server: $localize`:@@container-manager-swarm-volumeMoveServer:New server`,
    noServer: $localize`:@@container-manager-swarm-volumeMoveNoServer:No other server of the swarm is ready.`,
    choose: $localize`:@@container-manager-swarm-volumeChoose:Please choose`,
    data: $localize`:@@container-manager-swarm-volumeData:Data`,
    restored: $localize`:@@container-manager-swarm-volumeMoveRestored:Restored there from a backup`,
    empty: $localize`:@@container-manager-swarm-volumeStartEmpty:Start empty`,
    emptyWarning: $localize`:@@container-manager-swarm-volumeMoveEmptyWarning:The service starts without its data. The old data stays on the old server and never starts again.`,
    serverOff: $localize`:@@container-manager-swarm-volumeMoveOff:The old server is switched off`,
    serverOffHint: $localize`:@@container-manager-swarm-volumeMoveOffHint:It does not answer and could still write to its data. Switching it off stops everything else on it as well.`,
    openServer: $localize`:@@container-manager-swarm-openServer:Open server`,
    acceptOlder: $localize`:@@container-manager-swarm-volumeMoveOlder:Use the restored data although it is older than the last known state`,
    checkRestored: $localize`:@@container-manager-swarm-volumeMoveCheck:The services go on with this data. Anything written after the backup is not in it.`,
    restoredAt: $localize`:@@container-manager-swarm-volumeRestored:restored`,
    backup: $localize`:@@container-manager-swarm-volumeBackup:backup of`,
    backupUnknown: $localize`:@@container-manager-swarm-volumeBackupUnknown:date of the backup is not known`,
    confirm: $localize`:@@container-manager-swarm-volumeMoveConfirm:Move with this data`,
    save: $localize`:@@container-manager-swarm-volumeMoveSave:Move volume`,
    saved: $localize`:@@container-manager-swarm-volumeMoveSaved:The volume is being moved.`,
  };
  readonly saving = signal(false);
  readonly error = signal<string | null>(null);
  readonly itemId = signal('');
  readonly data = signal<'' | MoveData>('');
  readonly serverOff = signal(false);
  readonly acceptOlder = signal(false);
  private readonly refused = signal<string | null>(null);
  /** What was restored on the chosen server, to be confirmed. */
  readonly restored = signal<{ volumes: SwarmRestoredVolume[]; confirm: string } | null>(null);

  readonly servers = computed(() =>
    this.swarm()
      .nodes.filter(({ itemId, state }) => state === 'ready' && itemId !== this.volume()?.itemId)
      .map((node) => ({ itemId: node.itemId, name: serverName(node) })),
  );
  private readonly oldNode = computed(() => this.swarm().nodes.find(({ itemId }) => itemId === this.volume()?.itemId));
  /** Asked as soon as the old server is not there. */
  readonly asksServerOff = computed(
    () => this.refused() === 'CONTAINER_SWARM_VOLUME_SERVER_OFF' || this.oldNode()?.state !== 'ready',
  );
  readonly asksOlder = computed(() => this.refused() === 'CONTAINER_SWARM_VOLUME_OLDER' || this.acceptOlder());
  readonly oldServerLink = computed(() => {
    const node = this.oldNode();

    return node
      ? [
          this.adminMode() ? '/administration/subscriptions' : '/subscriptions',
          node.subscriptionId,
          'services',
          node.itemId,
        ]
      : null;
  });
  readonly valid = computed(() => !!this.itemId() && !!this.data() && (!this.asksOlder() || this.acceptOlder()));

  constructor() {
    effect(() => {
      if (!this.open()) return;

      untracked(() => {
        this.itemId.set('');
        this.data.set('');
        this.serverOff.set(false);
        this.acceptOlder.set(false);
        this.refused.set(null);
        this.restored.set(null);
        this.error.set(null);
      });
    });
  }

  /** Another choice needs an answer of its own. */
  choose(itemId: string, data: '' | MoveData): void {
    this.itemId.set(itemId);
    this.data.set(data);
    this.restored.set(null);
  }

  save(): void {
    const volume = this.volume();
    const confirm = this.restored()?.confirm;
    const data = this.data();

    if (!volume || !data || !this.valid() || this.saving()) return;

    this.saving.set(true);
    this.error.set(null);
    this.facade
      .moveVolume(
        this.swarm().id,
        volume.id,
        {
          itemId: this.itemId(),
          data,
          ...(this.serverOff() ? { serverOff: true } : {}),
          ...(this.acceptOlder() ? { acceptOlder: true } : {}),
          ...(confirm ? { confirm } : {}),
        },
        this.adminMode(),
      )
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (volumes) => {
          this.saving.set(false);
          this.open.set(false);
          this.notify.success(this.t.saved);
          this.saved.emit(volumes);
        },
        error: (error: unknown) => {
          this.saving.set(false);
          const body = (
            error as { error?: { code?: string; confirm?: string; volumes?: SwarmRestoredVolume[] } } | null
          )?.error;

          this.refused.set(body?.code ?? null);

          if (body?.code === 'CONTAINER_SWARM_VOLUME_RESTORED' && body.confirm) {
            this.restored.set({ volumes: body.volumes ?? [], confirm: body.confirm });
          } else {
            this.restored.set(null);
            this.error.set(containersErrorMessage(error));
          }
        },
      });
  }
}
