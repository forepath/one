/**
 * Exit codes of the file actions: 3 the file is gone, 4 the restore target exists, 5 the original folder is gone,
 * 6 unsafe path (symlink in the path, not a regular file, control characters, foreign-owned folder), 7 the file changed
 * since the scan (device:inode), 8 the scanner no longer reports it, 9 protected system location.
 */
export const ANTIVIRUS_FILE_EXIT = {
  missing: 3,
  exists: 4,
  noParent: 5,
  unsafe: 6,
  changed: 7,
  notInfected: 8,
  protected: 9,
} as const;

/** System locations files are never deleted from or restored into (the quarantine can still take them). */
export const ANTIVIRUS_PROTECTED_PREFIXES = [
  '/etc',
  '/usr',
  '/bin',
  '/sbin',
  '/lib',
  '/lib32',
  '/lib64',
  '/libx32',
  '/boot',
  '/proc',
  '/sys',
  '/dev',
  '/run',
  '/var/lib/decabill',
] as const;
