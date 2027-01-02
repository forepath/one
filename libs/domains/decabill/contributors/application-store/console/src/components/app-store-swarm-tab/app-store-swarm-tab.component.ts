import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FpcAlertComponent, FpcButtonComponent } from '@forepath/shared/frontend/ui-components';
import { Subscription, timer } from 'rxjs';

import { APP_STORE_POLL_MS, APP_STORE_WAITING_POLL_MS } from '../../constants/application-store.constants';
import { isBusyStatus } from '../../labels/app-installation.labels';
import { appStoreErrorMessage } from '../../labels/app-store-errors.labels';
import { entryProblemLabels, entryUnreachableText, swarmBlockerLabels } from '../../labels/app-store-swarms.labels';
import { AppInstallationsFacade } from '../../state/app-installations/app-installations.facade';
import type { AppStoreSwarmOverview } from '../../types/application-store.types';
import { AppInstallationsTableComponent } from '../app-installations-table/app-installations-table.component';
import { AppWebEntryModalComponent } from '../app-web-entry-modal/app-web-entry-modal.component';

/** "Applications" tab on the page of a swarm. Looks again while something runs, less often while something waits. */
@Component({
  selector: 'decabill-app-store-swarm-tab',
  imports: [AppInstallationsTableComponent, AppWebEntryModalComponent, FpcAlertComponent, FpcButtonComponent],
  templateUrl: './app-store-swarm-tab.component.html',
  host: { class: 'd-flex flex-column flex-grow-1 min-h-0' },
  changeDetection: ChangeDetectionStrategy.Eager,
})
export class AppStoreSwarmTabComponent {
  private readonly facade = inject(AppInstallationsFacade);
  private readonly destroyRef = inject(DestroyRef);

  /** Id of the swarm. */
  readonly recordId = input.required<string>();
  readonly adminMode = input(false);

  readonly t = {
    limitReached: $localize`:@@application-store-limitReachedSwarm:This swarm has reached the maximum number of applications.`,
    waits: $localize`:@@application-store-swarmWaits:The swarm has not started yet. Applications you install now start together with it.`,
    chooseEntry: $localize`:@@application-store-entryChooseOther:Choose an entry server`,
    pending: $localize`:@@application-store-entryPending:The entry server is being set up.`,
  };

  readonly overview = signal<AppStoreSwarmOverview | null>(null);
  readonly loading = signal(false);
  readonly error = signal<string | null>(null);
  readonly entryOpen = signal(false);
  private poll: Subscription | null = null;
  private request: Subscription | null = null;

  readonly place = computed(() => ({ swarmId: this.recordId() }));
  readonly entryServer = computed(() => this.overview()?.webEntry.servers[0] ?? null);
  readonly blockedText = computed(() => {
    const blocker = this.overview()?.blocker;

    return blocker ? swarmBlockerLabels()[blocker] : null;
  });
  readonly full = computed(() => {
    const overview = this.overview();

    return !!overview && overview.installations.length >= overview.limits.maxInstallations;
  });
  readonly canInstall = computed(() => !!this.overview() && !this.blockedText() && !this.full());
  readonly entryDown = computed(() => entryUnreachableText(this.entryServer()));
  readonly entryProblem = computed(() => {
    const server = this.entryServer();

    if (!server || server.state !== 'problem' || this.entryDown()) return null;

    const reason = (server.problem ? entryProblemLabels()[server.problem] : null) ?? server.error ?? '';
    const name = server.name;

    return $localize`:@@application-store-entryProblem:Web addresses may not be reachable. Entry server ${name}:server:: ${reason}:reason:.`;
  });

  constructor() {
    effect(() => {
      this.place();
      this.adminMode();
      untracked(() => {
        this.overview.set(null);
        this.reload();
      });
    });
  }

  reload(): void {
    this.loading.set(true);
    this.request?.unsubscribe();
    this.request = this.facade
      .swarmOverview(this.recordId(), this.adminMode())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (overview) => {
          this.loading.set(false);
          this.show(overview);
        },
        error: (error: unknown) => {
          this.loading.set(false);
          this.error.set(appStoreErrorMessage(error));
          this.schedule(APP_STORE_WAITING_POLL_MS);
        },
      });
  }

  show(overview: AppStoreSwarmOverview): void {
    const running =
      this.entryPending(overview) ||
      overview.installations.some(
        ({ status, pendingOperation }) =>
          isBusyStatus(status) ||
          (!!pendingOperation && (pendingOperation.status !== 'waiting' || pendingOperation.settling)),
      );

    this.error.set(null);
    this.overview.set(overview);
    // A swarm changes without the customer (servers come and go), so the tab always looks again.
    this.schedule(running ? APP_STORE_POLL_MS : APP_STORE_WAITING_POLL_MS);
  }

  entryPending(overview: AppStoreSwarmOverview): boolean {
    return overview.webEntry.servers.some(({ state }) => state === 'pending');
  }

  private schedule(delay: number): void {
    this.poll?.unsubscribe();
    this.poll = timer(delay)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.reload());
  }
}
