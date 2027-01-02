import { createHash } from 'node:crypto';
import { gunzipSync } from 'node:zlib';

import {
  CONTAINER_CLOSE_COMMANDS,
  CONTAINER_DISCONNECT_COMMANDS,
  CONTAINER_DUMP_COMMANDS,
  CONTAINER_IMPORT_COMMANDS,
  CONTAINER_KEEP_COMMANDS,
  CONTAINER_OPEN_COMMANDS,
  CONTAINER_POSTGRES_CLEAN_COMMAND,
  CONTAINER_POSTGRES_CLEAR_COMMAND,
  CONTAINER_READY_COMMANDS,
  CONTAINER_SEAL_COMMANDS,
  CONTAINER_TASK_DUMP_COMMANDS,
  CONTAINER_TASK_IMPORT_COMMANDS,
} from '../../constants/backup-container-commands.constants';
import { BACKUP_ERROR_LABELS } from '../../constants/backup-error-labels.constants';
import {
  BACKUP_COPY_DIR,
  BACKUP_LOCK_PATH,
  BACKUP_PURPOSE,
  BACKUP_RUN_MODULE,
  BACKUP_SECRETS_DIR,
  BACKUP_SETUP_PURPOSE,
  BACKUP_STATE_DIR,
  BACKUP_TMPFILES_PATH,
  BACKUP_TOOLS_DIR,
  BACKUP_VIEW_DIR,
  BACKUP_VOLUMES_DIR,
} from '../../constants/backup-host.constants';
import {
  BACKUP_DEFAULT_PLAN_NAME,
  BACKUP_PAUSE_DEFAULT_SECONDS,
  DEFAULT_BACKUP_RETENTION,
} from '../../constants/backup-limits.constants';
import { BACKUP_JOB } from '../../constants/backup-manager.constants';
import { BACKUP_ERROR_CODES, BACKUP_EXIT_CODES } from '../../constants/backup-model.constants';
import { BACKUP_TOOL_DOWNLOADS } from '../../constants/backup-tools.constants';
import type { BackupSchedule } from '../../types/backup-model.types';
import type { BackupScriptInput, RestoreScriptInput } from '../../types/backup-scripts.types';
import { buildSystemPathScript } from '../backup-path.utils';
import { normalizeContainerHandling, normalizeContents, normalizeSchedule } from '../backup-plan.utils';
import { restoreScriptInput } from '../backup-restore-input.utils';
import { selectExpiredBackups } from '../backup-retention.utils';
import {
  backupPeriodMs,
  isBackupOverdue,
  isNewFullSetDue,
  nextBackupRun,
  staggeredNightTime,
} from '../backup-schedule.utils';
import { normalizeTargetConfig, normalizeTargetCredentials } from '../backup-target-input.utils';
import {
  backupServiceFolder,
  buildTargetEnv,
  isUnencryptedTarget,
  targetAddress,
  targetLocation,
} from '../backup-target.utils';

import { buildBackupCleanupScript, buildSafetyCopiesScript } from './backup-cleanup-script.utils';
import { buildConsistentCopyScript } from './backup-consistent-copy.utils';
import {
  buildBackupBrowseInput,
  buildBackupBrowseScript,
  buildBackupInstallScript,
  buildBackupRecoverScript,
  buildBackupStartScript,
  buildBackupStatusScript,
  buildBackupStopScript,
  buildBackupTargetTestScript,
  buildBackupUninstallScript,
} from './backup-host-script.utils';
import { buildLinkGuardScript } from './backup-links.utils';
import { buildRestoreFinishScript } from './backup-restore-finish-script.utils';
import { buildRestoreScript } from './backup-restore-script.utils';
import { buildBackupRunScript } from './backup-run-script.utils';
import {
  buildBackupDockerScript,
  buildBackupLockScript,
  buildBackupPrelude,
  buildBackupToolsScript,
  buildBackupWatchScript,
} from './backup-shell.utils';
import { buildBackupVolumeScript, buildRestoreLockedVolumeScript } from './backup-volume.utils';

