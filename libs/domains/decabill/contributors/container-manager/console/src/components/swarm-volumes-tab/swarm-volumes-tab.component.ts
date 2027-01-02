import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  FpcConfirmDialogComponent,
  FpcDataTableComponent,
  FpcDatePipe,
  FpcEmptyStateComponent,
  FpcTableRowDetailDirective,
  type FpcMenuItem,
  type FpcTableColumn,
} from '@forepath/shared/frontend/ui-components';
import type { Subscription } from 'rxjs';

import {
  volumeCopyLabels,
  volumeKindLabels,
  volumePinText,
  uncheckedText,
  volumeState,
} from '../../labels/container-swarm-volumes.labels';
import { containersErrorMessage } from '../../labels/container-swarms.labels';
import { SwarmWorkloadsFacade } from '../../state/swarm-workloads/swarm-workloads.facade';
import type { SwarmDeletedVolume, SwarmVolume, SwarmVolumeCopy } from '../../types/container-swarm-volumes.types';
import type { SwarmDetail } from '../../types/container-swarms.types';
import { isDeletable, isMovable, isMoveCancellable } from '../../utils/swarm-volumes.utils';
import { SwarmActionsStore } from '../swarm-local-data-dialog/swarm-actions.store';
import { SwarmVolumeDecisionModalComponent } from '../swarm-volume-decision-modal/swarm-volume-decision-modal.component';
import { SwarmVolumeMoveModalComponent } from '../swarm-volume-move-modal/swarm-volume-move-modal.component';

