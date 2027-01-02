import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { FpcAlertComponent, FpcBadgeComponent } from '@forepath/shared/frontend/ui-components';

import { moduleLabels } from '../../labels/app-store-catalog.labels';
import { AppInstallChoiceStore } from '../app-install-modal/app-install-choice.store';

/** Add-ons that the chosen application needs and that the server or swarm does not have. */
@Component({
  selector: 'decabill-app-missing-modules',
  imports: [FpcAlertComponent, FpcBadgeComponent],
  templateUrl: './app-missing-modules.component.html',
  host: { style: 'display: contents' },
  changeDetection: ChangeDetectionStrategy.Eager,
})
export class AppMissingModulesComponent {
  readonly choice = inject(AppInstallChoiceStore);
  readonly modules = moduleLabels();

  readonly t = {
    missingModule: $localize`:@@application-store-missingModule:This application needs add-ons the service does not have.`,
    missingModuleSwarm: $localize`:@@application-store-missingModuleSwarm:This application needs add-ons the swarm does not have: DNS on the entry server, others on every server.`,
  };
}