const RUN = '11111111-2222-4333-8444-555555555555';
const SNAP = 'a'.repeat(64);
const LOCKED = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';
const backup: BackupScriptInput = {
  runId: RUN,
  entireServer: true,
  paths: ["/srv/it's; rm -rf /"],
  excludes: ['*.tmp'],
  projects: ['shop'],
  volumes: ['shop_db'],
  stopContainers: true,
  pauseSeconds: null,
  createSet: true,
  check: true,
};
const restore: RestoreScriptInput = {
  runId: RUN,
  scope: 'projects',
  filesSnapshot: SNAP,
  paths: ["/srv/a'b", '/srv/[x]*'],
  folder: null,
  projects: [
    {
      name: 'shop',
      directory: '/opt/compose/shop',
      configFiles: ['/opt/compose/shop/compose.yaml', '/srv/extra.yaml'],
      volumes: ['shop_db'],
      binds: ['/srv/data'],
    },
  ],
  volumes: [
    { name: 'shop_db', mountpoint: '/var/lib/docker/volumes/shop_db/_data' },
    {
      name: 'labelled',
      mountpoint: '/var/lib/docker/volumes/labelled/_data',
      labels: { 'com.docker.compose.project': 'shop', 'com.docker.compose.volume': 'labelled' },
    },
    { name: 'locked', mountpoint: `/var/lib/decabill/volumes/${LOCKED}/data`, id: LOCKED, count: 7, label: 'Shop' },
  ],
  dumps: [
    { snapshotId: SNAP, file: 'shop-db-1.postgres', engine: 'postgres', container: 'shop-db-1', project: 'shop' },
    {
      snapshotId: 'b'.repeat(64),
      file: 'shop_db.1.mysql',
      engine: 'mysql',
      container: 'shop_db.1.abc',
      project: null,
      service: 'shop_db',
      volume: 'locked',
      size: 4096,
    },
  ],
  importDatabases: true,
  overwrite: false,
  containerFolders: ['/srv/data', "/srv/it's"],
  os: { id: 'debian', version: '13', arch: 'x86_64' },
};
const run = {
  snapshots: [
    { id: SNAP, kind: 'files' },
    {
      id: 'b'.repeat(64),
      kind: 'dump',
      file: 'a.postgres',
      engine: 'postgres',
      container: 'shop-db-1',
      project: 'shop',
    },
    { id: 'c'.repeat(64), kind: 'dump', engine: 'mysql', service: 'shop_db', volume: 'shop_db', size: 7 },
  ],
  manifest: {
    osId: 'debian',
    osVersion: '13',
    arch: 'x86_64',
    projects: restore.projects,
    volumes: [...restore.volumes, { name: 'other', mountpoint: '/var/lib/docker/volumes/other/_data' }],
  },
};
const TARGETS = {
  s3: [
    { endpoint: 'https://s3.example.com', region: 'eu', bucket: 'bucket', accessKeyId: 'key', path: '/p/' },
    { secretAccessKey: "s'3" },
  ],
  sftp: [
    { host: 'sftp.example.com', port: 23, username: 'u', path: '/data', hostKeys: [`ssh-ed25519 ${'A'.repeat(68)}`] },
    { privateKey: '-----BEGIN PRIVATE KEY-----\nabc\n-----END PRIVATE KEY-----', passphrase: 'p p' },
  ],
  ftps: [{ host: 'ftp.example.com', username: 'u', implicitTls: true }, { password: " p'w " }],
  ftp: [{ host: 'ftp.example.com', username: 'u', path: 'x/y' }, { password: 'pw' }],
  webdav: [{ url: 'https://dav.example.com/files', username: 'u' }, { password: 'pw' }],
} as const;
const SCHEDULES: BackupSchedule[] = [
  { frequency: 'hourly', everyHours: 6, time: '00:17', timezone: 'Europe/Berlin' },
  { frequency: 'daily', time: '02:30', timezone: 'Europe/Berlin' },
  { frequency: 'weekly', weekday: 7, time: '03:00', timezone: 'America/New_York' },
  { frequency: 'monthly', dayOfMonth: 28, time: '23:59', timezone: 'Asia/Tokyo' },
];

/** Packed parts as plain text: their bytes depend on the version of zlib, their content must not change. */
function unpack(script: string): string {
  return script.replace(/[A-Za-z0-9+/]{100,}={0,2}/g, (text) => {
    const bytes = Buffer.from(text, 'base64');

    if (bytes.toString('base64') !== text) return text;

    const isPacked = bytes[0] === 0x1f && bytes[1] === 0x8b;
    const plain = (isPacked ? gunzipSync(bytes) : bytes).toString('utf-8');

    return isPacked || /^[\t\n\x20-\x7e]+$/.test(plain) ? `<packed>\n${unpack(plain)}</packed>` : text;
  });
}

