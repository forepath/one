import { contentsText, scheduleText } from './backup-manager.labels';

const CONTENTS = { entireServer: true, paths: [], excludes: [], projects: [], volumes: [], applications: [] };

describe('backup labels', () => {
  it('describes schedules and contents', () => {
    expect(scheduleText({ frequency: 'weekly', weekday: 1, time: '02:00', timezone: 'UTC' }, 'en')).toBe(
      'Monday, 02:00',
    );
    expect(contentsText(CONTENTS)).toBe('Entire server');
    expect(contentsText({ ...CONTENTS, entireServer: false, paths: ['/a', '/b'], volumes: ['v'] })).toBe(
      '2 folders, 1 volume',
    );
  });
});
