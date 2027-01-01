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
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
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
import { type Observable, concat, last } from 'rxjs';

import { alertErrorMessage } from '../alert-manager.labels';
import { AlertManagerService } from '../alert-manager.service';
import type { AlertPreset, AlertServiceRow } from '../alert-manager.types';

/** Which services use a preset, and the updates that wait for a confirmation. */
@Component({
  selector: 'framework-alert-preset-services-modal',
  standalone: true,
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
  private readonly service = inject(AlertManagerService);
  private readonly notify = inject(NotifyService);
  private readonly destroyRef = inject(DestroyRef);

  readonly open = model(false);
  readonly preset = input<AlertPreset | null>(null);
  readonly adminMode = input(false);
  /** Something changed on the server (also while the modal stays open). */
  readonly changed = output<void>();

  readonly t = {
    title: $localize`:@@featureAlerts-presetServices:Services of the preset`,
    services: $localize`:@@featureAlerts-services:Services`,
    empty: $localize`:@@featureAlerts-noServices:There is no service with the Alerts add-on.`,
    suspended: $localize`:@@featureAlerts-serviceSuspended:Suspended`,
    updateAvailable: $localize`:@@featureAlerts-updateAvailable:Update available`,
    updateText: $localize`:@@featureAlerts-updateWaiting:On these services alerts were switched on or off by hand. The changed preset is applied after your confirmation, the switches are kept.`,
    apply: $localize`:@@featureAlerts-applyUpdate:Apply update`,
    keep: $localize`:@@featureAlerts-keepOnRemoved:Keep the alerts on services that are removed here`,
    save: $localize`:@@featureAlerts-save:Save`,
    saved: $localize`:@@featureAlerts-presetServicesSaved:The services of the preset were saved.`,
    applied: $localize`:@@featureAlerts-updateApplied:The preset was updated on this service.`,
  };

  readonly busy = signal(false);
  readonly loading = signal(false);
  readonly error = signal<string | null>(null);
  readonly rows = signal<AlertServiceRow[]>([]);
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
        this.error.set(null);
        this.keepRules.set(true);
        this.selected.set(preset.services.map((service) => service.itemId));
        this.load(preset);
      });
    });
  }

  apply(itemId: string): void {
    const preset = this.preset();

    if (!preset) return;

    this.run(this.service.applyPresetUpdate(preset.id, itemId, this.adminMode()), () =>
      this.notify.success(this.t.applied),
    );
  }

  save(): void {
    const preset = this.preset();

    if (!preset) return;

    const [added, removed, admin] = [this.added(), this.removed(), this.adminMode()];
    const requests: Observable<unknown>[] = [
      ...(added.length > 0 ? [this.service.assignPreset(preset.id, [...added], admin)] : []),
      ...removed.map((itemId) => this.service.detachPreset(preset.id, itemId, this.keepRules(), admin)),
    ];

    if (requests.length === 0) {
      this.open.set(false);

      return;
    }

    this.run(concat(...requests).pipe(last()), () => {
      this.open.set(false);
      this.notify.success(this.t.saved);
    });
  }

  private load(preset: AlertPreset): void {
    this.loading.set(true);
    this.service
      .services(this.adminMode(), preset.userId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (rows) => {
          this.loading.set(false);
          this.rows.set(rows);
        },
        error: (error: unknown) => {
          this.loading.set(false);
          this.error.set(alertErrorMessage(error));
        },
      });
  }

  private run(request: Observable<unknown>, done: () => void): void {
    this.busy.set(true);
    this.error.set(null);
    request.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        this.busy.set(false);
        done();
        this.changed.emit();
      },
      error: (error: unknown) => {
        this.busy.set(false);
        this.error.set(alertErrorMessage(error));
        // Earlier requests of the same save may have worked.
        this.changed.emit();
      },
    });
  }
}
