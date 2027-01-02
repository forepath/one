import type { BackupDetail } from '../types/backup-manager.types';

const BYTE_UNITS = ['B', 'KB', 'MB', 'GB', 'TB'];

export function formatBytes(value: number): string {
  let size = Math.max(0, value);
  let index = 0;

  while (size >= 1024 && index < BYTE_UNITS.length - 1) {
    size /= 1024;
    index += 1;
  }

  return `${size >= 100 || index === 0 ? size.toFixed(0) : size.toFixed(1)} ${BYTE_UNITS[index]}`;
}

/** Weekday names of the console language, 1 = Monday. */
export function weekdayNames(locale: string): string[] {
  const format = new Intl.DateTimeFormat(locale, { weekday: 'long', timeZone: 'UTC' });

  return Array.from({ length: 7 }, (_, index) => format.format(new Date(Date.UTC(2024, 0, index + 1))));
}

/** Volumes of swarm services carry a technical name on the server; stack and volume say more. */
export function volumeLabel(backup: Pick<BackupDetail, 'volumeLabels'> | null, name: string): string {
  return backup?.volumeLabels?.[name] ?? name;
}
