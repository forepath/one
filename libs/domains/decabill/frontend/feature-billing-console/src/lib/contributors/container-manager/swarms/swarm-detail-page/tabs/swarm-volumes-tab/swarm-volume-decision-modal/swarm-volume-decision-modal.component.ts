import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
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
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcItemCardComponent,
  FpcModalComponent,
  FpcModalFooterDirective,
} from '@forepath/shared/frontend/ui-components';

import { formatBytes } from '../../../../../container-manager-tab/container-manager-tab.utils';
import { uncheckedText, unusableDataText, volumeReasonLabels } from '../../../../container-swarm-volumes.labels';
import type { SwarmVolume, SwarmVolumeCandidate } from '../../../../container-swarm-volumes.types';
import { ContainerSwarmsService } from '../../../../container-swarms.service';
import { SwarmActionRunner } from '../../../../swarm-action-runner';

const START_EMPTY = 'empty';

/** What a volume starts with: data that was found, or nothing. Starting empty is always a deliberate choice. */
@Component({
  selector: 'framework-swarm-volume-decision-modal',
  standalone: true,
  imports: [
    FormsModule,
    FpcAlertComponent,
    FpcButtonComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcItemCardComponent,
    FpcModalComponent,
    FpcModalFooterDirective,
  ],
  providers: [SwarmActionRunner],
  templateUrl: './swarm-volume-decision-modal.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
})
export class SwarmVolumeDecisionModalComponent {
  private readonly service = inject(ContainerSwarmsService);
  private readonly actions = inject(SwarmActionRunner);

  readonly open = model(false);
  readonly swarmId = input.required<string>();
  readonly volume = input.required<SwarmVolume | null>();
  readonly adminMode = input(false);
  readonly saved = output<SwarmVolume[]>();

  readonly startEmpty = START_EMPTY;
  readonly t = {
    title: $localize`:@@featureContainerSwarm-volumeDecide:Choose data`,
    data: $localize`:@@featureContainerSwarm-volumeData:Data`,
    choose: $localize`:@@featureContainerSwarm-volumeChoose:Please choose`,
    empty: $localize`:@@featureContainerSwarm-volumeStartEmpty:Start empty`,
    copyHint: $localize`:@@featureContainerSwarm-volumeCopyHint:Earlier data is copied and checked. The original stays where it is.`,
    emptyWarning: $localize`:@@featureContainerSwarm-volumeEmptyWarning:The service starts without its data. If a backup exists, restore it instead: the service then starts on its own.`,
    save: $localize`:@@featureContainerSwarm-volumeDecisionSave:Use this data`,
    saved: $localize`:@@featureContainerSwarm-volumeDecisionSaved:The volume is being prepared.`,
  };
  readonly busy = this.actions.busy;
  /** Volume as it was when the dialog opened: the answer belongs to what was shown. */
  readonly shown = signal<SwarmVolume | null>(null);
  /** Position of the found data, `empty`, or nothing chosen yet. */
  readonly choice = signal('');
  readonly reason = computed(() => {
    const reason = this.shown()?.reason;

    return reason ? volumeReasonLabels()[reason] : null;
  });

  readonly hasUsable = computed(() => !!this.shown()?.candidates.some(({ usable }) => usable !== false));
  readonly unchecked = computed(() => {
    const volume = this.shown();

    return volume ? uncheckedText(volume) : null;
  });
  readonly unusable = computed(() =>
    unusableDataText(
      (this.shown()?.candidates ?? [])
        .filter(({ usable }) => usable === false)
        .map(({ name, source, serverName }) => ({ name: name ?? source, serverName })),
    ),
  );

  constructor() {
    effect(() => {
      if (this.open()) untracked(() => this.show(this.volume()));
    });
  }

  candidateLabel({ serverName, source, bytes, name }: SwarmVolumeCandidate): string {
    const [type, dockerName] = source.split(':');
    const title = name ?? (type === 'docker' ? dockerName : (this.shown()?.path ?? this.shown()?.key));

    return `${title} (${bytes === null ? serverName : `${serverName}, ${formatBytes(bytes)}`})`;
  }

  save(): void {
    const volume = this.shown();
    const choice = this.choice();

    if (!volume?.question || !choice) return;

    const { question } = volume;
    const candidate = choice === START_EMPTY ? null : volume.candidates[Number(choice)];

    this.actions.run(
      this.service.decideVolume(
        this.swarmId(),
        volume.id,
        candidate
          ? { action: 'take_over', question, itemId: candidate.itemId, source: candidate.source }
          : { action: 'start_empty', question },
        this.adminMode(),
      ),
      {
        success: this.t.saved,
        done: (volumes) => {
          this.open.set(false);
          this.saved.emit(volumes);
        },
        failed: (error) => this.changed(error),
      },
    );
  }

  private show(volume: SwarmVolume | null): void {
    this.shown.set(volume);
    this.choice.set('');
  }

  /** Another question by now: it is asked again, or there is nothing left to decide. */
  private changed(error: unknown): void {
    const body = (error as { error?: { code?: string; volumes?: SwarmVolume[] } } | null)?.error;

    if (body?.code !== 'CONTAINER_SWARM_VOLUME_CHANGED' && body?.code !== 'CONTAINER_SWARM_VOLUME_NOT_READY') return;

    const volume = body.volumes?.[0];

    if (volume?.question) this.show(volume);
    else this.open.set(false);
  }
}
