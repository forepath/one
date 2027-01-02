import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { CustomerSelectDirective } from '@forepath/decabill/frontend/util-contributor-host';
import {
  FpcButtonComponent,
  FpcConfirmDialogComponent,
  FpcDataTableComponent,
  FpcEmptyStateComponent,
  FpcFormFieldComponent,
  type FpcMenuItem,
  FpcPageHeaderComponent,
  type FpcTableColumn,
} from '@forepath/shared/frontend/ui-components';
import { NOTIFY } from '@forepath/shared/frontend/util-contributor-ui';

import { NetworkPresetModalComponent } from '../../components/network-preset-modal/network-preset-modal.component';
import { NetworkPresetServicesModalComponent } from '../../components/network-preset-services-modal/network-preset-services-modal.component';
import {
  NETWORK_ADMIN_ROUTE_DATA_KEY,
  NETWORK_PRESET_KIND_ROUTE_DATA_KEY,
} from '../../constants/network-manager.constants';
import { presetOverallState } from '../../labels/network-presets.labels';
import { NetworkPresetsFacade } from '../../state/network-presets/network-presets.facade';
import type { NetworkPreset, NetworkPresetKind } from '../../types/network-presets.types';
import type { NetworkPresetChange, NetworkPresetFailure } from '../../types/network-state.types';
import { presetServiceCount } from '../../utils/network-preset-counts.utils';

