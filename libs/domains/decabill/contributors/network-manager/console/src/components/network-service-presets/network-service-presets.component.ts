import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import {
  FpcButtonComponent,
  FpcConfirmDialogComponent,
  FpcDataTableComponent,
  FpcEmptyStateComponent,
  type FpcMenuItem,
  FpcPanelComponent,
  type FpcTableColumn,
} from '@forepath/shared/frontend/ui-components';
import { NOTIFY, toastContributorFeedback } from '@forepath/shared/frontend/util-contributor-ui';

import { NETWORK_SERVICE_PRESETS_LABELS, servicePresetState } from '../../labels/network-presets.labels';
import { NetworkServicePresetsFacade } from '../../state/network-service-presets/network-service-presets.facade';
import type { NetworkPresetKind, NetworkServicePreset, NetworkServiceRef } from '../../types/network-presets.types';
import type { NetworkServicePresetChange, NetworkServicePresetOutcome } from '../../types/network-state.types';
import { overridesFor } from '../../utils/network-preset-forms.utils';
import { listPresetEntries } from '../../utils/network-service-presets.utils';
import { NetworkPresetAttachModalComponent } from '../network-preset-attach-modal/network-preset-attach-modal.component';
import { NetworkPresetSwitchesModalComponent } from '../network-preset-switches-modal/network-preset-switches-modal.component';

/** Presets of one kind on a service: add, switch single rules, confirm updates, detach. */
@Component({
  selector: 'decabill-network-service-presets',
  imports: [
    FpcButtonComponent,
    FpcConfirmDialogComponent,
    FpcDataTableComponent,
    FpcEmptyStateComponent,
    FpcPanelComponent,
    NetworkPresetAttachModalComponent,
    NetworkPresetSwitchesModalComponent,
  ],
  templateUrl: './network-service-presets.component.html',
  styleUrl: './network-service-presets.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NetworkServicePresetsComponent {
  private readonly facade = inject(NetworkServicePresetsFacade);
  private readonly notify = inject(NOTIFY);

  readonly ref = input.required<NetworkServiceRef>();
  readonly kind = input.required<NetworkPresetKind>();
  readonly writable = input(false, { transform: booleanAttribute });

  protected readonly t = NETWORK_SERVICE_PRESETS_LABELS;
  protected readonly columns: FpcTableColumn<NetworkServicePreset>[] = [
    {
      id: 'state',
      label: this.t.colState,
      type: 'state',
      state: servicePresetState,
    },
    { id: 'name', label: this.t.preset, value: (row) => row.presetName, required: true },
    { id: 'switched', label: this.t.colOwn, value: (row) => Object.keys(row.overrides).length || '', align: 'end' },
    { id: 'issues', label: this.t.colNotes, value: (row) => row.issues.length || '', align: 'end' },
    { id: 'version', label: this.t.colVersion, value: (row) => row.appliedVersion ?? '-', align: 'end', priority: 3 },
    { id: 'error', label: this.t.colError, value: (row) => row.error ?? '', hidden: true },
  ];

  protected readonly assigned = toSignal(this.facade.assigned$, { initialValue: [] });
  protected readonly available = toSignal(this.facade.available$, { initialValue: [] });
  protected readonly canAdd = toSignal(this.facade.canAdd$, { initialValue: false });
  protected readonly loading = toSignal(this.facade.loading$, { initialValue: false });
  protected readonly error = toSignal(this.facade.error$, { initialValue: null });
  protected readonly actionError = toSignal(this.facade.actionError$, { initialValue: null });
  protected readonly busy = toSignal(this.facade.busy$, { initialValue: false });
  private readonly outcome = toSignal(this.facade.outcome$, { initialValue: null });
  protected readonly icon = computed(() => (this.kind() === 'ips' ? 'shield-check' : 'bricks'));

  protected readonly addOpen = signal(false);
  protected readonly switchOpen = signal(false);
  protected readonly detachOpen = signal(false);
  protected readonly selected = signal<NetworkServicePreset | null>(null);

  constructor() {
    const destroyRef = inject(DestroyRef);

    destroyRef.onDestroy(() => this.facade.clear());
    // An open dialog shows the error itself.
    toastContributorFeedback({
      notify: this.notify,
      destroyRef,
      error$: this.facade.actionError$,
      clear: () => this.facade.dismissOutcome(),
      inline: () => this.addOpen() || this.switchOpen(),
    });
    effect(() => {
      const [ref, kind] = [this.ref(), this.kind()];

      untracked(() => this.facade.enter(ref, kind));
    });
    effect(() => {
      const outcome = this.outcome();

      if (outcome) untracked(() => this.finishChange(outcome));
    });
  }

  /** Opens the switches of a preset (also from a locked rule in the list of rules). */
  openSwitches(assignmentId: string): void {
    const preset = this.assigned().find((row) => row.id === assignmentId);

    if (!preset) return;

    this.selected.set(preset);
    this.facade.dismissOutcome();
    this.switchOpen.set(true);
  }

  protected readonly rowMenu = (row: NetworkServicePreset): FpcMenuItem[] => {
    const switches: FpcMenuItem = { id: 'switches', label: this.t.switchTitle, icon: 'toggles' };

    if (!this.writable()) return [switches];

    return [
      ...(row.state === 'failed' ? [{ id: 'update', label: this.t.retry, icon: 'arrow-repeat' }] : []),
      ...(row.state === 'update_available' ? [{ id: 'update', label: this.t.update, icon: 'arrow-up-circle' }] : []),
      switches,
      { id: 'detach', label: this.t.detach, icon: 'x-lg', danger: true, dividerBefore: true },
    ];
  };

  protected openAdd(): void {
    this.facade.dismissOutcome();
    this.addOpen.set(true);
  }

  protected chooseAction(row: NetworkServicePreset, action: string): void {
    this.selected.set(row);

    if (action === 'update') this.change({ type: 'update', assignmentId: row.id });
    else if (action === 'switches') this.openSwitches(row.id);
    else if (action === 'detach') this.detachOpen.set(true);
  }

  protected change(change: NetworkServicePresetChange): void {
    this.facade.change(change);
  }

  protected saveSwitches(enabled: string[]): void {
    const preset = this.selected();

    if (!preset) return;

    this.change({
      type: 'saveOverrides',
      assignmentId: preset.id,
      overrides: overridesFor(listPresetEntries(preset), enabled),
    });
  }

  protected detach(): void {
    const preset = this.selected();

    this.detachOpen.set(false);

    if (preset) this.change({ type: 'detach', assignmentId: preset.id });
  }

  /** A preset that still waits for its rollout says nothing yet. */
  private finishChange({ type, state, error }: NetworkServicePresetOutcome): void {
    this.addOpen.set(false);
    this.switchOpen.set(false);
    this.facade.dismissOutcome();

    if (type === 'detach') this.notify.success(this.t.detached);
    else if (state === 'failed') this.notify.error(error || this.t.failed);
    else if (state !== 'pending') this.notify.success(this.t.applied);
  }
}
