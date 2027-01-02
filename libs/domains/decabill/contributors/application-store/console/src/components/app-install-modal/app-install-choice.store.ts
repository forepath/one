import { computed, DestroyRef, inject, Injectable, LOCALE_ID, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import type { ResourceLimitsRow } from '@forepath/decabill/frontend/ui-server-resources';
import { catchError, forkJoin, of } from 'rxjs';

import {
  appCategoryLabel,
  appCategoryLabels,
  appCategoryOptions,
  appText,
} from '../../labels/app-store-catalog.labels';
import { appStoreErrorMessage } from '../../labels/app-store-errors.labels';
import { swarmBlockerLabels } from '../../labels/app-store-swarms.labels';
import { AppCatalogFacade } from '../../state/app-catalog/app-catalog.facade';
import { AppInstallationsFacade } from '../../state/app-installations/app-installations.facade';
import type {
  AppBindingsRequest,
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
} from '../../types/application-store.types';
import {
  bindingProblems,
  cleanBindings,
  defaultBindings,
  enteredValues,
  limitRowsOf,
  limitRowsValid,
  missingRequiredFields,
  refreshWebDefaults,
  usesWebAddress,
} from '../../utils/app-install-form.utils';
import { placeKey, swarmHostOptions, swarmTemplate, targetOf, targetsOf } from '../../utils/app-store-targets.utils';

/** What is installed, where, and how it is set up. Belongs to one install wizard; it also loads what the choices need. */
@Injectable()
export class AppInstallChoiceStore {
  private readonly catalogFacade = inject(AppCatalogFacade);
  private readonly facade = inject(AppInstallationsFacade);
  private readonly locale = inject(LOCALE_ID);
  private readonly destroyRef = inject(DestroyRef);

  /** Application of the catalog page; null: chosen in the first step. */
  readonly givenApp = signal<AppStoreApp | null>(null);
  /** Server or swarm of the tab; null: chosen in the first step. */
  readonly givenTarget = signal<AppStorePlace | null>(null);
  readonly adminMode = signal(false);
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
    const place = this.givenTarget();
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
  readonly error = signal<string | null>(null);
  /** Bumped on every form edit (the form edits plain objects). */
  readonly revision = signal(0);
  name = '';
  /** The customer typed a name: suggestions no longer replace it. */
  nameEdited = false;
  values: Record<string, string> = {};
  bindings: AppBindingsRequest = {};
  limits: ResourceLimitsRow[] = [];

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

  /** Steps that something is missing in. */
  readonly invalid = computed(() => {
    this.revision();

    const template = this.template();
    const ready = !!template && !!this.chosenTarget() && !!this.access() && !this.unsupported() && !this.blockedText();

    return {
      app: this.loading() || !ready || !this.nameValid() || !template?.installable || this.missingModules().length > 0,
      settings: !template || missingRequiredFields(template, this.values).length > 0 || !limitRowsValid(this.limits),
      access:
        !template ||
        bindingProblems(template, this.bindings).length > 0 ||
        this.entryMissing() ||
        this.missingModules().length > 0,
    };
  });

  /** Starts over for the application and the target that the wizard was opened with. */
  reset(app: AppStoreApp | null, target: AppStorePlace | null, adminMode: boolean): void {
    this.givenApp.set(app);
    this.givenTarget.set(target);
    this.adminMode.set(adminMode);
    this.error.set(null);
    this.loadedTemplate.set(null);
    this.overview.set(null);
    this.swarm.set(null);
    this.hostOptions.set(null);
    this.appSearch.set('');
    this.appCategory.set('');
    this.values = {};
    this.bindings = {};
    this.limits = [];
    this.chosenApp.set(app);
    this.chosenTarget.set(target);
    this.version.set(app?.latestVersion ?? '');
    this.name = '';
    this.nameEdited = false;
    this.changed();

    if (!app) {
      this.catalogFacade
        .catalog(adminMode)
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe({ next: (apps) => this.catalog.set(apps.filter((app) => app.role === 'app' && app.latestVersion)) });
    }

    this.loadTemplate();
    this.loadTargets();
    this.loadOverview();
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

  /** The version can run on the chosen server or swarm. */
  versionFits(version: AppVersionSummary): boolean {
    const place = this.chosenTarget();

    return !place || targetsOf(version).includes(targetOf(place));
  }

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
      ...cleanBindings(template, this.bindings, this.limits),
    };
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
    this.catalogFacade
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
    if (this.givenTarget() || this.adminMode()) return;

    const app = this.chosenApp();
    const version = this.version();
    const query = app && version ? { repositoryId: app.repositoryId, app: app.name, version } : undefined;

    forkJoin({
      servers: this.catalogFacade.targets(query),
      // Without swarms (or with an older API) servers are offered as before.
      swarms: this.catalogFacade.swarmTargets(query).pipe(catchError(() => of<AppStoreSwarmTarget[]>([]))),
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

    this.facade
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
    this.facade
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
    this.facade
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
}
