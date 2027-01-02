export interface AntivirusHostExecOptions {
  purpose?: string;
  timeoutMs?: number;
  mode?: 'interactive' | 'durable';
  /** SSH fallback only: wait this long for sshd (fresh servers, reboots). */
  waitForSshMs?: number;
}
