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
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import {
  FpcAlertComponent,
  FpcBadgeComponent,
  FpcButtonComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcItemCardComponent,
  FpcKeyValueListComponent,
  FpcModalComponent,
  FpcSpinnerComponent,
  FpcStepperComponent,
  type FpcStep,
} from '@forepath/shared/frontend/ui-components';

import { ComposeDraftHandoffService } from '../../compose-draft-handoff.service';
import { AppStoreIconComponent } from '../app-icon/app-icon.component';
import { AppInstallFormComponent } from '../app-install-form/app-install-form.component';
import {
  bindingProblems,
  defaultBindings,
  enteredValues,
  missingRequiredFields,
  portNumbers,
} from '../app-install-form/app-install-form.utils';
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
} from '../application-store.labels';
import { ApplicationStoreService } from '../application-store.service';
import type {
  AppBindingsRequest,
  AppInstallation,
  AppInstallRequest,
  AppStoreApp,
  AppStoreHostOptions,
  AppStoreServiceOverview,
  AppStoreServiceTarget,
  AppTemplate,
} from '../application-store.types';

/**
 * Install wizard of the store (modal): application and version, service and name, settings (the template's `.env`
 * entries), access (hostnames, ports, dependencies, networks) and a review. Opened from the catalog (application
 * given, service chosen here) or from a service's Applications tab (service given, application chosen here).
 * "Customize in Container Manager" renders the same choices as a detached compose project and opens the Container
 * Manager's editor prefilled with it.
 */
@Component({
  selector: 'framework-app-install-modal',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    AppInstallFormComponent,
    AppStoreIconComponent,
    FpcAlertComponent,
    FpcBadgeComponent,
    FpcButtonComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcItemCardComponent,
    FpcKeyValueListComponent,
    FpcModalComponent,
    FpcSpinnerComponent,
    FpcStepperComponent,
  ],
  templateUrl: './app-install-modal.component.html',
  styleUrl: './app-install-modal.component.scss',
  changeDetection: ChangeDetectionStrategy.Eager,
})
export class AppInstallModalComponent {
  private readonly service = inject(ApplicationStoreService);
  private readonly notify = inject(NotifyService);
  private readonly router = inject(Router);
  private readonly handoff = inject(ComposeDraftHandoffService);
  private readonly locale = inject(LOCALE_ID);
  private readonly destroyRef = inject(DestroyRef);

  readonly open = model(false);
  /** Application to install (catalog); null: chosen in the first step. */
  readonly app = input<AppStoreApp | null>(null);
  /** Service to install on (service tab); null: chosen in the first step. */
  readonly target = input<{ subscriptionId: string; itemId: string } | null>(null);
  readonly adminMode = input(false);
  readonly installed = output<AppInstallation>();

