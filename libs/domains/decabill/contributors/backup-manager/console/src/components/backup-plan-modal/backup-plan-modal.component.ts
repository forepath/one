import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  input,
  model,
  output,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import {
  FpcAlertComponent,
  FpcButtonComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcFormSwitchComponent,
  FpcItemCardComponent,
  FpcModalComponent,
  FpcModalFooterDirective,
} from '@forepath/shared/frontend/ui-components';
import { NOTIFY } from '@forepath/shared/frontend/util-contributor-ui';

import { BackupPlanContentsComponent } from '../../components/backup-plan-contents/backup-plan-contents.component';
import { BackupPlanScheduleComponent } from '../../components/backup-plan-schedule/backup-plan-schedule.component';
import { fullIntervalLabels } from '../../labels/backup-manager.labels';
import { BackupManagerFacade } from '../../state/backup-manager/backup-manager.facade';
import type {
  BackupContentOptions,
  BackupPlan,
  BackupServiceOverview,
  BackupTarget,
} from '../../types/backup-manager.types';
import { planForm, planInput } from '../../utils/backup-plan-form.utils';

/** Creates and changes a backup plan: what, when, where to and how long. */
@Component({
  selector: 'decabill-backup-plan-modal',
  imports: [
    BackupPlanContentsComponent,
    BackupPlanScheduleComponent,
    FormsModule,
    FpcAlertComponent,
    FpcButtonComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcFormSwitchComponent,
    FpcItemCardComponent,
    FpcModalComponent,
    FpcModalFooterDirective,
  ],
  templateUrl: './backup-plan-modal.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
})
export class BackupPlanModalComponent {
  private readonly facade = inject(BackupManagerFacade);
  private readonly notify = inject(NOTIFY);

  readonly open = model(false);
  readonly overview = input.required<BackupServiceOverview>();
  readonly targets = input<BackupTarget[]>([]);
  readonly plan = input<BackupPlan | null>(null);
  readonly adminMode = input(false);
  readonly saved = output<void>();

  readonly t = {
    create: $localize`:@@backup-manager-createPlan:Add backup plan`,
    edit: $localize`:@@backup-manager-editPlan:Edit backup plan`,
    general: $localize`:@@backup-manager-general:General`,
    name: $localize`:@@backup-manager-name:Name`,
    enabled: $localize`:@@backup-manager-planEnabled:Back up automatically`,
    target: $localize`:@@backup-manager-target:Target`,
    defaultTarget: $localize`:@@backup-manager-defaultTarget:Default target`,
    method: $localize`:@@backup-manager-method:Method and retention`,
    mode: $localize`:@@backup-manager-mode:Method`,
    incremental: $localize`:@@backup-manager-incremental:Incremental (only changes, less storage)`,
    full: $localize`:@@backup-manager-full:Full (every backup is a complete, independent copy)`,
    fullInterval: $localize`:@@backup-manager-fullInterval:New complete copy`,
    keepDaily: $localize`:@@backup-manager-keepDaily:Daily backups to keep`,
    keepWeekly: $localize`:@@backup-manager-keepWeekly:Weekly backups to keep`,
    keepMonthly: $localize`:@@backup-manager-keepMonthly:Monthly backups to keep`,
    save: $localize`:@@backup-manager-save:Save`,
    savedText: $localize`:@@backup-manager-planSaved:The backup plan was saved.`,
  };
  readonly intervals = Object.entries(fullIntervalLabels()).map(([value, label]) => ({ value, label }));

  readonly busy = toSignal(this.facade.busy$('savePlan'), { initialValue: false });
  readonly error = signal<string | null>(null);
  private readonly loadedOptions = toSignal(this.facade.value$('contentOptions'), { initialValue: null });
  private readonly optionsError = toSignal(this.facade.error$('contentOptions'), { initialValue: null });
  /** `null` inside: the server could not say it. */
  readonly options = computed<BackupContentOptions | null>(() =>
    this.optionsError() ? { projects: null, volumes: null, applications: null } : this.loadedOptions(),
  );
  form = planForm(null);

  readonly defaultTargetLabel = computed(() => {
    const target = this.targets().find((entry) => entry.isDefault);

    return target ? `${this.t.defaultTarget} (${target.name})` : this.t.defaultTarget;
  });

  constructor() {
    effect(() => {
      if (!this.open()) return;

      const plan = this.plan();

      untracked(() => {
        this.form = planForm(plan);
        this.error.set(null);
        this.loadOptions();
      });
    });
    this.facade
      .changed$('savePlan')
      .pipe(takeUntilDestroyed())
      .subscribe(() => {
        this.open.set(false);
        this.notify.success(this.t.savedText);
        this.saved.emit();
      });
    this.facade
      .refused$('savePlan')
      .pipe(takeUntilDestroyed())
      .subscribe(({ message }) => this.error.set(message));
    inject(DestroyRef).onDestroy(() => this.facade.closeView('planForm'));
  }

  save(): void {
    const { subscriptionId, subscriptionItemId: itemId } = this.overview();

    this.error.set(null);
    this.facade.change({
      kind: 'savePlan',
      subscriptionId,
      itemId,
      planId: this.plan()?.id ?? null,
      plan: planInput(this.form),
      admin: this.adminMode(),
    });
  }

  private loadOptions(): void {
    const { subscriptionId, subscriptionItemId: itemId, containerManager, applicationStore } = this.overview();

    if (!containerManager && !applicationStore) return;

    this.facade.load({ kind: 'contentOptions', subscriptionId, itemId, admin: this.adminMode() }, { reset: true });
  }
}
