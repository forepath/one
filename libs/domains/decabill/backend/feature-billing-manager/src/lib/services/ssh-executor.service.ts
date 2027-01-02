import { createHash } from 'crypto';

import { SSH_HOST_KEY_MISMATCH_ERROR, type SshExecResult } from '@forepath/decabill/backend/util-contributor-host';
import { waitForTcpPort } from '@forepath/shared/backend/util-tcp-port';
import { Injectable, Logger } from '@nestjs/common';
import { Client } from 'ssh2';

export interface SshExecOptions {
  /** Hard stop for the remote command (ms). Connection readyTimeout stays separate. */
  commandTimeoutMs?: number;
  /**
   * Subscription item whose server this is: its SSH host key is pinned on the first successful connection (trust on
   * first use) and verified on every later one. Without it the host key is not checked.
   */
  subscriptionItemId?: string;
  /**
   * Written to the remote command's stdin, which is then closed. Carries data (such as file contents) to the command
   * so that it never becomes part of the command line. Without it, stdin is left as is.
   */
  input?: string;
}

/** Persists pinned host key fingerprints per subscription item (registered by the billing module). */
export interface SshHostKeyStore {
  getPinnedFingerprint(subscriptionItemId: string): Promise<string | null>;
  pinFingerprint(subscriptionItemId: string, fingerprint: string): Promise<void>;
}

/** Thrown when a server presents another host key than the pinned one (possible man-in-the-middle / reused IP). */
export class SshHostKeyMismatchError extends Error {
  constructor(
    readonly host: string,
    readonly subscriptionItemId: string,
    readonly presentedFingerprint: string,
  ) {
    super(
      `SSH host key of ${host} does not match the pinned key of subscription item ${subscriptionItemId} ` +
        `(presented ${presentedFingerprint}); refusing to connect. If the server was rebuilt, an admin can reset ` +
        'the pinned host key.',
    );
    this.name = SSH_HOST_KEY_MISMATCH_ERROR;
  }
}

/** OpenSSH-style SHA-256 fingerprint of a raw host key (`SHA256:<base64 without padding>`). */
export function sshHostKeyFingerprint(key: Buffer): string {
  return `SHA256:${createHash('sha256').update(key).digest('base64').replace(/=+$/, '')}`;
}

const DEFAULT_SSH_READY_TIMEOUT_MS = 5 * 60 * 1000;

/**
 * Executes a command on a remote host via SSH using key-based auth.
 * Used by the subscription item update scheduler and mid-life addon scripts.
 */
@Injectable()
export class SshExecutorService {
  private readonly logger = new Logger(SshExecutorService.name);
  private hostKeyStore: SshHostKeyStore | null = null;

  /** Registered by the billing module on init (the executor is a global contributor host singleton). */
  setHostKeyStore(store: SshHostKeyStore | null): void {
    this.hostKeyStore = store;
  }

  /**
   * Waits until the host accepts TCP connections on the SSH port (sshd after reboot/resize).
   */
  async waitUntilReachable(host: string, port: number, options?: { timeoutMs?: number }): Promise<void> {
    const timeoutMs = options?.timeoutMs ?? DEFAULT_SSH_READY_TIMEOUT_MS;

    try {
      await waitForTcpPort(host, port, { timeoutMs });
      this.logger.log(`SSH endpoint ${host}:${port} is reachable`);
    } catch {
      throw new Error(`Timed out waiting for SSH on ${host}:${port} after ${timeoutMs}ms`);
    }
  }

  async exec(
    host: string,
    port: number,
    username: string,
    privateKey: string,
    command: string,
    options?: SshExecOptions,
  ): Promise<SshExecResult> {
    const commandTimeoutMs = options?.commandTimeoutMs;
    const itemId = options?.subscriptionItemId;
    const store = itemId ? this.hostKeyStore : null;
    const pinned = itemId && store ? await store.getPinnedFingerprint(itemId) : null;
    let presented: string | null = null;
    let mismatch = false;
    const result = await new Promise<SshExecResult>((resolve, reject) => {
      const conn = new Client();
      const chunks: Buffer[] = [];
      const errChunks: Buffer[] = [];
      let settled = false;
      let timeoutHandle: ReturnType<typeof setTimeout> | undefined;
      const settle = (fn: () => void): void => {
        if (settled) {
          return;
        }

        settled = true;

        if (timeoutHandle) {
          clearTimeout(timeoutHandle);
        }

        fn();
      };

      if (commandTimeoutMs !== undefined && commandTimeoutMs > 0) {
        timeoutHandle = setTimeout(() => {
          settle(() => {
            conn.end();
            reject(new Error(`SSH command timed out after ${commandTimeoutMs}ms`));
          });
        }, commandTimeoutMs);
      }

      conn
        .on('ready', () => {
          if (itemId && store && !pinned && presented) {
            // Trust on first use: the first successful connection pins the key (later ones must match).
            store.pinFingerprint(itemId, presented).then(
              () => this.logger.log(`Pinned SSH host key ${presented} for subscription item ${itemId}`),
              (error: unknown) =>
                this.logger.warn(
                  `Could not pin SSH host key for subscription item ${itemId}: ${(error as Error).message}`,
                ),
            );
          }

          conn.exec(command, (err, stream) => {
            if (err) {
              settle(() => {
                conn.end();
                reject(err);
              });

              return;
            }

            stream
              .on('close', (code: number | null) => {
                settle(() => {
                  conn.end();
                  resolve({
                    stdout: Buffer.concat(chunks).toString('utf8'),
                    stderr: Buffer.concat(errChunks).toString('utf8'),
                    code,
                  });
                });
              })
              .on('data', (data: Buffer) => chunks.push(data))
              .stderr.on('data', (data: Buffer) => errChunks.push(data));

            if (options?.input !== undefined) {
              stream.end(options.input);
            }
          });
        })
        .on('error', (err) => {
          settle(() =>
            reject(mismatch && itemId && presented ? new SshHostKeyMismatchError(host, itemId, presented) : err),
          );
        })
        .connect({
          host,
          port,
          username,
          privateKey,
          readyTimeout: 15000,
          ...(itemId && store
            ? {
                hostVerifier: (key: Buffer): boolean => {
                  presented = sshHostKeyFingerprint(key);

                  if (!pinned || presented === pinned) {
                    return true;
                  }

                  mismatch = true;
                  this.logger.error(
                    `SSH host key mismatch for subscription item ${itemId} at ${host}:${port}: pinned ${pinned}, ` +
                      `presented ${presented}; connection refused`,
                  );

                  return false;
                },
              }
            : {}),
        });
    });

    return result;
  }
}
