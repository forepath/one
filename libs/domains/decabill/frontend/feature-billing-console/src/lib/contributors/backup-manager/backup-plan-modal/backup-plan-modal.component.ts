import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  LOCALE_ID,
  computed,
  effect,
  inject,
  input,
  model,
  output,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import {
  FpcAlertComponent,
  FpcButtonComponent,
  FpcCheckPickerComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcFormSwitchComponent,
  FpcItemCardComponent,
  FpcLabelComponent,
  FpcListEditorComponent,
  FpcListEditorItemDirective,
  FpcModalComponent,
  FpcModalFooterDirective,
  type FpcCheckPickerItem,
} from '@forepath/shared/frontend/ui-components';

import { backupErrorMessage, fullIntervalLabels, weekdayNames } from '../backup-manager.labels';
import { BackupManagerService } from '../backup-manager.service';
import type {
  BackupContentOptions,
  BackupFrequency,
  BackupFullInterval,
  BackupMode,
  BackupPlan,
  BackupPlanInput,
  BackupServiceOverview,
  BackupTarget,
} from '../backup-manager.types';

export interface BackupPlanForm {
  name: string;
  enabled: boolean;
  targetId: string;
  mode: BackupMode;
  fullInterval: BackupFullInterval;
  frequency: BackupFrequency;
  everyHours: string | number;
  time: string;
  weekday: string | number;
  dayOfMonth: string | number;
  timezone: string;
  entireServer: string;
  paths: Array<{ value: string }>;
  excludes: Array<{ value: string }>;
  projects: string[];
  volumes: string[];
  applications: string[];
  daily: string | number;
  weekly: string | number;
  monthly: string | number;
  containers: BackupContainerHandling;
  maxPause: string | number;
}

/** What happens to containers during the copy: one choice, so stopping and pausing cannot be combined. */
export type BackupContainerHandling = 'run' | 'pause' | 'stop';

const rowsOf = (values: readonly string[]) => values.map((value) => ({ value }));
const valuesOf = (rows: ReadonlyArray<{ value: string }>) => rows.map((row) => row.value.trim()).filter(Boolean);

export function planForm(plan: BackupPlan | null): BackupPlanForm {
  const schedule = plan?.schedule;

  return {
    name: plan?.name ?? '',
    enabled: plan?.enabled ?? true,
    targetId: plan?.targetId ?? '',
    mode: plan?.mode ?? 'incremental',
    fullInterval: plan?.fullInterval ?? 'never',
    frequency: schedule?.frequency ?? 'daily',
    everyHours: schedule?.everyHours ?? 6,
    time: schedule?.time ?? '02:00',
    weekday: schedule?.weekday ?? 1,
    dayOfMonth: schedule?.dayOfMonth ?? 1,
    timezone: schedule?.timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone ?? 'UTC',
    entireServer: String(plan?.contents.entireServer ?? true),
    paths: rowsOf(plan?.contents.paths ?? []),
    excludes: rowsOf(plan?.contents.excludes ?? []),
    projects: plan?.contents.projects ?? [],
    volumes: plan?.contents.volumes ?? [],
    applications: plan?.contents.applications ?? [],
    daily: plan?.retention.daily ?? 7,
    weekly: plan?.retention.weekly ?? 4,
    monthly: plan?.retention.monthly ?? 3,
    containers: plan?.stopContainers ? 'stop' : plan?.pauseContainers ? 'pause' : 'run',
    maxPause: plan?.maxPauseSeconds ?? 60,
  };
}

export function planInput(form: BackupPlanForm): BackupPlanInput {
  const entireServer = form.entireServer === 'true';

  return {
    name: form.name.trim(),
    enabled: form.enabled,
    targetId: form.targetId || null,
    mode: form.mode,
    fullInterval: form.mode === 'full' ? 'never' : form.fullInterval,
    schedule: {
      frequency: form.frequency,
      time: form.time,
      timezone: form.timezone.trim(),
      ...(form.frequency === 'hourly' ? { everyHours: Number(form.everyHours) } : {}),
      ...(form.frequency === 'weekly' ? { weekday: Number(form.weekday) } : {}),
      ...(form.frequency === 'monthly' ? { dayOfMonth: Number(form.dayOfMonth) } : {}),
    },
    contents: {
      entireServer,
      paths: entireServer ? [] : valuesOf(form.paths),
      excludes: valuesOf(form.excludes),
      projects: entireServer ? [] : form.projects,
      volumes: entireServer ? [] : form.volumes,
      applications: entireServer ? [] : form.applications,
    },
    retention: { daily: Number(form.daily), weekly: Number(form.weekly), monthly: Number(form.monthly) },
    stopContainers: form.containers === 'stop',
    pauseContainers: form.containers === 'pause',
    maxPauseSeconds: Number(form.maxPause),
  };
}

