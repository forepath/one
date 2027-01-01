import {
  backupErrorMessage,
  backupReasonText,
  backupWarningText,
  contentsText,
  scheduleText,
  targetAddress,
} from './backup-manager.labels';
import type { BackupDetail, BackupPlan, BackupTarget } from './backup-manager.types';
import { pickerItems, planForm, planInput } from './backup-plan-modal/backup-plan-modal.component';
import { recoveryKitText } from './backup-recovery-kit-modal/backup-recovery-kit.utils';
import { parentFolder, restoreScopes } from './backup-restore-modal/backup-restore-modal.component';
import {
  isTargetFormComplete,
  targetConfig,
  targetCredentials,
  targetForm,
} from './backup-targets-page/backup-target-form.utils';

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

describe('backup target form', () => {
  const target = {
    name: 'NAS',
    type: 'sftp',
    config: { host: 'nas.example.com', port: 23, username: 'u', path: 'b', hostKeys: ['ssh-ed25519 AAAA'] },
    storedCredentials: ['privateKey'],
    isDefault: true,
    userId: 'user-1',
  } as unknown as BackupTarget;

  it('never carries stored secrets and keeps them when the fields stay empty', () => {
    const form = targetForm(target);

    expect(form).toMatchObject({ login: 'key', password: '', privateKey: '', passphrase: '' });
    expect(targetConfig(form)).toEqual(target.config);
    expect(targetCredentials(form)).toEqual({});
    expect(isTargetFormComplete(form, target.storedCredentials)).toBe(true);
    expect(isTargetFormComplete(form, [])).toBe(false);
    // Switching to a password needs that password.
    expect(isTargetFormComplete({ ...form, login: 'password' }, target.storedCredentials)).toBe(false);
  });

  it('sends only the fields of the chosen type', () => {
    const form = { ...targetForm(null), name: 'S3', bucket: ' b ', accessKeyId: 'k', secretAccessKey: 's', host: 'x' };

    expect(targetConfig(form)).toEqual({ bucket: 'b', accessKeyId: 'k', pathStyle: true });
    expect(targetCredentials({ ...form, password: 'other' })).toEqual({ secretAccessKey: 's' });
    expect(targetConfig({ ...form, type: 'ftps', username: 'u', implicitTls: true })).toEqual({
      host: 'x',
      username: 'u',
      implicitTls: true,
    });
    expect(isTargetFormComplete({ ...form, type: 'webdav', url: 'https://dav.example.com' }, [])).toBe(true);
  });
});

describe('backup labels', () => {
  it('describes targets, schedules and contents', () => {
    expect(targetAddress({ type: 's3', config: { endpoint: 'https://s3.example.com', bucket: 'b', path: 'x' } })).toBe(
      'https://s3.example.com/b/x',
    );
    expect(targetAddress({ type: 'sftp', config: { host: 'h', port: 23, path: '/b' } })).toBe('h:23/b');
    expect(scheduleText({ frequency: 'weekly', weekday: 1, time: '02:00', timezone: 'UTC' }, 'en')).toBe(
      'Monday, 02:00',
    );
    expect(contentsText(CONTENTS)).toBe('Entire server');
    expect(contentsText({ ...CONTENTS, entireServer: false, paths: ['/a', '/b'], volumes: ['v'] })).toBe(
      '2 folders, 1 volume',
    );
  });

  it('translates reasons, notes and API errors', () => {
    expect(backupReasonText(null)).toBe('');
    expect(backupReasonText('no_space')).toBe('There is not enough free space.');
    expect(backupWarningText('volume_missing:data')).toBe('Volume not found: data');
    expect(backupReasonText('swarm_task_running')).toContain('Scale their services to 0');
    expect(backupReasonText('swarm_member')).toContain('Remove it from the swarm');
    expect(backupWarningText('swarm_task_not_stopped:shop_db')).toContain('Swarm service shop_db:');
    expect(backupWarningText('swarm_task_running:shop_db')).toContain('shop_db');
    expect(backupWarningText('swarm_service_not_running:shop_db')).toContain('none of its tasks runs on this server');
    expect(backupWarningText('swarm_import_failed:shop_db')).toContain('copy of the earlier data');
    expect(backupWarningText('swarm_import_host_network:shop_db')).toContain('uses the network of the server');
    expect(backupWarningText('swarm_import_health_check:shop_db')).toContain(
      'scale the service to 0 and restore its volume',
    );
    expect(backupWarningText('swarm_password_changed:shop_db')).toContain('no longer works');
    expect(backupWarningText('restore_login_left:shop_db')).toContain('decabill_restore');
    expect(backupWarningText('swarm_database_closed:shop_db')).toContain('shop_db stays closed');
    expect(backupReasonText('volume_incomplete')).toContain('Restore the entire volume');
    expect(backupReasonText('database_closed')).toContain('stays closed');
    expect(backupErrorMessage({ error: { code: 'target_in_use' } })).toContain('Backup plans use this target');
    expect(backupErrorMessage({ error: { message: ['a', 'b'] } })).toBe('a\nb');
    expect(backupErrorMessage(null)).toBe('The request failed. Please try again.');
  });
});

describe('restores and recovery kit', () => {
  it('offers only what the backup contains', () => {
    const backup = { contents: CONTENTS, projects: [], volumes: ['v'], dumps: [] } as unknown as BackupDetail;

    expect(restoreScopes(backup)).toEqual(['server', 'files', 'volumes']);
    expect(restoreScopes({ ...backup, contents: { ...CONTENTS, entireServer: false }, volumes: [] })).toEqual([
      'files',
    ]);
    expect([parentFolder('/etc/nginx'), parentFolder('/etc'), parentFolder('/')]).toEqual(['/etc', '/', '/']);
  });

  it('writes folder, address and password of every backup set', () => {
    const text = recoveryKitText({
      serviceName: 'web-1',
      subscriptionItemId: 'item-1',
      createdAt: '2026-12-28T00:00:00.000Z',
      resticVersion: '0.20.0',
      sets: [
        {
          targetName: 'Storage',
          targetType: 's3',
          config: { endpoint: 'https://s3.example.com', bucket: 'b', path: 'x/' },
          folder: 'decabill-backups/item-1/set-1',
          password: 'secret-1',
          createdAt: '2026-12-01T00:00:00.000Z',
        },
      ],
    });

    expect(text).toContain('Folder: b/x/decabill-backups/item-1/set-1');
    expect(text).toContain('Address: https://s3.example.com\n');
    expect(text).toContain('Encryption password: secret-1');
    expect(text).toContain('restic 0.20.0');
  });
});
