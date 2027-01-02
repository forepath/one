export const BACKUP_RESTIC_VERSION = '0.20.0';

export const BACKUP_RCLONE_VERSION = '1.76.1';

/** Pinned downloads (official SHA256SUMS of both projects); the install refuses any other content. */
export const BACKUP_TOOL_DOWNLOADS = {
  amd64: {
    restic: {
      url: `https://github.com/restic/restic/releases/download/v${BACKUP_RESTIC_VERSION}/restic_${BACKUP_RESTIC_VERSION}_linux_amd64.bz2`,
      sha256: '0ccd9fa7885074a24603b051e01bf9bd8b5e45d6a1791e9d9887e9e9372107f7',
    },
    rclone: {
      url: `https://downloads.rclone.org/v${BACKUP_RCLONE_VERSION}/rclone-v${BACKUP_RCLONE_VERSION}-linux-amd64.zip`,
      sha256: '76e009a1d5d9325eeec3f9e0f6140c48f7b06a8cc66cec4d8ce8f1024ffa6c31',
    },
  },
  arm64: {
    restic: {
      url: `https://github.com/restic/restic/releases/download/v${BACKUP_RESTIC_VERSION}/restic_${BACKUP_RESTIC_VERSION}_linux_arm64.bz2`,
      sha256: '1188daded239bccb5952a01d2ad33e77a0d3dc34f9d9fc1e7fdda618d44938ef',
    },
    rclone: {
      url: `https://downloads.rclone.org/v${BACKUP_RCLONE_VERSION}/rclone-v${BACKUP_RCLONE_VERSION}-linux-arm64.zip`,
      sha256: '3eef4b7ed3f71f9d8c37ab63939caafb35f61441819bb91c53b4ce5c1181c698',
    },
  },
} as const;
