import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  model,
  output,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { SWARM_VOLUMES_DIALOG } from '@decabill/container-manager-api';
import { OfferedDialogDirective } from '@forepath/decabill/frontend/util-contributor-host';
import {
  FpcAlertComponent,
  FpcButtonComponent,
  FpcConfirmDialogComponent,
  FpcItemCardComponent,
  FpcKeyValueListComponent,
  FpcModalComponent,
  FpcStepperComponent,
  type FpcStep,
} from '@forepath/shared/frontend/ui-components';

import { portModeLabels, swarmPortModeLabels } from '../../labels/app-store-catalog.labels';
import type { AppInstallation, AppStoreApp, AppStorePlace } from '../../types/application-store.types';
import { portNumbers } from '../../utils/app-install-form.utils';
import { AppEntryServerCardComponent } from '../app-entry-server-card/app-entry-server-card.component';
import { AppInstallAccessComponent } from '../app-install-access/app-install-access.component';
import { AppInstallResourcesComponent } from '../app-install-resources/app-install-resources.component';
import { AppInstallSettingsComponent } from '../app-install-settings/app-install-settings.component';
import { AppInstallTargetComponent } from '../app-install-target/app-install-target.component';
import { AppVolumeQuestionsStore } from '../app-installations-table/app-volume-questions.store';
import { AppMissingModulesComponent } from '../app-missing-modules/app-missing-modules.component';

import { AppInstallChoiceStore } from './app-install-choice.store';
import { AppInstallRunStore } from './app-install-run.store';

/**
 * Install wizard of the store (modal): application and version, server or swarm and name, settings (the template's `.env`
 * entries), access (hostnames, ports, dependencies, networks) and a review. Opened from the catalog (application
 * given, target chosen here) or from the Applications tab of a service or a swarm (target given, application chosen
 * here). "Customize in Containers" renders the same choices as a detached compose project or stack and opens its
 * editor prefilled with it. In a swarm, open questions about local data are asked before anything is saved, and the
 * wizard stops once when an application continues with earlier data but would get new passwords.
 */
@Component({
  selector: 'decabill-app-install-modal',
  imports: [
    AppEntryServerCardComponent,
    AppInstallAccessComponent,
    AppInstallResourcesComponent,
    AppInstallSettingsComponent,
    AppInstallTargetComponent,
    AppMissingModulesComponent,
    FpcAlertComponent,
    FpcButtonComponent,
    FpcConfirmDialogComponent,
    FpcItemCardComponent,
    FpcKeyValueListComponent,
    FpcModalComponent,
    FpcStepperComponent,
    OfferedDialogDirective,
  ],
  providers: [AppVolumeQuestionsStore, AppInstallChoiceStore, AppInstallRunStore],
  templateUrl: './app-install-modal.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
})
export class AppInstallModalComponent {
  readonly choice = inject(AppInstallChoiceStore);
  readonly run = inject(AppInstallRunStore);
  readonly questions = inject(AppVolumeQuestionsStore);

  readonly open = model(false);
  /** Application to install (catalog); null: chosen in the first step. */
  readonly app = input<AppStoreApp | null>(null);
  /** Where to install (tab of a service or a swarm); null: chosen in the first step. */
  readonly target = input<AppStorePlace | null>(null);
  readonly adminMode = input(false);
  readonly installed = output<AppInstallation>();

  readonly volumesDialog = SWARM_VOLUMES_DIALOG;
  private readonly serverModeLabels = portModeLabels();
  private readonly swarmModeLabels = swarmPortModeLabels();
  readonly t = {
    title: $localize`:@@application-store-installTitle:Install an application`,
    back: $localize`:@@application-store-back:Back`,
    next: $localize`:@@application-store-next:Next`,
    install: $localize`:@@application-store-install:Install`,
    advanced: $localize`:@@application-store-advanced:Customize in Containers`,
    advancedHint: $localize`:@@application-store-advancedHint:Opens the Containers add-on's editor with the compose file and .env of these choices. The project is then yours to edit; the store does not manage or update it.`,
    application: $localize`:@@application-store-application:Application`,
    service: $localize`:@@application-store-service:Service`,
    swarm: $localize`:@@application-store-targetSwarm:Swarm`,
    name: $localize`:@@application-store-name:Name`,
    summary: $localize`:@@application-store-summary:Summary`,
    address: $localize`:@@application-store-webAddress:Web address`,
    ports: $localize`:@@application-store-sectionPorts:Ports`,
    keptTitle: $localize`:@@application-store-keptDataTitle:The application continues with its earlier data`,
    keptText: $localize`:@@application-store-keptDataText:The swarm still has the data of an earlier installation with this name. You left these fields empty:`,
    keptHint: $localize`:@@application-store-keptDataHint:Empty fields get new random values. The earlier data may still expect the previous ones, and the application may then fail to start. Enter the previous values if you have them.`,
    enterPasswords: $localize`:@@application-store-enterPasswords:Enter passwords`,
    installAnyway: $localize`:@@application-store-installAnyway:Install anyway`,
    randomAddress: $localize`:@@application-store-randomAddressSummary:a random address (assigned on install)`,
    stepApp: $localize`:@@application-store-stepApp:Application`,
    stepSettings: $localize`:@@application-store-stepSettings:Settings`,
    stepAccess: $localize`:@@application-store-stepAccess:Access`,
    stepReview: $localize`:@@application-store-stepReview:Review`,
  };

