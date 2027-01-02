import { computed, DestroyRef, inject, Injectable, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import {
  CONTAINER_MANAGER_CONSOLE,
  openStackVolumes,
  type SwarmStackVolume,
  type SwarmStackVolumeChoice,
} from '@decabill/container-manager-api';
import { CONTRIBUTOR_OFFERS } from '@forepath/decabill/frontend/util-contributor-host';
import { NOTIFY } from '@forepath/shared/frontend/util-contributor-ui';
import { Subject, switchMap } from 'rxjs';

import { CONTAINER_MANAGER_TAB_ID } from '../../constants/application-store.constants';
import { appStoreErrorMessage } from '../../labels/app-store-errors.labels';
import { AppInstallationsFacade } from '../../state/app-installations/app-installations.facade';
import type { AppEnvField, AppInstallation } from '../../types/application-store.types';
import { emptyGeneratedSecrets } from '../../utils/app-install-form.utils';
import { swarmTabLink } from '../../utils/app-store-links.utils';
import { questionedVolumes } from '../../utils/app-volume-questions.utils';
import { AppVolumeQuestionsStore } from '../app-installations-table/app-volume-questions.store';

import { AppInstallChoiceStore } from './app-install-choice.store';

/**
 * Carries out what was chosen in the wizard: installs it, or hands it over to the Containers add-on. In a swarm, open
 * questions about local data are asked before anything is saved, and it stops once when an application continues with
 * earlier data but would get new passwords.
 */
@Injectable()
export class AppInstallRunStore {
  private readonly choice = inject(AppInstallChoiceStore);
  private readonly questions = inject(AppVolumeQuestionsStore);
  private readonly facade = inject(AppInstallationsFacade);
  private readonly notify = inject(NOTIFY);
  private readonly router = inject(Router);
  private readonly offers = inject(CONTRIBUTOR_OFFERS);
  private readonly destroyRef = inject(DestroyRef);

  readonly t = {
    install: $localize`:@@application-store-install:Install`,
    started: $localize`:@@application-store-installStarted:The installation started. The Applications tab shows its progress.`,
    waitStarted: $localize`:@@application-store-installWaiting:The installation is saved. It starts as soon as the swarm runs.`,
  };
  readonly busy = signal(false);
  /** Earlier data meets passwords that were left empty: the customer decides before anything is saved. */
  readonly keptData = signal<{ volumes: SwarmStackVolume[]; fields: AppEnvField[] } | null>(null);
  /** The wizard can close. With the installation, unless the choices went to the Containers add-on. */
  readonly finished = new Subject<AppInstallation | null>();
  readonly volumesQuestion = computed(() =>
    this.questions.question({
      saveLabel: this.t.install,
      isSaving: this.busy(),
      error: this.choice.error(),
      confirm: (volumes) => this.submit(volumes),
    }),
  );
  /** Installation (place, application, name) that goes ahead with new passwords. */
  private keptDataAccepted: string | null = null;

  reset(): void {
    this.questions.close();
    this.keptData.set(null);
    this.keptDataAccepted = null;
  }

  /** Swarms: looks at the local data first, everything open is asked before anything is saved. */
  install(): void {
    const target = this.choice.chosenTarget();
    const request = this.choice.request();

    if (!target || !request || this.busy()) return;

    if (!('swarmId' in target)) {
      this.submit([]);

      return;
    }

    this.start();
    this.facade
      .preview(target, request, this.choice.adminMode())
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

  submit(volumes: SwarmStackVolumeChoice[]): void {
    const target = this.choice.chosenTarget();
    const request = this.choice.request();

    if (!target || !request || this.busy()) return;

    const waits = this.choice.swarmWaits();

    this.start();
    this.facade
      .install(target, { ...request, ...(volumes.length > 0 ? { volumes } : {}) }, this.choice.adminMode())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (installation) => {
          this.busy.set(false);
          this.questions.close();
          this.notify.success(waits ? this.t.waitStarted : this.t.started);
          this.finished.next(installation);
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
    const target = this.choice.chosenTarget();
    const request = this.choice.request();
    const adminMode = this.choice.adminMode();

    if (!target || !request || this.busy()) return;

    this.start();
    this.facade
      .preview(target, request, adminMode)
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
          this.finished.next(null);

          if ('swarmId' in target) {
            const { commands, queryParams } = swarmTabLink(target.swarmId, 'stacks', adminMode);

            containers.offerStack({ swarmId: target.swarmId, ...files });
            void this.router.navigate(commands, { queryParams });

            return;
          }

          containers.offerProject({ ...target, ...files });
          void this.router.navigate([
            ...(adminMode ? ['/administration'] : ['/']),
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

  private passwordsForKeptData(volumes: SwarmStackVolume[]): AppEnvField[] {
    const template = this.choice.template();
    const continues = volumes.some(({ isNew, fixed }) => !isNew && fixed);

    return template && continues && this.keptDataAccepted !== this.installationKey()
      ? emptyGeneratedSecrets(template, this.choice.values)
      : [];
  }

  private installationKey(): string {
    return [this.choice.targetKey(), this.choice.appKey(this.choice.chosenApp()), this.choice.name.trim()].join(' ');
  }

  private continueInstall(volumes: SwarmStackVolume[]): void {
    const target = this.choice.chosenTarget();

    if (target && 'swarmId' in target && openStackVolumes(volumes).length > 0) {
      this.askVolumes(target.swarmId, volumes);

      return;
    }

    this.busy.set(false);
    this.submit([]);
  }

  private askVolumes(swarmId: string, volumes: SwarmStackVolume[]): void {
    this.questions
      .ask(swarmId, this.choice.adminMode(), volumes)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((asked) => {
        if (asked) this.busy.set(false);
        else this.failed(null);
      });
  }

  private start(): void {
    this.busy.set(true);
    this.choice.error.set(null);
  }

  private failed(error: unknown): void {
    this.busy.set(false);
    this.choice.error.set(appStoreErrorMessage(error));
  }
}
