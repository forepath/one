import { CommonModule } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  effect,
  inject,
  input,
  model,
  output,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import {
  FpcAlertComponent,
  FpcButtonComponent,
  FpcModalComponent,
  FpcModalFooterDirective,
  FpcSpinnerComponent,
} from '@forepath/shared/frontend/ui-components';

import { AppInstallFormComponent } from '../app-install-form/app-install-form.component';
import {
  bindingProblems,
  bindingsOf,
  enteredValues,
  missingRequiredFields,
} from '../app-install-form/app-install-form.utils';
import { appStoreErrorMessage } from '../application-store.labels';
import { ApplicationStoreService } from '../application-store.service';
import type {
  AppBindingsRequest,
  AppInstallation,
  AppStoreHostOptions,
  AppStoreServiceOverview,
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
  ],
  templateUrl: './app-installation-settings-modal.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
})
export class AppInstallationSettingsModalComponent {
  private readonly service = inject(ApplicationStoreService);
  private readonly notify = inject(NotifyService);
  private readonly destroyRef = inject(DestroyRef);

  readonly open = model(false);
  readonly installation = input.required<AppInstallation>();
  readonly overview = input<AppStoreServiceOverview | null>(null);
  readonly adminMode = input(false);
  readonly saved = output<void>();

  readonly t = {
    title: $localize`:@@featureAppStore-settingsTitle:Change settings`,
    cancel: $localize`:@@featureAppStore-cancel:Cancel`,
    save: $localize`:@@featureAppStore-saveRedeploy:Save and redeploy`,
    started: $localize`:@@featureAppStore-operationStarted:The change started. This tab shows its progress.`,
  };

  readonly template = signal<AppTemplate | null>(null);
  readonly hostOptions = signal<AppStoreHostOptions | null>(null);
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);
  readonly revision = signal(0);
  values: Record<string, string> = {};
  initialValues: Record<string, string> = {};
  bindings: AppBindingsRequest = {};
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
        this.regenerate = [];
        this.hostOptions.set(null);
        this.service
          .hostOptions(installation.subscriptionId, installation.itemId, this.adminMode())
          .pipe(takeUntilDestroyed(this.destroyRef))
          .subscribe({
            next: (options) => this.hostOptions.set(options),
            error: () => this.hostOptions.set({ addresses: null, networks: null, suggestedName: '' }),
          });

        if (!installation.repositoryId) return;

        this.service
          .template(installation.repositoryId, installation.app, installation.version, this.adminMode())
          .pipe(takeUntilDestroyed(this.destroyRef))
          .subscribe({
            next: (template) => this.template.set(template),
            error: (error: unknown) => this.error.set(appStoreErrorMessage(error)),
          });
      });
    });
  }

  valid(): boolean {
    this.revision();

    const template = this.template();

    return (
      !!template &&
      missingRequiredFields(template, this.values).length === 0 &&
      bindingProblems(template, this.bindings).length === 0
    );
  }

  save(): void {
    const row = this.installation();

    this.busy.set(true);
    this.service
      .change(
        row.subscriptionId,
        row.itemId,
        row.id,
        { values: enteredValues(this.values, this.initialValues), regenerate: this.regenerate, ...this.bindings },
        this.adminMode(),
      )
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.busy.set(false);
          this.notify.success(this.t.started);
          this.saved.emit();
          this.open.set(false);
        },
        error: (error: unknown) => {
          this.busy.set(false);
          this.error.set(appStoreErrorMessage(error));
        },
      });
  }
}