  readonly modeLabels = portModeLabels();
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
    chooseService: $localize`:@@featureAppStore-chooseService:Choose a service`,
    noServices: $localize`:@@featureAppStore-noServices:None of your services has the Application Store. Add the add-on to a service first.`,
    incompatible: $localize`:@@featureAppStore-incompatible:not supported`,
    name: $localize`:@@featureAppStore-name:Name`,
    nameHint: $localize`:@@featureAppStore-nameHint:Lower-case letters, digits and -. Unique on the service.`,
    invalidName: $localize`:@@featureAppStore-invalidName:Use lower-case letters, digits and - (starting with a letter).`,
    requires: $localize`:@@featureAppStore-requires:Requires`,
    missingModule: $localize`:@@featureAppStore-missingModule:This application needs add-ons the service does not have.`,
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
    randomAddress: $localize`:@@featureAppStore-randomAddressSummary:a random address (assigned on install)`,
  };

  readonly catalog = signal<AppStoreApp[]>([]);
  readonly targets = signal<AppStoreServiceTarget[]>([]);
  readonly chosenApp = signal<AppStoreApp | null>(null);
  readonly chosenTarget = signal<{ subscriptionId: string; itemId: string } | null>(null);
  readonly version = signal('');
  readonly template = signal<AppTemplate | null>(null);
  readonly overview = signal<AppStoreServiceOverview | null>(null);
  readonly hostOptions = signal<AppStoreHostOptions | null>(null);
  readonly appSearch = signal('');
  readonly appCategory = signal('');
  private readonly categoryLabels = appCategoryLabels();
  readonly categories = computed(() => appCategoryOptions(this.catalog(), this.categoryLabels));
  /** Applications of the card picker matching the chosen category and the search (title, summary, categories, name). */
  readonly visibleApps = computed(() => {
    const query = this.appSearch().trim().toLowerCase();
    const category = this.appCategory();
    const apps = category ? this.catalog().filter((app) => app.categories.includes(category)) : this.catalog();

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

  readonly nameValid = computed(() => {
    this.revision();

    const name = this.name.trim();

    // Empty: the server generates a free name.
    return name === '' || (/^[a-z][a-z0-9-]{0,40}$/.test(name) && name !== 'ingress');
  });

  readonly missingModules = computed(() => {
    const template = this.template();
    const overview = this.overview();

    if (!template || !overview) return [];

    const active: Record<string, boolean> = {
      'dns-manager': overview.modules.dnsManager,
      'network-manager': overview.modules.networkManager,
      interconnect: overview.modules.interconnect,
    };

    return template.requires.modules.filter((module) => !active[module]);
  });

  readonly steps = computed((): FpcStep[] => {
    this.revision();

    const template = this.template();
    const ready = !!template && !!this.chosenTarget() && !!this.overview();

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
        invalid: !template || missingRequiredFields(template, this.values).length > 0,
      },
      {
        id: 'access',
        label: this.t.stepAccess,
        invalid: !template || bindingProblems(template, this.bindings).length > 0,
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
    const target = this.targets().find((candidate) => `${candidate.subscriptionId}/${candidate.itemId}` === key);

    this.chosenTarget.set(target ? { subscriptionId: target.subscriptionId, itemId: target.itemId } : null);
    this.loadOverview();
  }

  targetKey(): string {
    const target = this.chosenTarget();

    return target ? `${target.subscriptionId}/${target.itemId}` : '';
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

  install(): void {
    const target = this.chosenTarget();
    const request = this.request();

    if (!target || !request || this.busy()) return;

    this.busy.set(true);
    this.error.set(null);
    this.service
      .install(target.subscriptionId, target.itemId, request, this.adminMode())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (installation) => {
          this.busy.set(false);
          this.notify.success(this.t.started);
          this.installed.emit(installation);
          this.open.set(false);
        },
        error: (error: unknown) => {
          this.busy.set(false);
          this.error.set(appStoreErrorMessage(error));
        },
      });
  }

  /** Advanced mode: detached project in the Container Manager's editor of the service. */
  customize(): void {
    const target = this.chosenTarget();
    const request = this.request();

    if (!target || !request || this.busy()) return;

    this.busy.set(true);
    this.error.set(null);
    this.service
      .preview(target.subscriptionId, target.itemId, request, this.adminMode())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (preview) => {
          this.busy.set(false);
          this.handoff.offer({
            subscriptionId: target.subscriptionId,
            itemId: target.itemId,
            name: preview.project,
            composeYaml: preview.composeYaml,
            env: preview.env,
            origin: preview.origin,
            notes: preview.warnings,
          });
          this.open.set(false);
          void this.router.navigate([
            ...(this.adminMode() ? ['/administration'] : ['/']),
            'subscriptions',
            target.subscriptionId,
            'services',
            target.itemId,
            CONTAINER_MANAGER_TAB_ID,
          ]);
        },
        error: (error: unknown) => {
          this.busy.set(false);
          this.error.set(appStoreErrorMessage(error));
        },
      });
  }

  hostnames(): string[] {
    const overview = this.overview();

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
    const target = this.targets().find((candidate) => candidate.itemId === this.chosenTarget()?.itemId);
    const ports = (template?.ports ?? []).map((port) => {
      const binding = this.bindings.ports?.[port.name];
      const mode = binding?.mode ?? port.default;

      return `${this.text(port.label, port.name)}: ${this.modeLabels[mode]}${mode !== 'private' && binding?.hostPort ? ` (${portNumbers(port, binding.hostPort)})` : ''}`;
    });

    return [
      {
        key: 'app',
        label: this.t.application,
        value: `${this.text(app?.title, app?.name ?? '')} ${template?.version ?? ''}`,
      },
      ...(target ? [{ key: 'service', label: this.t.service, value: target.label }] : []),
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
    this.template.set(null);
    this.overview.set(null);
    this.hostOptions.set(null);
    this.appSearch.set('');
    this.appCategory.set('');
    this.values = {};
    this.bindings = {};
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
      this.template.set(null);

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
          this.template.set(template);
          this.values = {};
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

    this.service
      .targets(app && version ? { repositoryId: app.repositoryId, app: app.name, version } : undefined)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (targets) => {
          this.targets.set(targets);

          if (!this.chosenTarget()) {
            const first = targets.find((target) => target.compatible);

            if (first) this.chooseTarget(`${first.subscriptionId}/${first.itemId}`);
          }
        },
      });
  }

  private loadOverview(): void {
    const target = this.chosenTarget();

    this.overview.set(null);
    this.hostOptions.set(null);

    if (!target) return;

    this.service
      .hostOptions(target.subscriptionId, target.itemId, this.adminMode())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (options) => {
          this.hostOptions.set(options);

          // A free name of the chosen service (not reserved: the install refuses a name taken in the meantime).
          if (!this.nameEdited) this.name = options.suggestedName;

          this.changed();
        },
        error: () => this.hostOptions.set({ addresses: null, networks: null, suggestedName: '' }),
      });
    this.service
      .overview(target.subscriptionId, target.itemId, this.adminMode())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (overview) => {
          this.overview.set(overview);
          this.applyDefaults();
        },
        error: (error: unknown) => this.error.set(appStoreErrorMessage(error)),
      });
  }

  private applyDefaults(): void {
    const template = this.template();

    if (!template) return;

    this.bindings = defaultBindings(template, this.overview());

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

    return { ports, http, dependencies: this.bindings.dependencies ?? {}, networks: this.bindings.networks ?? [] };
  }
}
