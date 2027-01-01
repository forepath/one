import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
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
  type FpcTableState,
} from '@forepath/shared/frontend/ui-components';
import { filter, interval } from 'rxjs';

import { BillingAdminUserSelectComponent } from '../../../billing-admin-user-select/billing-admin-user-select.component';
import {
  NETWORK_ADMIN_ROUTE_DATA_KEY,
  NETWORK_PRESETS_POLL_MS,
  NETWORK_PRESET_KIND_ROUTE_DATA_KEY,
} from '../network-manager.constants';
import { NetworkPresetModalComponent } from '../network-preset-modal/network-preset-modal.component';
import { NetworkPresetServicesModalComponent } from '../network-preset-services-modal/network-preset-services-modal.component';
import { networkErrorMessage, presetStateStates } from '../network-presets.labels';
import { NetworkPresetsService } from '../network-presets.service';
import type { NetworkPreset, NetworkPresetKind } from '../network-presets.types';

const serviceCount = (preset: NetworkPreset) =>
  Object.values(preset.assignmentCounts).reduce((sum, count) => sum + count, 0);

/** Firewall presets or IDS / IPS presets (by route data) of the customer, or of every customer for admins. */
@Component({
  selector: 'framework-network-presets-page',
  standalone: true,
  imports: [
    BillingAdminUserSelectComponent,
    FpcButtonComponent,
    FpcConfirmDialogComponent,
    FpcDataTableComponent,
    FpcEmptyStateComponent,
    FpcFormFieldComponent,
    FpcPageHeaderComponent,
    NetworkPresetModalComponent,
    NetworkPresetServicesModalComponent,
    RouterLink,
  ],
  templateUrl: './network-presets-page.component.html',
  host: { class: 'd-flex flex-column flex-grow-1 min-h-0' },
  changeDetection: ChangeDetectionStrategy.Eager,
})
export class NetworkPresetsPageComponent implements OnInit {
  private readonly service = inject(NetworkPresetsService);
  private readonly notify = inject(NotifyService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly routeData = inject(ActivatedRoute).snapshot.data;

  readonly adminMode = this.routeData?.[NETWORK_ADMIN_ROUTE_DATA_KEY] === true;
  readonly kind: NetworkPresetKind =
    this.routeData?.[NETWORK_PRESET_KIND_ROUTE_DATA_KEY] === 'ips' ? 'ips' : 'firewall';
  readonly icon = this.kind === 'ips' ? 'shield-check' : 'bricks';
  readonly t = {
    title:
      this.kind === 'ips'
        ? $localize`:@@featureNetworkManager-navIpsPresets:IDS / IPS presets`
        : $localize`:@@featureNetworkManager-navFirewallPresets:Firewall presets`,
    backToDashboard: $localize`:@@featureNetworkManager-backToDashboard:Back to dashboard`,
    search: $localize`:@@featureNetworkManager-search:Search`,
    empty:
      this.kind === 'ips'
        ? $localize`:@@featureNetworkManager-noIpsPresets:No presets yet. A preset holds IDS / IPS settings for several services.`
        : $localize`:@@featureNetworkManager-noFirewallPresets:No presets yet. A preset holds firewall rules for several services.`,
    customer: $localize`:@@featureNetworkManager-customer:Customer`,
    create: $localize`:@@featureNetworkManager-createPreset:Create preset`,
    edit: $localize`:@@featureNetworkManager-edit:Edit`,
    view: $localize`:@@featureNetworkManager-view:View`,
    services: $localize`:@@featureNetworkManager-presetServicesMenu:Services`,
    resume: $localize`:@@featureNetworkManager-presetResumeRollout:Go on with the rollout`,
    resumed: $localize`:@@featureNetworkManager-presetResumed:The rollout goes on.`,
    delete: $localize`:@@featureNetworkManager-deletePreset:Delete preset`,
    deleteText: $localize`:@@featureNetworkManager-deletePresetText:The preset is deleted for good.`,
    deleted: $localize`:@@featureNetworkManager-presetDeleted:The preset was deleted.`,
    saved: $localize`:@@featureNetworkManager-presetSaved:The preset was saved.`,
    state: $localize`:@@featureNetworkManager-colState:State`,
    name: $localize`:@@featureNetworkManager-colName:Name`,
    description: $localize`:@@featureNetworkManager-description:Description`,
    source: $localize`:@@featureNetworkManager-presetProvidedBy:Available to`,
    everyone: $localize`:@@featureNetworkManager-presetEveryone:Every customer`,
    oneCustomer: $localize`:@@featureNetworkManager-presetOneCustomer:One customer`,
    provided: $localize`:@@featureNetworkManager-presetProvided:Provided`,
    own: $localize`:@@featureNetworkManager-presetOwn:Own preset`,
    origin: $localize`:@@featureNetworkManager-colOrigin:Origin`,
    content:
      this.kind === 'ips'
        ? $localize`:@@featureNetworkManager-ipsProtections:Protections`
        : $localize`:@@featureNetworkManager-rulesTitle:Rules`,
    unused: $localize`:@@featureNetworkManager-presetUnused:Not applied to a service`,
    rolling: $localize`:@@featureNetworkManager-presetRolling:Being applied`,
    haltedState: $localize`:@@featureNetworkManager-presetHaltedState:Rollout stopped`,
  };
  private readonly states = presetStateStates();

  readonly rows = signal<NetworkPreset[]>([]);
  readonly loading = signal(false);
  readonly error = signal<string | null>(null);
  readonly searchQuery = signal('');
  readonly userId = signal('');
  readonly filtersOpen = signal(false);
  readonly selected = signal<NetworkPreset | null>(null);
  readonly formOpen = signal(false);
  readonly servicesOpen = signal(false);
  readonly deleteOpen = signal(false);

  /** The presets a customer sees: the own ones and the provided ones. */
  readonly visibleRows = computed(() => {
    const userId = this.userId();

    return userId ? this.rows().filter((row) => row.provided || row.userId === userId) : this.rows();
  });

  readonly columns: FpcTableColumn<NetworkPreset>[] = [
    { id: 'state', label: this.t.state, type: 'state', state: (row) => this.stateOf(row) },
    { id: 'name', label: this.t.name, value: (row) => row.name, required: true },
    { id: 'description', label: this.t.description, value: (row) => row.description, priority: 3 },
    {
      id: 'origin',
      label: this.adminMode ? this.t.source : this.t.origin,
      value: (row) =>
        this.adminMode
          ? row.provided
            ? this.t.everyone
            : this.t.oneCustomer
          : row.provided
            ? this.t.provided
            : this.t.own,
    },
    {
      id: 'content',
      label: this.t.content,
      value: (row) => row.rules?.length ?? row.ips?.protections.filter((entry) => entry.enabled).length ?? 0,
      align: 'end',
    },
    { id: 'services', label: this.t.services, value: serviceCount, align: 'end' },
  ];

  readonly rowMenu = (row: NetworkPreset): FpcMenuItem[] => [
    { id: 'edit', label: row.readOnly ? this.t.view : this.t.edit, icon: row.readOnly ? 'eye' : 'pencil' },
    { id: 'services', label: this.t.services, icon: 'hdd-network' },
    ...(this.canResume(row) ? [{ id: 'resume', label: this.t.resume, icon: 'play-fill' }] : []),
    ...(row.readOnly
      ? []
      : [
          {
            id: 'delete',
            label: this.t.delete,
            icon: 'trash',
            danger: true,
            dividerBefore: true,
            disabled: serviceCount(row) > 0,
          },
        ]),
  ];

  constructor() {
    interval(NETWORK_PRESETS_POLL_MS)
      .pipe(
        filter(() => this.rows().some((row) => row.rolloutState === 'running' || goesOnForOthers(row, this.adminMode))),
        takeUntilDestroyed(),
      )
      .subscribe(() => this.reload(true));
  }

  ngOnInit(): void {
    this.reload();
  }

  reload(silent = false): void {
    if (!silent) this.loading.set(true);

    this.service
      .presets(this.kind, this.adminMode)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (rows) => {
          this.loading.set(false);
          this.error.set(null);
          this.rows.set(rows);
        },
        error: (error: unknown) => {
          this.loading.set(false);

          if (!silent) this.error.set(networkErrorMessage(error));
        },
      });
  }

  openForm(preset: NetworkPreset | null): void {
    this.selected.set(preset);
    this.formOpen.set(true);
  }

  onRowAction(row: NetworkPreset, action: string): void {
    this.selected.set(row);

    switch (action) {
      case 'edit':
        this.formOpen.set(true);
        break;
      case 'services':
        this.servicesOpen.set(true);
        break;
      case 'resume':
        this.resume(row);
        break;
      case 'delete':
        this.deleteOpen.set(true);
        break;
    }
  }

  onSaved(): void {
    this.notify.success(this.t.saved);
    this.reload();
  }

  confirmDelete(): void {
    const row = this.selected();

    this.deleteOpen.set(false);

    if (!row) return;

    this.service
      .deletePreset(row.id, this.adminMode)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.notify.success(this.t.deleted);
          this.reload();
        },
        error: (error: unknown) => this.notify.error(networkErrorMessage(error)),
      });
  }

  private resume(row: NetworkPreset): void {
    this.service
      .resumeRollout(row.id, this.adminMode)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.notify.success(this.t.resumed);
          this.reload();
        },
        error: (error: unknown) => this.notify.error(networkErrorMessage(error)),
      });
  }

  private canResume(row: NetworkPreset): boolean {
    return row.rolloutState === 'halted' || row.assignmentCounts.failed > 0;
  }

  /** The worst state among the services of the preset. */
  private stateOf(row: NetworkPreset): FpcTableState {
    if (serviceCount(row) === 0) return { label: this.t.unused, tone: 'neutral', icon: 'dash-circle' };

    if (row.assignmentCounts.failed > 0) return this.states.failed;

    if (row.rolloutState === 'halted') return { label: this.t.haltedState, tone: 'warning', icon: 'pause-circle' };

    if (row.assignmentCounts.pending > 0) return { label: this.t.rolling, tone: 'info', icon: 'hourglass-split' };

    return row.assignmentCounts.update_available > 0 ? this.states.update_available : this.states.sync;
  }
}

/** Admins see every customer: stopped for one, the rollout may go on for the others. */
function goesOnForOthers(row: NetworkPreset, admin: boolean): boolean {
  return admin && row.rolloutState === 'halted' && row.assignmentCounts.pending > 0;
}