const scripts = (): Record<string, string> => ({
  backup: buildBackupRunScript(backup),
  backupOfParts: buildBackupRunScript({ ...backup, entireServer: false, check: false, createSet: false }),
  backupWithPause: buildBackupRunScript({ ...backup, stopContainers: false, pauseSeconds: 60 }),
  cleanup: buildBackupCleanupScript({ runId: RUN, snapshotIds: [SNAP], purgeLocation: null }),
  purge: buildBackupCleanupScript({ runId: RUN, snapshotIds: [], purgeLocation: 'T:x/y' }),
  safetyCopies: buildSafetyCopiesScript(),
  restoreFiles: buildRestoreScript({ ...restore, scope: 'files' }),
  restoreFilesElsewhere: buildRestoreScript({ ...restore, scope: 'files', folder: '/srv/x y', overwrite: true }),
  restoreDump: buildRestoreScript({ ...restore, scope: 'dump', folder: '/srv/x y' }),
  restoreProjects: buildRestoreScript(restore),
  restoreProjectsOverwrite: buildRestoreScript({ ...restore, overwrite: true, importDatabases: false, dumps: [] }),
  restoreVolumes: buildRestoreScript({ ...restore, scope: 'volumes', projects: [] }),
  restoreServer: buildRestoreScript({ ...restore, scope: 'server' }),
  restoreServerFinish: buildRestoreFinishScript({ ...restore, scope: 'server' }),
  install: buildBackupInstallScript(),
  uninstall: buildBackupUninstallScript(),
  start: buildBackupStartScript(RUN, buildBackupRunScript(backup)),
  status: buildBackupStatusScript(RUN),
  stop: buildBackupStopScript(RUN),
  recover: buildBackupRecoverScript(RUN),
  targetTest: buildBackupTargetTestScript(RUN, 'T:a/b'),
  browse: buildBackupBrowseScript(RUN, SNAP, 100),
  browseInput: buildBackupBrowseInput("export A='b'\n", "/srv/it's"),
  consistentCopy: buildConsistentCopyScript(),
  linkGuard: buildLinkGuardScript(['/srv/data', "/srv/it's"]),
  systemPath: buildSystemPathScript(),
  volume: buildBackupVolumeScript(),
  restoreLockedVolume: buildRestoreLockedVolumeScript(),
  shell: [
    buildBackupPrelude(),
    buildBackupLockScript(),
    buildBackupToolsScript(),
    buildBackupDockerScript(['/srv/data']),
    buildBackupWatchScript(),
  ].join('\n'),
  containerCommands: JSON.stringify([
    CONTAINER_DUMP_COMMANDS,
    CONTAINER_IMPORT_COMMANDS,
    CONTAINER_CLOSE_COMMANDS,
    CONTAINER_KEEP_COMMANDS,
    CONTAINER_SEAL_COMMANDS,
    CONTAINER_OPEN_COMMANDS,
    CONTAINER_POSTGRES_CLEAN_COMMAND,
    CONTAINER_DISCONNECT_COMMANDS,
    CONTAINER_TASK_DUMP_COMMANDS,
    CONTAINER_TASK_IMPORT_COMMANDS,
    CONTAINER_POSTGRES_CLEAR_COMMAND,
    CONTAINER_READY_COMMANDS,
  ]),
  targets: Object.entries(TARGETS)
    .map(([key, [config, credentials]]) => {
      const type = key as keyof typeof TARGETS;
      const target = {
        type,
        config: normalizeTargetConfig(type, config as never),
        credentials: normalizeTargetCredentials(type, credentials),
      };

      return [
        JSON.stringify(target),
        targetAddress(target.config),
        targetLocation(target, backupServiceFolder(RUN)),
        isUnencryptedTarget(type, target.config),
        buildTargetEnv(target),
        buildTargetEnv(target, { path: 'decabill-backups/i/s', password: "set'1" }),
      ].join('\n');
    })
    .join('\n'),
});
const plans = (): Record<string, string> => ({
  schedules: JSON.stringify(
    SCHEDULES.map((schedule) => {
      const starts: Date[] = [new Date('2026-03-27T12:00:00Z')];

      for (let i = 0; i < 12; i++) starts.push(nextBackupRun(schedule, starts[i]!));

      return [
        normalizeSchedule(schedule),
        starts,
        backupPeriodMs(schedule),
        [1, 2, 9, 40].map((days) =>
          isBackupOverdue(schedule, starts[0]!, new Date(starts[0]!.getTime() + days * 86_400_000)),
        ),
      ];
    }),
  ),
  fullSets: JSON.stringify(
    (['never', 'weekly', 'monthly', 'quarterly'] as const).map((interval) =>
      [1, 6, 7, 8, 27, 31, 32, 89, 93].map((days) =>
        isNewFullSetDue(
          interval,
          new Date('2026-01-01T00:00:00Z'),
          new Date(Date.parse('2026-01-01T00:00:00Z') + days * 86_400_000),
        ),
      ),
    ),
  ),
  nightTimes: [RUN, LOCKED, SNAP].map(staggeredNightTime).join(),
  retention: [DEFAULT_BACKUP_RETENTION, { daily: 0, weekly: 0, monthly: 0 }, { daily: 2, weekly: 8, monthly: 12 }]
    .map((retention) =>
      selectExpiredBackups(
        Array.from({ length: 500 }, (_, index) => ({
          id: String(index),
          finishedAt: new Date(Date.parse('2026-12-28T20:00:00Z') - index * 11 * 3_600_000),
        })),
        retention,
        'Europe/Berlin',
      ).join(),
    )
    .join('\n'),
  contents: JSON.stringify([
    normalizeContents(
      {
        entireServer: false,
        paths: ['/srv//a/', '/srv/a'],
        excludes: ['x '],
        projects: ['p'],
        volumes: ['v'],
        applications: ['a'],
      },
      { containerManager: true, applicationStore: true },
      null,
    ),
    normalizeContents(
      { entireServer: false, paths: ['/'], excludes: [], projects: ['p'], volumes: [], applications: [] },
      { containerManager: false, applicationStore: false },
      null,
    ),
    normalizeContainerHandling({ stopContainers: false, pauseContainers: true }, null),
  ]),
  restoreInputs: JSON.stringify(
    (['server', 'projects', 'volumes', 'dump', 'files'] as const).map((scope) =>
      restoreScriptInput(
        {
          id: RUN,
          selection: {
            scope,
            entries: scope === 'dump' ? ['c'.repeat(64)] : ['shop', 'shop_db', '/srv/x'],
            folder: null,
            importDatabases: true,
            overwrite: false,
          },
        } as never,
        run as never,
      ),
    ),
  ),
  names: JSON.stringify([
    BACKUP_JOB,
    BACKUP_RUN_MODULE,
    BACKUP_PURPOSE,
    BACKUP_SETUP_PURPOSE,
    BACKUP_DEFAULT_PLAN_NAME,
    BACKUP_PAUSE_DEFAULT_SECONDS,
    BACKUP_TOOLS_DIR,
    BACKUP_STATE_DIR,
    BACKUP_SECRETS_DIR,
    BACKUP_VIEW_DIR,
    BACKUP_LOCK_PATH,
    BACKUP_COPY_DIR,
    BACKUP_TMPFILES_PATH,
    BACKUP_VOLUMES_DIR,
    BACKUP_TOOL_DOWNLOADS,
    BACKUP_EXIT_CODES,
    BACKUP_ERROR_CODES,
    BACKUP_ERROR_LABELS,
  ]),
});
/** SHA-256 of everything that reaches servers of customers. A change here needs a test with real backups and restores. */
const HASHES: Record<string, string> = {
  backup: 'abee19e74f3e244025c01f1119119bb6bf05c6afdba246d5700c4583213ea2ac',
  backupOfParts: 'f8e7978d7d69a20f4c92f6180daac390cbcfefd1587c163b5cebb237032d5999',
  backupWithPause: 'af315255684917b1da84b5d2bdf0dd3a7a5dfc4ef14b22a59694101eabc885d2',
  browse: '2cb30bca563e29ef24384cd21c8e2c0869b2fc512606c0d72e0f490e1321d850',
  browseInput: 'fd251f04e0eeb632723113da18cee3dae6d12f308ccb847d5e4b828a2976bb99',
  cleanup: '204502ff202d736ee28e4a93b13720bc6d87e23d6b77b1a80446596ce6a69a08',
  consistentCopy: 'f725b27b2e83d0d0909d36059da28171b2b63cba45f94ba6214cc6ac7de31310',
  containerCommands: '2cdb347b78820d7c01eda860bca633d10a5c35494855f61677b95933a6b90643',
  contents: '3f581dace12056043da34169646f2d3f0f59a28d79635ac8963042f2fb67d6c9',
  fullSets: 'd08d72de3db41035faef7f1e79b9c4e3d5c64d13a302faa921336a90b673c5aa',
  install: '4a3655dc5a9ba7dab9bb7c707eef5dbc14def5753db38824b194458cac8eaead',
  linkGuard: '434864b1b5269f629a375d32bbde7ee52ce467972c618af915272afdef008753',
  names: '8ba8572cb9cca58829998a24612387fa1f9b0e9eb93ff4f8e6255e722335ef27',
  nightTimes: '0b626c79f83f0686fe1b4073619d45b7c310b91cde6f802730d9907aee978945',
  purge: 'f8f987e7b54ac646f92d37ee40254318f2e43446973173dc462ddcf83b3e90f5',
  recover: '951e9e24f71f2435acf909c3d6d6136f5c4b1ef3a04bd153cfc6f085aed34108',
  restoreDump: 'de45056d25fb1409b0f33133aabc2199757a45c474fe632e014319198d3705f3',
  restoreFiles: '6873dab2718cde9c6f63396623c0d6b060b02492c4bba0183ee4c8592bab370e',
  restoreFilesElsewhere: '3a4647665405041f666ab1bfaee492fb58d329cca5da2bc6c373ecb33c640f16',
  restoreInputs: 'f47a99afcac0c19d7d0011ca9557a657e1b814ff7c1fdfa77c2aa9beedd371d2',
  restoreLockedVolume: 'dfad56612e51bad4c6d57f994394a7a599bfbec03403174494d5f3711436022e',
  restoreProjects: '52553f1c94536acad587d524caab22597814092b68df3bed9fd1f5045ea9775e',
  restoreProjectsOverwrite: '5ecf6f43ec3492cdf6b3c4c6185a66cf3d7b9bed70a18dd95cfde4b8c6edd9d4',
  restoreServer: '5b20c6ac3d5b53f80afd9f883d1cd6c323679b547164ecdb511b7ab72ead772b',
  restoreServerFinish: 'cbe7bcbfd8af73bf3ac2330de237a97dc6eeec625f8e0b987bb44d8dbac3ed00',
  restoreVolumes: 'ce7812799c9d7e92364aff794e2ee21f7f8f708720a132aa4c19879e8f1d9958',
  retention: 'c25a29891d877a8ff06f1f9433e0903f67baa72a4462c0b75e84033d20139886',
  safetyCopies: '853704df2376ec25e03331d79b084e023e2aa0941a69f1d11288fd7b8534287d',
  schedules: 'd018912e16c4ceb2294c771fa1b3af4010bddab897521e244cb2df2f07d22cb4',
  shell: '83ee125afbbbe4192bc52e7e8fc42866dd176a95b0c5609cff396df324cc166c',
  start: 'a28a8db41bbd60848ecf232a9c16c693faa8f2b23c8fdbb1e32721f163f668fa',
  status: '3cdd5f5d4027436059d9a9cfa56dbe92a0d2f2b6b6f020c6ffb21090cb3e5a21',
  stop: 'e0459c02aaef6b304045fd3a5398f0f6b66f5ee7fecf5252f49d79efddef9905',
  systemPath: '1cf7e4e1b48d997e0382d6a5a319b72b5813bc3b3187117ce20c9d91668bb6a1',
  targetTest: '505ca65a5ca3eaa438db730ee4be717ae1be153927d05b165fe66daa3155a9e6',
  targets: '2f84b83fe8d6cae3e78677722689686b3bb041a26f8df86c876b01070602e0b1',
  uninstall: '98a5a08681596e9fe3c457445bc8a49fda39af44429c14f7c018301864ddb580',
  volume: '504495f1d7ccb6ab0b55b927fa1b5381a861f2732617ff1993309832ec91ef41',
};

describe('what reaches servers of customers', () => {
  it('stays the same', () => {
    const rendered = Object.entries({ ...scripts(), ...plans() });

    expect(
      Object.fromEntries(
        rendered.map(([name, text]) => [name, createHash('sha256').update(unpack(text)).digest('hex')]),
      ),
    ).toEqual(HASHES);
  });

  it('packs the script of a run and the end of a server restore', () => {
    expect(unpack(scripts()['start']!)).toContain(buildBackupRunScript(backup));
    expect(unpack(scripts()['restoreServer']!)).toContain(scripts()['restoreServerFinish']);
  });
});
