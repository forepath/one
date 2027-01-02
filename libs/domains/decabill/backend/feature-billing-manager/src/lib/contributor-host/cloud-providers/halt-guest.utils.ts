import { Logger } from '@nestjs/common';

import type { SshExecutorService } from '../../services/ssh-executor.service';

const SSH_PORT = 22;
const SSH_READY_TIMEOUT_MS = 90_000;
const COMMAND_TIMEOUT_MS = 15_000;
/** Cuts the power at once, without waiting for services that hang while stopping. */
const POWER_OFF_COMMAND = '/bin/sh -c "echo 1 > /proc/sys/kernel/sysrq 2>/dev/null; echo o > /proc/sysrq-trigger"';
const logger = new Logger('CloudServer');

/** Switches a server off from inside. */
export async function haltGuest(
  ssh: Pick<SshExecutorService, 'exec' | 'waitUntilReachable'>,
  publicIp: string,
  sshPrivateKey: string,
): Promise<void> {
  await ssh.waitUntilReachable(publicIp, SSH_PORT, { timeoutMs: SSH_READY_TIMEOUT_MS });

  try {
    await ssh.exec(publicIp, SSH_PORT, 'root', sshPrivateKey, POWER_OFF_COMMAND, {
      commandTimeoutMs: COMMAND_TIMEOUT_MS,
    });
  } catch (error) {
    // The connection ends with the server.
    logger.log(`SSH ended while the server was switched off: ${(error as Error).message}`);
  }
}
