import { ChangeDetectionStrategy, Component, computed, inject, input, model, signal } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import {
  AdminCostCentersService,
  type CostCenterListItem,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { FpcTypeaheadSelectComponent } from '@forepath/shared/frontend/ui-components';
import { catchError, map, type Observable, of, shareReplay, switchMap } from 'rxjs';

/** Short-lived cache of the cost center options per viewed tenant (many selects on one form share one request). */
const OPTIONS_TTL_MS = 30_000;
const cache = new Map<string, { at: number; options$: Observable<CostCenterListItem[]> }>();

export function costCenterOptions$(
  service: AdminCostCentersService,
  viewTenantId: string | null | undefined,
): Observable<CostCenterListItem[]> {
  const key = viewTenantId || '';
  const hit = cache.get(key);

  if (hit && Date.now() - hit.at < OPTIONS_TTL_MS) return hit.options$;

  const options$ = service.list({}, viewTenantId || undefined).pipe(
    catchError(() => of([] as CostCenterListItem[])),
    shareReplay({ bufferSize: 1, refCount: false }),
  );

  cache.set(key, { at: Date.now(), options$ });

  return options$;
}

/** Drops cached options (after cost centers changed). */
export function resetCostCenterOptionsCache(): void {
  cache.clear();
}

/**
 * Cost center picker (internal controlling): typeahead over the tenant's cost centers by number or name,
 * `costCenterId` two-way. The chosen cost center shows as the field text with a clear button (empty = automatic / next rule
 * of the defaults chain). Inactive cost centers are offered only while selected.
 */
@Component({
  selector: 'framework-cost-center-select',
  standalone: true,
  imports: [FpcTypeaheadSelectComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <!-- One control for both states (same height and width): the chosen cost center is shown as the field text. -->
    <fpc-typeahead-select
      class="d-block"
      [inputId]="inputId()"
      [listboxId]="inputId() + '-listbox'"
      [placeholder]="emptyLabel()"
      [disabled]="disabled()"
      [query]="displayText()"
      (queryChange)="onQuery($event)"
      [open]="open()"
      (openChange)="onOpenChange($event)"
      (cleared)="clear()"
      [clearAriaLabel]="clearLabel"
      [attr.data-selected]="selected() ? 'true' : null"
      data-testid="cost-center-select"
    >
      <div fpcTypeaheadSuggestions>
        @for (option of matches(); track option.id) {
          <button
            type="button"
            class="dropdown-item py-2 text-start"
            (mousedown)="pick(option.id, $event)"
            data-testid="cost-center-option"
          >
            <span class="font-monospace me-2">{{ option.number }}</span
            >{{ option.name }}
          </button>
        } @empty {
          <span class="dropdown-item-text text-body-secondary small" i18n="@@featureCostCenterSelect-none"
            >No cost centers found.</span
          >
        }
      </div>
    </fpc-typeahead-select>
  `,
})
export class CostCenterSelectComponent {
  readonly costCenterId = model<string | null>(null);
  readonly inputId = input('costCenterSelect');
  readonly disabled = input(false);
  /** Viewed tenant (`null` = own tenant). */
  readonly viewTenantId = input<string | null>(null);
  readonly emptyLabel = input($localize`:@@featureCostCenterSelect-automatic:Automatic (defaults)`);
  /** Cost centers that cannot be chosen (e.g. a cost center itself and its sub cost centers as parent). */
  readonly excludeIds = input<readonly string[]>([]);

  private readonly service = inject(AdminCostCentersService);
  private readonly options = toSignal(
    toObservable(this.viewTenantId).pipe(
      switchMap((tenant) => costCenterOptions$(this.service, tenant === 'all' ? null : tenant)),
      map((items) => [...items].sort((a, b) => a.number.localeCompare(b.number))),
    ),
    { initialValue: [] as CostCenterListItem[] },
  );

  readonly clearLabel = $localize`:@@featureCostCenterSelect-clearAria:Clear cost center`;
  readonly query = signal('');
  /** The user is typing a search (the field then shows the query instead of the chosen cost center). */
  readonly editing = signal(false);
  readonly open = signal(false);
  readonly selected = computed(() => this.options().find((option) => option.id === this.costCenterId()) ?? null);
  readonly displayText = computed(() => {
    const center = this.selected();

    return this.editing() || !center ? this.query() : `${center.number} ${center.name}`;
  });
  readonly matches = computed(() => {
    const term = this.editing() ? this.query().trim().toLowerCase() : '';

    return this.options()
      .filter((option) => option.active && !this.excludeIds().includes(option.id))
      .filter(
        (option) => !term || option.number.toLowerCase().includes(term) || option.name.toLowerCase().includes(term),
      )
      .slice(0, 50);
  });

  onQuery(value: string): void {
    const center = this.selected();

    if (!this.editing()) {
      // The clear button empties the field before it reports `cleared`: not a search.
      if (!value) return;

      // Typing into the shown cost center searches only for what was typed.
      const label = center ? `${center.number} ${center.name}` : '';

      if (label && value.startsWith(label)) value = value.slice(label.length);
    }

    this.editing.set(true);
    this.query.set(value);
  }

  onOpenChange(open: boolean): void {
    this.open.set(open);

    // Closing without a pick restores the chosen cost center as field text.
    if (!open) {
      this.editing.set(false);
      this.query.set('');
    }
  }

  pick(id: string, event: Event): void {
    event.preventDefault();
    this.costCenterId.set(id);
    this.editing.set(false);
    this.query.set('');
    this.open.set(false);
  }

  /** Clear button: removes the chosen cost center (or the typed search). */
  clear(): void {
    if (!this.editing() && this.selected()) {
      this.costCenterId.set(null);
    }

    this.editing.set(false);
    this.query.set('');
  }
}
