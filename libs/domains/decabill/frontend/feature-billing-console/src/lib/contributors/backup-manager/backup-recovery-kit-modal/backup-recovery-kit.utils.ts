import { targetAddress, targetTypeLabels } from '../backup-manager.labels';
import type { BackupRecoveryKit, BackupTargetConfig, BackupTargetType } from '../backup-manager.types';

/** Text file with everything needed to open the backups with restic, except the login of the target. */
export function recoveryKitText(kit: BackupRecoveryKit): string {
  const types = targetTypeLabels();
  const head = [
    $localize`:@@featureBackups-kitTitle:Recovery kit for the backups of ${kit.serviceName}:name:`,
    '',
    $localize`:@@featureBackups-kitIntro:With this file and the login data of the target you can open the backups without this console. Keep it in a safe place: whoever has both can read your data.`,
    '',
    $localize`:@@featureBackups-kitTools:The backups are encrypted restic repositories (made with restic ${kit.resticVersion}:version:). SFTP, FTPS, FTP and WebDAV targets are reached through rclone.`,
    $localize`:@@featureBackups-kitRclone:1. Create a remote named "backup" for the target with: rclone config`,
    $localize`:@@featureBackups-kitList:2. List the backups: restic -r "rclone:backup:<folder>" snapshots`,
    $localize`:@@featureBackups-kitRestore:3. Restore one: restic -r "rclone:backup:<folder>" restore <snapshot> --target <directory>`,
    '',
  ];
  const sets = kit.sets.flatMap((set, index) => [
    `--- ${index + 1} ---`,
    `${$localize`:@@featureBackups-target:Target`}: ${set.targetName} (${types[set.targetType]})`,
    `${$localize`:@@featureBackups-kitAddress:Address`}: ${kitAddress(set.config, set.targetType)}`,
    `${$localize`:@@featureBackups-restoreFolder:Folder`}: ${kitFolder(set.config, set.targetType, set.folder)}`,
    `${$localize`:@@featureBackups-kitPassword:Encryption password`}: ${set.password}`,
    `${$localize`:@@featureBackups-kitSince:Backups since`}: ${set.createdAt.slice(0, 10)}`,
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
