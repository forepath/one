import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  FpcAlertComponent,
  FpcBadgeComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcItemCardComponent,
  FpcSpinnerComponent,
} from '@forepath/shared/frontend/ui-components';

import { appImageNotice, targetsText } from '../../labels/app-store-catalog.labels';
import { swarmBlockerHints, swarmPlanned } from '../../labels/app-store-swarms.labels';
import type { AppStoreSwarmTarget } from '../../types/application-store.types';
import { AppInstallChoiceStore } from '../app-install-modal/app-install-choice.store';
import { AppMissingModulesComponent } from '../app-missing-modules/app-missing-modules.component';
import { AppStoreIconComponent } from '../app-store-icon/app-store-icon.component';

/** First step of the install wizard: application and version, server or swarm, and the name. */
@Component({
  selector: 'decabill-app-install-target',
  imports: [
    AppMissingModulesComponent,
    AppStoreIconComponent,
    FormsModule,
    FpcAlertComponent,
    FpcBadgeComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcItemCardComponent,
    FpcSpinnerComponent,
    NgTemplateOutlet,
  ],
  templateUrl: './app-install-target.component.html',
  host: { style: 'display: contents' },
  styleUrl: './app-install-target.component.scss',
  changeDetection: ChangeDetectionStrategy.Eager,
})
export class AppInstallTargetComponent {
  readonly choice = inject(AppInstallChoiceStore);

  readonly t = {
    imageNotice: appImageNotice(),
    application: $localize`:@@application-store-application:Application`,
    choose: $localize`:@@application-store-chooseApp:Choose an application`,
    version: $localize`:@@application-store-version:Version`,
    beta: $localize`:@@application-store-beta:beta`,
    service: $localize`:@@application-store-service:Service`,
    installOn: $localize`:@@application-store-installOn:Install on`,
    chooseTarget: $localize`:@@application-store-chooseTarget:Choose a server or a swarm`,
    servers: $localize`:@@application-store-targetServers:Servers`,
    swarms: $localize`:@@application-store-targetSwarms:Swarms`,
    planned: $localize`:@@application-store-targetPlanned:not started yet`,
    waits: $localize`:@@application-store-installWaits:The swarm has not started yet. The installation is saved now and starts together with the swarm.`,
    unsupported: $localize`:@@application-store-errorTarget:This version of the application cannot run there.`,
    runsOn: $localize`:@@application-store-runsOn:Runs on`,
    nameHintSwarm: $localize`:@@application-store-nameHintSwarm:Lower-case letters, digits and -. Unique in the swarm.`,
    chooseService: $localize`:@@application-store-chooseService:Choose a service`,
    noServices: $localize`:@@application-store-noServices:None of your services has the Application Store. Add the add-on to a service first.`,
    incompatible: $localize`:@@application-store-incompatible:not supported`,
    name: $localize`:@@application-store-name:Name`,
    nameHint: $localize`:@@application-store-nameHint:Lower-case letters, digits and -. Unique on the service.`,
    invalidName: $localize`:@@application-store-invalidName:Use lower-case letters, digits and - (starting with a letter).`,
    notInstallable: $localize`:@@application-store-notInstallable:This version did not pass the policy check and cannot be installed.`,
    license: $localize`:@@application-store-license:Licence`,
    official: $localize`:@@application-store-official:Official`,
    searchApps: $localize`:@@application-store-searchApps:Search applications`,
    category: $localize`:@@application-store-category:Category`,
    allCategories: $localize`:@@application-store-allCategories:All categories`,
    noAppsFound: $localize`:@@application-store-noAppsFound:No application matches the search.`,
  };
  readonly targetsText = targetsText;
  private readonly blockerHints = swarmBlockerHints();

  /** Why a swarm cannot be chosen, or that the installation waits for it. */
  swarmHint({ blocker, compatible, state }: AppStoreSwarmTarget): string {
    const hint = blocker
      ? this.blockerHints[blocker]
      : !compatible
        ? this.t.incompatible
        : swarmPlanned(state)
          ? this.t.planned
          : '';

    return hint ? ` (${hint})` : '';
  }
}
