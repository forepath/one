import { normalizeContents, normalizeSchedule, planState } from './backup-plan.utils';

const contents = { entireServer: false, paths: [], excludes: [], projects: [], volumes: [], applications: [] };
const all = { containerManager: true, applicationStore: true };
const none = { containerManager: false, applicationStore: false };

describe('backup plan input', () => {
  it('drops single selections for the entire server', () => {
    expect(normalizeContents({ ...contents, paths: ['/', '/srv'], projects: ['a'] }, none, null)).toEqual({
      ...contents,
      entireServer: true,
    });
  });

  it('needs the other add-ons only for newly selected entries', () => {
    expect(() => normalizeContents({ ...contents, volumes: ['v'] }, none, null)).toThrow(/Containers/);
    expect(normalizeContents({ ...contents, volumes: ['v'] }, all, null).volumes).toEqual(['v']);
    expect(normalizeContents({ ...contents, volumes: ['v'] }, none, { ...contents, volumes: ['v'] }).volumes).toEqual([
      'v',
    ]);
  });

  it.each([
    [{ paths: ['relative'] }],
    [{ paths: ['/a/../etc'] }],
    [{ paths: ['/a\n/b'] }],
    [{ paths: ['/a'], excludes: ['!/x'] }],
    [{}],
  ])('refuses %j', (part) => {
    expect(() => normalizeContents({ ...contents, ...part }, all, null)).toThrow();
  });

  it('keeps only the schedule fields of the frequency', () => {
    expect(normalizeSchedule({ frequency: 'daily', time: '02:00', timezone: 'Europe/Berlin', weekday: 3 })).toEqual({
      frequency: 'daily',
      time: '02:00',
      timezone: 'Europe/Berlin',
    });
    expect(() => normalizeSchedule({ frequency: 'daily', time: '02:00', timezone: 'Nowhere/X' })).toThrow();
  });

  it('derives the state of a plan', () => {
    const now = new Date('2026-12-28T12:00:00Z');
    const plan = {
      enabled: true,
      activeSince: new Date('2026-12-01T00:00:00Z'),
      schedule: { frequency: 'daily' as const, time: '02:00', timezone: 'UTC' },
    };
    const target = { createdAt: new Date('2026-12-01T00:00:00Z') };
    const usable = { status: 'succeeded', finishedAt: new Date('2026-12-28T02:10:00Z') } as never;
    const old = { status: 'succeeded', finishedAt: new Date('2026-12-20T02:10:00Z') } as never;

    expect(planState(plan, null, null, null, null, now)).toBe('waiting_target');
    expect(planState({ ...plan, enabled: false }, target, null, null, null, now)).toBe('disabled');
    expect(planState(plan, target, {} as never, null, null, now)).toBe('running');
    expect(planState(plan, target, null, { status: 'failed' } as never, usable, now)).toBe('failed');
    expect(planState(plan, target, null, old, old, now)).toBe('overdue');
    expect(planState(plan, target, null, usable, usable, now)).toBe('ok');
    expect(planState(plan, { createdAt: now }, null, null, null, now)).toBe('never_run');
  });
});
