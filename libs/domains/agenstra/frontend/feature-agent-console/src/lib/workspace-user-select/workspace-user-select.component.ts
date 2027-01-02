import { Component, DestroyRef, inject, input, model, output, signal, ChangeDetectionStrategy } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { isReferenceAccessDenied } from '@forepath/agenstra/frontend/ui-reference-combobox';
import { AuthService, type UserResponseDto } from '@forepath/identity/frontend';
import { FpcBadgeComponent, FpcTypeaheadSelectComponent } from '@forepath/shared/frontend/ui-components';
import { catchError, debounceTime, distinctUntilChanged, of, skip, switchMap, tap } from 'rxjs';

/**
 * "Add user to workspace" for global admins (2026-10-29): a user typeahead over the user directory
 * (`AuthService.listUsers({ search, limit })`, admin-only) that stores the picked user's email, the value the
 * add-user call already takes. Same pattern as `client-select` (300 ms debounce, chip + clear, "No users found.").
 * A 401 / 403 emits `denied`, so the caller falls back to the plain email field with a hint (never an error).
 */
@Component({
  selector: 'framework-workspace-user-select',
  standalone: true,
  imports: [FpcBadgeComponent, FpcTypeaheadSelectComponent],
  styleUrl: './workspace-user-select.component.scss',
  changeDetection: ChangeDetectionStrategy.Eager,
  templateUrl: './workspace-user-select.component.html',
})
export class WorkspaceUserSelectComponent {
  /** The picked user's email ('' = nothing picked). */
  readonly email = model<string>('');
  readonly disabled = input(false);
  readonly inputId = input('workspaceUserSelect');
  readonly suggestionLimit = input(20);

  /** The user directory answered 401 / 403: the caller shows the plain email field instead. */
  readonly denied = output<void>();

  readonly placeholder = $localize`:@@featureWorkspaceUserSelect-placeholder:Search users by email`;

  private readonly authService = inject(AuthService);
  private readonly destroyRef = inject(DestroyRef);

  readonly searchQuery = signal('');
  readonly suggestionsOpen = signal(false);
  readonly searchResults = signal<UserResponseDto[]>([]);
  readonly loading = signal(false);

  constructor() {
    toObservable(this.searchQuery)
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

          return this.authService.listUsers({ search: term, limit: this.suggestionLimit() }).pipe(
            catchError((error: unknown) => {
              if (isReferenceAccessDenied(error)) {
                this.suggestionsOpen.set(false);
                this.denied.emit();
              }

              return of([] as UserResponseDto[]);
            }),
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

    this.searchResults.set([]);
    this.suggestionsOpen.set(term.length > 0);
    this.loading.set(term.length > 0);
  }

  pickUser(user: UserResponseDto, event: Event): void {
    event.preventDefault();
    this.email.set(user.email);
    this.reset();
  }

  clearSelection(): void {
    this.email.set('');
    this.reset();
  }
}
