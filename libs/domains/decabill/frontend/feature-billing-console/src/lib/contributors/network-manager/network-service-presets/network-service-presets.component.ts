import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  booleanAttribute,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import {
  FpcAlertComponent,
  FpcButtonComponent,
  FpcCheckPickerComponent,
  FpcConfirmDialogComponent,
  FpcDataTableComponent,
  FpcEmptyStateComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcItemCardComponent,
  FpcModalComponent,
  FpcModalFooterDirective,
  FpcPanelComponent,
  type FpcCheckPickerItem,
  type FpcMenuItem,
  type FpcTableColumn,
} from '@forepath/shared/frontend/ui-components';
import { filter, interval, type Observable, type Subscription } from 'rxjs';

import { NETWORK_PRESETS_POLL_MS } from '../network-manager.constants';
import { overridesFor } from '../network-preset-forms.utils';
import {
  ipsProtectionLabel,
  networkErrorMessage,
  presetIssueLabel,
  presetRuleLabel,
  presetStateStates,
} from '../network-presets.labels';
import { NetworkPresetsService, type NetworkServiceRef } from '../network-presets.service';
import type { NetworkPresetKind, NetworkServicePreset, NetworkServicePresets } from '../network-presets.types';

/** Presets of one kind on a service: add, switch single rules, confirm updates, detach. */
@Component({
  selector: 'framework-network-service-presets',
  standalone: true,
  imports: [
    FormsModule,
    FpcAlertComponent,
    FpcButtonComponent,
    FpcCheckPickerComponent,
    FpcConfirmDialogComponent,
    FpcDataTableComponent,
    FpcEmptyStateComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcItemCardComponent,
    FpcModalComponent,
    FpcModalFooterDirective,
    FpcPanelComponent,
  ],
  templateUrl: './network-service-presets.component.html',
  styleUrl: './network-service-presets.component.scss',
  changeDetection: ChangeDetectionStrategy.Eager,
})
export class NetworkServicePresetsComponent {
  private readonly service = inject(NetworkPresetsService);
  private readonly notify = inject(NotifyService);
  private readonly destroyRef = inject(DestroyRef);

  readonly ref = input.required<NetworkServiceRef>();
  readonly kind = input.required<NetworkPresetKind>();
  readonly writable = input(false, { transform: booleanAttribute });
  /** The preset changed the server: the rules or settings around this list are to be loaded again. */
  readonly changed = output<void>();

  readonly t = {
    title: $localize`:@@featureNetworkManager-presets:Presets`,
    empty: $localize`:@@featureNetworkManager-noServicePresets:No preset is applied to this service.`,
    add: $localize`:@@featureNetworkManager-addPreset:Apply preset`,
    preset: $localize`:@@featureNetworkManager-preset:Preset`,
    addHint: $localize`:@@featureNetworkManager-addPresetHint:The rules of the preset are added to the server and follow its changes. The rules you added yourself stay.`,
    addIpsHint: $localize`:@@featureNetworkManager-addIpsPresetHint:Mode and protections follow the preset. IDS / IPS is turned on if it is off. Your own allowed addresses stay.`,
    apply: $localize`:@@featureNetworkManager-apply:Apply`,
    switchTitle: $localize`:@@featureNetworkManager-presetSwitches:Rules on this server`,
    switchHint: $localize`:@@featureNetworkManager-presetSwitchesHint:Rules switched here differ from the preset on this server only. Later changes of the preset then wait for your confirmation.`,
    noRules: $localize`:@@featureNetworkManager-presetNoRules:The preset has no rules.`,
    update: $localize`:@@featureNetworkManager-presetUpdate:Apply update`,
    retry: $localize`:@@featureNetworkManager-presetRetry:Try again`,
    detach: $localize`:@@featureNetworkManager-presetDetach:Remove preset`,
    detachText: $localize`:@@featureNetworkManager-presetDetachText:The rules stay on the server as your own rules and no longer follow the preset.`,
    detachIpsText: $localize`:@@featureNetworkManager-presetDetachIpsText:The settings stay on the server and no longer follow the preset.`,
    applied: $localize`:@@featureNetworkManager-presetApplied:The preset was applied.`,
    detached: $localize`:@@featureNetworkManager-presetDetached:The preset was removed from the service.`,
    failed: $localize`:@@featureNetworkManager-presetFailed:The preset could not be applied.`,
    colState: $localize`:@@featureNetworkManager-colState:State`,
    colOwn: $localize`:@@featureNetworkManager-presetSwitched:Switched here`,
    colNotes: $localize`:@@featureNetworkManager-presetNotes:Without effect`,
    colVersion: $localize`:@@featureNetworkManager-presetVersion:Version`,
    colError: $localize`:@@featureNetworkManager-colError:Error`,
  };
  private readonly states = presetStateStates();

