import { CommonModule } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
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
import type { SwarmStackVolumeChoice } from '@decabill/container-manager-api';
import { SWARM_VOLUMES_DIALOG } from '@decabill/container-manager-api';
import type { ResourceLimitsRow } from '@forepath/decabill/frontend/ui-server-resources';
import { OfferedDialogDirective } from '@forepath/decabill/frontend/util-contributor-host';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import {
  FpcAlertComponent,
  FpcButtonComponent,
  FpcModalComponent,
  FpcModalFooterDirective,
  FpcSpinnerComponent,
} from '@forepath/shared/frontend/ui-components';
import { map, of, switchMap, type Observable } from 'rxjs';

import { AppInstallFormComponent } from '../app-install-form/app-install-form.component';
import {
  bindingProblems,
  bindingsOf,
  defaultBindings,
  enteredValues,
  limitRowsOf,
  limitRowsValid,
  limitsRequest,
  missingRequiredFields,
} from '../app-install-form/app-install-form.utils';
import { AppVolumeQuestions, questionedVolumes } from '../app-volume-questions';
import { appStoreErrorMessage, settlingText } from '../application-store.labels';
import { ApplicationStoreService } from '../application-store.service';
import { isSettling, placeOf, swarmHostOptions, swarmTemplate } from '../application-store.targets';
import type {
  AppBindingsRequest,
  AppInstallation,
  AppStoreAccessOverview,
  AppStoreHostOptions,
  AppStoreWebEntryServer,
  AppTemplate,
} from '../application-store.types';

/** Changes the settings and access of an installation (redeployed in the background; generated secrets kept). */
@Component({
  selector: 'framework-app-installation-settings-modal',
  standalone: true,
  imports: [
    CommonModule,
    AppInstallFormComponent,
    FpcAlertComponent,
    FpcButtonComponent,
    FpcModalComponent,
    FpcModalFooterDirective,
    FpcSpinnerComponent,
    OfferedDialogDirective,
  ],
  providers: [AppVolumeQuestions],
  templateUrl: './app-installation-settings-modal.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
})
export class AppInstallationSettingsModalComponent {
  private readonly service = inject(ApplicationStoreService);
  private readonly notify = inject(NotifyService);
  private readonly destroyRef = inject(DestroyRef);
  readonly questions = inject(AppVolumeQuestions);
  readonly volumesDialog = SWARM_VOLUMES_DIALOG;
  readonly volumesQuestion = computed(() =>
    this.questions.question({
      saveLabel: this.t.save,
      isSaving: this.busy(),
      error: this.error(),
      confirm: (volumes) => this.save(volumes),
    }),
  );

  readonly open = model(false);
  readonly installation = input.required<AppInstallation>();
  readonly overview = input<AppStoreAccessOverview | null>(null);
  readonly entryServer = input<AppStoreWebEntryServer | null>(null);
  readonly adminMode = input(false);
  readonly saved = output<void>();

  readonly t = {
    title: $localize`:@@featureAppStore-settingsTitle:Change settings`,
    save: $localize`:@@featureAppStore-saveRedeploy:Save and redeploy`,
    started: $localize`:@@featureAppStore-operationStarted:The change started. This tab shows its progress.`,
  };