/** Selectable entries plus the ones a plan names that no longer exist (they can be taken out). */
export function pickerItems(
  available: ReadonlyArray<{ id: string; label: string; hint?: string }>,
  selected: readonly string[],
): FpcCheckPickerItem[] {
  const known = new Set(available.map((item) => item.id));

  return [...available, ...selected.filter((id) => !known.has(id)).map((id) => ({ id, label: id }))];
}

/** Creates and changes a backup plan: what, when, where to and how long. */
@Component({
  selector: 'framework-backup-plan-modal',
  standalone: true,
  imports: [
    FormsModule,
    FpcAlertComponent,
    FpcButtonComponent,
    FpcCheckPickerComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcFormSwitchComponent,
    FpcItemCardComponent,
    FpcLabelComponent,
    FpcListEditorComponent,
    FpcListEditorItemDirective,
    FpcModalComponent,
    FpcModalFooterDirective,
  ],
  templateUrl: './backup-plan-modal.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
})
export class BackupPlanModalComponent {
  private readonly service = inject(BackupManagerService);
  private readonly notify = inject(NotifyService);
  private readonly destroyRef = inject(DestroyRef);

  readonly open = model(false);
  readonly overview = input.required<BackupServiceOverview>();
  readonly targets = input<BackupTarget[]>([]);
  readonly plan = input<BackupPlan | null>(null);
  readonly adminMode = input(false);
  readonly saved = output<void>();

  readonly t = {
    create: $localize`:@@featureBackups-createPlan:Add backup plan`,
    edit: $localize`:@@featureBackups-editPlan:Edit backup plan`,
    general: $localize`:@@featureBackups-general:General`,
    name: $localize`:@@featureBackups-name:Name`,
    enabled: $localize`:@@featureBackups-planEnabled:Back up automatically`,
    target: $localize`:@@featureBackups-target:Target`,
    defaultTarget: $localize`:@@featureBackups-defaultTarget:Default target`,
    contents: $localize`:@@featureBackups-contents:Contents`,
    whatLabel: $localize`:@@featureBackups-what:What to back up`,
    entireServer: $localize`:@@featureBackups-scopeServer:Entire server`,
    selection: $localize`:@@featureBackups-selection:Selected contents`,
    paths: $localize`:@@featureBackups-folders:Folders`,
    addPath: $localize`:@@featureBackups-addFolder:Add folder`,
    noPaths: $localize`:@@featureBackups-noFolders:No folders selected.`,
    excludes: $localize`:@@featureBackups-excludes:Leave out`,
    addExclude: $localize`:@@featureBackups-addExclude:Add entry`,
    noExcludes: $localize`:@@featureBackups-noExcludes:Nothing is left out.`,
    applications: $localize`:@@featureBackups-applications:Applications`,
    noApplications: $localize`:@@featureBackups-noApplications:No applications installed.`,
    projects: $localize`:@@featureBackups-projects:Compose projects`,
    noProjects: $localize`:@@featureBackups-noProjects:No Compose projects on this server.`,
    volumes: $localize`:@@featureBackups-volumes:Docker volumes`,
    noVolumes: $localize`:@@featureBackups-noVolumes:No Docker volumes on this server.`,
    optionsUnavailable: $localize`:@@featureBackups-optionsUnavailable:Projects and volumes cannot be read from the server right now.`,
    containers: $localize`:@@featureBackups-containers:Containers during the copy`,
    containersRun: $localize`:@@featureBackups-containersRun:Keep running`,
    containersPause: $localize`:@@featureBackups-containersPause:Pause containers for a consistent copy`,
    containersStop: $localize`:@@featureBackups-containersStop:Stop until everything is uploaded`,
    maxPause: $localize`:@@featureBackups-maxPause:Longest pause (seconds)`,
    schedule: $localize`:@@featureBackups-schedule:Schedule`,
    frequency: $localize`:@@featureBackups-frequency:Frequency`,
    hourly: $localize`:@@featureBackups-hourly:Every few hours`,
    daily: $localize`:@@featureBackups-daily:Daily`,
    weekly: $localize`:@@featureBackups-weekly:Weekly`,
    monthly: $localize`:@@featureBackups-monthly:Monthly`,
    everyHours: $localize`:@@featureBackups-everyHours:Hours between backups`,
    time: $localize`:@@featureBackups-time:Time`,
    weekday: $localize`:@@featureBackups-weekday:Weekday`,
    dayOfMonth: $localize`:@@featureBackups-dayOfMonth:Day of the month`,
    timezone: $localize`:@@featureBackups-timezone:Time zone`,
    method: $localize`:@@featureBackups-method:Method and retention`,
    mode: $localize`:@@featureBackups-mode:Method`,
    incremental: $localize`:@@featureBackups-incremental:Incremental (only changes, less storage)`,
    full: $localize`:@@featureBackups-full:Full (every backup is a complete, independent copy)`,
    fullInterval: $localize`:@@featureBackups-fullInterval:New complete copy`,
    keepDaily: $localize`:@@featureBackups-keepDaily:Daily backups to keep`,
    keepWeekly: $localize`:@@featureBackups-keepWeekly:Weekly backups to keep`,
    keepMonthly: $localize`:@@featureBackups-keepMonthly:Monthly backups to keep`,
    save: $localize`:@@featureBackups-save:Save`,
    savedText: $localize`:@@featureBackups-planSaved:The backup plan was saved.`,
  };
  /** Explains the chosen handling of containers. */
  readonly containerHints: Record<BackupContainerHandling, string> = {
    run: $localize`:@@featureBackups-containersRunHint:Databases are exported while they run. Other files that change during the copy may not match each other.`,
    pause: $localize`:@@featureBackups-containersPauseHint:Containers stand still for a moment, usually seconds. The copy is like the state after a power cut; the database exports remain the main backup of databases. Needs free disk space for a second copy of the data.`,
    stop: $localize`:@@featureBackups-containersStopHint:Containers are not available until the backup is uploaded. Services of a Docker swarm keep running.`,
  };
  readonly weekdays = weekdayNames(inject(LOCALE_ID));
  readonly hourSteps = [1, 2, 3, 4, 6, 8, 12];
  readonly intervals = Object.entries(fullIntervalLabels()).map(([value, label]) => ({ value, label }));

