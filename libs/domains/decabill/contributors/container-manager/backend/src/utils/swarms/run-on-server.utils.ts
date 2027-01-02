import type { ContainerExecResult } from '@decabill/container-manager-api';

import { UNREACHABLE_EXIT_CODE } from '../../constants/swarm-exit-codes.constants';
import type { SwarmCommandRunner, SwarmServer } from '../../types/swarms.types';

/** Runs a script; an unreachable server is a failed command. */
export async function runOnServer(
  servers: SwarmCommandRunner,
  server: SwarmServer,
  script: string,
  options: Parameters<SwarmCommandRunner['run']>[2] = {},
): Promise<ContainerExecResult> {
  try {
    return await servers.run(server, script, options);
  } catch {
    return { code: UNREACHABLE_EXIT_CODE, stdout: '', stderr: 'The server could not be reached' };
  }
}
