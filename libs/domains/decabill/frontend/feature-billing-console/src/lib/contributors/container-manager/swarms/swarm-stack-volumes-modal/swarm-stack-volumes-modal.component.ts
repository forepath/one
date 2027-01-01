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
  FpcAlertComponent,
  FpcButtonComponent,
  FpcFormCheckComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcItemCardComponent,
  FpcModalComponent,
  FpcModalFooterDirective,
} from '@forepath/shared/frontend/ui-components';

import { stackVolumeTitle, unusableDataText } from '../container-swarm-volumes.labels';
import type { SwarmStackVolume, SwarmStackVolumeChoice } from '../container-swarm-volumes.types';
import { serverName } from '../container-swarms.labels';
import type { SwarmNode } from '../container-swarms.types';

const START_EMPTY = 'empty';

interface VolumeRow {
  volume: SwarmStackVolume;
  title: string;
  servers: Array<{ itemId: string; name: string }>;
  /** Chosen server; empty: Decabill chooses. */
  itemId: string;
  /** Kept volume, `empty`, or nothing chosen yet. */
  data: string;
  perServer: boolean;
}

function keptName({ stack, key }: SwarmStackVolume['kept'][number]): string {
  return stack ? `${stack}_${key}` : key;
}

/** Volumes that need the customer before a stack is saved. */
export function openStackVolumes(volumes: readonly SwarmStackVolume[]): SwarmStackVolume[] {
  return volumes.filter(
    ({ question, isNew, perServer, servers }) => question || (isNew && !perServer && servers.length > 0),
  );
}

/** Local data of a stack before it is saved: the server it stays on, and what a volume with a new name starts with. */
@Component({
  selector: 'framework-swarm-stack-volumes-modal',
  standalone: true,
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
  changeDetection: ChangeDetectionStrategy.Eager,
})
export class SwarmStackVolumesModalComponent {
  readonly open = model(false);
  readonly volumes = input.required<readonly SwarmStackVolume[]>();
  readonly nodes = input.required<readonly SwarmNode[]>();
  readonly saveLabel = input.required<string>();
  readonly saving = input(false);
  readonly error = input<string | null>(null);
  readonly confirmed = output<SwarmStackVolumeChoice[]>();

  readonly startEmpty = START_EMPTY;
  readonly t = {
    title: $localize`:@@featureContainerSwarm-stackVolumesTitle:Local data`,
    text: $localize`:@@featureContainerSwarm-stackVolumesText:These services keep data on one server and only run there. While this server is down they wait for it, instead of starting empty on another one.`,
    server: $localize`:@@featureContainerSwarm-colServer:Server`,
    serverHint: $localize`:@@featureContainerSwarm-stackVolumeServerHint:Volumes of the same service must be on the same server.`,
    data: $localize`:@@featureContainerSwarm-volumeData:Data`,
    choose: $localize`:@@featureContainerSwarm-volumeChoose:Please choose`,
    empty: $localize`:@@featureContainerSwarm-volumeStartEmpty:Start empty`,
    perServer: $localize`:@@featureContainerSwarm-volumePerServerConfirm:Keep separate data on every server`,
    perServerHint: $localize`:@@featureContainerSwarm-volumePerServerHint:The service runs on every server. The servers do not share or copy the data.`,
    renamed: $localize`:@@featureContainerSwarm-volumeRenamedHint:The volume is new to this stack, but data of an earlier one was kept.`,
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
      const nodes = untracked(this.nodes);

      this.rows.set(
        volumes.map((volume) => ({
          volume,
          title: stackVolumeTitle(volume),
          servers: volume.servers.flatMap((itemId) => {
            const node = nodes.find((entry) => entry.itemId === itemId);

            return node ? [{ itemId, name: serverName(node) }] : [];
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

    return $localize`:@@featureContainerSwarm-volumeContinue:Continue with ${name}:volume: (${place}:server:)`;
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
