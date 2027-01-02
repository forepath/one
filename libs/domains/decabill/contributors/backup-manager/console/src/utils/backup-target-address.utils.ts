import type { BackupTarget } from '../types/backup-manager.types';

/** Where a target points to, without login data. */
export function targetAddress(target: Pick<BackupTarget, 'type' | 'config'>): string {
  const { config, type } = target;
  const path = config.path ? `/${config.path.replace(/^\//, '')}` : '';

  if (type === 's3') return `${config.endpoint ? `${config.endpoint}/` : ''}${config.bucket ?? ''}${path}`;

  if (type === 'webdav') return `${config.url ?? ''}${path}`;

  return `${config.host ?? ''}${config.port ? `:${config.port}` : ''}${path}`;
}
