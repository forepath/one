import { ANTIVIRUS_FILE_EXIT } from './antivirus-file-scripts.constants';

/** Client messages of the host file actions (exit codes of {@link ANTIVIRUS_FILE_EXIT}). */
export const ANTIVIRUS_FILE_ACTION_ERRORS: Record<number, string> = {
  [ANTIVIRUS_FILE_EXIT.exists]: 'A file already exists at the original path',
  [ANTIVIRUS_FILE_EXIT.noParent]: 'The original folder no longer exists',
  [ANTIVIRUS_FILE_EXIT.unsafe]:
    'The path contains a symbolic link, is not a regular file or its folder belongs to another user: handle it on the server directly',
  [ANTIVIRUS_FILE_EXIT.changed]: 'The file changed since the scan: scan again first',
  [ANTIVIRUS_FILE_EXIT.notInfected]: 'The scanner no longer reports this file: scan again first',
  [ANTIVIRUS_FILE_EXIT.protected]: 'Files in system folders cannot be deleted or restored from Decabill',
};
