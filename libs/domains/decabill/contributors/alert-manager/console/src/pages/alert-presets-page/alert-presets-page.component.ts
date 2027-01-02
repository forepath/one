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
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { CustomerSelectDirective } from '@forepath/decabill/frontend/util-contributor-host';
import {
  FpcButtonComponent,
  FpcConfirmDialogComponent,
  FpcDataTableComponent,
  FpcEmptyStateComponent,
  FpcFormFieldComponent,
  FpcPageHeaderComponent,
  type FpcMenuItem,
  type FpcTableColumn,
  type FpcTableState,
} from '@forepath/shared/frontend/ui-components';
import { NOTIFY } from '@forepath/shared/frontend/util-contributor-ui';

import { AlertPresetModalComponent } from '../../components/alert-preset-modal/alert-preset-modal.component';
import { AlertPresetServicesModalComponent } from '../../components/alert-preset-services-modal/alert-preset-services-modal.component';
import { ALERTS_ADMIN_ROUTE_DATA_KEY } from '../../constants/alert-manager.constants';
import { AlertManagerFacade } from '../../state/alert-manager/alert-manager.facade';
import type { AlertPreset } from '../../types/alert-manager.types';

/** Sets of alerts that are used on several services (customers their own, admins all and those for everyone). */
@Component({
  selector: 'decabill-alert-presets-page',
  imports: [
    AlertPresetModalComponent,
    AlertPresetServicesModalComponent,
    CustomerSelectDirective,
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
  private readonly facade = inject(AlertManagerFacade);
  private readonly notify = inject(NOTIFY);
  private readonly locale = inject(LOCALE_ID);
  private readonly destroyRef = inject(DestroyRef);

  readonly adminMode = inject(ActivatedRoute).snapshot.data?.[ALERTS_ADMIN_ROUTE_DATA_KEY] === true;
  readonly t = {
    title: $localize`:@@alert-manager-navPresets:Alert presets`,
    backToDashboard: $localize`:@@alert-manager-backToDashboard:Back to dashboard`,
    search: $localize`:@@alert-manager-search:Search`,
    empty: $localize`:@@alert-manager-noPresets:No presets yet.`,
    customer: $localize`:@@alert-manager-customer:Customer`,
    status: $localize`:@@alert-manager-status:Status`,
    current: $localize`:@@alert-manager-presetCurrent:Up to date`,
    updateAvailable: $localize`:@@alert-manager-updateAvailable:Update available`,
    unused: $localize`:@@alert-manager-presetUnused:Not in use`,
    name: $localize`:@@alert-manager-name:Name`,
    description: $localize`:@@alert-manager-description:Description`,
    source: $localize`:@@alert-manager-source:Source`,
    provided: $localize`:@@alert-manager-provided:Provided for you`,
    everyone: $localize`:@@alert-manager-audienceEveryone:All customers`,
    oneCustomer: $localize`:@@alert-manager-audienceCustomer:One customer`,
    own: $localize`:@@alert-manager-ownPreset:Own preset`,
    rules: $localize`:@@alert-manager-displayName:Alerts`,
    services: $localize`:@@alert-manager-services:Services`,
    updated: $localize`:@@alert-manager-updatedAt:Changed`,
    create: $localize`:@@alert-manager-createPreset:Add preset`,
    edit: $localize`:@@alert-manager-edit:Edit`,
    view: $localize`:@@alert-manager-view:Show`,
    chooseServices: $localize`:@@alert-manager-chooseServices:Choose services`,
    delete: $localize`:@@alert-manager-deletePreset:Delete preset`,
    deleteText: $localize`:@@alert-manager-deletePresetText:Should the services that use this preset keep its alerts as their own?`,
    deleteUnusedText: $localize`:@@alert-manager-deletePresetUnusedText:No service uses this preset.`,
    keep: $localize`:@@alert-manager-keepRules:Keep the alerts`,
    discard: $localize`:@@alert-manager-discardRules:Delete the alerts`,
    deleted: $localize`:@@alert-manager-presetDeleted:The preset was deleted.`,
  };

  private readonly presets = toSignal(this.facade.list$('presets'));
  readonly rows = computed(() => this.presets()?.items ?? []);
  readonly loading = computed(() => this.presets()?.isLoading ?? false);
  readonly error = computed(() => this.presets()?.error ?? null);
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

  constructor() {
    this.destroyRef.onDestroy(() => this.facade.clear());
  }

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
    this.facade.load({ kind: 'presets', adminMode: this.adminMode, userId: this.userId() });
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

    this.facade
      .run({ type: 'deletePreset', presetId: preset.id, keepRules }, this.adminMode)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(({ error }) => {
        if (error) {
          this.notify.error(error);

          return;
        }

        this.notify.success(this.t.deleted);
        this.reload();
      });
  }

  private state(row: AlertPreset): FpcTableState {
    if (row.services.some((service) => service.updateAvailable)) {
      return { label: this.t.updateAvailable, tone: 'warning', icon: 'arrow-repeat' };
    }

    return row.services.length > 0
      ? { label: this.t.current, tone: 'success' }
      : { label: this.t.unused, tone: 'neutral', icon: 'dash-circle' };
  }

  private sourceText(row: AlertPreset): string {
    if (this.adminMode) return row.provided ? this.t.everyone : this.t.oneCustomer;

    return row.provided ? this.t.provided : this.t.own;
  }
}
