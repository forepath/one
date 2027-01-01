import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import {
  AdminVehiclesService,
  VehiclesFacade,
  type VehicleDriver,
  type VehicleLicenceCheck,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { formatBillingDate } from '@forepath/decabill/frontend/ui-billing-format';
import { dbCopyIdItem, DB_DL_DELETE } from '@forepath/decabill/frontend/ui-texts';
import {
  FpcButtonComponent,
  FpcConfirmDialogComponent,
  fpcCopyText,
  type FpcMenuItem,
  type FpcTableColumn,
} from '@forepath/shared/frontend/ui-components';
import type { Observable } from 'rxjs';

import { VehicleLicenceCheckFormComponent } from '../../vehicles/vehicle-licence-check-form/vehicle-licence-check-form.component';
import {
  ProfileRelatedListComponent,
  type ProfileRelatedPage,
  type ProfileRelatedQuery,
} from '../profile-related-list/profile-related-list.component';

/**
 * Driving licence checks of one employee with the actions of Fleet → Drivers: record a check (the employee is the
 * driver) and delete a check.
 */
@Component({
  selector: 'framework-employee-licence-checks',
  standalone: true,
  imports: [
    FpcButtonComponent,
    FpcConfirmDialogComponent,
    ProfileRelatedListComponent,
    VehicleLicenceCheckFormComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './employee-licence-checks.component.html',
  host: { class: 'd-flex flex-column flex-grow-1 min-h-0' },
})
export class EmployeeLicenceChecksComponent {
  private readonly vehiclesService = inject(AdminVehiclesService);
  private readonly facade = inject(VehiclesFacade);
  private readonly list = viewChild(ProfileRelatedListComponent);
  private readonly lastMutation = toSignal(this.facade.lastMutation$, { initialValue: null });

  readonly driverUserId = input.required<string>();
  readonly driverName = input.required<string>();
  readonly ariaLabel = input($localize`:@@featureProfileDetail-tabLicences:Licence checks`);

  readonly recordLabel = $localize`:@@featureVehiclesDrivers-recordCheck:Record licence check`;
  readonly deleteLabel = DB_DL_DELETE;
  readonly formOpen = signal(false);
  readonly confirmDeleteOpen = signal(false);
  readonly deleteTarget = signal<VehicleLicenceCheck | null>(null);
  readonly mutating = toSignal(this.facade.mutating$, { initialValue: false });
  readonly mutationError = toSignal(this.facade.mutationError$, { initialValue: null });

  /** The employee as the form's fixed driver (only `driverUserId` / `driverName` are read). */
  readonly driver = computed<VehicleDriver>(() => ({
    tenantId: '',
    driverKey: `user:${this.driverUserId()}`,
    driverUserId: this.driverUserId(),
    driverName: this.driverName(),
    lastCheckedOn: null,
    lastResult: null,
    nextCheckDue: null,
    licenceExpiresOn: null,
    licenceClasses: null,
    checkState: 'never_checked',
    tripCount: 0,
  }));

  readonly columns: FpcTableColumn<VehicleLicenceCheck>[] = [
    {
      id: 'checked',
      label: $localize`:@@featureProfileDetail-colChecked:Checked`,
      value: (row) => formatBillingDate(row.checkedOn),
      required: true,
    },
    { id: 'result', label: $localize`:@@featureProfileDetail-colResult:Result`, value: (row) => row.result },
    {
      id: 'classes',
      label: $localize`:@@featureProfileDetail-colClasses:Classes`,
      value: (row) => row.licenceClasses ?? '-',
    },
    {
      id: 'next',
      label: $localize`:@@featureProfileDetail-colNextCheck:Next check`,
      value: (row) => formatBillingDate(row.nextCheckDue),
    },
  ];

  readonly load = (q: ProfileRelatedQuery): Observable<ProfileRelatedPage<VehicleLicenceCheck>> =>
    this.vehiclesService.listLicenceChecks({ ...q, driverUserId: this.driverUserId() });
  readonly rowMenu = (): FpcMenuItem[] => [
    { id: 'delete', label: DB_DL_DELETE, icon: 'trash', danger: true },
    dbCopyIdItem(),
  ];

  constructor() {
    effect(() => {
      const last = this.lastMutation();

      if (last?.kind === 'createLicenceCheck' || last?.kind === 'deleteLicenceCheck') {
        untracked(() => {
          if (last.kind === 'deleteLicenceCheck') {
            this.confirmDeleteOpen.set(false);
            this.deleteTarget.set(null);
          }

          this.list()?.reload();
        });
      }
    });
  }

  openForm(): void {
    this.facade.clearMutation();
    this.formOpen.set(true);
  }

  onRowAction(row: VehicleLicenceCheck, action: string): void {
    if (action === 'copy-id') {
      fpcCopyText(row.id);
    } else if (action === 'delete') {
      this.facade.clearMutation();
      this.deleteTarget.set(row);
      this.confirmDeleteOpen.set(true);
    }
  }

  runDelete(): void {
    const target = this.deleteTarget();

    if (target) this.facade.mutate({ kind: 'deleteLicenceCheck', id: target.id });
  }
}