  readonly modeLabels = computed(() => (this.choice.inSwarm() ? this.swarmModeLabels : this.serverModeLabels));
  readonly active = signal(0);
  readonly openAdvanced = signal(false);
  readonly steps = computed((): FpcStep[] => {
    const { app, settings, access } = this.choice.invalid();

    return [
      { id: 'app', label: this.t.stepApp, invalid: app },
      { id: 'settings', label: this.t.stepSettings, invalid: settings },
      { id: 'access', label: this.t.stepAccess, invalid: access },
      { id: 'review', label: this.t.stepReview },
    ];
  });

  constructor() {
    this.run.finished.pipe(takeUntilDestroyed()).subscribe((installation) => {
      if (installation) this.installed.emit(installation);

      this.open.set(false);
    });
    effect(() => {
      if (!this.open()) return;

      untracked(() => {
        this.active.set(0);
        this.openAdvanced.set(false);
        this.run.reset();
        this.choice.reset(this.app(), this.target(), this.adminMode());
      });
    });
  }

  /** Back to the first empty password; everything that was entered stays. */
  enterPasswords(): void {
    const fields = this.run.keptData()?.fields ?? [];

    this.run.keptData.set(null);
    this.openAdvanced.set(fields.some(({ editable }) => editable === 'advanced'));
    this.active.set(1);
    setTimeout(() => document.getElementById(`appEnv-${fields[0]?.key}`)?.focus());
  }

  hostnames(): string[] {
    const overview = this.choice.access();

    return Object.entries(this.choice.bindings.http ?? {}).flatMap(([, binding]) => {
      if (binding.enabled === false) return [];

      if (binding.kind === 'service') return overview?.serviceFqdn ? [overview.serviceFqdn] : [];

      if (binding.kind === 'custom') return binding.fqdn ? [binding.fqdn] : [];

      if (binding.kind === 'random') return [this.t.randomAddress];

      const grant = overview?.dnsGrants.find((candidate) => candidate.id === binding.grantId);
      const record = (binding.recordName ?? '').trim();

      return grant ? [record && record !== '@' ? `${record}.${grant.root}` : grant.root] : [];
    });
  }

  summaryItems(): Array<{ key: string; label: string; value: string }> {
    const app = this.choice.chosenApp();
    const template = this.choice.template();
    const place = this.choice.chosenTarget();
    const target =
      place && 'itemId' in place
        ? this.choice.targets().find((candidate) => candidate.itemId === place.itemId)
        : undefined;
    const swarm = this.choice.inSwarm() ? this.choice.swarm() : null;
    const ports = (template?.ports ?? []).map((port) => {
      const binding = this.choice.bindings.ports?.[port.name];
      const mode = binding?.mode ?? port.default;

      return `${this.choice.text(port.label, port.name)}: ${this.modeLabels()[mode]}${mode !== 'private' && binding?.hostPort ? ` (${portNumbers(port, binding.hostPort)})` : ''}`;
    });

    return [
      {
        key: 'app',
        label: this.t.application,
        value: `${this.choice.text(app?.title, app?.name ?? '')} ${template?.version ?? ''}`,
      },
      ...(target ? [{ key: 'service', label: this.t.service, value: target.label }] : []),
      ...(swarm ? [{ key: 'swarm', label: this.t.swarm, value: swarm.swarm.name }] : []),
      { key: 'name', label: this.t.name, value: this.choice.name.trim() },
      ...(this.hostnames().length
        ? [{ key: 'address', label: this.t.address, value: this.hostnames().join(', ') }]
        : []),
      ...(ports.length ? [{ key: 'ports', label: this.t.ports, value: ports.join('; ') }] : []),
    ];
  }
}
