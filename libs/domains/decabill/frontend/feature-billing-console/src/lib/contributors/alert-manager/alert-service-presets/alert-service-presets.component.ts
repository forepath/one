import { ChangeDetectionStrategy, Component, DestroyRef, inject, input, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import {
  FpcAlertComponent,
  FpcButtonComponent,
  FpcConfirmDialogComponent,
  FpcDataTableComponent,
  FpcEmptyStateComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcModalComponent,
  FpcModalFooterDirective,
  type FpcMenuItem,
  type FpcTableColumn,
} from '@forepath/shared/frontend/ui-components';
import type { Observable } from 'rxjs';

import { alertErrorMessage } from '../alert-manager.labels';
import { AlertManagerService } from '../alert-manager.service';
import type { AlertServiceOverview, AlertServicePreset } from '../alert-manager.types';

/** Presets of one service: add, confirm waiting updates, remove. */
@Component({
  selector: 'framework-alert-service-presets',
  standalone: true,
  imports: [
    FormsModule,
    FpcAlertComponent,
    FpcButtonComponent,
    FpcConfirmDialogComponent,
    FpcDataTableComponent,
    FpcEmptyStateComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcModalComponent,
    FpcModalFooterDirective,
  ],
  templateUrl: './alert-service-presets.component.html',
  host: { class: 'd-flex flex-column flex-grow-1 min-h-0' },
  changeDetection: ChangeDetectionStrategy.Eager,
})
export class AlertServicePresetsComponent {
  private readonly service = inject(AlertManagerService);
  private readonly notify = inject(NotifyService);
  private readonly destroyRef = inject(DestroyRef);

  readonly overview = input<AlertServiceOverview | null>(null);
  readonly loading = input(false);
  readonly adminMode = input(false);
  readonly changed = output<void>();

  readonly t = {
    presets: $localize`:@@featureAlerts-presets:Presets`,
    preset: $localize`:@@featureAlerts-preset:Preset`,
    empty: $localize`:@@featureAlerts-noServicePresets:This service does not use a preset.`,
    noneLeft: $localize`:@@featureAlerts-noPresetsLeft:There is no other preset. Presets are created on the page Alert presets.`,
    status: $localize`:@@featureAlerts-status:Status`,
    current: $localize`:@@featureAlerts-presetCurrent:Up to date`,
    updateAvailable: $localize`:@@featureAlerts-updateAvailable:Update available`,
    updateText: $localize`:@@featureAlerts-updateText:A preset was changed. Because alerts were switched on or off on this service, the change is only applied after your confirmation. Your switches are kept.`,
    source: $localize`:@@featureAlerts-source:Source`,
    provided: $localize`:@@featureAlerts-provided:Provided for you`,
    own: $localize`:@@featureAlerts-ownPreset:Own preset`,
    overrides: $localize`:@@featureAlerts-overrides:Own switches`,
    add: $localize`:@@featureAlerts-usePreset:Use a preset`,
    apply: $localize`:@@featureAlerts-applyUpdate:Apply update`,
    remove: $localize`:@@featureAlerts-detach:Remove from this service`,
    removeText: $localize`:@@featureAlerts-detachText:Should the alerts of the preset stay on this service as its own alerts?`,
    keep: $localize`:@@featureAlerts-keepRules:Keep the alerts`,
    discard: $localize`:@@featureAlerts-discardRules:Delete the alerts`,
    applied: $localize`:@@featureAlerts-updateApplied:The preset was updated on this service.`,
    assigned: $localize`:@@featureAlerts-presetAssigned:The preset is now used on this service.`,
    removed: $localize`:@@featureAlerts-presetDetached:The preset is no longer used on this service.`,
  };

  readonly selected = signal<AlertServicePreset | null>(null);
  readonly removeOpen = signal(false);
  readonly addOpen = signal(false);
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);
  readonly query = signal('');
  presetId = '';

  readonly rowId = (row: AlertServicePreset) => row.presetId;
  readonly columns: FpcTableColumn<AlertServicePreset>[] = [
    {
      id: 'state',
      label: this.t.status,
      type: 'state',
      value: (row) => (row.updateAvailable ? this.t.updateAvailable : this.t.current),
      state: (row) =>
        row.updateAvailable
          ? { label: this.t.updateAvailable, tone: 'warning', icon: 'arrow-repeat' }
          : { label: this.t.current, tone: 'success' },
    },
    { id: 'name', label: this.t.preset, value: (row) => row.name, required: true },
    { id: 'source', label: this.t.source, value: (row) => (row.provided ? this.t.provided : this.t.own) },
    { id: 'overrides', label: this.t.overrides, value: (row) => row.overrides, align: 'end' },
  ];

  readonly rowMenu = (row: AlertServicePreset): FpcMenuItem[] => {
    const disabled = !!this.overview()?.suspended;

    return [
      ...(row.updateAvailable ? [{ id: 'apply', label: this.t.apply, icon: 'arrow-repeat', disabled }] : []),
      { id: 'remove', label: this.t.remove, icon: 'trash', danger: true, dividerBefore: row.updateAvailable, disabled },
    ];
  };

  hasUpdates(): boolean {
    return !!this.overview()?.presets.some((preset) => preset.updateAvailable);
  }

  openAdd(): void {
    this.presetId = this.overview()?.availablePresets[0]?.id ?? '';
    this.error.set(null);
    this.addOpen.set(true);
  }

  add(): void {
    const overview = this.overview();

    if (!overview || !this.presetId) return;

    this.busy.set(true);
    this.error.set(null);
    this.service
      .assignPreset(this.presetId, [overview.itemId], this.adminMode())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.busy.set(false);
          this.addOpen.set(false);
          this.notify.success(this.t.assigned);
          this.changed.emit();
        },
        error: (error: unknown) => {
          this.busy.set(false);
          this.error.set(alertErrorMessage(error));
        },
      });
  }

  onRowAction(row: AlertServicePreset, action: string): void {
    this.selected.set(row);

    if (action === 'remove') this.removeOpen.set(true);

    if (action === 'apply') {
      this.run(
        this.service.applyPresetUpdate(row.presetId, this.overview()?.itemId ?? '', this.adminMode()),
        this.t.applied,
      );
    }
  }

  remove(keepRules: boolean): void {
    const row = this.selected();

    this.removeOpen.set(false);

    if (row) {
      this.run(
        this.service.detachPreset(row.presetId, this.overview()?.itemId ?? '', keepRules, this.adminMode()),
        this.t.removed,
      );
    }
  }

  private run(request: Observable<unknown>, message: string): void {
    request.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        this.notify.success(message);
        this.changed.emit();
      },
      error: (error: unknown) => this.notify.error(alertErrorMessage(error)),
    });
  }
}
