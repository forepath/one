import { ChangeDetectionStrategy, Component, inject, input, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  AdminEmployeeProfilesService,
  ProjectTimeEntriesService,
  type EmployeeTimeEntryItem,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { formatBillingDateTime } from '@forepath/decabill/frontend/ui-billing-format';
import { dbCopyIdItem, DB_DL_DELETE, DB_DL_EDIT } from '@forepath/decabill/frontend/ui-texts';
import {
  FpcAlertComponent,
  FpcButtonComponent,
  FpcConfirmDialogComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcItemCardComponent,
  FpcModalComponent,
  FpcModalFooterDirective,
  fpcCopyText,
  type FpcMenuItem,
  type FpcTableColumn,
} from '@forepath/shared/frontend/ui-components';
import { showModal } from '@forepath/shared/frontend/util-modal-flow';
import type { Observable } from 'rxjs';

import { timeEntryBillingState } from '../../shared/table-states';
import { VehicleRecordSelectComponent } from '../../vehicles/vehicle-record-select/vehicle-record-select.component';
import { profileActionErrorMessage } from '../profile-account-actions/profile-account-actions.component';
import { formatMinutes } from '../profile-detail.util';
import {
  ProfileRelatedListComponent,
  type ProfileRelatedPage,
  type ProfileRelatedQuery,
} from '../profile-related-list/profile-related-list.component';

/** `Date` → `YYYY-MM-DDTHH:mm` in local time (datetime-local inputs). */
export function toDatetimeLocal(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, '0');

  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(
    date.getMinutes(),
  )}`;
}

/**
 * Time entries of one employee across all projects, with the time entry actions of the project page: create (project
 * chosen here, the employee is fixed), edit and delete while unbilled.
 */
@Component({
  selector: 'framework-employee-time-entries',
  standalone: true,
  imports: [
    FormsModule,
    FpcAlertComponent,
    FpcButtonComponent,
    FpcConfirmDialogComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcItemCardComponent,
    FpcModalComponent,
    FpcModalFooterDirective,
    ProfileRelatedListComponent,
    VehicleRecordSelectComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './employee-time-entries.component.html',
  host: { class: 'd-flex flex-column flex-grow-1 min-h-0' },
})
export class EmployeeTimeEntriesComponent {
  private readonly profilesService = inject(AdminEmployeeProfilesService);
  private readonly timeEntriesService = inject(ProjectTimeEntriesService);
  private readonly list = viewChild(ProfileRelatedListComponent);

  readonly profileId = input.required<string>();
  readonly employeeUserId = input.required<string>();
  readonly ariaLabel = input($localize`:@@featureProfileDetail-tabTime:Time entries`);

  readonly addLabel = $localize`:@@featureProfileDetail-addTimeEntry:Add time entry`;
  readonly createTitle = $localize`:@@featureProjectDetail-createTimeTitle:Create time entry`;
  readonly editTitle = $localize`:@@featureProjectDetail-editTimeTitle:Edit time entry`;
  readonly createLabel = $localize`:@@featureProfileDetail-create:Create`;
  readonly saveLabel = $localize`:@@featureProfileDetail-save:Save`;
  readonly modalOpen = signal(false);
  readonly deleteOpen = signal(false);
  readonly saving = signal(false);
  readonly error = signal<string | null>(null);
  editing: EmployeeTimeEntryItem | null = null;
  toDelete: EmployeeTimeEntryItem | null = null;
  form = { projectId: null as string | null, startedAt: '', endedAt: '', description: '' };

  readonly columns: FpcTableColumn<EmployeeTimeEntryItem>[] = [
    { id: 'state', label: '', type: 'state', state: (row) => timeEntryBillingState(!!row.billedAt) },
    {
      id: 'started',
      label: $localize`:@@featureProfileDetail-colStarted:Started`,
      value: (row) => formatBillingDateTime(row.startedAt),
      required: true,
    },
    { id: 'project', label: $localize`:@@featureProfileDetail-colProject:Project`, value: (row) => row.projectName },
    {
      id: 'description',
      label: $localize`:@@featureProfileDetail-colDescription:Description`,
      value: (row) => row.description ?? '-',
      priority: 3,
    },
    {
      id: 'duration',
      label: $localize`:@@featureProfileDetail-colDuration:Duration`,
      value: (row) => formatMinutes(row.durationMinutes),
      align: 'end',
    },
  ];

  readonly load = (q: ProfileRelatedQuery): Observable<ProfileRelatedPage<EmployeeTimeEntryItem>> =>
    this.profilesService.listTimeEntries(this.profileId(), { limit: q.limit, offset: q.offset });
  readonly link = (row: EmployeeTimeEntryItem): string => `/administration/projects/${row.projectId}`;
  readonly rowMenu = (row: EmployeeTimeEntryItem): FpcMenuItem[] => [
    ...(row.billedAt
      ? []
      : [
          { id: 'edit', label: DB_DL_EDIT, icon: 'pencil' },
          { id: 'delete', label: DB_DL_DELETE, icon: 'trash', danger: true, dividerBefore: true },
        ]),
    dbCopyIdItem(),
  ];

  formatMinutes = formatMinutes;

  openCreate(): void {
    const end = new Date();
    const start = new Date(end.getTime() - 60 * 60 * 1000);

    this.editing = null;
    this.form = { projectId: null, startedAt: toDatetimeLocal(start), endedAt: toDatetimeLocal(end), description: '' };
    this.error.set(null);
    showModal(this.modalOpen);
  }

  onRowAction(row: EmployeeTimeEntryItem, action: string): void {
    if (action === 'copy-id') {
      fpcCopyText(row.id);

      return;
    }

    if (row.billedAt) return;

    if (action === 'edit') {
      this.editing = row;
      this.form = {
        projectId: row.projectId,
        startedAt: toDatetimeLocal(new Date(row.startedAt)),
        endedAt: toDatetimeLocal(new Date(row.endedAt)),
        description: row.description ?? '',
      };
      this.error.set(null);
      showModal(this.modalOpen);
    } else if (action === 'delete') {
      this.toDelete = row;
      this.error.set(null);
      showModal(this.deleteOpen);
    }
  }

  formValid(): boolean {
    const { projectId, startedAt, endedAt } = this.form;

    return !!projectId && !!startedAt && !!endedAt && new Date(endedAt).getTime() > new Date(startedAt).getTime();
  }

  submit(): void {
    if (!this.formValid() || this.saving()) return;

    const startedAt = new Date(this.form.startedAt).toISOString();
    const endedAt = new Date(this.form.endedAt).toISOString();
    const description = this.form.description.trim();
    const request = this.editing
      ? this.timeEntriesService.update(this.editing.projectId, this.editing.id, {
          startedAt,
          endedAt,
          description: description || null,
          employeeUserId: this.employeeUserId(),
        })
      : this.timeEntriesService.create(this.form.projectId as string, {
          startedAt,
          endedAt,
          description: description || undefined,
          employeeUserId: this.employeeUserId(),
        });

    this.run(request, this.modalOpen);
  }

  confirmDelete(): void {
    const entry = this.toDelete;

    if (!entry || this.saving()) return;

    this.run(this.timeEntriesService.delete(entry.projectId, entry.id), this.deleteOpen);
  }

  private run(request: Observable<unknown>, open: ReturnType<typeof signal<boolean>>): void {
    this.saving.set(true);
    this.error.set(null);
    request.subscribe({
      next: () => {
        this.saving.set(false);
        open.set(false);
        this.editing = null;
        this.toDelete = null;
        this.list()?.reload();
      },
      error: (error: unknown) => {
        this.saving.set(false);
        this.error.set(
          profileActionErrorMessage(
            error,
            $localize`:@@featureProfileAccount-failed:The action could not be completed.`,
          ),
        );
      },
    });
  }
}
