import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  input,
  model,
  output,
  signal,
  untracked,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  openStackVolumes,
  type SwarmServerName,
  type SwarmStackVolume,
  type SwarmStackVolumeChoice,
} from '@decabill/container-manager-api';
import {
  FpcAlertComponent,
  FpcButtonComponent,
  FpcFormCheckComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcItemCardComponent,
  FpcModalComponent,
  FpcModalFooterDirective,
} from '@forepath/shared/frontend/ui-components';

import { stackVolumeTitle, unusableDataText } from '../../labels/container-swarm-volumes.labels';

const START_EMPTY = 'empty';

interface VolumeRow {
  volume: SwarmStackVolume;
  title: string;
  servers: SwarmServerName[];
  /** Chosen server; empty: Decabill chooses. */
  itemId: string;
  /** Kept volume, `empty`, or nothing chosen yet. */
  data: string;
  perServer: boolean;
}

function keptName({ stack, key }: SwarmStackVolume['kept'][number]): string {
  return stack ? `${stack}_${key}` : key;
}

/** Local data of a stack before it is saved: the server it stays on, and what a volume with a new name starts with. */
@Component({
  selector: 'decabill-swarm-stack-volumes-modal',
  imports: [
    FormsModule,
    FpcAlertComponent,
    FpcButtonComponent,
    FpcFormCheckComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcItemCardComponent,
    FpcModalComponent,
    FpcModalFooterDirective,
  ],
  templateUrl: './swarm-stack-volumes-modal.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SwarmStackVolumesModalComponent {
  readonly open = model(false);
  readonly volumes = input.required<readonly SwarmStackVolume[]>();
  /** Names of the servers. Those without one cannot be chosen. */
  readonly servers = input.required<readonly SwarmServerName[]>();
  readonly saveLabel = input.required<string>();
  readonly saving = input(false);
  readonly error = input<string | null>(null);
  readonly confirmed = output<SwarmStackVolumeChoice[]>();

  readonly startEmpty = START_EMPTY;
  readonly t = {
    title: $localize`:@@container-manager-swarm-stackVolumesTitle:Local data`,
    text: $localize`:@@container-manager-swarm-stackVolumesText:These services keep data on one server and only run there. While this server is down they wait for it, instead of starting empty on another one.`,
    server: $localize`:@@container-manager-swarm-colServer:Server`,
    serverHint: $localize`:@@container-manager-swarm-stackVolumeServerHint:Volumes of the same service must be on the same server.`,
    data: $localize`:@@container-manager-swarm-volumeData:Data`,
    choose: $localize`:@@container-manager-swarm-volumeChoose:Please choose`,
    empty: $localize`:@@container-manager-swarm-volumeStartEmpty:Start empty`,
    perServer: $localize`:@@container-manager-swarm-volumePerServerConfirm:Keep separate data on every server`,
    perServerHint: $localize`:@@container-manager-swarm-volumePerServerHint:The service runs on every server. The servers do not share or copy the data.`,
    renamed: $localize`:@@container-manager-swarm-volumeRenamedHint:The volume is new to this stack, but data of an earlier one was kept.`,
  };
  readonly rows = signal<VolumeRow[]>([]);
  /** Changes of the plain form rows. */
  readonly revision = signal(0);
  readonly valid = computed(() => {
    this.revision();

    return this.rows().every(
      ({ volume, data, perServer }) =>
        (volume.question !== 'renamed' || !!data) && (volume.question !== 'per_server' || perServer),
    );
  });

  constructor() {
    effect(() => {
      const volumes = openStackVolumes(this.volumes());
      const names = new Map(untracked(this.servers).map(({ itemId, name }) => [itemId, name]));

      this.rows.set(
        volumes.map((volume) => ({
          volume,
          title: stackVolumeTitle(volume),
          servers: volume.servers.flatMap((itemId) => {
            const name = names.get(itemId);

            return name === undefined ? [] : [{ itemId, name }];
          }),
          itemId: volume.itemId ?? '',
          data: '',
          perServer: false,
        })),
      );
    });
  }

  usableKept({ volume }: VolumeRow): SwarmStackVolume['kept'] {
    return volume.kept.filter(({ usable }) => usable);
  }

  unusableText({ volume }: VolumeRow): string | null {
    return unusableDataText(
      volume.kept
        .filter(({ usable }) => !usable)
        .map((kept) => ({ name: keptName(kept), serverName: kept.serverName ?? '-' })),
    );
  }

  keptLabel(kept: SwarmStackVolume['kept'][number]): string {
    const name = keptName(kept);
    const place = kept.serverName ?? '-';

    return $localize`:@@container-manager-swarm-volumeContinue:Continue with ${name}:volume: (${place}:server:)`;
  }

  /** Kept data has its server already. */
  choosesServer({ servers, data }: VolumeRow): boolean {
    return servers.length > 0 && (!data || data === START_EMPTY);
  }

  save(): void {
    if (!this.valid() || this.saving()) return;

    this.confirmed.emit(
      this.rows().map((row) => ({
        key: row.volume.key,
        ...(row.data === START_EMPTY ? { startEmpty: true } : row.data ? { volumeId: row.data } : {}),
        ...(this.choosesServer(row) && row.itemId ? { itemId: row.itemId } : {}),
        ...(row.perServer ? { perServer: true } : {}),
      })),
    );
  }
}
