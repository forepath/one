import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  OnChanges,
  type SimpleChanges,
  computed,
  inject,
  input,
  model,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import {
  CustomerCloudAccountsService,
  ServicePlansService,
  type CustomerCloudAccountChoice,
  type OfferLineResponse,
} from '@forepath/decabill/frontend/data-access-billing-console';
import {
  FpcAlertComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcSpinnerComponent,
} from '@forepath/shared/frontend/ui-components';
import { forkJoin, map, of, switchMap, catchError } from 'rxjs';

import { initialCloudAccountSelections } from '../customer-cloud-order.util';

/**
 * Acceptance of an offer with customer cloud plan lines: one cloud account per line, chosen from the customer's valid
 * accounts of the line plan's service type (the employee's recommendation preselected). Customers choose their own
 * accounts; admins recording an acceptance choose from the customer's accounts (names only).
 */
@Component({
  selector: 'framework-offer-cloud-account-choices',
  standalone: true,
  imports: [
    FormsModule,
    RouterLink,
    FpcAlertComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcSpinnerComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './offer-cloud-account-choices.component.html',
})
export class OfferCloudAccountChoicesComponent implements OnChanges {
  private readonly cloudAccounts = inject(CustomerCloudAccountsService);
  private readonly servicePlans = inject(ServicePlansService);
  private readonly destroyRef = inject(DestroyRef);

  readonly prefix = input.required<string>();
  readonly lines = input.required<readonly OfferLineResponse[]>();
  /** `admin`: an employee records the acceptance for `userId`. */
  readonly mode = input<'customer' | 'admin'>('customer');
  readonly userId = input<string | null>(null);
  readonly disabled = input(false);
  /** Chosen account per line id. */
  readonly selections = model<Record<string, string>>({});

  readonly loading = signal(false);
  readonly choicesByLine = signal<Record<string, CustomerCloudAccountChoice[]>>({});
  readonly cloudLines = computed(() => this.lines().filter((line) => line.customerCloud === true && !!line.planId));

  ngOnChanges(changes: SimpleChanges): void {
    // `selections` is two-way bound: only the lines (or who accepts) reload the choices.
    if (changes['lines'] || changes['userId'] || changes['mode']) {
      this.load();
    }
  }

  choicesOf(lineId: string): CustomerCloudAccountChoice[] {
    return this.choicesByLine()[lineId] ?? [];
  }

  isRecommended(line: OfferLineResponse, accountId: string): boolean {
    return !!line.recommendedCloudAccountId && line.recommendedCloudAccountId === accountId;
  }

  select(lineId: string, accountId: string): void {
    this.selections.update((current) => ({ ...current, [lineId]: accountId }));
  }

  private load(): void {
    const lines = this.cloudLines();

    if (!lines.length) {
      this.choicesByLine.set({});
      this.selections.set({});

      return;
    }

    this.loading.set(true);
    forkJoin(
      lines.map((line) =>
        this.servicePlans.getServicePlan(line.planId!).pipe(
          switchMap((plan) => {
            if (!plan.serviceTypeId) {
              return of([] as CustomerCloudAccountChoice[]);
            }

            return this.mode() === 'admin' && this.userId()
              ? this.cloudAccounts.adminChoices(this.userId()!, plan.serviceTypeId)
              : this.cloudAccounts.choices(plan.serviceTypeId);
          }),
          catchError(() => of([] as CustomerCloudAccountChoice[])),
          map((choices) => [line.id, choices] as const),
        ),
      ),
    )
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((entries) => {
        const choicesByLine = Object.fromEntries(entries);

        this.choicesByLine.set(choicesByLine);
        this.selections.set(initialCloudAccountSelections(lines, choicesByLine));
        this.loading.set(false);
      });
  }
}
