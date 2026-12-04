import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, input, model, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import {
  AdminAccountingService,
  AdminInventoryService,
  AdminProjectsService,
  AdminSupplierInvoicesService,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { FpcTypeaheadSelectComponent } from '@forepath/shared/frontend/ui-components';
import { catchError, debounceTime, distinctUntilChanged, map, type Observable, of, skip, switchMap, tap } from 'rxjs';

/** Records a vehicle form links to. */
export type VehicleRecordKind = 'project' | 'supplierInvoice' | 'fixedAsset' | 'warehouse';

interface RecordOption {
  id: string;
  label: string;
  detail: string | null;
}

const LIMIT = 10;

/**
 * Typeahead over projects, supplier invoices, fixed assets or warehouses (server search, debounced), `recordId`
 * two-way. The chosen record shows as the field text (`label` gives the text of a record set from outside, e.g. the
 * project name of a loaded trip); the clear button removes it. A failing source (feature off, no permission) offers
 * nothing.
 */
@Component({
  selector: 'framework-vehicle-record-select',
  standalone: true,
  imports: [FpcTypeaheadSelectComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <fpc-typeahead-select
      class="d-block"
      [inputId]="inputId()"
      [listboxId]="inputId() + '-listbox'"
      [placeholder]="placeholder() ?? defaultPlaceholder()"
      [disabled]="disabled()"
      [loading]="loading()"
      [openOnFocus]="false"
      [query]="displayText()"
      (queryChange)="onQuery($event)"
      [open]="open()"
      (openChange)="onOpenChange($event)"
      (cleared)="clear()"
      [clearAriaLabel]="clearLabel"
      data-testid="vehicle-record-select"
    >
      <div fpcTypeaheadSuggestions>
        @for (option of results(); track option.id) {
          <button
            type="button"
            class="dropdown-item py-2 text-start"
            (mousedown)="pick(option, $event)"
            data-testid="vehicle-record-option"
          >
            <span class="d-block text-truncate">{{ option.label }}</span>
            @if (option.detail) {
              <span class="d-block small text-body-secondary text-truncate">{{ option.detail }}</span>
            }
          </button>
        } @empty {
          <span class="dropdown-item-text text-body-secondary small" i18n="@@featureVehiclesRecordSelect-none"
            >No matches.</span
          >
        }
      </div>
    </fpc-typeahead-select>
  `,
})
export class VehicleRecordSelectComponent {
  readonly kind = input.required<VehicleRecordKind>();
  readonly recordId = model<string | null>(null);
  /** Text of a record chosen before (e.g. from a loaded entry). */
  readonly label = input<string | null>(null);
  readonly inputId = input('vehicleRecordSelect');
  readonly placeholder = input<string | null>(null);
  readonly disabled = input(false);

  private readonly projects = inject(AdminProjectsService);
  private readonly supplierInvoices = inject(AdminSupplierInvoicesService);
  private readonly accounting = inject(AdminAccountingService);
  private readonly inventory = inject(AdminInventoryService);
  private readonly destroyRef = inject(DestroyRef);

  readonly clearLabel = $localize`:@@featureVehiclesRecordSelect-clear:Clear selection`;
  readonly query = signal('');
  readonly editing = signal(false);
  readonly open = signal(false);
  readonly loading = signal(false);
  readonly results = signal<RecordOption[]>([]);
  private readonly picked = signal<RecordOption | null>(null);

  readonly defaultPlaceholder = computed(() => {
    const labels: Record<VehicleRecordKind, string> = {
      project: $localize`:@@featureVehiclesRecordSelect-project:Search project`,
      supplierInvoice: $localize`:@@featureVehiclesRecordSelect-supplierInvoice:Search supplier invoice`,
      fixedAsset: $localize`:@@featureVehiclesRecordSelect-fixedAsset:Search fixed asset`,
      warehouse: $localize`:@@featureVehiclesRecordSelect-warehouse:Search warehouse`,
    };

    return labels[this.kind()];
  });
  readonly selectedLabel = computed(() => {
    const id = this.recordId();

    if (!id) return '';

    const picked = this.picked();

    return picked?.id === id ? picked.label : this.label() || id;
  });
  readonly displayText = computed(() => (this.editing() || !this.recordId() ? this.query() : this.selectedLabel()));

  constructor() {
    toObservable(this.query)
      .pipe(
        skip(1),
        debounceTime(300),
        distinctUntilChanged(),
        tap(() => this.loading.set(true)),
        switchMap((term) => (term.trim() ? this.search(term.trim()) : of([] as RecordOption[]))),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((options) => {
        this.results.set(options);
        this.loading.set(false);
      });
  }

  onQuery(value: string): void {
    if (!this.editing()) {
      if (!value) return;

      const label = this.recordId() ? this.selectedLabel() : '';

      if (label && value.startsWith(label)) value = value.slice(label.length);
    }

    this.editing.set(true);
    this.query.set(value);
    this.open.set(value.trim().length > 0);
  }

  onOpenChange(open: boolean): void {
    this.open.set(open);

    if (!open) {
      this.editing.set(false);
      this.query.set('');
    }
  }

  pick(option: RecordOption, event: Event): void {
    event.preventDefault();
    this.picked.set(option);
    this.recordId.set(option.id);
    this.editing.set(false);
    this.query.set('');
    this.open.set(false);
  }

  clear(): void {
    if (!this.editing() && this.recordId()) {
      this.recordId.set(null);
      this.picked.set(null);
    }

    this.editing.set(false);
    this.query.set('');
    this.results.set([]);
  }

  private search(search: string): Observable<RecordOption[]> {
    const page = { search, limit: LIMIT, offset: 0 };
    let source: Observable<RecordOption[]>;

    switch (this.kind()) {
      case 'project':
        source = this.projects
          .list(page)
          .pipe(
            map((response) =>
              response.items.map((p) => ({ id: p.id, label: p.name, detail: p.customerName ?? p.userEmail ?? null })),
            ),
          );
        break;
      case 'supplierInvoice':
        source = this.supplierInvoices.list(page).pipe(
          map((response) =>
            response.items.map((i) => ({
              id: i.id,
              label: i.invoiceNumber ?? i.id,
              detail: i.supplierName ?? null,
            })),
          ),
        );
        break;
      case 'fixedAsset':
        source = this.accounting
          .listAssets(page)
          .pipe(
            map((response) =>
              response.items.map((a) => ({ id: a.id, label: `${a.assetNumber} ${a.name}`, detail: null })),
            ),
          );
        break;
      case 'warehouse':
        source = this.inventory
          .listWarehouses(page)
          .pipe(
            map((response) =>
              response.items.map((w) => ({ id: w.id, label: `${w.code} ${w.name}`, detail: w.city ?? null })),
            ),
          );
        break;
    }

    return source.pipe(catchError(() => of([] as RecordOption[])));
  }
}
