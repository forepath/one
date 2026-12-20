import { CommonModule } from '@angular/common';
import {
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  output,
  model,
  signal,
  ChangeDetectionStrategy,
} from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { AuthService, type UserResponseDto } from '@forepath/identity/frontend';
import { FpcBadgeComponent, FpcTypeaheadSelectComponent } from '@forepath/shared/frontend/ui-components';
import { catchError, debounceTime, distinctUntilChanged, map, of, skip, switchMap, tap } from 'rxjs';

@Component({
  selector: 'framework-billing-admin-user-select',
  standalone: true,
  imports: [CommonModule, FpcBadgeComponent, FpcTypeaheadSelectComponent],
  templateUrl: './billing-admin-user-select.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './billing-admin-user-select.component.scss',
})
export class BillingAdminUserSelectComponent {
  /** Optional cache for resolving the selected user label (e.g. full user list on parent page). */
  readonly users = input<UserResponseDto[]>([]);
  readonly selectedUserId = model<string>('');
  readonly disabled = input(false);
  readonly required = input(false);
  readonly inputId = input('billingAdminUserSelect');
  readonly placeholder = input($localize`:@@featureBillingAdminUserSelect-placeholder:Search by email or ID`);
  readonly showSuggestionsOnFocus = input(false);
  readonly suggestionLimit = input(20);
  /** Only offer accounts with one of these roles (e.g. admins and managers for employee profiles); null = all. */
  readonly roles = input<readonly string[] | null>(null);
  /** The picked account (null when cleared), for callers that show its email without another lookup. */
  readonly selectedUserChange = output<UserResponseDto | null>();

  private readonly authService = inject(AuthService);
  private readonly destroyRef = inject(DestroyRef);

  readonly searchQuery = signal('');
  readonly searchQuery$ = toObservable(this.searchQuery);
  readonly suggestionsOpen = signal(false);
  readonly searchResults = signal<UserResponseDto[]>([]);
  readonly loading = signal(false);
  private readonly pickedUser = signal<UserResponseDto | null>(null);

  readonly filteredUsers = computed(() => this.searchResults());

  readonly selectedUser = computed(() => {
    const selectedUserId = this.selectedUserId();

    if (!selectedUserId) {
      return null;
    }

    return (
      this.users().find((user) => user.id === selectedUserId) ??
      (this.pickedUser()?.id === selectedUserId ? this.pickedUser() : null) ??
      this.searchResults().find((user) => user.id === selectedUserId) ??
      null
    );
  });

  constructor() {
    effect(() => {
      if (!this.selectedUserId()) {
        this.pickedUser.set(null);
      }
    });

    this.searchQuery$
      .pipe(
        skip(1),
        debounceTime(300),
        distinctUntilChanged(),
        tap(() => this.loading.set(true)),
        switchMap((query) => {
          const term = query.trim();

          if (!term) {
            return of([] as UserResponseDto[]);
          }

          const roles = this.roles();

          return (
            this.authService
              // A role filter is applied to the results, so fetch a wider page to still fill the suggestions.
              .listUsers({
                search: term,
                limit: roles ? Math.max(this.suggestionLimit(), 100) : this.suggestionLimit(),
              })
              .pipe(
                map((users) =>
                  roles ? users.filter((user) => roles.includes(user.role)).slice(0, this.suggestionLimit()) : users,
                ),
                catchError(() => of([] as UserResponseDto[])),
              )
          );
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((users) => {
        this.searchResults.set(users);
        this.loading.set(false);
      });
  }

  reset(): void {
    this.searchQuery.set('');
    this.searchResults.set([]);
    this.suggestionsOpen.set(false);
    this.loading.set(false);
  }

  onSearchChange(value: string): void {
    this.searchQuery.set(value);
    const term = value.trim();

    if (term.length > 0 || this.showSuggestionsOnFocus()) {
      this.suggestionsOpen.set(true);

      if (term.length > 0) {
        this.loading.set(true);
        this.searchResults.set([]);
      } else {
        this.loading.set(false);
        this.searchResults.set([]);
      }
    } else {
      this.suggestionsOpen.set(false);
      this.loading.set(false);
      this.searchResults.set([]);
    }
  }

  pickUser(user: UserResponseDto, event: Event): void {
    event.preventDefault();
    this.pickedUser.set(user);
    this.selectedUserId.set(user.id);
    this.selectedUserChange.emit(user);
    this.searchQuery.set('');
    this.searchResults.set([]);
    this.suggestionsOpen.set(false);
  }

  clearSelection(): void {
    this.pickedUser.set(null);
    this.selectedUserId.set('');
    this.selectedUserChange.emit(null);
    this.reset();
  }
}
