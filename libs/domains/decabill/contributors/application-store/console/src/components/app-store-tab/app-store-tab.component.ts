import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FpcAlertComponent } from '@forepath/shared/frontend/ui-components';
import { Subscription, timer } from 'rxjs';

import { APP_STORE_POLL_MS } from '../../constants/application-store.constants';
import { isBusyStatus } from '../../labels/app-installation.labels';
import { appStoreErrorMessage } from '../../labels/app-store-errors.labels';
import { AppInstallationsFacade } from '../../state/app-installations/app-installations.facade';
import type { AppStoreServiceOverview } from '../../types/application-store.types';
import { AppInstallationsTableComponent } from '../app-installations-table/app-installations-table.component';

/** "Applications" tab of a service (the shared ingress included). Polls while an operation runs. */
@Component({
  selector: 'decabill-app-store-tab',
  imports: [AppInstallationsTableComponent, FpcAlertComponent],
  templateUrl: './app-store-tab.component.html',
  host: { class: 'd-flex flex-column flex-grow-1 min-h-0' },
  changeDetection: ChangeDetectionStrategy.Eager,
})
export class AppStoreTabComponent {
  private readonly facade = inject(AppInstallationsFacade);
  private readonly destroyRef = inject(DestroyRef);

  readonly subscriptionId = input.required<string>();
  readonly itemId = input.required<string>();
  readonly adminMode = input(false);

  readonly t = {
    limitReached: $localize`:@@application-store-limitReached:This service has reached the maximum number of applications.`,
  };

  readonly overview = signal<AppStoreServiceOverview | null>(null);
  readonly loading = signal(false);
  readonly error = signal<string | null>(null);
  readonly target = computed(() => ({ subscriptionId: this.subscriptionId(), itemId: this.itemId() }));
  private poll: Subscription | null = null;

  readonly canInstall = computed(() => {
    const overview = this.overview();

    return (
      !!overview &&
      overview.installations.filter((installation) => installation.role === 'app').length <
        overview.limits.maxInstallations
    );
  });

  constructor() {
    effect(() => {
      this.target();
      this.adminMode();
      untracked(() => {
        this.overview.set(null);
        this.reload();
      });
    });
  }

  reload(): void {
    this.loading.set(true);
    this.facade
      .overview(this.subscriptionId(), this.itemId(), this.adminMode())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (overview) => {
          this.loading.set(false);
          this.error.set(null);
          this.overview.set(overview);
          this.schedulePoll(overview);
        },
        error: (error: unknown) => {
          this.loading.set(false);
          this.error.set(appStoreErrorMessage(error));
        },
      });
  }

  private schedulePoll(overview: AppStoreServiceOverview): void {
    this.poll?.unsubscribe();
    this.poll = null;

    if (
      overview.installations.some((installation) => isBusyStatus(installation.status) || installation.pendingOperation)
    ) {
      this.poll = timer(APP_STORE_POLL_MS)
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe(() => this.reload());
    }
  }
}