  readonly data = signal<NetworkServicePresets | null>(null);
  readonly loading = signal(false);
  readonly error = signal<string | null>(null);
  readonly formError = signal<string | null>(null);
  readonly busy = signal(false);
  readonly addOpen = signal(false);
  readonly switchOpen = signal(false);
  readonly detachOpen = signal(false);
  readonly selected = signal<NetworkServicePreset | null>(null);
  readonly switches = signal<string[]>([]);
  presetId = '';
  private request: Subscription | null = null;

  readonly icon = computed(() => (this.kind() === 'ips' ? 'shield-check' : 'bricks'));
  readonly rows = computed(() => (this.data()?.assigned ?? []).filter((preset) => preset.kind === this.kind()));
  readonly available = computed(() => (this.data()?.available ?? []).filter((preset) => preset.kind === this.kind()));
  readonly canAdd = computed(() => this.available().length > 0 && (this.kind() === 'firewall' || !this.rows().length));

  readonly columns: FpcTableColumn<NetworkServicePreset>[] = [
    {
      id: 'state',
      label: this.t.colState,
      type: 'state',
      state: (row) => ({
        ...this.states[row.state],
        label: row.error ? `${this.states[row.state].label}: ${row.error}` : this.states[row.state].label,
      }),
    },
    { id: 'name', label: this.t.preset, value: (row) => row.presetName, required: true },
    { id: 'switched', label: this.t.colOwn, value: (row) => Object.keys(row.overrides).length || '', align: 'end' },
    { id: 'issues', label: this.t.colNotes, value: (row) => row.issues.length || '', align: 'end' },
    { id: 'version', label: this.t.colVersion, value: (row) => row.appliedVersion ?? '-', align: 'end', priority: 3 },
    { id: 'error', label: this.t.colError, value: (row) => row.error ?? '', hidden: true },
  ];
  readonly rowMenu = (row: NetworkServicePreset): FpcMenuItem[] =>
    this.writable()
      ? [
          ...(row.state === 'update_available' || row.state === 'failed'
            ? [
                {
                  id: 'update',
                  label: row.state === 'failed' ? this.t.retry : this.t.update,
                  icon: row.state === 'failed' ? 'arrow-repeat' : 'arrow-up-circle',
                },
              ]
            : []),
          { id: 'switches', label: this.t.switchTitle, icon: 'toggles' },
          { id: 'detach', label: this.t.detach, icon: 'x-lg', danger: true, dividerBefore: true },
        ]
      : [{ id: 'switches', label: this.t.switchTitle, icon: 'toggles' }];

  /** One entry per rule or protection; what has no effect on this server says why. */
  readonly switchItems = computed<FpcCheckPickerItem[]>(() => {
    const preset = this.selected();
    const issues = new Map((preset?.issues ?? []).map((issue) => [issue.ref, presetIssueLabel(issue.code)]));

    return entriesOf(preset).map(({ ref, label }) => ({ id: ref, label, hint: issues.get(ref) ?? null }));
  });

  constructor() {
    effect(() => {
      this.ref();
      untracked(() => {
        this.data.set(null);
        this.load(false);
      });
    });
    // A rollout from the preset page or the background is followed until it is through.
    interval(NETWORK_PRESETS_POLL_MS)
      .pipe(
        filter(() => !this.busy() && this.rows().some((row) => row.state === 'pending')),
        takeUntilDestroyed(),
      )
      .subscribe(() => this.load(true));
    this.destroyRef.onDestroy(() => this.request?.unsubscribe());
  }

