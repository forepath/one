import { CommonModule } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  LOCALE_ID,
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
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import type { SwarmStackVolume, SwarmStackVolumeChoice } from '@decabill/container-manager-api';
import { SWARM_VOLUMES_DIALOG, openStackVolumes, CONTAINER_MANAGER_CONSOLE } from '@decabill/container-manager-api';
import type { ResourceLimitsRow } from '@forepath/decabill/frontend/ui-server-resources';
import { CONTRIBUTOR_OFFERS, OfferedDialogDirective } from '@forepath/decabill/frontend/util-contributor-host';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import {
  FpcAlertComponent,
  FpcBadgeComponent,
  FpcButtonComponent,
  FpcConfirmDialogComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcItemCardComponent,
  FpcKeyValueListComponent,
  FpcModalComponent,
  FpcSpinnerComponent,
  FpcStepperComponent,
  type FpcStep,
} from '@forepath/shared/frontend/ui-components';
import { catchError, forkJoin, of, switchMap } from 'rxjs';

import { AppEntryServerCardComponent } from '../app-entry-server-card/app-entry-server-card.component';
import { AppStoreIconComponent } from '../app-icon/app-icon.component';
import { AppInstallFormComponent } from '../app-install-form/app-install-form.component';
import {
  bindingProblems,
  defaultBindings,
  emptyGeneratedSecrets,
  enteredValues,
  limitRowsOf,
  limitRowsValid,
  limitsRequest,
  missingRequiredFields,
  portNumbers,
  refreshWebDefaults,
  usesWebAddress,
} from '../app-install-form/app-install-form.utils';
import { AppVolumeQuestions, questionedVolumes } from '../app-volume-questions';
import { CONTAINER_MANAGER_TAB_ID } from '../application-store.constants';
import {
  appCategoryLabel,
  appCategoryLabels,
  appCategoryOptions,
  appImageNotice,
  appStoreErrorMessage,
  appText,
  moduleLabels,
  portModeLabels,
  swarmBlockerHints,
  swarmBlockerLabels,
  swarmPlanned,
  swarmPortModeLabels,
  targetsText,
} from '../application-store.labels';
import { swarmTabLink } from '../application-store.links';
import { ApplicationStoreService } from '../application-store.service';
import { placeKey, swarmHostOptions, swarmTemplate, targetOf, targetsOf } from '../application-store.targets';
import type {
  AppBindingsRequest,
  AppEnvField,
  AppInstallation,
  AppInstallRequest,
  AppStoreApp,
  AppStoreHostOptions,
  AppStorePlace,
  AppStoreServiceOverview,
  AppStoreServiceTarget,
  AppStoreSwarmOverview,
  AppStoreSwarmTarget,
  AppTemplate,
  AppVersionSummary,
} from '../application-store.types';

/**
 * Install wizard of the store (modal): application and version, server or swarm and name, settings (the template's `.env`
 * entries), access (hostnames, ports, dependencies, networks) and a review. Opened from the catalog (application
 * given, target chosen here) or from the Applications tab of a service or a swarm (target given, application chosen
 * here). "Customize in Containers" renders the same choices as a detached compose project or stack and opens its
 * editor prefilled with it. In a swarm, open questions about local data are asked before anything is saved, and the
 * wizard stops once when an application continues with earlier data but would get new passwords.
 */
@Component({
  selector: 'framework-app-install-modal',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    AppEntryServerCardComponent,
    AppInstallFormComponent,
    AppStoreIconComponent,
    FpcAlertComponent,
    FpcBadgeComponent,
    FpcButtonComponent,
    FpcConfirmDialogComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcItemCardComponent,
    FpcKeyValueListComponent,
    FpcModalComponent,
    FpcSpinnerComponent,
    FpcStepperComponent,
    OfferedDialogDirective,
  ],
  providers: [AppVolumeQuestions],
  templateUrl: './app-install-modal.component.html',
  styleUrl: './app-install-modal.component.scss',
  changeDetection: ChangeDetectionStrategy.Eager,
})
export class AppInstallModalComponent {
  private readonly service = inject(ApplicationStoreService);
  private readonly notify = inject(NotifyService);
  private readonly router = inject(Router);
  private readonly offers = inject(CONTRIBUTOR_OFFERS);
  private readonly locale = inject(LOCALE_ID);
  private readonly destroyRef = inject(DestroyRef);

