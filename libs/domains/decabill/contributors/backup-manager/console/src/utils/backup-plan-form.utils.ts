import type { FpcCheckPickerItem } from '@forepath/shared/frontend/ui-components';

import type { BackupPlanForm } from '../types/backup-forms.types';
import type { BackupPlan, BackupPlanInput } from '../types/backup-manager.types';

const rowsOf = (values: readonly string[]): Array<{ value: string }> => values.map((value) => ({ value }));
const valuesOf = (rows: ReadonlyArray<{ value: string }>): string[] =>
  rows.map((row) => row.value.trim()).filter(Boolean);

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
