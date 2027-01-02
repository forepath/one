import { ChangeDetectionStrategy, Component, effect, inject, input, model, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import {
  FpcAlertComponent,
  FpcButtonComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcItemCardComponent,
  FpcModalComponent,
  FpcModalFooterDirective,
} from '@forepath/shared/frontend/ui-components';
import { finalize } from 'rxjs';

import { EmployeeDetailsFacade } from '../../state/employee-details/employee-details.facade';

/** Values the hours of an employee again, after the internal rate has changed. */
@Component({
  selector: 'decabill-revalue-hours-dialog',
  imports: [
    FormsModule,
    FpcAlertComponent,
    FpcButtonComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcItemCardComponent,
    FpcModalComponent,
    FpcModalFooterDirective,
  ],
  templateUrl: './revalue-hours-dialog.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RevalueHoursDialogComponent {
  private readonly profiles = inject(EmployeeDetailsFacade);
  private readonly notify = inject(NotifyService);

  readonly open = model(false);
  readonly profileId = input<string | null>(null);
  readonly name = input('');

  readonly revalued = output<void>();

  readonly from = signal('');
  readonly to = signal('');
  readonly isBusy = signal(false);
  readonly problem = signal<string | null>(null);

  constructor() {
    effect(() => {
      if (!this.open()) return;

      this.from.set('');
      this.to.set('');
      this.problem.set(null);
    });
  }

  /** Without a rate the hours lose their costs. */
  submit(): void {
    const id = this.profileId();

    if (!id || this.isBusy()) return;

    this.isBusy.set(true);
    this.problem.set(null);
    this.profiles
      .revalue(id, { ...(this.from() && { from: this.from() }), ...(this.to() && { to: this.to() }) })
      .pipe(finalize(() => this.isBusy.set(false)))
      .subscribe({
        next: ({ valued, cleared }) => {
          this.notify.success(
            $localize`:@@featureAdminEmployeeProfiles-revalueDone:Hours of ${this.name()}:name: revalued: ${valued}:valued: valued, ${cleared}:cleared: without a rate.`,
          );
          this.open.set(false);
          this.revalued.emit();
        },
        error: (error: { error?: { message?: unknown } } | null) => {
          const message = error?.error?.message;

          this.problem.set(
            typeof message === 'string' && message
              ? message
              : $localize`:@@featureAdminEmployeeProfiles-revalueFailed:The hours could not be revalued.`,
          );
        },
      });
  }
}
