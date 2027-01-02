import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { FpcPageHeaderComponent, FpcTabComponent, FpcTabGroupComponent } from '@forepath/shared/frontend/ui-components';

import { BackupHistoryComponent } from '../../components/backup-history/backup-history.component';
import { BackupRestoresComponent } from '../../components/backup-restores/backup-restores.component';
import { BACKUPS_ADMIN_ROUTE_DATA_KEY } from '../../constants/backup-manager.constants';

/** Backups and restores of all services (customer `/addons/backups`, admins `/administration/extensions/backups`). */
@Component({
  selector: 'decabill-backups-page',
  imports: [
    BackupHistoryComponent,
    BackupRestoresComponent,
    FpcPageHeaderComponent,
    FpcTabComponent,
    FpcTabGroupComponent,
    RouterLink,
  ],
  templateUrl: './backups-page.component.html',
  host: { class: 'd-flex flex-column flex-grow-1 min-h-0' },
  changeDetection: ChangeDetectionStrategy.Eager,
})
export class BackupsPageComponent {
  readonly adminMode = inject(ActivatedRoute).snapshot.data?.[BACKUPS_ADMIN_ROUTE_DATA_KEY] === true;
  readonly t = {
    title: $localize`:@@backup-manager-navBackups:Backups`,
    restores: $localize`:@@backup-manager-restores:Restores`,
    backToDashboard: $localize`:@@backup-manager-backToDashboard:Back to dashboard`,
  };
  readonly view = signal('backups');
  /** Admin customer filter, shared by both lists. */
  readonly userId = signal('');
}