  readonly settlingText = settlingText;
  readonly template = signal<AppTemplate | null>(null);
  readonly hostOptions = signal<AppStoreHostOptions | null>(null);
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);
  readonly revision = signal(0);
  values: Record<string, string> = {};
  initialValues: Record<string, string> = {};
  bindings: AppBindingsRequest = {};
  limits: ResourceLimitsRow[] = [];
  regenerate: string[] = [];

  constructor() {
    effect(() => {
      if (!this.open()) return;

      const installation = this.installation();

      untracked(() => {
        this.error.set(null);
        this.template.set(null);
        this.values = { ...installation.values };
        this.initialValues = { ...installation.values };
        this.bindings = bindingsOf(installation);
        this.limits = [];
        this.regenerate = [];
        this.hostOptions.set(null);
        this.questions.close();
        this.loadHostOptions(installation);

        if (!installation.repositoryId) return;

        const { repositoryId, app } = installation;

        this.changedVersion(installation)
          .pipe(
            switchMap((version) => this.service.template(repositoryId, app, version, this.adminMode())),
            takeUntilDestroyed(this.destroyRef),
          )
          .subscribe({
            next: (loaded) => {
              const template = installation.swarm ? swarmTemplate(loaded) : loaded;

              if (template.version !== installation.version) this.addDefaults(template);

              this.limits = limitRowsOf(template, installation);
              this.template.set(template);
            },
            error: (error: unknown) => this.error.set(appStoreErrorMessage(error)),
          });
      });
    });
  }

  /** The settings are those of the new version while an update waits for its containers. */
  private changedVersion(installation: AppInstallation): Observable<string> {
    const { pendingOperation, version } = installation;

    if (pendingOperation?.kind !== 'update' || !isSettling(installation)) return of(version);

    return this.service.operations(placeOf(installation), installation.id, this.adminMode()).pipe(
      map((operations) => {
        const target = operations.find(({ id }) => id === pendingOperation.id)?.params['targetVersion'];

        return typeof target === 'string' ? target : version;
      }),
    );
  }

  /** Ports, web addresses and dependencies that only the new version has. */
  private addDefaults(template: AppTemplate): void {
    const { ports, http, dependencies } = defaultBindings(template, this.overview());

    this.bindings = {
      ...this.bindings,
      ports: { ...ports, ...this.bindings.ports },
      http: { ...http, ...this.bindings.http },
      dependencies: { ...dependencies, ...this.bindings.dependencies },
    };
  }

  valid(): boolean {
    this.revision();

    const template = this.template();

    return (
      !!template &&
      missingRequiredFields(template, this.values).length === 0 &&
      bindingProblems(template, this.bindings).length === 0 &&
      limitRowsValid(this.limits)
    );
  }

  save(volumes: SwarmStackVolumeChoice[] = []): void {
    const row = this.installation();
    const template = this.template();
    const limits = template ? limitsRequest(template, this.limits, row) : undefined;

    if (this.busy()) return;

    this.busy.set(true);
    this.error.set(null);
    this.service
      .change(
        placeOf(row),
        row.id,
        {
          values: enteredValues(this.values, this.initialValues),
          regenerate: this.regenerate,
          ...this.bindings,
          ...(limits ? { limits } : {}),
          ...(volumes.length > 0 ? { volumes } : {}),
        },
        this.adminMode(),
      )
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.busy.set(false);
          this.questions.close();
          this.notify.success(this.t.started);
          this.saved.emit();
          this.open.set(false);
        },
        error: (error: unknown) => {
          const questioned = questionedVolumes(error);

          if (questioned && row.swarm) {
            this.questions
              .ask(row.swarm.id, this.adminMode(), questioned)
              .pipe(takeUntilDestroyed(this.destroyRef))
              .subscribe((asked) => {
                this.busy.set(false);

                if (!asked) this.error.set(appStoreErrorMessage(error));
              });

            return;
          }

          this.busy.set(false);
          this.error.set(appStoreErrorMessage(error));
        },
      });
  }

  private loadHostOptions({ subscriptionId, itemId, swarm }: AppInstallation): void {
    const unknown: AppStoreHostOptions = { addresses: null, networks: null, resources: null, suggestedName: '' };
    const options = swarm
      ? this.service.swarmOverview(swarm.id, this.adminMode()).pipe(map(swarmHostOptions))
      : this.service.hostOptions(subscriptionId ?? '', itemId ?? '', this.adminMode());

    options.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (loaded) => this.hostOptions.set(loaded),
      error: () => this.hostOptions.set(unknown),
    });
  }
}