/** Volumes with local data: the server each one belongs to, what it waits for, and the decisions it needs. */
@Component({
  host: { class: 'd-flex flex-column flex-grow-1 min-h-0' },
  selector: 'decabill-swarm-volumes-tab',
  imports: [
    FpcConfirmDialogComponent,
    FpcDataTableComponent,
    FpcDatePipe,
    FpcEmptyStateComponent,
    FpcTableRowDetailDirective,
    SwarmVolumeDecisionModalComponent,
    SwarmVolumeMoveModalComponent,
  ],
  providers: [SwarmActionsStore],
  templateUrl: './swarm-volumes-tab.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SwarmVolumesTabComponent {
  private readonly facade = inject(SwarmWorkloadsFacade);
  private readonly actions = inject(SwarmActionsStore);
  private readonly destroyRef = inject(DestroyRef);

  readonly swarm = input.required<SwarmDetail>();
  readonly adminMode = input(false);
  readonly editable = input(true);
  readonly changed = output<void>();

  readonly t = {
    title: $localize`:@@container-manager-swarm-tabVolumes:Volumes`,
    empty: $localize`:@@container-manager-swarm-noVolumes:No service keeps local data.`,
    details: $localize`:@@container-manager-swarm-details:Details`,
    decide: $localize`:@@container-manager-swarm-volumeDecide:Choose data`,
    accept: $localize`:@@container-manager-swarm-volumeAccept:Use outdated data`,
    acceptText: $localize`:@@container-manager-swarm-volumeAcceptText:The services start with the older data. Everything that was written after it is lost, unless a backup has it.`,
    move: $localize`:@@container-manager-swarm-volumeMove:Move to another server`,
    cancelMove: $localize`:@@container-manager-swarm-volumeMoveCancel:Cancel move`,
    moveCancelled: $localize`:@@container-manager-swarm-volumeMoveCancelled:The move was cancelled. The data stays on its server.`,
    delete: $localize`:@@container-manager-swarm-volumeDelete:Delete data`,
    deleted: $localize`:@@container-manager-swarm-volumeDeleted:The data was deleted.`,
    deleting: $localize`:@@container-manager-swarm-volumeDeleting:The data is large and is being deleted in the background.`,
    serverGone: $localize`:@@container-manager-swarm-volumeServerGone:The server was deleted, and the data with it.`,
    deleteCopies: $localize`:@@container-manager-swarm-volumeDeleteCopies:Only the old data on these servers is deleted, the data in use stays.`,
    deleteBackup: $localize`:@@container-manager-swarm-volumeDeleteBackup:This cannot be undone. Only a backup brings the data back.`,
    deleteParent: $localize`:@@container-manager-swarm-volumeDeleteParent:A container that mounts a folder above it does not prevent this and loses these files.`,
    deletePlugin: $localize`:@@container-manager-swarm-volumeDeletePlugin:Only the entry in Decabill goes. The volume stays with its driver.`,
    deleteChanged: $localize`:@@container-manager-swarm-volumeDeleteChanged:Something has changed in the meantime. Check it again.`,
    onlyEntry: $localize`:@@container-manager-swarm-volumeOnlyEntry:Only the entry in Decabill goes.`,
    lastUsed: $localize`:@@container-manager-swarm-volumeLastUsed:last used`,
    neverUsed: $localize`:@@container-manager-swarm-volumeNeverUsed:never used`,
    noServer: $localize`:@@container-manager-swarm-volumeDeleteNoServer:Decabill keeps no data for this volume. Only the entry goes.`,
    saved: $localize`:@@container-manager-swarm-volumeDecisionSaved:The volume is being prepared.`,
    unused: $localize`:@@container-manager-swarm-volumeUnused:not used`,
    everyServer: $localize`:@@container-manager-swarm-volumeEveryServer:every server`,
    folder: $localize`:@@container-manager-swarm-volumeFolder:Folder on the server`,
    seen: $localize`:@@container-manager-swarm-volumeSeen:last seen`,
    restored: $localize`:@@container-manager-swarm-volumeRestored:restored`,
    backup: $localize`:@@container-manager-swarm-volumeBackup:backup of`,
  };
  private readonly kinds = volumeKindLabels();
  private readonly copyLabels = volumeCopyLabels();
  readonly pinText = volumePinText;
  readonly uncheckedText = uncheckedText;

  readonly volumes = signal<SwarmVolume[]>([]);
  readonly loading = signal(true);
  readonly error = signal<string | null>(null);
  readonly expandedId = signal<string | null>(null);
  readonly busy = this.actions.busy;
  private readonly targetId = signal<string | null>(null);
  readonly target = computed(() => this.volumes().find(({ id }) => id === this.targetId()) ?? null);
  readonly decisionOpen = signal(false);
  readonly acceptOpen = signal(false);
  /** Volume as it was shown when the question was opened. */
  private readonly acceptTarget = signal<SwarmVolume | null>(null);
  readonly moveOpen = signal(false);
  /** What the API would delete, to be confirmed. */
  readonly deletion = signal<{ volume: SwarmDeletedVolume; confirm: string; changed: boolean } | null>(null);
  readonly deletionText = computed(() => {
    const { volume, changed } = this.deletion() ?? {};

    if (!volume) return '';

    const { key, kind, path, entry, copies, skipped, directory } = volume;
    const names = skipped.map(({ serverName }) => serverName ?? '-').join(', ');
    const remains = $localize`:@@container-manager-swarm-volumeDeleteSkipped:These servers do not answer or are suspended, and an unfinished copy may stay there in the folder ${directory}:directory:: ${names}:servers:.`;
    const what =
      kind === 'plugin'
        ? this.t.deletePlugin
        : path
          ? $localize`:@@container-manager-swarm-volumeDeletePath:Only the entry in Decabill goes. Your folder ${path}:path: and everything in it stays.`
          : copies.length === 0
            ? names
              ? this.t.onlyEntry
              : this.t.noServer
            : copies.every(({ serverGone }) => serverGone)
              ? `${this.t.serverGone} ${this.t.onlyEntry}`
              : $localize`:@@container-manager-swarm-volumeDeleteText:The data of ${key}:volume: is deleted for good.` +
                ` ${entry ? '' : `${this.t.deleteCopies} `}${this.t.deleteBackup} ${this.t.deleteParent}`;

    return [changed ? this.t.deleteChanged : '', what, names ? remains : ''].filter(Boolean).join(' ');
  });
  private request?: Subscription;

  readonly columns: FpcTableColumn<SwarmVolume>[] = [
    {
      id: 'state',
      label: $localize`:@@container-manager-swarm-colState:State`,
      type: 'state',
      state: volumeState,
    },
    {
      id: 'name',
      label: $localize`:@@container-manager-swarm-name:Name`,
      value: ({ key, path, fromImage }) => (fromImage && path ? path : key),
      required: true,
    },
    {
      id: 'stack',
      label: $localize`:@@container-manager-swarm-colStack:Stack`,
      value: ({ stack }) => stack ?? '-',
      priority: 2,
    },
    {
      id: 'services',
      label: $localize`:@@container-manager-swarm-tabServices:Services`,
      value: ({ services }) => services.join(', ') || this.t.unused,
    },
    {
      id: 'server',
      label: $localize`:@@container-manager-swarm-colServer:Server`,
      value: ({ serverName, perServer }) => (perServer ? this.t.everyServer : (serverName ?? '-')),
    },
    {
      id: 'kind',
      label: $localize`:@@container-manager-swarm-colKind:Type`,
      value: ({ kind }) => this.kinds[kind],
      priority: 3,
    },
  ];

  constructor() {
    // Every refresh of the swarm refreshes its volumes.
    effect(() => this.load(this.swarm().id));
  }

  readonly rowMenu = (volume: SwarmVolume): FpcMenuItem[] => {
    const { state, question, candidates } = volume;
    const decides =
      !!question && (state === 'question' || state === 'missing' || (state === 'failed' && candidates.length > 0));

    return [
      { id: 'details', label: this.t.details, icon: 'list-ul' },
      ...(this.editable()
        ? [
            ...(decides ? [{ id: 'decide', label: this.t.decide, icon: 'question-circle' }] : []),
            ...(question && state === 'outdated'
              ? [{ id: 'accept', label: this.t.accept, icon: 'check2', danger: true }]
              : []),
            ...(isMovable(volume) ? [{ id: 'move', label: this.t.move, icon: 'arrow-left-right' }] : []),
            ...(isMoveCancellable(volume)
              ? [{ id: 'cancel-move', label: this.t.cancelMove, icon: 'arrow-counterclockwise' }]
              : []),
            ...(isDeletable(volume)
              ? [{ id: 'delete', label: this.t.delete, icon: 'trash', danger: true, dividerBefore: true }]
              : []),
          ]
        : []),
    ];
  };

  toggle({ id }: SwarmVolume): void {
    this.expandedId.update((expanded) => (expanded === id ? null : id));
  }

  /** Typed here: the rows of a detail template are not. */
  copyLabel({ state }: SwarmVolumeCopy): string {
    return this.copyLabels[state];
  }

  /** Directory of the data on its server; paths of the customer stay where they are. */
  directory({ kind, path, directory }: SwarmVolume): string | null {
    return kind === 'volume' ? directory : kind === 'plugin' ? null : path;
  }

  onRowAction(volume: SwarmVolume, action: string): void {
    this.targetId.set(volume.id);

    switch (action) {
      case 'details':
        this.toggle(volume);
        break;
      case 'decide':
        this.decisionOpen.set(true);
        break;
      case 'accept':
        this.acceptTarget.set(volume);
        this.acceptOpen.set(true);
        break;
      case 'move':
        this.moveOpen.set(true);
        break;
      case 'cancel-move':
        this.cancelMove(volume);
        break;
      case 'delete':
        this.erase(volume.id);
        break;
    }
  }

  accept(): void {
    const volume = this.acceptTarget();

    if (!volume?.question) return;

    this.actions.run(
      this.facade.decideVolume(
        this.swarm().id,
        volume.id,
        { action: 'accept', question: volume.question },
        this.adminMode(),
      ),
      {
        success: this.t.saved,
        done: (volumes) => this.update(volumes),
        failed: () => this.changed.emit(),
      },
    );
  }

  cancelMove({ id, itemId }: SwarmVolume): void {
    if (!itemId) return;

    this.actions.run(this.facade.moveVolume(this.swarm().id, id, { itemId, data: 'current' }, this.adminMode()), {
      success: this.t.moveCancelled,
      done: (volumes) => this.update(volumes),
      failed: () => this.changed.emit(),
    });
  }

  /** The first request only asks: nothing is deleted before its answer was confirmed. */
  erase(volumeId: string, confirm?: string): void {
    this.deletion.set(null);
    this.actions.run(this.facade.deleteVolume(this.swarm().id, volumeId, this.adminMode(), confirm), {
      success: (volumes) =>
        volumes.some(({ id, copies }) => id === volumeId && copies.some(({ state }) => state === 'deleting'))
          ? this.t.deleting
          : this.t.deleted,
      done: (volumes) => this.update(volumes),
      asks: (error) => {
        const body = (error as { error?: { code?: string; confirm?: string; volumes?: SwarmDeletedVolume[] } } | null)
          ?.error;
        const volume = body?.volumes?.[0];

        if (body?.code !== 'CONTAINER_SWARM_VOLUME_DELETE' || !body.confirm || !volume) return false;

        this.deletion.set({ volume, confirm: body.confirm, changed: !!confirm });

        return true;
      },
      failed: () => this.changed.emit(),
    });
  }

  confirmDeletion(): void {
    const deletion = this.deletion();

    if (deletion) this.erase(deletion.volume.id, deletion.confirm);
  }

  update(volumes: SwarmVolume[]): void {
    this.volumes.set(volumes);
    this.changed.emit();
  }

  private load(swarmId: string): void {
    this.request?.unsubscribe();
    this.request = this.facade
      .volumes(swarmId, this.adminMode())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (volumes) => {
          this.loading.set(false);
          this.error.set(null);
          this.volumes.set(volumes);
        },
        error: (error: unknown) => {
          this.loading.set(false);
          this.error.set(containersErrorMessage(error));
        },
      });
  }
}