  readonly busy = signal(false);
  readonly error = signal<string | null>(null);
  readonly options = signal<BackupContentOptions | null>(null);
  form = planForm(null);

  readonly defaultTargetLabel = computed(() => {
    const target = this.targets().find((entry) => entry.isDefault);

    return target ? `${this.t.defaultTarget} (${target.name})` : this.t.defaultTarget;
  });

  readonly newRow = () => ({ value: '' });
  readonly rowLabel = (row: { value: string }, index: number) => row.value || `#${index + 1}`;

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
  }

  projectItems(): FpcCheckPickerItem[] {
    const own = new Set((this.options()?.applications ?? []).map((app) => app.project));

    return pickerItems(
      // Projects of the Application Store are chosen as applications.
      (this.options()?.projects ?? [])
        .filter((project) => !own.has(project.name))
        .map((project) => ({ id: project.name, label: project.name })),
      this.form.projects,
    );
  }

  volumeItems(): FpcCheckPickerItem[] {
    return pickerItems(
      (this.options()?.volumes ?? []).map((volume) => ({ id: volume.name, label: volume.name })),
      this.form.volumes,
    );
  }

  applicationItems(): FpcCheckPickerItem[] {
    return pickerItems(
      (this.options()?.applications ?? []).map((app) => ({ id: app.id, label: app.name })),
      this.form.applications,
    );
  }

  save(): void {
    const { subscriptionId, subscriptionItemId } = this.overview();

    this.busy.set(true);
    this.error.set(null);
    this.service
      .savePlan(subscriptionId, subscriptionItemId, this.plan()?.id ?? null, planInput(this.form), this.adminMode())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.busy.set(false);
          this.open.set(false);
          this.notify.success(this.t.savedText);
          this.saved.emit();
        },
        error: (error: unknown) => {
          this.busy.set(false);
          this.error.set(backupErrorMessage(error));
        },
      });
  }

  private loadOptions(): void {
    const { subscriptionId, subscriptionItemId, containerManager, applicationStore } = this.overview();

    this.options.set(null);

    if (!containerManager && !applicationStore) return;

    this.service
      .contentOptions(subscriptionId, subscriptionItemId, this.adminMode())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (options) => this.options.set(options),
        error: () => this.options.set({ projects: null, volumes: null, applications: null }),
      });
  }
}
