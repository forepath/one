import { OVERVIEW } from '../testing/antivirus.testing';

import {
  findingStateLabel,
  scannerLabel,
  scanPathsErrorLabel,
  scanStateLabel,
  scheduleLabel,
  signatureStateLabel,
  updaterLabel,
} from './antivirus.labels';

describe('antivirus labels', () => {
  const { schedule } = OVERVIEW.status;

  it('name the states with their colour', () => {
    expect((['current', 'outdated', 'missing'] as const).map((state) => signatureStateLabel(state).tone)).toEqual([
      'success',
      'warning',
      'danger',
    ]);
    expect(scanStateLabel({ status: 'completed', infectedFiles: 2 })).toMatchObject({
      label: '2 infected',
      tone: 'danger',
    });
    expect(
      (['running', 'failed', 'canceled', 'completed'] as const).map(
        (status) => scanStateLabel({ status, infectedFiles: 0 }).label,
      ),
    ).toEqual(['Running', 'Failed', 'Stopped', 'Clean']);
    expect(
      (['detected', 'quarantined', 'deleted', 'missing'] as const).map((state) => findingStateLabel(state).label),
    ).toEqual(['Detected', 'Quarantined', 'Deleted', 'File gone']);
  });

  it('describe the schedule', () => {
    expect(scheduleLabel(schedule)).toBe('Off');
    expect(scheduleLabel({ ...schedule, frequency: 'daily' })).toBe('Daily at 03:00');
    expect(scheduleLabel({ ...schedule, frequency: 'weekly', weekday: 7 })).toBe('Weekly on Sunday at 03:00');
  });

  it('describe the scanner and its updates', () => {
    expect(scannerLabel({ scannerMode: 'daemon', daemon: { unit: null, active: true } })).toContain('(running)');
    expect(scannerLabel({ scannerMode: 'daemon', daemon: { unit: null, active: false } })).toContain('not running');
    expect(scannerLabel({ scannerMode: null, daemon: { unit: null, active: false } })).toContain('On demand');
    expect(updaterLabel({ updater: { unit: null, active: false, checksPerDay: 24 } })).toBe('Not running');
    expect(updaterLabel({ updater: { unit: null, active: true, checksPerDay: 24 } })).toBe('Active, 24 checks per day');
    expect(updaterLabel({ updater: { unit: null, active: true, checksPerDay: null } })).toBe('Active');
  });

  it('explain wrong paths', () => {
    expect(scanPathsErrorLabel(null)).toBeNull();
    expect(scanPathsErrorLabel('tooMany')).toBe('At most 16 paths.');
    expect(scanPathsErrorLabel('invalid')).toContain('Absolute paths only');
  });
});
