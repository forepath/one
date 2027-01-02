import type { BackupFrequency, BackupFullInterval, BackupMode, BackupTargetType } from './backup-manager.types';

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

export interface BackupTargetForm {
  name: string;
  type: BackupTargetType;
  host: string;
  port: string | number;
  username: string;
  path: string;
  endpoint: string;
  region: string;
  bucket: string;
  accessKeyId: string;
  pathStyle: boolean;
  url: string;
  hostKeys: string;
  implicitTls: boolean;
  /** SFTP only. */
  login: 'password' | 'key';
  password: string;
  privateKey: string;
  passphrase: string;
  secretAccessKey: string;
  isDefault: boolean;
  userId: string;
}
