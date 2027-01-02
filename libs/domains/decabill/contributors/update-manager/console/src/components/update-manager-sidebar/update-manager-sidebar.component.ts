import { ChangeDetectionStrategy, Component, computed, inject, LOCALE_ID, output, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import {
  FpcBadgeComponent,
  FpcButtonComponent,
  FpcButtonGroupComponent,
  FpcEmptyStateComponent,
  FpcLaneHeaderComponent,
  FpcListComponent,
  FpcListHeaderComponent,
  FpcListItemComponent,
  FpcListSearchComponent,
  FpcTruncateTitleDirective,
} from '@forepath/shared/frontend/ui-components';

import { UPDATE_MANAGER_LABELS } from '../../labels/update-manager.labels';
import { UpdateManagerFacade } from '../../state/update-manager/update-manager.facade';
import type { UpdateManagerSelection } from '../../types/update-manager.types';
import { buildSidebarGroups } from '../../utils/update-manager-sidebar.utils';
import { isSameSelection } from '../../utils/update-manager-tab.utils';

/** List of the package managers and the update tasks. */
@Component({
  selector: 'decabill-update-manager-sidebar',
  imports: [
    FpcBadgeComponent,
    FpcButtonComponent,
    FpcButtonGroupComponent,
    FpcEmptyStateComponent,
    FpcLaneHeaderComponent,
    FpcListComponent,
    FpcListHeaderComponent,
    FpcListItemComponent,
    FpcListSearchComponent,
    FpcTruncateTitleDirective,
  ],
  templateUrl: './update-manager-sidebar.component.html',
  styleUrl: './update-manager-sidebar.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UpdateManagerSidebarComponent {
  private readonly facade = inject(UpdateManagerFacade);
  private readonly locale = inject(LOCALE_ID);

  readonly opened = output<UpdateManagerSelection>();

  protected readonly labels = UPDATE_MANAGER_LABELS;
  protected readonly searchPlaceholder = $localize`:@@update-manager-search:Search`;
  protected readonly refreshLabel = $localize`:@@update-manager-refresh:Refresh`;
  protected readonly systemActionsLabel = $localize`:@@update-manager-systemActionsAria:Server actions`;

  protected readonly overview = toSignal(this.facade.overview$, { initialValue: null });
  protected readonly loading = toSignal(this.facade.loadingOverview$, { initialValue: false });
  private readonly runs = toSignal(this.facade.runs$, { initialValue: [] });
  private readonly selected = toSignal(this.facade.selected$, { initialValue: null });
  private readonly pendingAction = toSignal(this.facade.pendingAction$, { initialValue: null });
  private readonly activeRun = toSignal(this.facade.activeRun$, { initialValue: null });
  protected readonly taskRunning = computed(() => this.activeRun() != null);

  protected readonly searchQuery = signal('');
  protected readonly groups = computed(() =>
    buildSidebarGroups(this.overview(), this.runs(), this.searchQuery(), this.locale),
  );

  protected isActive(selection: UpdateManagerSelection): boolean {
    return isSameSelection(this.selected(), selection);
  }

  protected isPending(key: string): boolean {
    return this.pendingAction() === key;
  }

  protected checkForUpdates(): void {
    this.facade.startTask('refresh:all', { kind: 'refresh' });
  }

  protected refresh(): void {
    this.facade.refresh();
  }
}