  readonly open = model(false);
  /** Application to install (catalog); null: chosen in the first step. */
  readonly app = input<AppStoreApp | null>(null);
  /** Where to install (tab of a service or a swarm); null: chosen in the first step. */
  readonly target = input<AppStorePlace | null>(null);
  readonly adminMode = input(false);
  readonly installed = output<AppInstallation>();

  readonly questions = inject(AppVolumeQuestions);
  readonly volumesDialog = SWARM_VOLUMES_DIALOG;
  readonly volumesQuestion = computed(() =>
    this.questions.question({
      saveLabel: this.t.install,
      isSaving: this.busy(),
      error: this.error(),
      confirm: (volumes) => this.submit(volumes),
    }),
  );
  private readonly serverModeLabels = portModeLabels();
  private readonly swarmModeLabels = swarmPortModeLabels();
  private readonly blockerHints = swarmBlockerHints();
  readonly modules = moduleLabels();
  readonly t = {
    title: $localize`:@@featureAppStore-installTitle:Install an application`,
    stepApp: $localize`:@@featureAppStore-stepApp:Application`,
    stepSettings: $localize`:@@featureAppStore-stepSettings:Settings`,
    stepAccess: $localize`:@@featureAppStore-stepAccess:Access`,
    stepReview: $localize`:@@featureAppStore-stepReview:Review`,
    back: $localize`:@@featureAppStore-back:Back`,
    next: $localize`:@@featureAppStore-next:Next`,
    install: $localize`:@@featureAppStore-install:Install`,
    advanced: $localize`:@@featureAppStore-advanced:Customize in Containers`,
    advancedHint: $localize`:@@featureAppStore-advancedHint:Opens the Containers add-on's editor with the compose file and .env of these choices. The project is then yours to edit; the store does not manage or update it.`,
    imageNotice: appImageNotice(),
    application: $localize`:@@featureAppStore-application:Application`,
    choose: $localize`:@@featureAppStore-chooseApp:Choose an application`,
    version: $localize`:@@featureAppStore-version:Version`,
    beta: $localize`:@@featureAppStore-beta:beta`,
    service: $localize`:@@featureAppStore-service:Service`,
    installOn: $localize`:@@featureAppStore-installOn:Install on`,
    chooseTarget: $localize`:@@featureAppStore-chooseTarget:Choose a server or a swarm`,
    servers: $localize`:@@featureAppStore-targetServers:Servers`,
    swarms: $localize`:@@featureAppStore-targetSwarms:Swarms`,
    swarm: $localize`:@@featureAppStore-targetSwarm:Swarm`,
    planned: $localize`:@@featureAppStore-targetPlanned:not started yet`,
    waits: $localize`:@@featureAppStore-installWaits:The swarm has not started yet. The installation is saved now and starts together with the swarm.`,
    waitStarted: $localize`:@@featureAppStore-installWaiting:The installation is saved. It starts as soon as the swarm runs.`,
    unsupported: $localize`:@@featureAppStore-errorTarget:This version of the application cannot run there.`,
    runsOn: $localize`:@@featureAppStore-runsOn:Runs on`,
    nameHintSwarm: $localize`:@@featureAppStore-nameHintSwarm:Lower-case letters, digits and -. Unique in the swarm.`,
    chooseService: $localize`:@@featureAppStore-chooseService:Choose a service`,
    noServices: $localize`:@@featureAppStore-noServices:None of your services has the Application Store. Add the add-on to a service first.`,
    incompatible: $localize`:@@featureAppStore-incompatible:not supported`,
    name: $localize`:@@featureAppStore-name:Name`,
    nameHint: $localize`:@@featureAppStore-nameHint:Lower-case letters, digits and -. Unique on the service.`,
    invalidName: $localize`:@@featureAppStore-invalidName:Use lower-case letters, digits and - (starting with a letter).`,
    requires: $localize`:@@featureAppStore-requires:Requires`,
    missingModule: $localize`:@@featureAppStore-missingModule:This application needs add-ons the service does not have.`,
    missingModuleSwarm: $localize`:@@featureAppStore-missingModuleSwarm:This application needs add-ons the swarm does not have: DNS on the entry server, others on every server.`,
    notInstallable: $localize`:@@featureAppStore-notInstallable:This version did not pass the policy check and cannot be installed.`,
    summary: $localize`:@@featureAppStore-summary:Summary`,
    address: $localize`:@@featureAppStore-webAddress:Web address`,
    ports: $localize`:@@featureAppStore-sectionPorts:Ports`,
    started: $localize`:@@featureAppStore-installStarted:The installation started. The Applications tab shows its progress.`,
    license: $localize`:@@featureAppStore-license:Licence`,
    official: $localize`:@@featureAppStore-official:Official`,
    searchApps: $localize`:@@featureAppStore-searchApps:Search applications`,
    category: $localize`:@@featureAppStore-category:Category`,
    allCategories: $localize`:@@featureAppStore-allCategories:All categories`,
    noAppsFound: $localize`:@@featureAppStore-noAppsFound:No application matches the search.`,
    keptTitle: $localize`:@@featureAppStore-keptDataTitle:The application continues with its earlier data`,
    keptText: $localize`:@@featureAppStore-keptDataText:The swarm still has the data of an earlier installation with this name. You left these fields empty:`,
    keptHint: $localize`:@@featureAppStore-keptDataHint:Empty fields get new random values. The earlier data may still expect the previous ones, and the application may then fail to start. Enter the previous values if you have them.`,
    enterPasswords: $localize`:@@featureAppStore-enterPasswords:Enter passwords`,
    installAnyway: $localize`:@@featureAppStore-installAnyway:Install anyway`,
    randomAddress: $localize`:@@featureAppStore-randomAddressSummary:a random address (assigned on install)`,
  };

