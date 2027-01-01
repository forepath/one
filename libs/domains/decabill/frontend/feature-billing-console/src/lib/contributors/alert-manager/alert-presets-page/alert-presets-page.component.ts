import { formatDate } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  LOCALE_ID,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import {
  FpcButtonComponent,
  FpcConfirmDialogComponent,
  FpcDataTableComponent,
  FpcEmptyStateComponent,
  FpcFormFieldComponent,
  FpcPageHeaderComponent,
  type FpcMenuItem,
  type FpcTableColumn,
} from '@forepath/shared/frontend/ui-components';

import { BillingAdminUserSelectComponent } from '../../../billing-admin-user-select/billing-admin-user-select.component';
import { ALERTS_ADMIN_ROUTE_DATA_KEY } from '../alert-manager.constants';
import { alertErrorMessage } from '../alert-manager.labels';
import { AlertManagerService } from '../alert-manager.service';
import type { AlertPreset } from '../alert-manager.types';
import { AlertPresetModalComponent } from '../alert-preset-modal/alert-preset-modal.component';
import { AlertPresetServicesModalComponent } from '../alert-preset-services-modal/alert-preset-services-modal.component';

/** Sets of alerts that are used on several services (customers their own, admins all and those for everyone). */
@Component({
  selector: 'framework-alert-presets-page',
  standalone: true,
  imports: [
    AlertPresetModalComponent,
    AlertPresetServicesModalComponent,
    BillingAdminUserSelectComponent,
    FpcButtonComponent,
    FpcConfirmDialogComponent,
    FpcDataTableComponent,
    FpcEmptyStateComponent,
    FpcFormFieldComponent,
    FpcPageHeaderComponent,
    RouterLink,
  ],
  templateUrl: './alert-presets-page.component.html',
  host: { class: 'd-flex flex-column flex-grow-1 min-h-0' },
  changeDetection: ChangeDetectionStrategy.Eager,
})
export class AlertPresetsPageComponent implements OnInit {
  private readonly service = inject(AlertManagerService);
  private readonly notify = inject(NotifyService);
  private readonly locale = inject(LOCALE_ID);
  private readonly destroyRef = inject(DestroyRef);

  readonly adminMode = inject(ActivatedRoute).snapshot.data?.[ALERTS_ADMIN_ROUTE_DATA_KEY] === true;
  readonly t = {
    title: $localize`:@@featureAlerts-navPresets:Alert presets`,
    backToDashboard: $localize`:@@featureAlerts-backToDashboard:Back to dashboard`,
    search: $localize`:@@featureAlerts-search:Search`,
    empty: $localize`:@@featureAlerts-noPresets:No presets yet.`,
    customer: $localize`:@@featureAlerts-customer:Customer`,
    status: $localize`:@@featureAlerts-status:Status`,
    current: $localize`:@@featureAlerts-presetCurrent:Up to date`,
    updateAvailable: $localize`:@@featureAlerts-updateAvailable:Update available`,
    unused: $localize`:@@featureAlerts-presetUnused:Not in use`,
    name: $localize`:@@featureAlerts-name:Name`,
    description: $localize`:@@featureAlerts-description:Description`,
    source: $localize`:@@featureAlerts-source:Source`,
    provided: $localize`:@@featureAlerts-provided:Provided for you`,
    everyone: $localize`:@@featureAlerts-audienceEveryone:All customers`,
    oneCustomer: $localize`:@@featureAlerts-audienceCustomer:One customer`,
    own: $localize`:@@featureAlerts-ownPreset:Own preset`,
    rules: $localize`:@@decabillNotifications-sourceAlerts:Alerts`,
    services: $localize`:@@featureAlerts-services:Services`,
    updated: $localize`:@@featureAlerts-updatedAt:Changed`,
    create: $localize`:@@featureAlerts-createPreset:Add preset`,
    edit: $localize`:@@featureAlerts-edit:Edit`,
    view: $localize`:@@featureAlerts-view:Show`,
    chooseServices: $localize`:@@featureAlerts-chooseServices:Choose services`,
    delete: $localize`:@@featureAlerts-deletePreset:Delete preset`,
    deleteText: $localize`:@@featureAlerts-deletePresetText:Should the services that use this preset keep its alerts as their own?`,
    deleteUnusedText: $localize`:@@featureAlerts-deletePresetUnusedText:No service uses this preset.`,
    keep: $localize`:@@featureAlerts-keepRules:Keep the alerts`,
    discard: $localize`:@@featureAlerts-discardRules:Delete the alerts`,
    deleted: $localize`:@@featureAlerts-presetDeleted:The preset was deleted.`,
  };