  selectedDescription(): string | null {
    return this.available().find((preset) => preset.id === this.presetId)?.description || null;
  }

  openAdd(): void {
    this.presetId = this.available()[0]?.id ?? '';
    this.formError.set(null);
    this.addOpen.set(true);
  }

  add(): void {
    if (!this.presetId) return;

    this.run(this.service.attachPreset(this.ref(), this.presetId), () => this.addOpen.set(false));
  }

  /** Opens the switches of a preset (also from a locked rule in the list of rules). */
  openSwitches(assignmentId: string): void {
    const preset = this.rows().find((row) => row.id === assignmentId);

    if (!preset) return;

    this.selected.set(preset);
    this.switches.set(
      entriesOf(preset)
        .filter(({ ref, enabled }) => preset.overrides[ref] ?? enabled)
        .map(({ ref }) => ref),
    );
    this.formError.set(null);
    this.switchOpen.set(true);
  }

  saveSwitches(): void {
    const preset = this.selected();

    if (!preset) return;

    this.run(this.service.saveOverrides(this.ref(), preset.id, overridesFor(entriesOf(preset), this.switches())), () =>
      this.switchOpen.set(false),
    );
  }

  onRowAction(row: NetworkServicePreset, action: string): void {
    this.selected.set(row);

    if (action === 'update') this.run(this.service.updateServicePreset(this.ref(), row.id), () => undefined);
    else if (action === 'switches') this.openSwitches(row.id);
    else if (action === 'detach') this.detachOpen.set(true);
  }

  detach(): void {
    const row = this.selected();

    this.detachOpen.set(false);

    if (!row) return;

    this.busy.set(true);
    this.service
      .detachPreset(this.ref(), row.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.busy.set(false);
          this.notify.success(this.t.detached);
          this.load(true);
          this.changed.emit();
        },
        error: (error: unknown) => {
          this.busy.set(false);
          this.notify.error(networkErrorMessage(error));
        },
      });
  }

  /** Loads the list again (`silent`: without the loading state). */
  load(silent: boolean): void {
    const pending = this.rows().some((row) => row.state === 'pending');

    this.request?.unsubscribe();
    this.loading.set(!silent);
    this.request = this.service.servicePresets(this.ref()).subscribe({
      next: (data) => {
        this.data.set(data);
        this.loading.set(false);
        this.error.set(null);

        if (pending && !this.rows().some((row) => row.state === 'pending')) this.changed.emit();
      },
      error: (error: unknown) => {
        this.loading.set(false);

        if (!silent) this.error.set(networkErrorMessage(error));
      },
    });
  }

  private run(request: Observable<NetworkServicePreset>, done: () => void): void {
    this.busy.set(true);
    this.formError.set(null);
    request.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (preset) => {
        this.busy.set(false);
        done();

        if (preset.state === 'failed') this.notify.error(preset.error || this.t.failed);
        else if (preset.state !== 'pending') this.notify.success(this.t.applied);

        this.load(true);
        this.changed.emit();
      },
      error: (error: unknown) => {
        const message = networkErrorMessage(error);

        this.busy.set(false);

        if (this.addOpen() || this.switchOpen()) this.formError.set(message);
        else this.notify.error(message);

        this.load(true);
      },
    });
  }
}

/** What can be switched per service: rules of a firewall preset, protections of an IDS / IPS preset. */
function entriesOf(preset: NetworkServicePreset | null): Array<{ ref: string; enabled: boolean; label: string }> {
  if (preset?.rules) {
    return preset.rules.map((rule) => ({ ref: rule.id, enabled: rule.enabled, label: presetRuleLabel(rule) }));
  }

  return (preset?.ips?.protections ?? []).map((protection) => ({
    ref: protection.key,
    enabled: protection.enabled,
    label: ipsProtectionLabel(protection.key),
  }));
}