  readonly catalog = signal<AppStoreApp[]>([]);
  readonly targets = signal<AppStoreServiceTarget[]>([]);
  readonly chosenApp = signal<AppStoreApp | null>(null);
  readonly swarmTargets = signal<AppStoreSwarmTarget[]>([]);
  readonly chosenTarget = signal<AppStorePlace | null>(null);
  readonly version = signal('');
  private readonly loadedTemplate = signal<AppTemplate | null>(null);
  /** As it applies to the chosen target. */
  readonly template = computed(() => {
    const template = this.loadedTemplate();

    return template && this.inSwarm() ? swarmTemplate(template) : template;
  });
  readonly overview = signal<AppStoreServiceOverview | null>(null);
  readonly swarm = signal<AppStoreSwarmOverview | null>(null);
  readonly inSwarm = computed(() => {
    const place = this.chosenTarget();

    return !!place && targetOf(place) === 'swarm';
  });
  /** Hostname choices and installed applications of the server or swarm. */
  readonly access = computed(() => (this.inSwarm() ? this.swarm() : this.overview()));
  readonly entryServer = computed(() => this.swarm()?.webEntry.servers[0] ?? null);
  readonly modeLabels = computed(() => (this.inSwarm() ? this.swarmModeLabels : this.serverModeLabels));
  readonly swarmWaits = computed(() => this.inSwarm() && this.swarm()?.swarm.started === false);
  readonly blockedText = computed(() => {
    const blocker = this.swarm()?.blocker;

    return blocker ? swarmBlockerLabels()[blocker] : null;
  });
  readonly unsupported = computed(() => {
    const place = this.chosenTarget();
    const template = this.loadedTemplate();

    return !!place && !!template && !targetsOf(template).includes(targetOf(place));
  });
  readonly hostOptions = signal<AppStoreHostOptions | null>(null);
  readonly appSearch = signal('');
  readonly appCategory = signal('');
  private readonly categoryLabels = appCategoryLabels();
  readonly categories = computed(() => appCategoryOptions(this.catalog(), this.categoryLabels));
  /** Applications of the card picker matching the chosen category and the search (title, summary, categories, name). */
  readonly visibleApps = computed(() => {
    const query = this.appSearch().trim().toLowerCase();
    const category = this.appCategory();
    const place = this.target();
    const apps = this.catalog().filter(
      (app) => (!category || app.categories.includes(category)) && (!place || targetsOf(app).includes(targetOf(place))),
    );

    if (!query) return apps;

    return apps.filter((app) =>
      [this.text(app.title, app.name), this.text(app.summary), app.name, this.categoryNames(app), ...app.categories]
        .join(' ')
        .toLowerCase()
        .includes(query),
    );
  });
  readonly loading = signal(false);
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);
  readonly active = signal(0);
  /** Bumped on every form edit (the form edits plain objects). */
  readonly revision = signal(0);
  name = '';
  /** The customer typed a name: suggestions no longer replace it. */
  nameEdited = false;
  values: Record<string, string> = {};
  bindings: AppBindingsRequest = {};
  limits: ResourceLimitsRow[] = [];

  /** Earlier data meets passwords that were left empty: the customer decides before anything is saved. */
  readonly keptData = signal<{ volumes: SwarmStackVolume[]; fields: AppEnvField[] } | null>(null);
  /** Installation (place, application, name) that goes ahead with new passwords. */
  private keptDataAccepted: string | null = null;
  readonly openAdvanced = signal(false);

  readonly nameValid = computed(() => {
    this.revision();

    const name = this.name.trim();

    // Empty: the server generates a free name.
    return name === '' || (/^[a-z][a-z0-9-]{0,40}$/.test(name) && name !== 'ingress');
  });

  /** Required add-ons that are missing. DNS comes with the entry server of a swarm, so it only counts once one is set. */
  readonly missingModules = computed(() => {
    const template = this.template();
    const modules = this.inSwarm() ? this.swarm()?.modules : this.overview()?.modules;

    if (!template || !modules) return [];

    const active: Record<string, boolean> = {
      'dns-manager': modules.dnsManager || (this.inSwarm() && !this.entryServer() && template.http.length > 0),
      'network-manager': modules.networkManager,
      interconnect: modules.interconnect,
    };

    return template.requires.modules.filter((module) => !active[module]);
  });

  readonly steps = computed((): FpcStep[] => {
    this.revision();

    const template = this.template();
    const ready = !!template && !!this.chosenTarget() && !!this.access() && !this.unsupported() && !this.blockedText();

    return [
      {
        id: 'app',
        label: this.t.stepApp,
        invalid:
          this.loading() || !ready || !this.nameValid() || !template?.installable || this.missingModules().length > 0,
      },
      {
        id: 'settings',
        label: this.t.stepSettings,
        invalid: !template || missingRequiredFields(template, this.values).length > 0 || !limitRowsValid(this.limits),
      },
      {
        id: 'access',
        label: this.t.stepAccess,
        invalid:
          !template ||
          bindingProblems(template, this.bindings).length > 0 ||
          this.entryMissing() ||
          this.missingModules().length > 0,
      },
      { id: 'review', label: this.t.stepReview },
    ];
  });

  constructor() {
    effect(() => {
      if (!this.open()) return;

      untracked(() => this.reset());
    });
  }

  categoryNames(app: AppStoreApp): string {
    return app.categories.map((id) => appCategoryLabel(this.categoryLabels, id)).join(', ');
  }

  text(value: Parameters<typeof appText>[0], fallback = ''): string {
    return appText(value, this.locale, fallback);
  }

  changed(): void {
    this.revision.update((value) => value + 1);
  }

  nameChanged(): void {
    this.nameEdited = true;
    this.changed();
  }

  // ---- Step 1 ----

  chooseApp(key: string): void {
    const app = this.catalog().find((candidate) => `${candidate.repositoryId}/${candidate.name}` === key) ?? null;

    this.chosenApp.set(app);
    this.version.set(app?.latestVersion ?? '');
    this.loadTemplate();
    this.loadTargets();
  }

  appKey(app: AppStoreApp | null): string {
    return app ? `${app.repositoryId}/${app.name}` : '';
  }

  chooseVersion(version: string): void {
    this.version.set(version);
    this.loadTemplate();
    this.loadTargets();
  }

  chooseTarget(key: string): void {
    const places: AppStorePlace[] = [
      ...this.targets().map(({ subscriptionId, itemId }) => ({ subscriptionId, itemId })),
      ...this.swarmTargets().map(({ swarmId }) => ({ swarmId })),
    ];

    this.chosenTarget.set(places.find((place) => placeKey(place) === key) ?? null);
    this.loadOverview();
  }

  targetKey(): string {
    return placeKey(this.chosenTarget());
  }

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

  /** The version can run on the chosen server or swarm. */
  versionFits(version: AppVersionSummary): boolean {
    const place = this.chosenTarget();

    return !place || targetsOf(version).includes(targetOf(place));
  }

  targetsText(app: AppStoreApp): string {
    return targetsText(app);
  }

  // ---- Entry server of a swarm ----

  /** Web addresses need an entry server first. */
  entryMissing(): boolean {
    const template = this.template();

    return this.inSwarm() && !this.entryServer() && !!template && usesWebAddress(template, this.bindings);
  }

  /** New hostname choices; everything that was entered stays. */
  entryChosen(swarm: AppStoreSwarmOverview): void {
    const template = this.template();

    this.swarm.set(swarm);

    if (template) refreshWebDefaults(template, this.bindings, swarm);

    this.changed();
  }

  // ---- Finish ----

  request(): AppInstallRequest | null {
    const app = this.chosenApp();
    const template = this.template();

    if (!app || !template) return null;

    return {
      repositoryId: app.repositoryId,
      app: app.name,
      version: template.version,
      ...(this.name.trim() ? { name: this.name.trim() } : {}),
      values: enteredValues(this.values),
      ...this.cleanBindings(),
    };
  }

  /** Swarms: looks at the local data first, everything open is asked before anything is saved. */
  install(): void {
    const target = this.chosenTarget();
    const request = this.request();

    if (!target || !request || this.busy()) return;

    if (!('swarmId' in target)) {
      this.submit([]);

      return;
    }

    this.busy.set(true);
    this.error.set(null);
    this.service
      .preview(target, request, this.adminMode())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ volumes = [] }) => {
          const fields = this.passwordsForKeptData(volumes);

          if (fields.length > 0) {
            this.busy.set(false);
            this.keptData.set({ volumes, fields });

            return;
          }

          this.continueInstall(volumes);
        },
        error: (error: unknown) => this.failed(error),
      });
  }

  installAnyway(): void {
    const kept = this.keptData();

    if (!kept) return;

    this.keptData.set(null);
    this.keptDataAccepted = this.installationKey();
    this.continueInstall(kept.volumes);
  }

  /** Back to the first empty password; everything that was entered stays. */
  enterPasswords(): void {
    const fields = this.keptData()?.fields ?? [];

    this.keptData.set(null);
    this.openAdvanced.set(fields.some(({ editable }) => editable === 'advanced'));
    this.active.set(1);
    setTimeout(() => document.getElementById(`appEnv-${fields[0]?.key}`)?.focus());
  }

  private passwordsForKeptData(volumes: SwarmStackVolume[]): AppEnvField[] {
    const template = this.template();
    const continues = volumes.some(({ isNew, fixed }) => !isNew && fixed);

    return template && continues && this.keptDataAccepted !== this.installationKey()
      ? emptyGeneratedSecrets(template, this.values)
      : [];
  }

  private installationKey(): string {
    return [this.targetKey(), this.appKey(this.chosenApp()), this.name.trim()].join(' ');
  }

  private continueInstall(volumes: SwarmStackVolume[]): void {
    const target = this.chosenTarget();

    if (target && 'swarmId' in target && openStackVolumes(volumes).length > 0) {
      this.askVolumes(target.swarmId, volumes);

      return;
    }

    this.busy.set(false);
    this.submit([]);
  }

  submit(volumes: SwarmStackVolumeChoice[]): void {
    const target = this.chosenTarget();
    const request = this.request();

    if (!target || !request || this.busy()) return;

    const waits = this.swarmWaits();

    this.busy.set(true);
    this.error.set(null);
    this.service
      .install(target, { ...request, ...(volumes.length > 0 ? { volumes } : {}) }, this.adminMode())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (installation) => {
          this.busy.set(false);
          this.questions.close();
          this.notify.success(waits ? this.t.waitStarted : this.t.started);
          this.installed.emit(installation);
          this.open.set(false);
        },
        error: (error: unknown) => {
          const questioned = questionedVolumes(error);

          if (questioned && 'swarmId' in target) this.askVolumes(target.swarmId, questioned);
          else this.failed(error);
        },
      });
  }

  /** Advanced mode: detached project in the Containers editor of the service, or stack of the swarm. */
  customize(): void {
    const target = this.chosenTarget();
    const request = this.request();

    if (!target || !request || this.busy()) return;

    this.busy.set(true);
    this.error.set(null);
    this.service
      .preview(target, request, this.adminMode())
      .pipe(
        switchMap(async (preview) => ({ preview, containers: await this.offers.find(CONTAINER_MANAGER_CONSOLE) })),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: ({ preview, containers }) => {
          if (!containers) return this.failed(null);

          const files = {
            name: preview.project,
            composeYaml: preview.composeYaml,
            env: preview.env,
            origin: preview.origin,
            notes: preview.warnings,
          };

          this.busy.set(false);
          this.open.set(false);

          if ('swarmId' in target) {
            const { commands, queryParams } = swarmTabLink(target.swarmId, 'stacks', this.adminMode());

            containers.offerStack({ swarmId: target.swarmId, ...files });
            void this.router.navigate(commands, { queryParams });

            return;
          }

          containers.offerProject({ ...target, ...files });
          void this.router.navigate([
            ...(this.adminMode() ? ['/administration'] : ['/']),
            'subscriptions',
            target.subscriptionId,
            'services',
            target.itemId,
            CONTAINER_MANAGER_TAB_ID,
          ]);
        },
        error: (error: unknown) => this.failed(error),
      });
  }

  private askVolumes(swarmId: string, volumes: SwarmStackVolume[]): void {
    this.questions
      .ask(swarmId, this.adminMode(), volumes)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((asked) => {
        if (asked) this.busy.set(false);
        else this.failed(null);
      });
  }

  private failed(error: unknown): void {
    this.busy.set(false);
    this.error.set(appStoreErrorMessage(error));
  }

  hostnames(): string[] {
    const overview = this.access();

    return Object.entries(this.bindings.http ?? {}).flatMap(([, binding]) => {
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
    const app = this.chosenApp();
    const template = this.template();
    const place = this.chosenTarget();
    const target =
      place && 'itemId' in place ? this.targets().find((candidate) => candidate.itemId === place.itemId) : undefined;
    const swarm = this.inSwarm() ? this.swarm() : null;
    const ports = (template?.ports ?? []).map((port) => {
      const binding = this.bindings.ports?.[port.name];
      const mode = binding?.mode ?? port.default;

      return `${this.text(port.label, port.name)}: ${this.modeLabels()[mode]}${mode !== 'private' && binding?.hostPort ? ` (${portNumbers(port, binding.hostPort)})` : ''}`;
    });

    return [
      {
        key: 'app',
        label: this.t.application,
        value: `${this.text(app?.title, app?.name ?? '')} ${template?.version ?? ''}`,
      },
      ...(target ? [{ key: 'service', label: this.t.service, value: target.label }] : []),
      ...(swarm ? [{ key: 'swarm', label: this.t.swarm, value: swarm.swarm.name }] : []),
      { key: 'name', label: this.t.name, value: this.name.trim() },
      ...(this.hostnames().length
        ? [{ key: 'address', label: this.t.address, value: this.hostnames().join(', ') }]
        : []),
      ...(ports.length ? [{ key: 'ports', label: this.t.ports, value: ports.join('; ') }] : []),
    ];
  }

  // ---- Loading ----

  private reset(): void {
    this.active.set(0);
    this.error.set(null);
    this.loadedTemplate.set(null);
    this.overview.set(null);
    this.swarm.set(null);
    this.questions.close();
    this.keptData.set(null);
    this.keptDataAccepted = null;
    this.openAdvanced.set(false);
    this.hostOptions.set(null);
    this.appSearch.set('');
    this.appCategory.set('');
    this.values = {};
    this.bindings = {};
    this.limits = [];
    this.chosenApp.set(this.app());
    this.chosenTarget.set(this.target());
    this.version.set(this.app()?.latestVersion ?? '');
    this.name = '';
    this.nameEdited = false;
    this.changed();

    if (!this.app()) {
      this.service
        .catalog(this.adminMode())
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe({ next: (apps) => this.catalog.set(apps.filter((app) => app.role === 'app' && app.latestVersion)) });
    }

    this.loadTemplate();
    this.loadTargets();
    this.loadOverview();
  }

  private loadTemplate(): void {
    const app = this.chosenApp();
    const version = this.version();

    // The previous template stays shown until the new one arrives (no flicker); the step is blocked meanwhile.
    if (!app || !version) {
      this.loadedTemplate.set(null);

      return;
    }

    this.loading.set(true);
    this.service
      .template(app.repositoryId, app.name, version, this.adminMode())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (template) => {
          // A newer choice was made meanwhile: its own request sets the template.
          if (this.chosenApp() !== app || this.version() !== version) return;

          this.loading.set(false);
          this.loadedTemplate.set(template);
          this.values = {};
          this.limits = limitRowsOf(template);
          this.applyDefaults();
        },
        error: (error: unknown) => {
          this.loading.set(false);
          this.error.set(appStoreErrorMessage(error));
        },
      });
  }

  private loadTargets(): void {
    if (this.target() || this.adminMode()) return;

    const app = this.chosenApp();
    const version = this.version();
    const query = app && version ? { repositoryId: app.repositoryId, app: app.name, version } : undefined;

    forkJoin({
      servers: this.service.targets(query),
      // Without swarms (or with an older API) servers are offered as before.
      swarms: this.service.swarmTargets(query).pipe(catchError(() => of<AppStoreSwarmTarget[]>([]))),
    })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ servers, swarms }) => {
          // A newer choice was made meanwhile.
          if (this.chosenApp() !== app || this.version() !== version) return;

          this.targets.set(servers);
          this.swarmTargets.set(swarms);

          if (!this.chosenTarget()) {
            const server = servers.find((target) => target.compatible);
            const swarm = swarms.find((target) => target.compatible && target.available);

            if (server) this.chooseTarget(placeKey(server));
            else if (swarm) this.chooseTarget(placeKey({ swarmId: swarm.swarmId }));
          }
        },
      });
  }

  private loadOverview(): void {
    const target = this.chosenTarget();

    this.overview.set(null);
    this.swarm.set(null);
    this.hostOptions.set(null);

    if (!target) return;

    if ('swarmId' in target) {
      this.loadSwarm(target);

      return;
    }

    this.service
      .hostOptions(target.subscriptionId, target.itemId, this.adminMode())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (options) => {
          if (this.chosenTarget() !== target) return;

          this.hostOptions.set(options);

          // A free name of the chosen service (not reserved: the install refuses a name taken in the meantime).
          if (!this.nameEdited) this.name = options.suggestedName;

          this.changed();
        },
        error: () => {
          if (this.chosenTarget() !== target) return;

          this.hostOptions.set({ addresses: null, networks: null, resources: null, suggestedName: '' });
        },
      });
    this.service
      .overview(target.subscriptionId, target.itemId, this.adminMode())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (overview) => {
          if (this.chosenTarget() !== target) return;

          this.overview.set(overview);
          this.applyDefaults();
        },
        error: (error: unknown) => this.error.set(appStoreErrorMessage(error)),
      });
  }

  private loadSwarm(target: { swarmId: string }): void {
    this.service
      .swarmOverview(target.swarmId, this.adminMode())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (swarm) => {
          if (this.chosenTarget() !== target) return;

          this.swarm.set(swarm);
          this.hostOptions.set(swarmHostOptions(swarm));

          if (!this.nameEdited) this.name = swarm.suggestedName;

          this.applyDefaults();
        },
        error: (error: unknown) => this.error.set(appStoreErrorMessage(error)),
      });
  }

  private applyDefaults(): void {
    const template = this.template();

    if (!template) return;

    this.bindings = defaultBindings(template, this.access());

    for (const field of template.env) {
      if (field.defaultValue !== null && this.values[field.key] === undefined && field.editable !== 'never') {
        this.values[field.key] = field.defaultValue;
      }
    }

    this.changed();
  }

  /** Bindings without fields that do not apply to the chosen kinds (the server validates the rest). */
  private cleanBindings(): AppBindingsRequest {
    const http = Object.fromEntries(
      Object.entries(this.bindings.http ?? {}).map(([name, binding]) => [
        name,
        binding.enabled === false
          ? { enabled: false }
          : binding.kind === 'dns'
            ? { enabled: true, kind: 'dns' as const, grantId: binding.grantId, recordName: binding.recordName ?? '' }
            : binding.kind === 'custom'
              ? { enabled: true, kind: 'custom' as const, fqdn: binding.fqdn ?? '' }
              : binding.kind === 'random'
                ? { enabled: true, kind: 'random' as const }
                : { enabled: true, kind: 'service' as const },
      ]),
    );
    const ports = Object.fromEntries(
      Object.entries(this.bindings.ports ?? {}).map(([name, binding]) => [
        name,
        {
          mode: binding.mode,
          ...(binding.mode !== 'private' ? { hostPort: Number(binding.hostPort) || null } : {}),
          ...(binding.mode === 'address' ? { address: binding.address ?? '' } : {}),
        },
      ]),
    );
    const template = this.template();
    const limits = template ? limitsRequest(template, this.limits) : undefined;

    return {
      ports,
      http,
      dependencies: this.bindings.dependencies ?? {},
      networks: this.bindings.networks ?? [],
      ...(limits ? { limits } : {}),
    };
  }
}
