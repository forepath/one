import type { UpdateManagerOverview, UpdateManagerRun } from '../update-manager.types';

export const RUN: UpdateManagerRun = {
  id: 'run-1',
  action: 'upgrade',
  manager: 'apt',
  packages: [],
  option: 'all',
  status: 'running',
  exitCode: null,
  initiator: 'customer',
  startedAt: '2026-12-21T10:00:00.000Z',
  finishedAt: null,
};

export const OVERVIEW: UpdateManagerOverview = {
  collectedAt: '2026-12-21T10:00:00.000Z',
  os: { id: 'ubuntu', versionId: '24.04', prettyName: 'Ubuntu 24.04 LTS' },
  tooling: { installed: true, installing: false },
  systemManager: 'apt',
  managers: [
    {
      manager: 'apt',
      capabilities: { upgrade: true, securityUpgrade: true, install: true, remove: true, hold: true },
      pendingCount: 2,
      securityCount: 1,
      updates: [
        {
          name: 'openssl',
          currentVersion: '3.0.1',
          newVersion: '3.0.2',
          source: 'noble-security',
          security: true,
          held: false,
        },
        {
          name: 'curl',
          currentVersion: '8.5.0',
          newVersion: '8.5.1',
          source: 'noble-updates',
          security: false,
          held: true,
        },
      ],
      held: ['curl'],
      owner: null,
      listingFailed: false,
      truncated: false,
    },
  ],
  unsupportedManagers: [],
  reboot: { required: false, packages: [] },
  automaticUpdates: 'security',
  activeRun: null,
};
