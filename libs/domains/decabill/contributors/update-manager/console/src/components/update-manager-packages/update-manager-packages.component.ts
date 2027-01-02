import { ChangeDetectionStrategy, Component, computed, effect, inject, LOCALE_ID, output, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import {
  FpcAlertComponent,
  FpcBadgeComponent,
  FpcButtonComponent,
  FpcButtonGroupComponent,
  FpcDataTableComponent,
  FpcEmptyStateComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  type FpcKeyValueItem,
  FpcKeyValueListComponent,
  FpcListComponent,
  FpcListItemComponent,
  FpcPanelComponent,
  FpcPanelGridComponent,
  FpcTableCellDirective,
  type FpcTableColumn,
} from '@forepath/shared/frontend/ui-components';

import {
  historyChangesLabel,
  rebootConfirmation,
  UPDATE_MANAGER_AUTOMATIC_LABELS,
  UPDATE_MANAGER_LABELS,
  UPDATE_MANAGER_MANAGER_LABELS,
} from '../../labels/update-manager.labels';
import { UpdateManagerFacade } from '../../state/update-manager/update-manager.facade';
import type { UpdateManagerConfirmation, UpdateManagerPackagesRequest } from '../../types/update-manager-tab.types';
import type {
  UpdateManagerAutomaticMode,
  UpdateManagerHistoryEntry,
  UpdateManagerManager,
  UpdateManagerPackageManager,
  UpdateManagerPendingUpdate,
} from '../../types/update-manager.types';
import { formatDateTime, managerFacts } from '../../utils/update-manager-facts.utils';
import { previewPackages } from '../../utils/update-manager-tab.utils';
import { UpdateManagerTabStore } from '../update-manager-tab/update-manager-tab.store';

/** A package manager: facts, pending updates and held packages. The one of the system also has automatic updates. */
@Component({
  selector: 'decabill-update-manager-packages',
  imports: [
    FormsModule,
    FpcAlertComponent,
    FpcBadgeComponent,
    FpcButtonComponent,
    FpcButtonGroupComponent,
    FpcDataTableComponent,
    FpcEmptyStateComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcKeyValueListComponent,
    FpcListComponent,
    FpcListItemComponent,
    FpcPanelComponent,
    FpcPanelGridComponent,
    FpcTableCellDirective,
  ],
  templateUrl: './update-manager-packages.component.html',
  styleUrl: './update-manager-packages.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UpdateManagerPackagesComponent {
  private readonly facade = inject(UpdateManagerFacade);
  private readonly locale = inject(LOCALE_ID);

  readonly confirmationRequested = output<UpdateManagerConfirmation>();
  readonly packagesRequested = output<UpdateManagerPackagesRequest>();

  protected readonly store = inject(UpdateManagerTabStore);
  protected readonly labels = UPDATE_MANAGER_LABELS;
  protected readonly managerLabels = UPDATE_MANAGER_MANAGER_LABELS;
  protected readonly automaticLabels = UPDATE_MANAGER_AUTOMATIC_LABELS;
  protected readonly automaticModes: readonly UpdateManagerAutomaticMode[] = ['off', 'security', 'all'];
  protected readonly upgradeAllLabel = $localize`:@@update-manager-upgradeAll:Upgrade all`;
  protected readonly upgradeSecurityLabel = $localize`:@@update-manager-upgradeSecurity:Security updates only`;
  protected readonly upgradeSelectedLabel = $localize`:@@update-manager-upgradeSelected:Upgrade selected`;
  protected readonly holdSelectedLabel = $localize`:@@update-manager-holdSelected:Hold selected`;
  protected readonly releaseLabel = $localize`:@@update-manager-release:Release`;
  protected readonly managerActionsLabel = $localize`:@@update-manager-managerActionsAria:Package manager actions`;
  protected readonly updatesActionsLabel = $localize`:@@update-manager-updatesActionsAria:Update actions`;
  protected readonly pendingUpdatesLabel = $localize`:@@update-manager-pendingUpdates:Pending updates`;
  protected readonly historyLabel = $localize`:@@update-manager-history:Recent package transactions`;
  protected readonly securityBadge = $localize`:@@update-manager-securityBadge:Security`;
  protected readonly heldBadge = $localize`:@@update-manager-heldBadge:Held`;
  protected readonly noUpdatesText = $localize`:@@update-manager-noUpdates:No pending updates.`;
  protected readonly noHistoryText = $localize`:@@update-manager-noHistory:No package transactions recorded.`;

  protected readonly updateColumns: FpcTableColumn<UpdateManagerPendingUpdate>[] = [
    {
      id: 'name',
      label: $localize`:@@update-manager-colPackage:Package`,
      value: (row) => row.name,
      required: true,
      mono: true,
    },
    {
      id: 'currentVersion',
      label: $localize`:@@update-manager-colCurrent:Installed`,
      value: (row) => row.currentVersion ?? '',
      mono: true,
    },
    {
      id: 'newVersion',
      label: $localize`:@@update-manager-colNew:Available`,
      value: (row) => row.newVersion ?? '',
      mono: true,
    },
    { id: 'source', label: $localize`:@@update-manager-colSource:Source`, value: (row) => row.source ?? '' },
    {
      id: 'flags',
      label: $localize`:@@update-manager-colFlags:Notes`,
      value: (row) => (row.security ? 2 : 0) + (row.held ? 1 : 0),
      align: 'end',
    },
  ];
  protected readonly historyColumns: FpcTableColumn<UpdateManagerHistoryEntry>[] = [
    {
      id: 'startedAt',
      label: $localize`:@@update-manager-colDate:Date`,
      value: (row) => (row.startedAt ? formatDateTime(row.startedAt, this.locale) : ''),
      required: true,
    },
    {
      id: 'command',
      label: $localize`:@@update-manager-colCommand:Command`,
      value: (row) => row.command ?? row.actions ?? '',
      mono: true,
    },
    {
      id: 'changes',
      label: $localize`:@@update-manager-colChanges:Changes`,
      value: (row) => historyChangesLabel(row),
    },
  ];

  protected readonly selectedManager = toSignal(this.facade.selectedManager$, { initialValue: null });
  protected readonly overview = toSignal(this.facade.overview$, { initialValue: null });
  protected readonly isSystemManager = toSignal(this.facade.systemManagerOpen$, { initialValue: false });
  protected readonly history = toSignal(this.facade.history$, { initialValue: null });
  protected readonly historyError = toSignal(this.facade.historyError$, { initialValue: null });
  protected readonly loadingHistory = toSignal(this.facade.loadingHistory$, { initialValue: false });
  private readonly pendingAction = toSignal(this.facade.pendingAction$, { initialValue: null });
  private readonly activeRun = toSignal(this.facade.activeRun$, { initialValue: null });
  protected readonly taskRunning = computed(() => this.activeRun() != null);
  protected readonly facts = computed<FpcKeyValueItem[]>(() => {
    const manager = this.selectedManager();

    return manager ? managerFacts(manager, this.overview(), this.isSystemManager(), this.locale) : [];
  });

  /** Selected rows of the pending updates. */
  protected readonly selectedUpdates = signal<readonly string[]>([]);

  constructor() {
    // The selection belongs to one package manager.
    effect(() => {
      this.selectedManager();
      this.selectedUpdates.set([]);
    });
  }

  protected readonly updateRowId = (row: UpdateManagerPendingUpdate): string => row.name;
  protected readonly historyRowId = (row: UpdateManagerHistoryEntry): string => row.id;

  protected isPending(key: string): boolean {
    return this.pendingAction() === key;
  }

  protected checkForUpdates(manager: UpdateManagerPackageManager): void {
    this.facade.startTask(`refresh:${manager}`, { kind: 'refresh', manager });
  }

  protected askForFullUpgrade({ manager, pendingCount }: UpdateManagerManager): void {
    this.confirmationRequested.emit({
      title: this.upgradeAllLabel,
      message: $localize`:@@update-manager-confirmUpgradeAll:Installs all ${pendingCount}:count: pending ${UPDATE_MANAGER_MANAGER_LABELS[manager]}:manager: updates. Services may restart during the upgrade.`,
      confirmLabel: this.upgradeAllLabel,
      danger: false,
      run: () => this.facade.startTask(`upgrade:${manager}:all`, { kind: 'upgrade', manager, scope: 'all' }),
    });
  }

  protected askForSecurityUpgrade({ manager, securityCount }: UpdateManagerManager): void {
    this.confirmationRequested.emit({
      title: this.upgradeSecurityLabel,
      message: $localize`:@@update-manager-confirmUpgradeSecurity:Installs the ${securityCount}:count: pending security updates. Services may restart during the upgrade.`,
      confirmLabel: this.upgradeSecurityLabel,
      danger: false,
      run: () => this.facade.startTask(`upgrade:${manager}:security`, { kind: 'upgrade', manager, scope: 'security' }),
    });
  }

  protected askForSelectedUpgrade({ manager }: UpdateManagerManager): void {
    const packages = [...this.selectedUpdates()];

    if (packages.length === 0) return;

    this.confirmationRequested.emit({
      title: this.upgradeSelectedLabel,
      message: $localize`:@@update-manager-confirmUpgradeSelected:Upgrades ${packages.length}:count: selected packages: ${previewPackages(packages)}:packages:.`,
      confirmLabel: this.upgradeSelectedLabel,
      danger: false,
      run: () =>
        this.facade.startTask(`upgrade:${manager}:packages`, { kind: 'upgrade', manager, scope: 'packages', packages }),
    });
  }

  protected askForHold({ manager }: UpdateManagerManager): void {
    const packages = [...this.selectedUpdates()];

    if (packages.length === 0) return;

    this.confirmationRequested.emit({
      title: this.holdSelectedLabel,
      message: $localize`:@@update-manager-confirmHold:Held packages get no updates (also no security updates) until they are released: ${previewPackages(packages)}:packages:.`,
      confirmLabel: this.holdSelectedLabel,
      danger: false,
      run: () => this.facade.startTask(`hold:${manager}`, { kind: 'hold', manager, packages, hold: true }),
    });
  }

  protected releasePackage({ manager }: UpdateManagerManager, name: string): void {
    this.facade.startTask(`unhold:${manager}:${name}`, { kind: 'hold', manager, packages: [name], hold: false });
  }

  protected saveAutomaticUpdates(): void {
    this.facade.startTask('automatic-updates', { kind: 'automatic-updates', mode: this.store.automaticMode() });
  }

  protected askForReboot(): void {
    this.confirmationRequested.emit(rebootConfirmation(() => this.facade.reboot()));
  }
}
