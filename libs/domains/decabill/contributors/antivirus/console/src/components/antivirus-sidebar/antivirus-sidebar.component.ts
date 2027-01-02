import { ChangeDetectionStrategy, Component, computed, inject, LOCALE_ID, output, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import {
  FpcAlertComponent,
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

import { AntivirusFacade } from '../../state/antivirus/antivirus.facade';
import type { AntivirusSidebarGroup } from '../../types/antivirus-tab.types';
import type { AntivirusSelection } from '../../types/antivirus.types';
import { buildSidebarGroups, isSameSelection } from '../../utils/antivirus-sidebar.utils';

/** List of the sections: status, scans, quarantine and schedule. Without ClamAV it offers the installation. */
@Component({
  selector: 'decabill-antivirus-sidebar',
  imports: [
    FpcAlertComponent,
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
  templateUrl: './antivirus-sidebar.component.html',
  styleUrl: './antivirus-sidebar.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AntivirusSidebarComponent {
  private readonly facade = inject(AntivirusFacade);
  private readonly locale = inject(LOCALE_ID);

  readonly opened = output<AntivirusSelection>();
  readonly scanRequested = output<void>();

  protected readonly searchPlaceholder = $localize`:@@antivirus-search:Search`;
  protected readonly refreshLabel = $localize`:@@antivirus-refresh:Refresh`;
  protected readonly newScanLabel = $localize`:@@antivirus-newScan:Start scan`;
  protected readonly headerActionsLabel = $localize`:@@antivirus-headerActionsAria:Antivirus actions`;
  protected readonly notInstalledText = $localize`:@@antivirus-notInstalled:ClamAV is not installed on this server.`;
  protected readonly installingText = $localize`:@@antivirus-installing:Installing ClamAV. This can take a few minutes; the status refreshes on its own.`;

  protected readonly overview = toSignal(this.facade.overview$, { initialValue: null });
  protected readonly selection = toSignal(this.facade.selection$, { initialValue: null });
  protected readonly loading = toSignal(this.facade.loadingOverview$, { initialValue: false });
  protected readonly pendingKey = toSignal(this.facade.pendingKey$, { initialValue: null });
  protected readonly setupRunning = toSignal(this.facade.setupRunning$, { initialValue: false });
  protected readonly scanRunning = toSignal(this.facade.scanRunning$, { initialValue: false });
  protected readonly installed = computed(() => this.overview()?.status.installed === true);

  protected readonly searchQuery = signal('');
  protected readonly groups = computed<AntivirusSidebarGroup[]>(() =>
    buildSidebarGroups(this.overview(), this.searchQuery(), this.locale),
  );

  protected isActive(selection: AntivirusSelection): boolean {
    return isSameSelection(this.selection(), selection);
  }

  protected refresh(): void {
    this.facade.reload();

    if (this.selection()?.type === 'quarantine') this.facade.reloadQuarantine();
  }

  protected install(): void {
    this.facade.run({ kind: 'install' }, 'install');
  }
}
