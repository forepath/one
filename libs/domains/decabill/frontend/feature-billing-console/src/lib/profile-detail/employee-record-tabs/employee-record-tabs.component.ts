import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { LinkedDocumentsDirective } from '@forepath/decabill/frontend/util-contributor-host';

import { VehicleAccidentsListComponent } from '../../vehicles/vehicle-accidents-list/vehicle-accidents-list.component';
import { VehicleFuelListComponent } from '../../vehicles/vehicle-fuel-list/vehicle-fuel-list.component';
import { VehicleTripsListComponent } from '../../vehicles/vehicle-trips-list/vehicle-trips-list.component';
import { EmployeeLendingsComponent } from '../employee-lendings/employee-lendings.component';
import { EmployeeLicenceChecksComponent } from '../employee-licence-checks/employee-licence-checks.component';
import { EmployeeTimeEntriesComponent } from '../employee-time-entries/employee-time-entries.component';

/** Tabs on the page of a employee that belong to areas without a library of their own. Each moves with its area. */
@Component({
  selector: 'framework-employee-record-tabs',
  imports: [
    LinkedDocumentsDirective,
    VehicleAccidentsListComponent,
    VehicleFuelListComponent,
    VehicleTripsListComponent,
    EmployeeLendingsComponent,
    EmployeeLicenceChecksComponent,
    EmployeeTimeEntriesComponent,
  ],
  templateUrl: './employee-record-tabs.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'd-flex flex-column flex-grow-1 min-h-0' },
})
export class EmployeeRecordTabsComponent {
  readonly tab = input.required<string>();
  readonly recordId = input.required<string>();
  /** Account behind the profile. */
  readonly userId = input('');
  readonly name = input('');
}
