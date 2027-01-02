import { ChangeDetectionStrategy, Component, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { OWN_CUSTOMER } from '@decabill/profiles-api';
import {
  CustomerAccountStandingService,
  CustomerTasksService,
  ShopFacade,
  type CustomerTask,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { offeredToken } from '@forepath/decabill/frontend/util-contributor-host';
import { AuthenticationFacade } from '@forepath/identity/frontend';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import {
  FpcBadgeComponent,
  FpcButtonComponent,
  FpcEmptyStateComponent,
  FpcFormCheckComponent,
  FpcPanelComponent,
  FpcPanelGridComponent,
  FpcStepGaugeComponent,
} from '@forepath/shared/frontend/ui-components';
import {
  catchError,
  combineLatest,
  debounceTime,
  distinctUntilChanged,
  filter,
  finalize,
  map,
  merge,
  type Observable,
  of,
  skip,
  startWith,
  switchMap,
} from 'rxjs';

import { CONTRIBUTOR_UI_MODULES } from '../../contributors/contributor-ui.tokens';

import { accountStandingView, type AccountStandingView } from './account-standing';
import { customerTaskPresenters, customerTaskRows, type CustomerTaskRow } from './customer-task.presenters';

/** First dashboard tab: what the customer should do today and how their account stands. */
@Component({
  selector: 'framework-dashboard-home',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FpcBadgeComponent,
    FpcButtonComponent,
    FpcEmptyStateComponent,
    FpcFormCheckComponent,
    FpcPanelComponent,
    FpcPanelGridComponent,
    FpcStepGaugeComponent,
    RouterLink,
  ],
  templateUrl: './dashboard-home.component.html',
  styleUrl: './dashboard-home.component.scss',
})
export class DashboardHomeComponent implements OnInit {
  private readonly tasksService = inject(CustomerTasksService);
  private readonly standingService = inject(CustomerAccountStandingService);
  private readonly profileFacade = inject(offeredToken(OWN_CUSTOMER));
  private readonly shopFacade = inject(ShopFacade);
  private readonly authentication = inject(AuthenticationFacade);
  private readonly notify = inject(NotifyService);
  private readonly destroyRef = inject(DestroyRef);

  private readonly presenters = customerTaskPresenters(inject(CONTRIBUTOR_UI_MODULES));
  /** null until the first answer. */
  protected readonly tasks = signal<CustomerTaskRow[] | null>(null);
  protected readonly tasksLoading = signal(false);
  protected readonly tasksFailed = signal(false);

  /** null until the first answer. */
  protected readonly standing = signal<AccountStandingView | null>(null);
  protected readonly standingFailed = signal(false);
  protected readonly placeholderRows = [0, 1, 2, 3, 4];

  protected readonly tasksTitle = $localize`:@@featureOverview-tasks:Today's tasks`;
  protected readonly standingTitle = $localize`:@@featureOverview-posture:Your account`;
  protected readonly refreshLabel = $localize`:@@featureOverview-refreshTasks:Refresh tasks`;

  ngOnInit(): void {
    this.loadTasks();
    this.loadStanding();
  }

  protected loadTasks(): void {
    this.tasksLoading.set(true);
    this.tasksService
      .list()
      .pipe(
        finalize(() => this.tasksLoading.set(false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (tasks) => {
          this.tasksFailed.set(false);
          this.tasks.set(customerTaskRows(tasks, this.presenters));
        },
        error: () => this.tasksFailed.set(true),
      });
  }

  /** Checked tasks stay where they are until the next load, so no row moves away under the pointer. */
  protected toggle(row: CustomerTaskRow, checked: boolean): void {
    const before = row.task.checkedUntil;
    const until = endOfToday();

    this.setChecked(row.key, checked ? until.toISOString() : null);

    const request = checked
      ? this.tasksService.check(row.task, until).pipe(map(() => undefined))
      : this.tasksService.uncheck(row.task);

    request.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      error: (error: unknown) => {
        this.setChecked(row.key, before);
        this.notify.error(error, {
          fallback: $localize`:@@featureOverview-taskCheckFailed:The task could not be changed.`,
        });
      },
    });
  }

  private setChecked(key: string, checkedUntil: CustomerTask['checkedUntil']): void {
    this.tasks.update(
      (rows) => rows?.map((row) => (row.key === key ? { ...row, task: { ...row.task, checkedUntil } } : row)) ?? null,
    );
  }

  /** Loads once, and again whenever the data behind the checks changes in the store. */
  private loadStanding(): void {
    this.accountChanges()
      .pipe(
        startWith(undefined),
        switchMap(() =>
          this.standingService.get().pipe(
            map(accountStandingView),
            catchError(() => of(null)),
          ),
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((standing) => {
        // A step that may be outdated is worse than none.
        this.standingFailed.set(!standing);
        this.standing.set(standing);
      });
  }

  private accountChanges(): Observable<unknown> {
    const { profileFacade, shopFacade, authentication } = this;
    const once = <T>(value$: Observable<T>, ready$: Observable<boolean>): Observable<string> =>
      combineLatest([value$, ready$]).pipe(
        filter(([, ready]) => ready),
        map(([value]) => JSON.stringify(value ?? null)),
        distinctUntilChanged(),
        // The first value is what the first request already answers.
        skip(1),
      );

    return merge(
      once(profileFacade.profile$, profileFacade.loading$.pipe(map((busy) => !busy))),
      once(shopFacade.deliveryAddresses$, shopFacade.deliveryAddressesLoaded$),
      once(authentication.twoFactorStatus$, authentication.twoFactorStatus$.pipe(map((status) => !!status))),
    ).pipe(debounceTime(0));
  }
}

/** Midnight in the user's time zone: a checked task that is still open is back tomorrow. */
function endOfToday(): Date {
  const end = new Date();

  end.setHours(24, 0, 0, 0);

  return end;
}
