import { ChangeDetectionStrategy, Component, DestroyRef, inject, input, model, output, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import {
  AdminInventoryService,
  type InventoryCompartment,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { FpcBadgeComponent, FpcTypeaheadSelectComponent } from '@forepath/shared/frontend/ui-components';
import { catchError, debounceTime, distinctUntilChanged, map, of, skip, switchMap, tap } from 'rxjs';

/** Typeahead over the active compartments of all warehouses (code, name, warehouse). */
@Component({
  selector: 'framework-inventory-compartment-select',
  standalone: true,
  imports: [FpcBadgeComponent, FpcTypeaheadSelectComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './inventory-compartment-select.component.html',
  styleUrl: './inventory-compartment-select.component.scss',
})
export class InventoryCompartmentSelectComponent {
  readonly selected = model<InventoryCompartment | null>(null);
  readonly excludeId = input<string | null>(null);
  readonly disabled = input(false);
  readonly required = input(false);
  readonly inputId = input('inventoryCompartmentSelect');
  readonly placeholder = input(
    $localize`:@@featureInventoryCompartmentSelect-placeholder:Search compartment or warehouse`,
  );
  readonly picked = output<InventoryCompartment | null>();

  private readonly service = inject(AdminInventoryService);
  private readonly destroyRef = inject(DestroyRef);

  readonly query = signal('');
  readonly open = signal(false);
  readonly loading = signal(false);
  readonly results = signal<InventoryCompartment[]>([]);

  constructor() {
    toObservable(this.query)
      .pipe(
        skip(1),
        debounceTime(250),
        distinctUntilChanged(),
        tap(() => this.loading.set(true)),
        switchMap((query) =>
          query.trim()
            ? this.service.listCompartments({ search: query.trim(), limit: 20, activeOnly: true }).pipe(
                map((response) => response.items),
                catchError(() => of([] as InventoryCompartment[])),
              )
            : of([] as InventoryCompartment[]),
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((items) => {
        this.results.set(items);
        this.loading.set(false);
      });
  }

  onQuery(value: string): void {
    this.query.set(value);
    this.open.set(value.trim().length > 0);

    if (!value.trim()) {
      this.results.set([]);
      this.loading.set(false);
    }
  }

  pick(compartment: InventoryCompartment, event: Event): void {
    event.preventDefault();
    this.selected.set(compartment);
    this.picked.emit(compartment);
    this.reset();
  }

  clear(): void {
    this.selected.set(null);
    this.picked.emit(null);
    this.reset();
  }

  reset(): void {
    this.query.set('');
    this.results.set([]);
    this.open.set(false);
    this.loading.set(false);
  }
}
