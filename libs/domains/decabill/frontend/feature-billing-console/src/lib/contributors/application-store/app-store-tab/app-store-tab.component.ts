import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  Input,
  OnChanges,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FpcAlertComponent } from '@forepath/shared/frontend/ui-components';
import { Subscription, timer } from 'rxjs';

import { AppInstallationsTableComponent } from '../app-installations-table/app-installations-table.component';
import { APP_STORE_POLL_MS } from '../application-store.constants';
import { appStoreErrorMessage, isBusyStatus } from '../application-store.labels';
import { ApplicationStoreService } from '../application-store.service';
import type { AppStoreServiceOverview } from '../application-store.types';

/** "Applications" tab of a service (the shared ingress included). Polls while an operation runs. */
@Component({
  selector: 'framework-app-store-tab',
  standalone: true,
  imports: [AppInstallationsTableComponent, FpcAlertComponent],
  templateUrl: './app-store-tab.component.html',
  host: { class: 'd-flex flex-column flex-grow-1 min-h-0' },
  changeDetection: ChangeDetectionStrategy.Eager,
})
export class AppStoreTabComponent implements OnInit, OnChanges {
  private readonly service = inject(ApplicationStoreService);
  private readonly destroyRef = inject(DestroyRef);

  @Input() subscriptionId = '';
  @Input() itemId = '';
  @Input() adminMode = false;

  readonly t = {
    limitReached: $localize`:@@featureAppStore-limitReached:This service has reached the maximum number of applications.`,
  };

  readonly overview = signal<AppStoreServiceOverview | null>(null);
  readonly loading = signal(false);
  readonly error = signal<string | null>(null);
  readonly target = signal({ subscriptionId: '', itemId: '' });
  private poll: Subscription | null = null;
  private enteredKey = '';

  readonly canInstall = computed(() => {
    const overview = this.overview();

    return (
      !!overview &&
      overview.installations.filter((installation) => installation.role === 'app').length <
        overview.limits.maxInstallations
    );
  });

  ngOnInit(): void {
    this.enter();
  }

  ngOnChanges(): void {
    this.enter();
  }

  reload(): void {
    if (!this.subscriptionId || !this.itemId) return;

    this.loading.set(true);
    this.service
      .overview(this.subscriptionId, this.itemId, this.adminMode)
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

  private enter(): void {
    const key = `${this.adminMode}:${this.subscriptionId}:${this.itemId}`;

    if (!this.subscriptionId || !this.itemId || key === this.enteredKey) return;

    this.enteredKey = key;
    this.target.set({ subscriptionId: this.subscriptionId, itemId: this.itemId });
    this.overview.set(null);
    this.reload();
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
