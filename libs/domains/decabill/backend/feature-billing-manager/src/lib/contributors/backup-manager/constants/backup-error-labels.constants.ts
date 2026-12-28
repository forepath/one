import type { BackupErrorCode } from './backup-manager.constants';

/** Reasons in emails (the console has its own localized texts). */
export const BACKUP_ERROR_LABELS: Record<BackupErrorCode, { en: string; de: string }> = {
  target_missing: { en: 'There is no backup target.', de: 'Es ist kein Backup-Ziel vorhanden.' },
  target_unreachable: { en: 'The backup target could not be reached.', de: 'Das Backup-Ziel war nicht erreichbar.' },
  target_login_failed: {
    en: 'The backup target did not accept the login data.',
    de: 'Das Backup-Ziel hat die Zugangsdaten nicht akzeptiert.',
  },
  target_host_key_mismatch: {
    en: 'The backup target identified itself with another host key than before.',
    de: 'Das Backup-Ziel hat sich mit einem anderen Host-Schlüssel gemeldet als bisher.',
  },
  target_not_writable: {
    en: 'The backup target could not be written to.',
    de: 'Auf das Backup-Ziel konnte nicht geschrieben werden.',
  },
  target_certificate_invalid: {
    en: 'The certificate of the backup target is not valid.',
    de: 'Das Zertifikat des Backup-Ziels ist ungültig.',
  },
  set_missing: {
    en: 'The backup data was not found on the target.',
    de: 'Die Backup-Daten wurden auf dem Ziel nicht gefunden.',
  },
  wrong_password: {
    en: 'The backup data on the target could not be decrypted.',
    de: 'Die Backup-Daten auf dem Ziel konnten nicht entschlüsselt werden.',
  },
  tools_missing: {
    en: 'The backup tools could not be installed on the server.',
    de: 'Die Backup-Werkzeuge konnten nicht auf dem Server installiert werden.',
  },
  server_unreachable: { en: 'The server could not be reached.', de: 'Der Server war nicht erreichbar.' },
  server_busy: {
    en: 'Another backup or restore was running on the server.',
    de: 'Auf dem Server lief ein anderes Backup oder eine Wiederherstellung.',
  },
  nothing_to_back_up: {
    en: 'Nothing of the selection exists on the server.',
    de: 'Von der Auswahl ist auf dem Server nichts vorhanden.',
  },
  backup_failed: { en: 'The backup did not complete.', de: 'Das Backup wurde nicht abgeschlossen.' },
  check_failed: {
    en: 'The check of the backup data on the target found errors.',
    de: 'Die Prüfung der Backup-Daten auf dem Ziel hat Fehler gefunden.',
  },
  no_space: { en: 'There was not enough free space.', de: 'Es war nicht genügend Speicherplatz frei.' },
  os_mismatch: {
    en: 'The server runs another operating system version.',
    de: 'Der Server hat eine andere Version des Betriebssystems.',
  },
  project_exists: {
    en: 'A project or volume with this name already exists.',
    de: 'Ein Projekt oder Volume mit diesem Namen ist bereits vorhanden.',
  },
  docker_missing: { en: 'Docker does not run on the server.', de: 'Docker läuft nicht auf dem Server.' },
  restore_failed: { en: 'The restore did not complete.', de: 'Die Wiederherstellung wurde nicht abgeschlossen.' },
  safety_backup_failed: {
    en: 'The backup before the restore failed.',
    de: 'Das Backup vor der Wiederherstellung ist fehlgeschlagen.',
  },
  interrupted: { en: 'The backup was interrupted.', de: 'Das Backup wurde unterbrochen.' },
  timeout: {
    en: 'The backup took too long and was stopped.',
    de: 'Das Backup hat zu lange gedauert und wurde beendet.',
  },
};
