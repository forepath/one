import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  input,
  model,
  output,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import {
  FpcAlertComponent,
  FpcButtonComponent,
  FpcCheckPickerComponent,
  FpcFormSwitchComponent,
  FpcItemCardComponent,
  FpcLabelComponent,
  FpcModalComponent,
  FpcModalFooterDirective,
  type FpcCheckPickerItem,
} from '@forepath/shared/frontend/ui-components';
import { NOTIFY } from '@forepath/shared/frontend/util-contributor-ui';

import { AlertManagerFacade } from '../../state/alert-manager/alert-manager.facade';
import type { AlertMutation } from '../../types/alert-manager-state.types';
import type { AlertPreset } from '../../types/alert-manager.types';

/** Which services use a preset, and the updates that wait for a confirmation. */
@Component({
  selector: 'decabill-alert-preset-services-modal',
  imports: [
    FpcAlertComponent,
    FpcButtonComponent,
    FpcCheckPickerComponent,
    FpcFormSwitchComponent,
    FpcItemCardComponent,
    FpcLabelComponent,
    FpcModalComponent,
    FpcModalFooterDirective,
  ],
  templateUrl: './alert-preset-services-modal.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
})
export class AlertPresetServicesModalComponent {
  private readonly facade = inject(AlertManagerFacade);
  private readonly notify = inject(NOTIFY);
  private readonly destroyRef = inject(DestroyRef);

  readonly open = model(false);
  readonly preset = input<AlertPreset | null>(null);
  readonly adminMode = input(false);
  /** Something changed on the server (also while the modal stays open). */
  readonly changed = output<void>();

  readonly t = {
    title: $localize`:@@alert-manager-presetServices:Services of the preset`,
    services: $localize`:@@alert-manager-services:Services`,
    empty: $localize`:@@alert-manager-noServices:There is no service with the Alerts add-on.`,
    suspended: $localize`:@@alert-manager-serviceSuspended:Suspended`,
    updateAvailable: $localize`:@@alert-manager-updateAvailable:Update available`,
    updateText: $localize`:@@alert-manager-updateWaiting:On these services alerts were switched on or off by hand. The changed preset is applied after your confirmation, the switches are kept.`,
    apply: $localize`:@@alert-manager-applyUpdate:Apply update`,
    keep: $localize`:@@alert-manager-keepOnRemoved:Keep the alerts on services that are removed here`,
    save: $localize`:@@alert-manager-save:Save`,
    saved: $localize`:@@alert-manager-presetServicesSaved:The services of the preset were saved.`,
    applied: $localize`:@@alert-manager-updateApplied:The preset was updated on this service.`,
  };

  readonly busy = signal(false);
  private readonly failure = signal<string | null>(null);
  private readonly services = toSignal(this.facade.list$('services'));
  readonly rows = computed(() => this.services()?.items ?? []);
  readonly loading = computed(() => this.services()?.isLoading ?? false);
  readonly error = computed(() => this.failure() ?? this.services()?.error ?? null);
  readonly selected = signal<readonly string[]>([]);
  readonly keepRules = signal(true);
  private openedFor: string | null = null;

  readonly items = computed<FpcCheckPickerItem[]>(() => {
    const used = new Set(this.preset()?.services.map((service) => service.itemId));

    return this.rows().map((row) => ({
      id: row.itemId,
      label: row.serviceName,
      hint: row.suspended ? this.t.suspended : null,
      // Suspended services cannot be added, but be removed.
      disabled: row.suspended && !used.has(row.itemId),
    }));
  });
  readonly waiting = computed(() => (this.preset()?.services ?? []).filter((service) => service.updateAvailable));
  readonly added = computed(() => {
    const used = this.preset()?.services.map((service) => service.itemId) ?? [];

    return this.selected().filter((id) => !used.includes(id));
  });
  readonly removed = computed(() =>
    (this.preset()?.services ?? []).map((service) => service.itemId).filter((id) => !this.selected().includes(id)),
  );

  constructor() {
    effect(() => {
      const preset = this.preset();
      const open = this.open();

      untracked(() => {
        if (!open || !preset) {
          this.openedFor = null;

          return;
        }

        // A reload after "Apply update" keeps the current selection.
        if (this.openedFor === preset.id) return;

        this.openedFor = preset.id;
        this.failure.set(null);
        this.keepRules.set(true);
        this.selected.set(preset.services.map((service) => service.itemId));
        this.facade.clearLists('services');
        this.facade.load({ kind: 'services', adminMode: this.adminMode(), userId: preset.userId });
      });
    });
  }

  apply(itemId: string): void {
    const preset = this.preset();

    if (!preset) return;

    this.run({ type: 'applyPresetUpdate', presetId: preset.id, itemId }, () => this.notify.success(this.t.applied));
  }

  save(): void {
    const preset = this.preset();

    if (!preset) return;

    const [added, removed] = [this.added(), this.removed()];

    if (added.length + removed.length === 0) {
      this.open.set(false);

      return;
    }

    this.run({ type: 'changePresetServices', presetId: preset.id, added, removed, keepRules: this.keepRules() }, () => {
      this.open.set(false);
      this.notify.success(this.t.saved);
    });
  }

  private run(mutation: AlertMutation, done: () => void): void {
    this.busy.set(true);
    this.failure.set(null);
    this.facade
      .run(mutation, this.adminMode())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(({ error }) => {
        this.busy.set(false);
        this.failure.set(error);

        if (!error) done();

        // Also after a failure: earlier requests of the same save may have worked.
        this.changed.emit();
      });
  }
}
