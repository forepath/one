import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  LOCALE_ID,
  signal,
  untracked,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import {
  FpcAlertComponent,
  FpcButtonComponent,
  FpcConfirmDialogComponent,
  FpcPanelComponent,
  FpcPanelGridComponent,
} from '@forepath/shared/frontend/ui-components';
import { NOTIFY, toastContributorFeedback } from '@forepath/shared/frontend/util-contributor-ui';

import { rebootConfirmation, UPDATE_MANAGER_MANAGER_LABELS } from '../../labels/update-manager.labels';
import { UpdateManagerFacade } from '../../state/update-manager/update-manager.facade';
import type { UpdateManagerConfirmation, UpdateManagerPackagesRequest } from '../../types/update-manager-tab.types';
import type { UpdateManagerSelection } from '../../types/update-manager.types';
import { formatDateTime } from '../../utils/update-manager-facts.utils';
import { UpdateManagerPackagesComponent } from '../update-manager-packages/update-manager-packages.component';
import { UpdateManagerPackagesDialogComponent } from '../update-manager-packages-dialog/update-manager-packages-dialog.component';
import { UpdateManagerRunComponent } from '../update-manager-run/update-manager-run.component';
import { UpdateManagerSidebarComponent } from '../update-manager-sidebar/update-manager-sidebar.component';

import { UpdateManagerTabStore } from './update-manager-tab.store';

/** Service tab: the list of package managers and tasks, and the one that is open. */
@Component({
  selector: 'decabill-update-manager-tab',
  imports: [
    FpcAlertComponent,
    FpcButtonComponent,
    FpcConfirmDialogComponent,
    FpcPanelComponent,
    FpcPanelGridComponent,
    UpdateManagerPackagesComponent,
    UpdateManagerPackagesDialogComponent,
    UpdateManagerRunComponent,
    UpdateManagerSidebarComponent,
  ],
  providers: [UpdateManagerTabStore],
  templateUrl: './update-manager-tab.component.html',
  styleUrl: './update-manager-tab.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UpdateManagerTabComponent {
  private readonly facade = inject(UpdateManagerFacade);
  private readonly locale = inject(LOCALE_ID);

  readonly subscriptionId = input.required<string>();
  readonly itemId = input.required<string>();
  readonly adminMode = input(false);

  protected readonly managerLabels = UPDATE_MANAGER_MANAGER_LABELS;
  protected readonly overview = toSignal(this.facade.overview$, { initialValue: null });
  protected readonly selectedManager = toSignal(this.facade.selectedManager$, { initialValue: null });
  protected readonly selectedUnsupported = toSignal(this.facade.selectedUnsupported$, { initialValue: null });
  protected readonly selectedRun = toSignal(this.facade.selectedRun$, { initialValue: null });
  protected readonly systemManagerOpen = toSignal(this.facade.systemManagerOpen$, { initialValue: false });
  protected readonly runDetailError = toSignal(this.facade.runDetailError$, { initialValue: null });
  protected readonly rebootScheduledAt = toSignal(this.facade.rebootScheduledAt$, { initialValue: null });
  protected readonly error = toSignal(this.facade.error$, { initialValue: null });
  private readonly pendingAction = toSignal(this.facade.pendingAction$, { initialValue: null });
  private readonly activeRun = toSignal(this.facade.activeRun$, { initialValue: null });
  protected readonly taskRunning = computed(() => this.activeRun() != null);
  protected readonly rebootTime = computed(() => formatDateTime(this.rebootScheduledAt() ?? '', this.locale));
  /** The details column shows once something is open. */
  protected readonly isDetailsVisible = computed(
    () => this.selectedManager() != null || this.selectedUnsupported() != null || this.selectedRun() != null,
  );

  /** Mobile drawer; closed by default. Desktop always shows the list via CSS. */
  protected readonly sidebarOpen = signal(false);
  protected readonly confirmation = signal<UpdateManagerConfirmation | null>(null);
  protected readonly confirmOpen = signal(false);
  protected readonly packagesRequest = signal<UpdateManagerPackagesRequest | null>(null);
  protected readonly packagesOpen = signal(false);

  constructor() {
    const destroyRef = inject(DestroyRef);

    destroyRef.onDestroy(() => this.facade.clear());
    // A task or reboot that could not be started becomes an error toast.
    toastContributorFeedback({
      notify: inject(NOTIFY),
      destroyRef,
      error$: this.facade.actionError$,
      clear: () => this.facade.dismissActionError(),
    });

    const service = computed(() => [this.subscriptionId().trim(), this.itemId().trim(), this.adminMode()] as const, {
      equal: (a, b) => a.every((value, index) => value === b[index]),
    });

    effect(() => {
      const [subscriptionId, itemId, adminMode] = service();

      if (subscriptionId && itemId) untracked(() => this.facade.enter(subscriptionId, itemId, adminMode));
    });
  }

  protected isPending(key: string): boolean {
    return this.pendingAction() === key;
  }

  protected open(selection: UpdateManagerSelection): void {
    this.facade.select(selection);
    this.sidebarOpen.set(false);
  }

  protected openPackages(request: UpdateManagerPackagesRequest): void {
    this.packagesRequest.set(request);
    this.packagesOpen.set(true);
  }

  protected installTooling(): void {
    this.facade.startTask('install-tooling', { kind: 'install-tooling' });
  }

  protected askForReboot(): void {
    this.ask(rebootConfirmation(() => this.facade.reboot()));
  }

  protected ask(confirmation: UpdateManagerConfirmation): void {
    this.confirmation.set(confirmation);
    this.confirmOpen.set(true);
  }

  protected closeConfirmation(isConfirmed: boolean): void {
    const pending = this.confirmation();

    this.confirmOpen.set(false);
    this.confirmation.set(null);

    if (isConfirmed) pending?.run();
  }
}