  readonly rows = signal<AlertPreset[]>([]);
  readonly loading = signal(false);
  readonly error = signal<string | null>(null);
  readonly searchQuery = signal('');
  readonly userId = signal('');
  readonly filtersOpen = signal(false);
  readonly selectedId = signal<string | null>(null);
  /** Follows a reload, so an open modal shows the current state. */
  readonly selected = computed(() => this.rows().find((row) => row.id === this.selectedId()) ?? null);
  readonly formOpen = signal(false);
  readonly servicesOpen = signal(false);
  readonly deleteOpen = signal(false);

  readonly columns: FpcTableColumn<AlertPreset>[] = [
    {
      id: 'state',
      label: this.t.status,
      type: 'state',
      value: (row) => this.state(row).label,
      state: (row) => this.state(row),
    },
    { id: 'name', label: this.t.name, value: (row) => row.name, required: true },
    { id: 'description', label: this.t.description, value: (row) => row.description ?? '' },
    { id: 'source', label: this.t.source, value: (row) => this.sourceText(row) },
    { id: 'rules', label: this.t.rules, value: (row) => row.rules.length, align: 'end' },
    { id: 'services', label: this.t.services, value: (row) => row.services.length, align: 'end' },
    { id: 'updated', label: this.t.updated, value: (row) => formatDate(row.updatedAt, 'medium', this.locale) },
  ];

  readonly rowMenu = (row: AlertPreset): FpcMenuItem[] => [
    row.editable
      ? { id: 'edit', label: this.t.edit, icon: 'pencil' }
      : { id: 'view', label: this.t.view, icon: 'info-circle' },
    { id: 'services', label: this.t.chooseServices, icon: 'hdd' },
    ...(row.editable ? [{ id: 'delete', label: this.t.delete, icon: 'trash', danger: true, dividerBefore: true }] : []),
  ];

  ngOnInit(): void {
    this.reload();
  }

  reload(): void {
    this.loading.set(true);
    this.service
      .presets(this.adminMode, this.userId())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (rows) => {
          this.loading.set(false);
          this.error.set(null);
          this.rows.set(rows);
        },
        error: (error: unknown) => {
          this.loading.set(false);
          this.error.set(alertErrorMessage(error));
        },
      });
  }

  filterCustomer(userId: string): void {
    this.userId.set(userId);
    this.reload();
  }

  openForm(preset: AlertPreset | null): void {
    this.selectedId.set(preset?.id ?? null);
    this.formOpen.set(true);
  }

  onRowAction(row: AlertPreset, action: string): void {
    this.selectedId.set(row.id);

    if (action === 'edit' || action === 'view') this.formOpen.set(true);

    if (action === 'services') this.servicesOpen.set(true);

    if (action === 'delete') this.deleteOpen.set(true);
  }

  confirmDelete(keepRules: boolean): void {
    const preset = this.selected();

    this.deleteOpen.set(false);

    if (!preset) return;

    this.service
      .deletePreset(preset.id, keepRules, this.adminMode)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.notify.success(this.t.deleted);
          this.reload();
        },
        error: (error: unknown) => this.notify.error(alertErrorMessage(error)),
      });
  }

  private state(row: AlertPreset) {
    if (row.services.some((service) => service.updateAvailable)) {
      return { label: this.t.updateAvailable, tone: 'warning' as const, icon: 'arrow-repeat' };
    }

    return row.services.length > 0
      ? { label: this.t.current, tone: 'success' as const }
      : { label: this.t.unused, tone: 'neutral' as const, icon: 'dash-circle' };
  }

  private sourceText(row: AlertPreset): string {
    if (this.adminMode) return row.provided ? this.t.everyone : this.t.oneCustomer;

    return row.provided ? this.t.provided : this.t.own;
  }
}
