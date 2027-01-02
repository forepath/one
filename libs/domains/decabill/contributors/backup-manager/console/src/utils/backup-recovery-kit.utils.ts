import { targetTypeLabels } from '../labels/backup-manager.labels';
import type { BackupRecoveryKit, BackupTargetConfig, BackupTargetType } from '../types/backup-manager.types';

import { targetAddress } from './backup-target-address.utils';

/** Text file with everything needed to open the backups with restic, except the login of the target. */
export function recoveryKitText(kit: BackupRecoveryKit): string {
  const types = targetTypeLabels();
  const head = [
    $localize`:@@backup-manager-kitTitle:Recovery kit for the backups of ${kit.serviceName}:name:`,
    '',
    $localize`:@@backup-manager-kitIntro:With this file and the login data of the target you can open the backups without this console. Keep it in a safe place: whoever has both can read your data.`,
    '',
    $localize`:@@backup-manager-kitTools:The backups are encrypted restic repositories (made with restic ${kit.resticVersion}:version:). SFTP, FTPS, FTP and WebDAV targets are reached through rclone.`,
    $localize`:@@backup-manager-kitRclone:1. Create a remote named "backup" for the target with: rclone config`,
    $localize`:@@backup-manager-kitList:2. List the backups: restic -r "rclone:backup:<folder>" snapshots`,
    $localize`:@@backup-manager-kitRestore:3. Restore one: restic -r "rclone:backup:<folder>" restore <snapshot> --target <directory>`,
    '',
  ];
  const sets = kit.sets.flatMap((set, index) => [
    `--- ${index + 1} ---`,
    `${$localize`:@@backup-manager-target:Target`}: ${set.targetName} (${types[set.targetType]})`,
    `${$localize`:@@backup-manager-kitAddress:Address`}: ${kitAddress(set.config, set.targetType)}`,
    `${$localize`:@@backup-manager-restoreFolder:Folder`}: ${kitFolder(set.config, set.targetType, set.folder)}`,
    `${$localize`:@@backup-manager-kitPassword:Encryption password`}: ${set.password}`,
    `${$localize`:@@backup-manager-kitSince:Backups since`}: ${set.createdAt.slice(0, 10)}`,
    '',
  ]);

  return [...head, ...sets].join('\n');
}

/** Address for the rclone remote: without folder and bucket, they are part of the folder line. */
function kitAddress(config: BackupTargetConfig, type: BackupTargetType): string {
  const address = targetAddress({ type, config: { ...config, path: undefined, bucket: undefined } }).replace(/\/$/, '');

  return type === 's3' ? [address || 'Amazon S3', config.region].filter(Boolean).join(', ') : address;
}

function kitFolder(config: { path?: string; bucket?: string }, type: string, folder: string): string {
  return [type === 's3' ? config.bucket : null, config.path?.replace(/\/$/, ''), folder].filter(Boolean).join('/');
}
