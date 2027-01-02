/** Name of the area in live updates. */
export const FILES_AREA = 'files';

/** Permission of access tokens for the file explorer. */
export const FILES_ADMIN_SCOPE = 'files:admin';

/** Largest file whose authenticity can be checked (15 MiB). */
export const FILE_VERIFY_MAX_BYTES = 15 * 1024 * 1024;

/** `unified` shows the files of all tenants, each in its own folder. */
export const AdminFileManagerView = { TENANT: 'tenant', UNIFIED: 'unified' } as const;
export type AdminFileManagerView = (typeof AdminFileManagerView)[keyof typeof AdminFileManagerView];

export const AdminFileVerifyVerdict = {
  AUTHENTIC: 'authentic',
  UNKNOWN: 'unknown',
  UNSIGNED: 'unsigned',
  SIGNING_DISABLED: 'signing_disabled',
} as const;
export type AdminFileVerifyVerdict = (typeof AdminFileVerifyVerdict)[keyof typeof AdminFileVerifyVerdict];
