import type { SecondFactorChallenge, SecondFactorMethod } from '@forepath/decabill/frontend/util-contributor-host';

import type {
  Backup,
  BackupBrowseResult,
  BackupContentOptions,
  BackupDetail,
  BackupListQuery,
  BackupPage,
  BackupPlan,
  BackupPlanInput,
  BackupRecoveryKit,
  BackupRestore,
  BackupRestoreInput,
  BackupServiceOverview,
  BackupServiceRow,
  BackupTarget,
  BackupTargetChanges,
  BackupTargetInput,
} from './backup-manager.types';

/** One service of a subscription. */
export interface BackupServiceRef {
  subscriptionId: string;
  itemId: string;
}

/** What can be loaded, by the name it has in the state. */
export interface BackupValues {
  overview: BackupServiceOverview;
  /** Targets that a plan can use. */
  planTargets: BackupTarget[];
  contentOptions: BackupContentOptions;
  targets: BackupTarget[];
  /** Services with Backups, to test from or to restore to. */
  services: BackupServiceRow[];
  backups: BackupPage<Backup>;
  restores: BackupPage<BackupRestore>;
  /** The open details. */
  backup: BackupDetail;
  restore: BackupRestore;
  /** The backup that is about to be restored. */
  restorable: BackupDetail;
  /** The open folder in it. */
  folder: BackupBrowseResult;
}

export type BackupValueName = keyof BackupValues;

/** With `admin` the endpoints for the backups of every customer. */
export type BackupRequest = { admin: boolean } & (
  | ({ kind: 'overview' | 'contentOptions' } & BackupServiceRef)
  | { kind: 'planTargets' | 'targets' | 'services'; userId?: string | null }
  | { kind: 'backups' | 'restores'; query: BackupListQuery }
  | { kind: 'backup' | 'restore' | 'restorable'; id: string }
  | { kind: 'folder'; backupId: string; path: string }
);

export interface BackupLoadOptions {
  /** The old value is something else and must not stay on the screen. */
  reset?: boolean;
}

/** Proof that the signed-in person asks for the recovery kit. */
export interface BackupConfirmation {
  currentPassword?: string;
  code?: string;
  method?: SecondFactorMethod;
  webauthn?: object;
}

/** Everything that people can change, with what the server answers in {@link BackupChangeResults}. */
export type BackupChange =
  | ({ kind: 'retrySetup'; admin: boolean } & BackupServiceRef)
  /** Without an id a new plan is created. */
  | ({ kind: 'savePlan'; planId: string | null; plan: BackupPlanInput; admin: boolean } & BackupServiceRef)
  | ({ kind: 'runPlan' | 'deletePlan'; planId: string; admin: boolean } & BackupServiceRef)
  | ({ kind: 'createRecoveryKit'; confirmation: BackupConfirmation } & BackupServiceRef)
  | { kind: 'saveTarget'; targetId: string; input: BackupTargetChanges; admin: boolean }
  | { kind: 'saveTarget'; targetId: null; input: BackupTargetInput; admin: boolean }
  | { kind: 'setDefaultTarget' | 'deleteTarget'; targetId: string; admin: boolean }
  | { kind: 'testTarget'; targetId: string; subscriptionItemId: string; admin: boolean }
  | { kind: 'cancelBackup'; backupId: string; admin: boolean }
  /** `keepData`: only the entry goes, the data stays on the target. */
  | { kind: 'deleteBackup'; backupId: string; keepData: boolean; admin: boolean }
  | { kind: 'startRestore'; backupId: string; input: BackupRestoreInput; admin: boolean }
  | { kind: 'cancelRestore'; restoreId: string; admin: boolean };

export interface BackupChangeResults {
  retrySetup: void;
  savePlan: BackupPlan;
  runPlan: { id: string };
  deletePlan: void;
  createRecoveryKit: BackupRecoveryKit;
  saveTarget: BackupTarget;
  setDefaultTarget: BackupTarget;
  deleteTarget: void;
  testTarget: BackupTarget;
  cancelBackup: void;
  deleteBackup: void;
  startRestore: BackupRestore;
  cancelRestore: void;
}

export type BackupChangeKind = keyof BackupChangeResults;

/** Why a change was refused, and the second factor if the server asks for one. */
export interface BackupChangeFailure {
  kind: BackupChangeKind;
  message: string;
  challenge: SecondFactorChallenge | null;
}

/** A page, tab or dialog that forgets its values and ends its requests when it closes. */
export type BackupView =
  | 'tab'
  | 'planForm'
  | 'recoveryKit'
  | 'history'
  | 'restores'
  | 'details'
  | 'restoreForm'
  | 'targets'
  | 'targetForm'
  | 'targetTest';
