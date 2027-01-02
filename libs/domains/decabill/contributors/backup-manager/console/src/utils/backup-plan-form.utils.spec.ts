import type { BackupPlan } from '../types/backup-manager.types';

import { pickerItems, planForm, planInput } from './backup-plan-form.utils';

const CONTENTS = { entireServer: true, paths: [], excludes: [], projects: [], volumes: [], applications: [] };
const PLAN = {
  name: 'Data',
  enabled: false,
  targetId: 'target-1',
  mode: 'full',
  fullInterval: 'monthly',
  schedule: { frequency: 'weekly', time: '03:15', weekday: 7, timezone: 'Europe/Berlin' },
  contents: { ...CONTENTS, entireServer: false, paths: ['/srv'], volumes: ['data'] },
  retention: { daily: 1, weekly: 0, monthly: 0 },
  stopContainers: true,
} as unknown as BackupPlan;

describe('backup plan form', () => {
  it('starts with a nightly incremental backup of the entire server on the default target', () => {
    const input = planInput({ ...planForm(null), name: ' Nightly ' });

    expect(input).toMatchObject({
      name: 'Nightly',
      enabled: true,
      targetId: null,
      mode: 'incremental',
      fullInterval: 'never',
      schedule: { frequency: 'daily', time: '02:00' },
      contents: CONTENTS,
      retention: { daily: 7, weekly: 4, monthly: 3 },
    });
    expect(input.schedule.weekday).toBeUndefined();
  });

  it('keeps the plan as it is and drops empty rows and fields of other schedules', () => {
    const form = planForm(PLAN);

    form.paths = [...form.paths, { value: '  ' }];

    expect(planInput(form)).toEqual({
      name: 'Data',
      enabled: false,
      targetId: 'target-1',
      mode: 'full',
      // A full backup is complete every time.
      fullInterval: 'never',
      schedule: { frequency: 'weekly', time: '03:15', weekday: 7, timezone: 'Europe/Berlin' },
      contents: { ...CONTENTS, entireServer: false, paths: ['/srv'], volumes: ['data'] },
      retention: { daily: 1, weekly: 0, monthly: 0 },
      stopContainers: true,
      pauseContainers: false,
      maxPauseSeconds: 60,
    });
  });

  it('lets containers run, pauses or stops them, never two of it', () => {
    const paused = planForm({ ...PLAN, stopContainers: false, pauseContainers: true, maxPauseSeconds: 90 });

    expect(paused).toMatchObject({ containers: 'pause', maxPause: 90 });
    expect(planInput(paused)).toMatchObject({ stopContainers: false, pauseContainers: true, maxPauseSeconds: 90 });
    expect(planInput({ ...paused, containers: 'stop' })).toMatchObject({
      stopContainers: true,
      pauseContainers: false,
    });
    expect(planInput(planForm(null))).toMatchObject({ stopContainers: false, pauseContainers: false });
  });

  it('sends no selection with the entire server and keeps vanished entries selectable', () => {
    expect(planInput({ ...planForm(null), entireServer: 'true', volumes: ['data'] }).contents.volumes).toEqual([]);
    expect(pickerItems([{ id: 'a', label: 'A' }], ['a', 'gone']).map((item) => item.id)).toEqual(['a', 'gone']);
  });
});