/** Firewall presets or IDS / IPS presets (by route data) of the customer, or of every customer for admins. */
@Component({
  selector: 'decabill-network-presets-page',
  imports: [
    CustomerSelectDirective,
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
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NetworkPresetsPageComponent {
  private readonly facade = inject(NetworkPresetsFacade);
  private readonly notify = inject(NOTIFY);
  private readonly routeData = inject(ActivatedRoute).snapshot.data;

  protected readonly adminMode = this.routeData?.[NETWORK_ADMIN_ROUTE_DATA_KEY] === true;
  protected readonly kind: NetworkPresetKind =
    this.routeData?.[NETWORK_PRESET_KIND_ROUTE_DATA_KEY] === 'ips' ? 'ips' : 'firewall';
  protected readonly icon = this.kind === 'ips' ? 'shield-check' : 'bricks';
  protected readonly t = {
    title:
      this.kind === 'ips'
        ? $localize`:@@network-manager-navIpsPresets:IDS / IPS presets`
        : $localize`:@@network-manager-navFirewallPresets:Firewall presets`,
    backToDashboard: $localize`:@@network-manager-backToDashboard:Back to dashboard`,
    search: $localize`:@@network-manager-search:Search`,
    empty:
      this.kind === 'ips'
        ? $localize`:@@network-manager-noIpsPresets:No presets yet. A preset holds IDS / IPS settings for several services.`
        : $localize`:@@network-manager-noFirewallPresets:No presets yet. A preset holds firewall rules for several services.`,
    customer: $localize`:@@network-manager-customer:Customer`,
    create: $localize`:@@network-manager-createPreset:Create preset`,
    edit: $localize`:@@network-manager-edit:Edit`,
    view: $localize`:@@network-manager-view:View`,
    services: $localize`:@@network-manager-presetServicesMenu:Services`,
    resume: $localize`:@@network-manager-presetResumeRollout:Go on with the rollout`,
    resumed: $localize`:@@network-manager-presetResumed:The rollout goes on.`,
    delete: $localize`:@@network-manager-deletePreset:Delete preset`,
    deleteText: $localize`:@@network-manager-deletePresetText:The preset is deleted for good.`,
    deleted: $localize`:@@network-manager-presetDeleted:The preset was deleted.`,
    saved: $localize`:@@network-manager-presetSaved:The preset was saved.`,
    state: $localize`:@@network-manager-colState:State`,
    name: $localize`:@@network-manager-colName:Name`,
    description: $localize`:@@network-manager-description:Description`,
    source: $localize`:@@network-manager-presetProvidedBy:Available to`,
    everyone: $localize`:@@network-manager-presetEveryone:Every customer`,
    oneCustomer: $localize`:@@network-manager-presetOneCustomer:One customer`,
    provided: $localize`:@@network-manager-presetProvided:Provided`,
    own: $localize`:@@network-manager-presetOwn:Own preset`,
    origin: $localize`:@@network-manager-colOrigin:Origin`,
    content:
      this.kind === 'ips'
        ? $localize`:@@network-manager-ipsProtections:Protections`
        : $localize`:@@network-manager-rulesTitle:Rules`,
  };
  protected readonly columns: FpcTableColumn<NetworkPreset>[] = [
    { id: 'state', label: this.t.state, type: 'state', state: presetOverallState },
    { id: 'name', label: this.t.name, value: (row) => row.name, required: true },
    { id: 'description', label: this.t.description, value: (row) => row.description, priority: 3 },
    {
      id: 'origin',
      label: this.adminMode ? this.t.source : this.t.origin,
      value: (row) => this.originLabel(row),
    },
    {
      id: 'content',
      label: this.t.content,
      value: (row) => row.rules?.length ?? row.ips?.protections.filter((entry) => entry.enabled).length ?? 0,
      align: 'end',
    },
    { id: 'services', label: this.t.services, value: presetServiceCount, align: 'end' },
  ];

  private readonly presets = toSignal(this.facade.presets$, { initialValue: [] });
  protected readonly loading = toSignal(this.facade.loading$, { initialValue: false });
  protected readonly error = toSignal(this.facade.error$, { initialValue: null });
  protected readonly saving = toSignal(this.facade.saving$, { initialValue: false });
  private readonly failure = toSignal(this.facade.failure$, { initialValue: null });
  private readonly outcome = toSignal(this.facade.outcome$, { initialValue: null });
  /** Errors of the form stay in its dialog. */
  protected readonly formError = computed(() => {
    const failure = this.failure();

    return failure?.type === 'create' || failure?.type === 'update' ? failure.error : null;
  });

  protected readonly searchQuery = signal('');
  protected readonly userId = signal('');
  protected readonly filtersOpen = signal(false);
  protected readonly selected = signal<NetworkPreset | null>(null);
  protected readonly formOpen = signal(false);
  protected readonly servicesOpen = signal(false);
  protected readonly deleteOpen = signal(false);
  /** The presets a customer sees: the own ones and the provided ones. */
  protected readonly visibleRows = computed(() => {
    const userId = this.userId();

    return userId ? this.presets().filter((row) => row.provided || row.userId === userId) : this.presets();
  });

  constructor() {
    inject(DestroyRef).onDestroy(() => this.facade.clear());
    this.facade.enter(this.kind, this.adminMode);
    effect(() => {
      const outcome = this.outcome();

      if (outcome) untracked(() => this.finishChange(outcome));
    });
    effect(() => {
      const failure = this.failure();

      if (failure) untracked(() => this.showFailure(failure));
    });
  }

  protected readonly rowMenu = (row: NetworkPreset): FpcMenuItem[] => [
    { id: 'edit', label: row.readOnly ? this.t.view : this.t.edit, icon: row.readOnly ? 'eye' : 'pencil' },
    { id: 'services', label: this.t.services, icon: 'hdd-network' },
    ...(row.rolloutState === 'halted' || row.assignmentCounts.failed > 0
      ? [{ id: 'resume', label: this.t.resume, icon: 'play-fill' }]
      : []),
    ...(row.readOnly
      ? []
      : [
          {
            id: 'delete',
            label: this.t.delete,
            icon: 'trash',
            danger: true,
            dividerBefore: true,
            disabled: presetServiceCount(row) > 0,
          },
        ]),
  ];

  protected refresh(): void {
    this.facade.refresh();
  }

  protected openForm(preset: NetworkPreset | null): void {
    this.facade.dismissOutcome();
    this.selected.set(preset);
    this.formOpen.set(true);
  }

  protected chooseAction(row: NetworkPreset, action: string): void {
    this.selected.set(row);

    switch (action) {
      case 'edit':
        this.openForm(row);
        break;
      case 'services':
        this.servicesOpen.set(true);
        break;
      case 'resume':
        this.change({ type: 'resume', presetId: row.id });
        break;
      case 'delete':
        this.deleteOpen.set(true);
        break;
    }
  }

  protected change(change: NetworkPresetChange): void {
    this.facade.change(change);
  }

  protected confirmDelete(): void {
    const row = this.selected();

    this.deleteOpen.set(false);

    if (row) this.change({ type: 'delete', presetId: row.id });
  }

  private originLabel({ provided }: NetworkPreset): string {
    if (this.adminMode) return provided ? this.t.everyone : this.t.oneCustomer;

    return provided ? this.t.provided : this.t.own;
  }

  private finishChange(type: NetworkPresetChange['type']): void {
    this.facade.dismissOutcome();

    if (type === 'delete') {
      this.notify.success(this.t.deleted);
    } else if (type === 'resume') {
      this.notify.success(this.t.resumed);
    } else {
      this.formOpen.set(false);
      this.notify.success(this.t.saved);
    }
  }

  private showFailure({ type, error }: NetworkPresetFailure): void {
    if (type !== 'delete' && type !== 'resume') return;

    this.facade.dismissOutcome();
    this.notify.error(error);
  }
}
